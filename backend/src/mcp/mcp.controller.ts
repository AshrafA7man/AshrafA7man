import { All, Controller, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Public } from '../common/auth.decorators';
import { callApi } from './internal-api';
import { McpUser, OAuthService } from './oauth.service';
import { TOOL_MAP, TOOLS } from './tools';

const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER_INFO = { name: 'wecan-maintenance', title: 'صيانة wecan', version: '1.0.0' };
const INSTRUCTIONS =
  'أدوات نظام صيانة wecan (ماكينات التصوير/الطباعة). كل الأدوات بتشتغل بصلاحيات حسابك إنت فقط. ابدأ بـ whoami عشان تعرف دورك. البلاغات tickets، الفواتير invoices، المخزن items، العهدة custody، النقدية cash، الصيانة الداخلية workshop، التقارير report_*.';

function jsonRpcError(id: any, code: number, message: string) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}
function jsonRpcResult(id: any, result: any) {
  return { jsonrpc: '2.0', id, result };
}

@Public()
@Controller('mcp')
export class McpController {
  constructor(private oauth: OAuthService) {}

  @All()
  async handle(@Req() req: Request, @Res() res: Response) {
    const fwd = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
    const base = `${fwd || req.protocol}://${req.get('host')}`;
    if (req.method !== 'POST') {
      return res
        .setHeader('Allow', 'POST')
        .status(405)
        .json(jsonRpcError(null, -32000, 'استخدم POST'));
    }
    // ---- المصادقة بالتوكن ----
    const auth = req.header('authorization') || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const user = token ? await this.oauth.verifyAccessToken(token) : null;
    if (!user) {
      res.setHeader(
        'WWW-Authenticate',
        `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource", error="invalid_token"`,
      );
      return res.status(401).json(jsonRpcError(null, -32001, 'توكن غير صالح أو منتهي'));
    }

    const body = req.body;
    const messages = Array.isArray(body) ? body : [body];
    const responses: any[] = [];
    for (const msg of messages) {
      const r = await this.dispatch(msg, user, req);
      if (r !== undefined) responses.push(r);
    }

    // كل الرسائل كانت إشعارات (من غير رد)
    if (responses.length === 0) return res.status(202).end();

    const payload = Array.isArray(body) ? responses : responses[0];
    const accept = req.header('accept') || '';
    if (accept.includes('text/event-stream')) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.write(`event: message\ndata: ${JSON.stringify(payload)}\n\n`);
      return res.end();
    }
    return res.json(payload);
  }

  private async dispatch(msg: any, user: McpUser, req: Request): Promise<any | undefined> {
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return jsonRpcError(msg?.id ?? null, -32600, 'طلب JSON-RPC غير صالح');
    }
    const { method, id } = msg;
    const isNotification = id === undefined || id === null;

    switch (method) {
      case 'initialize': {
        const requested = msg.params?.protocolVersion;
        const version = PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0];
        return jsonRpcResult(id, {
          protocolVersion: version,
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: INSTRUCTIONS,
        });
      }
      case 'ping':
        return jsonRpcResult(id, {});
      case 'tools/list':
        return jsonRpcResult(id, {
          tools: TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })),
        });
      case 'tools/call':
        return this.callTool(id, msg.params, user, req);
      default:
        // الإشعارات (notifications/*) من غير رد
        if (isNotification) return undefined;
        if (method === 'resources/list') return jsonRpcResult(id, { resources: [] });
        if (method === 'prompts/list') return jsonRpcResult(id, { prompts: [] });
        return jsonRpcError(id, -32601, `method غير معروف: ${method}`);
    }
  }

  private async callTool(id: any, params: any, user: McpUser, req: Request) {
    const name = params?.name;
    const tool = name ? TOOL_MAP[name] : undefined;
    if (!tool) return jsonRpcError(id, -32602, `أداة غير معروفة: ${name}`);
    const args = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};

    let built: { method: string; path: string; query?: Record<string, unknown>; body?: unknown };
    try {
      built = tool.build(args);
    } catch (e: any) {
      return jsonRpcResult(id, toolError(`خطأ في مدخلات الأداة: ${e?.message || e}`));
    }

    const internalToken = this.oauth.mintInternalToken(user);
    const result = await callApi({ token: internalToken, ...built });

    if (!result.ok) {
      const m = extractMessage(result.data);
      return jsonRpcResult(id, toolError(`فشل (${result.status}): ${m}`));
    }
    const text = typeof result.data === 'string' ? result.data : JSON.stringify(result.data, null, 2);
    return jsonRpcResult(id, { content: [{ type: 'text', text: text || '(تم بنجاح)' }], isError: false });
  }
}

function toolError(message: string) {
  return { content: [{ type: 'text', text: message }], isError: true };
}

function extractMessage(data: any): string {
  if (!data) return 'خطأ غير معروف';
  if (typeof data === 'string') return data;
  const m = data.message;
  if (Array.isArray(m)) return m.join('، ');
  return m || data.error || JSON.stringify(data);
}
