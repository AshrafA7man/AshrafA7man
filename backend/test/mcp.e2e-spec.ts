/**
 * اختبار متكامل لخادم الـ MCP وتدفّق OAuth 2.1 + PKCE:
 * اكتشاف ← تسجيل عميل ← صفحة دخول (CSRF) ← كود ← توكن ← نداء أدوات بالصلاحيات.
 * بنشغّل السيرفر على بورت حقيقي لأن الأدوات بتنده الـ API الداخلي.
 */
import { BadRequestException, RequestMethod, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import type { AddressInfo } from 'net';
import { AppModule } from '../src/app.module';
import { PrismaExceptionFilter } from '../src/common/prisma-exception.filter';

const prisma = new PrismaClient();
const b64 = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const REDIRECT = 'https://claude.ai/api/mcp/auth_callback';

describe('MCP + OAuth', () => {
  let app: NestExpressApplication;
  let base: string;

  beforeAll(async () => {
    await prisma.$executeRawUnsafe(`TRUNCATE "OAuthRefreshToken","OAuthCode","OAuthClient" RESTART IDENTITY CASCADE`);
    await prisma.$executeRawUnsafe(`
      TRUNCATE "AppSetting","Notification","DeviceToken","Payment","Counter","CashMovement","CustodyMovement","InvoiceLine","Invoice",
      "CustodyBalance","Item","TicketEvent","MeterReading","Ticket","Deposit","WorkshopEvent","WorkshopOrder","ServiceLocation","Machine","User"
      RESTART IDENTITY CASCADE`);
    await prisma.user.create({ data: { role: Role.ADMIN, name: 'مدير', email: 'admin@test.com', passwordHash: await bcrypt.hash('admin123', 10) } });
    await prisma.user.create({ data: { role: Role.TECHNICIAN, name: 'فني', email: 'tech@test.com', passwordHash: await bcrypt.hash('tech1234', 10) } });

    app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: false });
    app.setGlobalPrefix('api', {
      exclude: [
        { path: '.well-known/oauth-authorization-server', method: RequestMethod.GET },
        { path: '.well-known/oauth-protected-resource', method: RequestMethod.GET },
        { path: '.well-known/oauth-protected-resource/*', method: RequestMethod.GET },
      ],
    });
    app.useGlobalFilters(new PrismaExceptionFilter());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, exceptionFactory: (e) => new BadRequestException(Object.values(e[0]?.constraints ?? { x: 'invalid' })[0]) }),
    );
    await app.listen(0, '127.0.0.1');
    const port = (app.getHttpServer().address() as AddressInfo).port;
    process.env.PORT = String(port); // الأدوات بتنده الـ API على نفس البورت
    base = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  async function fullLogin(user: string, pass: string) {
    const verifier = b64(randomBytes(32));
    const challenge = b64(createHash('sha256').update(verifier).digest());
    let r = await fetch(`${base}/api/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Claude', redirect_uris: [REDIRECT] }) });
    const cid = (await r.json()).client_id as string;
    const au = new URL(`${base}/api/oauth/authorize`);
    au.search = new URLSearchParams({ response_type: 'code', client_id: cid, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: 'S256' }).toString();
    const html = await (await fetch(au)).text();
    const state = html.match(/name="login_state" value="([^"]+)"/)![1].replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    r = await fetch(`${base}/api/oauth/authorize`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ login_state: state, identifier: user, password: pass }), redirect: 'manual' });
    const code = new URL(r.headers.get('location')!).searchParams.get('code')!;
    r = await fetch(`${base}/api/oauth/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: cid, redirect_uri: REDIRECT, code_verifier: verifier }) });
    return { token: (await r.json()).access_token as string, cid, code, verifier };
  }
  const callTool = (token: string, name: string, args: any = {}) =>
    fetch(`${base}/api/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }).then((x) => x.json());

  it('ينشر بيانات الاكتشاف على الجذر', async () => {
    const as = await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json();
    expect(as.code_challenge_methods_supported).toContain('S256');
    expect(as.token_endpoint).toContain('/api/oauth/token');
    const pr = await (await fetch(`${base}/.well-known/oauth-protected-resource`)).json();
    expect(pr.resource).toContain('/api/mcp');
  });

  it('صفحة الدخول بـ CSP صارم وبدون جافاسكريبت', async () => {
    const r = await fetch(`${base}/api/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ redirect_uris: [REDIRECT] }) });
    const cid = (await r.json()).client_id;
    const au = new URL(`${base}/api/oauth/authorize`);
    au.search = new URLSearchParams({ response_type: 'code', client_id: cid, redirect_uri: REDIRECT, code_challenge: 'x'.repeat(43), code_challenge_method: 'S256' }).toString();
    const res = await fetch(au);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    const html = await res.text();
    expect(html).toContain('login_state');
    expect(html).not.toMatch(/<script/i);
  });

  it('يرفض redirect_uri غير مسجّل', async () => {
    const r = await fetch(`${base}/api/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ redirect_uris: [REDIRECT] }) });
    const cid = (await r.json()).client_id;
    const au = new URL(`${base}/api/oauth/authorize`);
    au.search = new URLSearchParams({ response_type: 'code', client_id: cid, redirect_uri: 'https://evil.com/cb', code_challenge: 'x'.repeat(43), code_challenge_method: 'S256' }).toString();
    expect((await fetch(au)).status).toBe(400);
  });

  it('يرفض الدخول بكلمة سر غلط', async () => {
    const r = await fetch(`${base}/api/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ redirect_uris: [REDIRECT] }) });
    const cid = (await r.json()).client_id;
    const au = new URL(`${base}/api/oauth/authorize`);
    au.search = new URLSearchParams({ response_type: 'code', client_id: cid, redirect_uri: REDIRECT, code_challenge: 'x'.repeat(43), code_challenge_method: 'S256' }).toString();
    const state = (await (await fetch(au)).text()).match(/name="login_state" value="([^"]+)"/)![1].replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    const res = await fetch(`${base}/api/oauth/authorize`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ login_state: state, identifier: 'admin@test.com', password: 'wrong' }), redirect: 'manual' });
    expect(res.status).toBe(401);
  });

  it('تدفّق كامل: كود مرة واحدة + توكن', async () => {
    const { token, cid, code, verifier } = await fullLogin('admin@test.com', 'admin123');
    expect(token).toBeTruthy();
    // إعادة استخدام الكود ممنوعة
    const replay = await fetch(`${base}/api/oauth/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: cid, redirect_uri: REDIRECT, code_verifier: verifier }) });
    expect(replay.status).toBe(400);
  });

  it('/mcp من غير توكن يرجّع 401 مع WWW-Authenticate', async () => {
    const r = await fetch(`${base}/api/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' }) });
    expect(r.status).toBe(401);
    expect(r.headers.get('www-authenticate')).toContain('resource_metadata');
  });

  it('initialize + tools/list + whoami', async () => {
    const { token } = await fullLogin('admin@test.com', 'admin123');
    const init = await fetch(`${base}/api/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }) }).then((x) => x.json());
    expect(init.result.serverInfo.name).toBe('wecan-maintenance');
    const list = await fetch(`${base}/api/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) }).then((x) => x.json());
    expect(list.result.tools.length).toBeGreaterThan(20);
    const who = await callTool(token, 'whoami');
    expect(who.result.isError).toBe(false);
    expect(who.result.content[0].text).toContain('ADMIN');
  });

  it('الصلاحيات محفوظة: الفني ممنوع من أدوات الإدارة', async () => {
    const { token } = await fullLogin('tech@test.com', 'tech1234');
    const dash = await callTool(token, 'dashboard_stats');
    expect(dash.result.isError).toBe(true);
    expect(dash.result.content[0].text).toContain('403');
    const cust = await callTool(token, 'customer_list');
    expect(cust.result.isError).toBe(true);
    // أداة مسموحة للفني
    const cash = await callTool(token, 'cash_me');
    expect(cash.result.isError).toBe(false);
  });

  it('توكن الـ MCP لا يعمل على الـ API العادي', async () => {
    const { token } = await fullLogin('admin@test.com', 'admin123');
    const r = await fetch(`${base}/api/auth/me`, { headers: { authorization: `Bearer ${token}` } });
    expect(r.status).toBe(401);
  });

  it('تجديد التوكن (refresh) بالتدوير', async () => {
    const verifier = b64(randomBytes(32));
    const challenge = b64(createHash('sha256').update(verifier).digest());
    let r = await fetch(`${base}/api/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ redirect_uris: [REDIRECT] }) });
    const cid = (await r.json()).client_id;
    const au = new URL(`${base}/api/oauth/authorize`);
    au.search = new URLSearchParams({ response_type: 'code', client_id: cid, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: 'S256' }).toString();
    const state = (await (await fetch(au)).text()).match(/name="login_state" value="([^"]+)"/)![1].replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    r = await fetch(`${base}/api/oauth/authorize`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ login_state: state, identifier: 'admin@test.com', password: 'admin123' }), redirect: 'manual' });
    const code = new URL(r.headers.get('location')!).searchParams.get('code')!;
    const tok = await (await fetch(`${base}/api/oauth/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: cid, redirect_uri: REDIRECT, code_verifier: verifier }) })).json();
    const refreshed = await (await fetch(`${base}/api/oauth/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: tok.refresh_token, client_id: cid }) })).json();
    expect(refreshed.access_token).toBeTruthy();
    // التوكن القديم اتبطّل (تدوير)
    const reuse = await fetch(`${base}/api/oauth/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: tok.refresh_token, client_id: cid }) });
    expect(reuse.status).toBe(400);
  });
});
