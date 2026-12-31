/**
 * اختبار متكامل لدورة العمل الكاملة على قاعدة بيانات حقيقية:
 * تسجيل عميل ← موافقة الماكينة ← بلاغ ← تعيين ← فاتورة تخصم من العهدة
 * ← تأكيد العميل ← إلغاء فاتورة ← تسليم النقدية ← الصيانة الداخلية والعربون
 */
import { BadRequestException, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaExceptionFilter } from '../src/common/prisma-exception.filter';
import { GoogleVerifier } from '../src/auth/google-verifier';

const prisma = new PrismaClient();

describe('دورة العمل الكاملة', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let adminToken: string;
  let customerToken: string;
  let techToken: string;
  let techId: number;
  let ownedMachineId: number;
  let warrantyMachineId: number;
  let itemId: number;
  let ticketId: number;
  let serviceInvoiceId: number;

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    await prisma.$executeRawUnsafe(`
      TRUNCATE "AppSetting","Notification","DeviceToken","Payment","Counter","CashMovement","CustodyMovement","InvoiceLine","Invoice",
      "CustodyBalance","Item","TicketEvent","MeterReading","Ticket","Deposit","WorkshopEvent","WorkshopOrder","ServiceLocation","Machine","User"
      RESTART IDENTITY CASCADE`);
    await prisma.user.create({
      data: { role: Role.ADMIN, name: 'مدير', email: 'admin@test.com', passwordHash: await bcrypt.hash('admin123', 10) },
    });

    // حسابات جوجل وهمية: التوكن "g:<id>:<email>"
    const fakeGoogle = {
      enabled: true,
      clientIds: () => ['test-client'],
      invalidate: () => {},
      verify: async (t: string) => {
        const [k, sub, email] = t.split(':');
        if (k !== 'g') throw new (require('@nestjs/common').UnauthorizedException)('bad');
        return { sub, email, name: 'مستخدم جوجل' };
      },
    };
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GoogleVerifier).useValue(fakeGoogle).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalFilters(new PrismaExceptionFilter());
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true, transform: true,
      exceptionFactory: (e) => new BadRequestException(Object.values(e[0]?.constraints ?? { x: 'invalid' })[0]),
    }));
    await app.init();
    http = request(app.getHttpServer());
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('المدير يسجل دخول بالإيميل', async () => {
    const res = await http.post('/api/auth/login').send({ identifier: 'admin@test.com', password: 'admin123' }).expect(200);
    adminToken = res.body.token;
    expect(res.body.user.role).toBe('ADMIN');
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('التسجيل بدون ماكينات مرفوض', async () => {
    await http.post('/api/auth/register')
      .send({ name: 'عميل', phone: '01200000000', password: '123456', machines: [] })
      .expect(400);
  });

  it('رقم التليفون لازم يكون موبايل مصري 11 رقم', async () => {
    const m = [{ model: 'x', ownership: 'OWNED' }];
    for (const phone of ['0120000000', '01300000000', '012000000001', '1200000000']) {
      await http.post('/api/auth/register').send({ name: 'عميل', phone, password: '123456', machines: m }).expect(400);
    }
  });

  it('العميل يسجّل برقم التليفون مع ماكينتين', async () => {
    const res = await http.post('/api/auth/register').send({
      name: 'شركة الأمل', phone: '0120 000 0000', password: '123456', address: 'الجيزة',
      machines: [
        { model: 'HP M402', serialNumber: 'hp-001', ownership: 'OWNED', kind: 'PRINTER' },
        { model: 'Ricoh MP2014', serialNumber: 'rc-002', ownership: 'WARRANTY', kind: 'COPIER', testSheetUrl: '/uploads/x.jpg', counter: 5000 },
      ],
    }).expect(201);
    customerToken = res.body.token;
    const machines = await http.get('/api/machines').set(auth(customerToken)).expect(200);
    expect(machines.body.total).toBe(2);
    const owned = machines.body.items.find((m: any) => m.ownership === 'OWNED');
    const warranty = machines.body.items.find((m: any) => m.ownership === 'WARRANTY');
    expect(owned.status).toBe('ACTIVE');
    expect(owned.serialNumber).toBe('HP-001');
    expect(owned.kind).toBe('PRINTER');
    expect(warranty.kind).toBe('COPIER');
    expect((await http.get('/api/machines?kind=COPIER').set(auth(customerToken)).expect(200)).body.items.map((m: any) => m.id)).toEqual([warranty.id]);
    expect(warranty.status).toBe('PENDING');
    ownedMachineId = owned.id;
    warrantyMachineId = warranty.id;
  });

  it('رقم تليفون أو شاسيه مكرر مرفوض', async () => {
    await http.post('/api/auth/register')
      .send({ name: 'عميل مكرر', phone: '01200000000', password: '123456', machines: [{ model: 'a', serialNumber: 'zzz-1', ownership: 'OWNED' }] })
      .expect(409);
    await http.post('/api/auth/register')
      .send({ name: 'عميل مكرر', phone: '01299999999', password: '123456', machines: [{ model: 'a', serialNumber: 'HP-001', ownership: 'OWNED' }] })
      .expect(409);
  });

  it('رقم الشاسيه اختياري للملك ومطلوب للضمان', async () => {
    await http.post('/api/auth/register')
      .send({ name: 'عميل ضمان', phone: '01277777777', password: '123456', machines: [{ model: 'r', ownership: 'WARRANTY' }] })
      .expect(400);
    const res = await http.post('/api/auth/register')
      .send({ name: 'عميل بدون شاسيه', phone: '01288888888', password: '123456', machines: [{ model: 'Canon', ownership: 'OWNED' }, { model: 'Canon 2', serialNumber: '', ownership: 'OWNED' }] })
      .expect(201);
    const ms = await prisma.machine.findMany({ where: { customerId: res.body.user.id } });
    expect(ms).toHaveLength(2);
    expect(ms.every((m) => m.serialNumber === null)).toBe(true);
  });

  it('العميل يدخل برقم التليفون', async () => {
    const res = await http.post('/api/auth/login').send({ identifier: '01200000000', password: '123456' }).expect(200);
    expect(res.body.user.role).toBe('CUSTOMER');
  });

  it('مينفعش يطلب صيانة على ماكينة قيد المراجعة', async () => {
    await http.post('/api/tickets').set(auth(customerToken))
      .send({ type: 'MAINTENANCE', machineId: warrantyMachineId, description: 'عطل' })
      .expect(400);
  });

  it('المدير يوافق على ماكينة الضمان بتواريخ الضمان، والإيجار اتلغى', async () => {
    await http.post(`/api/machines/${warrantyMachineId}/approve`).set(auth(adminToken)).send({}).expect(400);
    await http.post(`/api/machines/${warrantyMachineId}/approve`).set(auth(adminToken)).send({ ownership: 'RENTAL' }).expect(400);
    const res = await http.post(`/api/machines/${warrantyMachineId}/approve`).set(auth(adminToken)).send({
      warrantyStart: '2026-01-01', warrantyEnd: '2026-06-30',
    }).expect(201);
    expect(res.body.status).toBe('ACTIVE');
    expect(res.body.contract).toBeUndefined();
  });

  it('المدير ينشئ حساب الفني والفني يدخل بالإيميل', async () => {
    const res = await http.post('/api/technicians').set(auth(adminToken))
      .send({ name: 'أحمد', email: 'Tech@Test.com', password: 'temp123' }).expect(201);
    techId = res.body.id;
    expect(res.body.mustChangePassword).toBe(true);
    const login = await http.post('/api/auth/login').send({ identifier: 'tech@test.com', password: 'temp123' }).expect(200);
    techToken = login.body.token;
    await http.post('/api/auth/change-password').set(auth(techToken))
      .send({ currentPassword: 'temp123', newPassword: 'newpass1' }).expect(201);
    const me = await http.get('/api/auth/me').set(auth(techToken)).expect(200);
    expect(me.body.mustChangePassword).toBe(false);
  });

  it('الصلاحيات: العميل والفني ممنوعين من شاشات الإدارة', async () => {
    await http.get('/api/technicians').set(auth(customerToken)).expect(403);
    await http.post('/api/custody/issue').set(auth(techToken)).send({ technicianId: techId, lines: [{ itemId: 1, qty: 1 }] }).expect(403);
    await http.get('/api/tickets').expect(401);
  });

  it('صرف عهدة للفني ينقص المخزن', async () => {
    const item = await http.post('/api/items').set(auth(adminToken))
      .send({ name: 'درام', price: 500, warehouseQty: 10 }).expect(201);
    itemId = item.body.id;
    await http.post('/api/custody/issue').set(auth(adminToken))
      .send({ technicianId: techId, lines: [{ itemId, qty: 20 }] }).expect(400);
    await http.post('/api/custody/issue').set(auth(adminToken))
      .send({ technicianId: techId, lines: [{ itemId, qty: 5 }] }).expect(201);
    const mine = await http.get('/api/custody/me').set(auth(techToken)).expect(200);
    expect(mine.body[0].qty).toBe(5);
    const summary = await http.get('/api/custody/summary').set(auth(adminToken)).expect(200);
    expect(summary.body[0].totalQty).toBe(5);
    expect(summary.body[0].value).toBe(2500);
    await http.get('/api/custody/summary').set(auth(techToken)).expect(403);
    expect((await prisma.item.findUnique({ where: { id: itemId } }))!.warehouseQty).toBe(5);
  });

  it('العميل يفتح بلاغ والمدير يعيّن الفني', async () => {
    const t = await http.post('/api/tickets').set(auth(customerToken))
      .send({ type: 'MAINTENANCE', machineId: ownedMachineId, description: 'الورق بيقف جوه', counter: 1000, testSheetUrl: 'test.jpg' }).expect(201);
    ticketId = t.body.id;
    expect(t.body.status).toBe('NEW');
    // بلاغ مكرر من نفس النوع على نفس الماكينة مرفوض
    await http.post('/api/tickets').set(auth(customerToken))
      .send({ type: 'MAINTENANCE', machineId: ownedMachineId, description: 'تاني' }).expect(400);
    // الفني ميشوفش البلاغ قبل التعيين
    await http.get(`/api/tickets/${ticketId}`).set(auth(techToken)).expect(403);
    const a = await http.post(`/api/tickets/${ticketId}/assign`).set(auth(adminToken)).send({ technicianId: techId }).expect(201);
    expect(a.body.status).toBe('ASSIGNED');
    const notes = await prisma.notification.findMany({ where: { userId: techId } });
    expect(notes.some((n) => n.title.includes(`#${ticketId}`))).toBe(true);
  });

  it('الفاتورة اللي بنودها أكتر من العهدة مترفوضة ومفيش أي تغيير', async () => {
    await http.post(`/api/tickets/${ticketId}/start`).set(auth(techToken)).send({}).expect(201);
    await http.post('/api/invoices/service').set(auth(techToken))
      .send({ ticketId, lines: [{ itemId, qty: 6 }] }).expect(400);
    expect((await prisma.custodyBalance.findFirst({ where: { technicianId: techId, itemId } }))!.qty).toBe(5);
    expect(await prisma.invoice.count()).toBe(0);
  });

  it('الفني ميقدرش ينهي العمل من غير فاتورة', async () => {
    await http.post(`/api/tickets/${ticketId}/complete`).set(auth(techToken)).send({}).expect(400);
  });

  it('فاتورة الفني تخصم من العهدة، والتحصيل مش قبل موافقة العميل', async () => {
    const lines = [
      { itemId, qty: 2, covered: true }, // الفني ميقدرش يخليها مجانية على ماكينة ملك
      { description: 'مصنعية', qty: 1, unitPrice: 200 },
    ];
    // ولا يكتب سعر أقل من سعر البيع
    await http.post('/api/invoices/service').set(auth(techToken))
      .send({ ticketId, lines: [{ ...lines[0], unitPrice: 1 }, lines[1]] }).expect(400);
    await http.post('/api/invoices/service').set(auth(techToken))
      .send({ ticketId, lines, discount: 50, collectNow: true }).expect(400);
    const first = await http.post('/api/invoices/service').set(auth(techToken)).send({ ticketId, lines, discount: 50 }).expect(201);
    expect(Number(first.body.subtotal)).toBe(1200);
    expect(Number(first.body.total)).toBe(1150);
    expect(first.body.status).toBe('UNPAID');
    expect((await prisma.custodyBalance.findFirst({ where: { technicianId: techId, itemId } }))!.qty).toBe(3);
    await http.post(`/api/invoices/${first.body.id}/pay`).set(auth(techToken)).send({}).expect(400);

    // الفني يلغي فاتورته قبل موافقة العميل ويعمل واحدة جديدة
    await http.post(`/api/invoices/${first.body.id}/cancel`).set(auth(techToken)).send({ reason: 'تعديل' }).expect(201);
    expect((await prisma.custodyBalance.findFirst({ where: { technicianId: techId, itemId } }))!.qty).toBe(5);
    const res = await http.post('/api/invoices/service').set(auth(techToken)).send({ ticketId, lines, discount: 50 }).expect(201);
    serviceInvoiceId = res.body.id;
    expect((await prisma.custodyBalance.findFirst({ where: { technicianId: techId, itemId } }))!.qty).toBe(3);
  });

  it('العميل يضغط "إتمام وموافقة" فيتقفل البلاغ وتتعتمد الفاتورة', async () => {
    await http.post(`/api/tickets/${ticketId}/confirm`).set(auth(customerToken)).send({}).expect(400);
    await http.post(`/api/tickets/${ticketId}/complete`).set(auth(techToken)).send({}).expect(201);
    const note = await prisma.notification.findFirst({ where: { title: { contains: 'تم تنفيذ' } }, orderBy: { id: 'desc' } });
    expect(note!.body).toContain('1,150');
    const reopened = await http.post(`/api/tickets/${ticketId}/reopen`).set(auth(customerToken))
      .send({ reason: 'لسه بيقف' }).expect(201);
    expect(reopened.body.status).toBe('IN_PROGRESS');
    await http.post(`/api/tickets/${ticketId}/complete`).set(auth(techToken)).send({}).expect(201);
    const closed = await http.post(`/api/tickets/${ticketId}/confirm`).set(auth(customerToken)).send({}).expect(201);
    expect(closed.body.status).toBe('CLOSED');
    const inv = await http.get(`/api/invoices/${serviceInvoiceId}`).set(auth(customerToken)).expect(200);
    expect(inv.body.customerApprovedAt).toBeTruthy();
    // بعد الموافقة الفني ميقدرش يلغيها، بس يقدر يحصّلها
    await http.post(`/api/invoices/${serviceInvoiceId}/cancel`).set(auth(techToken)).send({ reason: 'x y' }).expect(400);
    const paid = await http.post(`/api/invoices/${serviceInvoiceId}/pay`).set(auth(techToken)).send({}).expect(201);
    expect(paid.body.status).toBe('PAID');
    const cash = await http.get('/api/cash/me').set(auth(techToken)).expect(200);
    expect(Number(cash.body.balance)).toBe(1150);
    const detail = await http.get(`/api/tickets/${ticketId}`).set(auth(customerToken)).expect(200);
    expect(detail.body.events.length).toBeGreaterThanOrEqual(7);
  });

  it('إلغاء الفاتورة يرجّع الأصناف للعهدة ويلغي التحصيل', async () => {
    await http.post(`/api/invoices/${serviceInvoiceId}/cancel`).set(auth(adminToken)).send({ reason: 'خطأ' }).expect(201);
    expect((await prisma.custodyBalance.findFirst({ where: { technicianId: techId, itemId } }))!.qty).toBe(5);
    const cash = await http.get('/api/cash/me').set(auth(techToken)).expect(200);
    expect(Number(cash.body.balance)).toBe(0);
    await http.post(`/api/invoices/${serviceInvoiceId}/cancel`).set(auth(adminToken)).send({ reason: 'تاني' }).expect(400);
  });

  it('المدير يعدّل فاتورة غير مدفوعة: الأصناف ترجع للعهدة وتتخصم من جديد', async () => {
    const before = (await prisma.custodyBalance.findFirst({ where: { technicianId: techId, itemId } }))!.qty;
    const t = await http.post('/api/tickets').set(auth(adminToken))
      .send({ type: 'MAINTENANCE', serialNumber: 'hp-001', description: 'تعديل فاتورة', technicianId: techId, counter: 1000, testSheetUrl: 'test.jpg' }).expect(201);
    const inv = await http.post('/api/invoices/service').set(auth(adminToken))
      .send({ ticketId: t.body.id, lines: [{ itemId, qty: 1, unitPrice: 100 }] }).expect(201);
    expect((await prisma.custodyBalance.findFirst({ where: { technicianId: techId, itemId } }))!.qty).toBe(before - 1);

    // الفني مش المدير: ممنوع التعديل
    await http.patch(`/api/invoices/${inv.body.id}`).set(auth(techToken))
      .send({ lines: [{ itemId, qty: 2, unitPrice: 100 }] }).expect(403);

    // المدير يزوّد الكمية لـ 2 ويغيّر السعر
    const edited = await http.patch(`/api/invoices/${inv.body.id}`).set(auth(adminToken))
      .send({ lines: [{ itemId, qty: 2, unitPrice: 150 }], discount: 0 }).expect(200);
    expect(Number(edited.body.total)).toBe(300);
    // رجّعت 1 وخصمت 2 = صافي 2 أقل من الأصل
    expect((await prisma.custodyBalance.findFirst({ where: { technicianId: techId, itemId } }))!.qty).toBe(before - 2);

    // بعد الدفع مينفعش تعديل
    await http.post(`/api/tickets/${t.body.id}/complete`).set(auth(techToken)).send({}).expect(201);
    await http.post(`/api/tickets/${t.body.id}/confirm`).set(auth(customerToken)).send({}).expect(201);
    await http.post(`/api/invoices/${inv.body.id}/pay`).set(auth(adminToken)).send({}).expect(201);
    await http.patch(`/api/invoices/${inv.body.id}`).set(auth(adminToken))
      .send({ lines: [{ itemId, qty: 1, unitPrice: 150 }] }).expect(400);

    // نظّف: ألغي الفاتورة عشان الأصناف ترجع
    await http.post(`/api/invoices/${inv.body.id}/cancel`).set(auth(adminToken)).send({ reason: 'تنظيف الاختبار' }).expect(201);
  });

  it('تسليم النقدية مينفعش يكون أكبر من الرصيد', async () => {
    const t = await http.post('/api/tickets').set(auth(techToken))
      .send({ type: 'MAINTENANCE', serialNumber: 'hp-001', description: 'طلب حبر', counter: 1000, testSheetUrl: 'test.jpg' }).expect(201);
    expect(t.body.status).toBe('ASSIGNED');
    expect(t.body.technician.id).toBe(techId);
    const inv = await http.post('/api/invoices/service').set(auth(techToken))
      .send({ ticketId: t.body.id, lines: [{ itemId, qty: 1 }] }).expect(201);
    await http.post(`/api/tickets/${t.body.id}/complete`).set(auth(techToken)).send({}).expect(201);
    await http.post(`/api/tickets/${t.body.id}/confirm`).set(auth(customerToken)).send({}).expect(201);
    await http.post(`/api/invoices/${inv.body.id}/pay`).set(auth(techToken)).send({}).expect(201);
    await http.post('/api/cash/handover').set(auth(adminToken)).send({ technicianId: techId, amount: 600 }).expect(400);
    const ok = await http.post('/api/cash/handover').set(auth(adminToken)).send({ technicianId: techId, amount: 500 }).expect(201);
    expect(Number(ok.body.balance)).toBe(0);
  });

  it('المدير يقفل البلاغ يدوياً', async () => {
    const t = await http.post('/api/tickets').set(auth(adminToken))
      .send({ type: 'MAINTENANCE', serialNumber: 'hp-001', description: 'زيارة', technicianId: techId }).expect(201);
    const closed = await http.post(`/api/tickets/${t.body.id}/close`).set(auth(adminToken)).send({ reason: 'تم بالتليفون' }).expect(201);
    expect(closed.body.status).toBe('CLOSED');
  });

  it('مرتجع العهدة للمخزن', async () => {
    await http.post('/api/custody/return').set(auth(adminToken))
      .send({ technicianId: techId, lines: [{ itemId, qty: 4 }] }).expect(201);
    expect((await prisma.item.findUnique({ where: { id: itemId } }))!.warehouseQty).toBe(9);
    const movements = await http.get('/api/custody/movements').set(auth(techToken)).expect(200);
    expect(movements.body.items.map((m: any) => m.type)).toEqual(
      expect.arrayContaining(['ISSUE', 'CONSUME', 'REVERSE', 'RETURN']),
    );
  });

  it('المدير يبعت إشعار للفنيين أو لعميل معيّن', async () => {
    const before = await prisma.notification.count({ where: { userId: techId } });
    const r = await http.post('/api/notifications/send').set(auth(adminToken))
      .send({ audience: 'ALL_TECHNICIANS', title: 'اجتماع', body: 'اجتماع الفنيين بكرة الساعة 9' }).expect(201);
    expect(r.body.recipients).toBe(1);
    expect(await prisma.notification.count({ where: { userId: techId } })).toBe(before + 1);
    const customer = await prisma.user.findFirst({ where: { role: 'CUSTOMER' } });
    await http.post('/api/notifications/send').set(auth(adminToken))
      .send({ audience: 'SELECTED', userIds: [customer!.id], title: 'عرض', body: 'خصم 10% على الحبر' }).expect(201);
    await http.post('/api/notifications/send').set(auth(adminToken)).send({ audience: 'SELECTED', title: 'x y', body: 'x y' }).expect(400);
    await http.post('/api/notifications/send').set(auth(techToken)).send({ audience: 'EVERYONE', title: 'x y', body: 'x y' }).expect(403);
    const log = await http.get('/api/notifications/broadcasts').set(auth(adminToken)).expect(200);
    expect(log.body).toHaveLength(2);
  });

  it('الموقع المباشر بيتسجل بس لو المدير فعّل التتبع للفني', async () => {
    const off = await http.post('/api/location').set(auth(techToken)).send({ lat: 30.05, lng: 31.24 }).expect(201);
    expect(off.body.tracking).toBe(false);
    await http.patch(`/api/technicians/${techId}`).set(auth(adminToken)).send({ trackLocation: true }).expect(200);
    const me = await http.get('/api/auth/me').set(auth(techToken)).expect(200);
    expect(me.body.trackLocation).toBe(true);
    const on = await http.post('/api/location').set(auth(techToken)).send({ lat: 30.05, lng: 31.24, accuracy: 12 }).expect(201);
    expect(on.body.tracking).toBe(true);
    const list = await http.get('/api/location/technicians').set(auth(adminToken)).expect(200);
    expect(list.body[0].lastLat).toBeCloseTo(30.05);
    const trail = await http.get(`/api/location/technicians/${techId}/trail`).set(auth(adminToken)).expect(200);
    expect(trail.body).toHaveLength(1);
    await http.get('/api/location/technicians').set(auth(techToken)).expect(403);
  });

  it('إحصائيات الفنيين والبلاغات', async () => {
    const techs = await http.get('/api/dashboard/technicians?days=30').set(auth(adminToken)).expect(200);
    expect(techs.body[0].completed).toBeGreaterThanOrEqual(3);
    expect(techs.body[0].objections).toBe(1);
    expect(techs.body[0].invoicesTotal).toBeGreaterThan(0);
    const tickets = await http.get('/api/dashboard/tickets?days=7').set(auth(adminToken)).expect(200);
    expect(tickets.body.perDay).toHaveLength(7);
    expect(tickets.body.totalCreated).toBeGreaterThanOrEqual(3);
  });

  it('لوحة التحكم', async () => {
    const res = await http.get('/api/dashboard').set(auth(adminToken)).expect(200);
    expect(res.body.customers).toBe(2);
    expect(res.body.technicians).toBe(1);
    expect(res.body.cashWithTechnicians).toBe(0);
  });

  // ---------- الفلوس والبيانات ----------
  it('إلغاء فاتورة بعد ما الفني ورّد فلوسها: رصيده ميبقاش بالسالب والمرتجع من خزنة الإدارة', async () => {
    // فاتورة الحبر من الاختبار اللي فات: اتحصّلت 500 والفني سلّمهم
    const inv = await prisma.invoice.findFirst({ where: { status: 'PAID', type: 'SERVICE' }, orderBy: { id: 'desc' } });
    const res = await http.post(`/api/invoices/${inv!.id}/cancel`).set(auth(adminToken)).send({ reason: 'العميل رجّع الحبر' }).expect(201);
    expect(res.body.status).toBe('CANCELLED');
    expect(Number(res.body.refundedAmount)).toBe(500);
    const cash = await http.get('/api/cash/me').set(auth(techToken)).expect(200);
    expect(Number(cash.body.balance)).toBe(0);
  });

  it('الفاتورة لازم رقم عداد وصورة تست: البلاغ اللي ناقصهم مترفوض لحد ما يتبعتوا', async () => {
    const t = await http.post('/api/tickets').set(auth(techToken))
      .send({ type: 'MAINTENANCE', serialNumber: 'hp-001', description: 'من غير عداد ولا تست' }).expect(201);
    // من غير عداد ولا تست: مرفوضة
    const noMeter = await http.post('/api/invoices/service').set(auth(techToken))
      .send({ ticketId: t.body.id, lines: [{ itemId, qty: 1 }] }).expect(400);
    expect(noMeter.body.message).toContain('العداد');
    // عداد بس من غير تست: مرفوضة
    await http.post('/api/invoices/service').set(auth(techToken))
      .send({ ticketId: t.body.id, counter: 1000, lines: [{ itemId, qty: 1 }] }).expect(400);
    expect(await prisma.invoice.count({ where: { ticketId: t.body.id } })).toBe(0);
    // الاتنين مع الفاتورة: بتعدي وبتتسجل على البلاغ (بند مصنعية عشان ما نخصمش من العهدة)
    const ok = await http.post('/api/invoices/service').set(auth(techToken))
      .send({ ticketId: t.body.id, counter: 1000, testSheetUrl: 'sheet.jpg', lines: [{ description: 'مصنعية', qty: 1, unitPrice: 50 }] }).expect(201);
    expect(ok.body).toBeTruthy();
    const after = await prisma.ticket.findUnique({ where: { id: t.body.id }, include: { meterReadings: true } });
    expect(after!.testSheetUrl).toBe('sheet.jpg');
    expect(after!.meterReadings.some((r) => r.counter === 1000)).toBe(true);
  });

  it('إلغاء فاتورة الفني لسه شايل فلوسها: بيترد من رصيده', async () => {
    const t = await http.post('/api/tickets').set(auth(techToken)).send({ type: 'MAINTENANCE', serialNumber: 'hp-001', description: 'حبر تاني', counter: 1000, testSheetUrl: 'test.jpg' }).expect(201);
    const inv = await http.post('/api/invoices/service').set(auth(techToken)).send({ ticketId: t.body.id, lines: [{ itemId, qty: 1 }] }).expect(201);
    await http.post(`/api/tickets/${t.body.id}/complete`).set(auth(techToken)).send({}).expect(201);
    await http.post(`/api/tickets/${t.body.id}/confirm`).set(auth(customerToken)).send({}).expect(201);
    await http.post(`/api/invoices/${inv.body.id}/pay`).set(auth(techToken)).send({}).expect(201);
    const res = await http.post(`/api/invoices/${inv.body.id}/cancel`).set(auth(adminToken)).send({ reason: 'غلط' }).expect(201);
    expect(Number(res.body.refundedAmount)).toBe(0);
    expect(Number((await http.get('/api/cash/me').set(auth(techToken))).body.balance)).toBe(0);
  });

  it('أرقام الفواتير متسلسلة من غير فجوات حتى لو حفظ فشل', async () => {
    const t = await http.post('/api/tickets').set(auth(techToken)).send({ type: 'MAINTENANCE', serialNumber: 'hp-001', description: 'حبر', counter: 1000, testSheetUrl: 'test.jpg' }).expect(201);
    // محاولة فاشلة (كمية أكبر من العهدة) مبتاخدش رقم
    await http.post('/api/invoices/service').set(auth(techToken)).send({ ticketId: t.body.id, lines: [{ itemId, qty: 999 }] }).expect(400);
    await http.post('/api/invoices/service').set(auth(techToken)).send({ ticketId: t.body.id, lines: [{ itemId, qty: 1 }] }).expect(201);
    const numbers = (await prisma.invoice.findMany({ orderBy: { number: 'asc' }, select: { number: true } })).map((i) => i.number);
    expect(numbers).toEqual(numbers.map((_, i) => i + 1));
  });

  it('دفع جزئي بطريقة وتاريخ، والمدير ميدفعش قبل موافقة العميل من غير تأكيد', async () => {
    const inv = await prisma.invoice.findFirst({ where: { status: 'UNPAID', type: 'SERVICE' }, orderBy: { id: 'desc' } });
    // العميل لسه موافقش
    await http.post(`/api/invoices/${inv!.id}/pay`).set(auth(adminToken)).send({ amount: 100 }).expect(400);
    const p1 = await http.post(`/api/invoices/${inv!.id}/pay`).set(auth(adminToken))
      .send({ amount: 200, method: 'VODAFONE_CASH', paidAt: '2026-12-01', confirmUnapproved: true }).expect(201);
    expect(p1.body.status).toBe('UNPAID');
    expect(Number(p1.body.paidAmount)).toBe(200);
    expect(p1.body.payments).toHaveLength(1);
    expect(p1.body.payments[0].method).toBe('VODAFONE_CASH');
    // أكتر من الباقي مرفوض
    await http.post(`/api/invoices/${inv!.id}/pay`).set(auth(adminToken)).send({ amount: 999999, confirmUnapproved: true }).expect(400);
    const p2 = await http.post(`/api/invoices/${inv!.id}/pay`).set(auth(adminToken)).send({ confirmUnapproved: true }).expect(201);
    expect(p2.body.status).toBe('PAID');
    expect(Number(p2.body.paidAmount)).toBe(Number(p2.body.total));
    const fin = await http.get('/api/dashboard/finance?from=2026-01-01&to=2026-12-31').set(auth(adminToken)).expect(200);
    expect(fin.body.byMethod.VODAFONE_CASH).toBe(200);
  });

  it('العنوان مطلوب لعمل البلاغ: عميل جديد من غير عنوان مرفوض', async () => {
    await http.post('/api/tickets/quick').set(auth(adminToken)).send({
      type: 'MAINTENANCE', description: 'عطل من غير عنوان',
      newCustomer: { name: 'عميل بلا عنوان', phone: '01099991234' },
      newMachine: { model: 'NoAddr' },
    }).expect(400);
  });

  it('بلاغ بعميل جديد ورقم شاسيه مكرر: مفيش عميل يتيم', async () => {
    const before = await prisma.user.count();
    await http.post('/api/tickets/quick').set(auth(adminToken)).send({
      type: 'MAINTENANCE', description: 'عطل',
      newCustomer: { name: 'عميل يتيم', phone: '01099990001', address: 'ش 1' },
      newMachine: { model: 'X', serialNumber: 'hp-001' },
    }).expect(409);
    expect(await prisma.user.count()).toBe(before);
    const ok = await http.post('/api/tickets/quick').set(auth(adminToken)).send({
      type: 'MAINTENANCE', description: 'عطل',
      newCustomer: { name: 'عميل جديد', phone: '01099990001', address: 'ش 1' },
      newMachine: { model: 'X' },
    }).expect(201);
    expect(ok.body.ticketId).toBeTruthy();
    expect(ok.body.password).toMatch(/^\d{8}$/);
    const login = await http.post('/api/auth/login').send({ identifier: '01099990001', password: ok.body.password }).expect(200);
    expect(login.body.user.mustChangePassword).toBe(true);
  });

  it('الفني يفتح بلاغ بعميل جديد وبيتعيّن له تلقائياً', async () => {
    const r = await http.post('/api/tickets/quick').set(auth(techToken)).send({
      description: 'ماكينة عميل جديد مش بتطبع',
      newCustomer: { name: 'عميل الفني', phone: '01555550001', address: 'ش 2' },
      newMachine: { model: 'MP 301', kind: 'PRINTER' },
    }).expect(201);
    expect(r.body.ticketId).toBeTruthy();
    expect(r.body.password).toMatch(/^\d{8}$/);
    const t = await prisma.ticket.findUnique({ where: { id: r.body.ticketId } });
    expect(t!.technicianId).toBe(techId);
    expect(t!.status).toBe('ASSIGNED');
    // الفني مينفعش يعيّن البلاغ لفني تاني من البلاغ السريع
    const other = await prisma.user.findFirst({ where: { role: 'TECHNICIAN', id: { not: techId } } });
    const r2 = await http.post('/api/tickets/quick').set(auth(techToken)).send({
      description: 'تاني', technicianId: other?.id ?? 999999,
      newCustomer: { name: 'عميل تاني', phone: '01555550002', address: 'ش 3' },
      newMachine: { model: 'MP 302', kind: 'PRINTER' },
    }).expect(201);
    const t2 = await prisma.ticket.findUnique({ where: { id: r2.body.ticketId } });
    expect(t2!.technicianId).toBe(techId);
  });

  it('سعر التكلفة بيتسجل على بند الفاتورة والربح بيتحسب', async () => {
    await http.patch(`/api/items/${itemId}`).set(auth(adminToken)).send({ cost: 300 }).expect(200);
    await http.post('/api/custody/issue').set(auth(adminToken)).send({ technicianId: techId, lines: [{ itemId, qty: 1 }] }).expect(201);
    const t = await http.post('/api/tickets').set(auth(techToken)).send({ type: 'MAINTENANCE', serialNumber: 'hp-001', description: 'حبر', counter: 1000, testSheetUrl: 'test.jpg' }).expect(201);
    const inv = await http.post('/api/invoices/service').set(auth(techToken)).send({ ticketId: t.body.id, lines: [{ itemId, qty: 1 }] }).expect(201);
    const line = await prisma.invoiceLine.findFirst({ where: { invoiceId: inv.body.id } });
    expect(Number(line!.unitCost)).toBe(300);
    const fin = await http.get('/api/dashboard/finance?from=2026-01-01&to=2026-12-31').set(auth(adminToken)).expect(200);
    expect(fin.body.cost).toBeGreaterThanOrEqual(300);
    expect(fin.body.profit).toBe(Math.round((fin.body.revenue - fin.body.cost) * 100) / 100);
  });

  it('فاتورة من غير نت: المزامنة المتكررة متعملش فاتورة تانية ولا تخصم العهدة مرتين', async () => {
    await http.post('/api/custody/issue').set(auth(adminToken)).send({ technicianId: techId, lines: [{ itemId, qty: 1 }] }).expect(201);
    const t = await http.post('/api/tickets').set(auth(techToken)).send({ type: 'MAINTENANCE', serialNumber: 'hp-001', description: 'حبر أوفلاين', counter: 1000, testSheetUrl: 'test.jpg' }).expect(201);
    const qty = async () => (await prisma.custodyBalance.findFirst({ where: { technicianId: techId, itemId } }))?.qty ?? 0;
    const before = await qty();
    const body = { ticketId: t.body.id, lines: [{ itemId, qty: 1 }], clientRef: 'off_abc123XYZ789', offlineCreatedAt: new Date(Date.now() - 3600_000).toISOString() };
    const [a, b] = await Promise.all([
      http.post('/api/invoices/service').set(auth(techToken)).send(body),
      http.post('/api/invoices/service').set(auth(techToken)).send(body),
    ]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(b.body.id).toBe(a.body.id);
    const again = await http.post('/api/invoices/service').set(auth(techToken)).send(body).expect(201);
    expect(again.body.id).toBe(a.body.id);
    expect(await prisma.invoice.count({ where: { clientRef: body.clientRef } })).toBe(1);
    expect(await qty()).toBe(before - 1);
    expect(a.body.offlineCreatedAt).toBeTruthy();
    // إنهاء العمل بيتبعت مرتين وقت المزامنة: التانية مترجعش خطأ
    await http.post(`/api/tickets/${t.body.id}/complete`).set(auth(techToken)).send({}).expect(201);
    await http.post(`/api/tickets/${t.body.id}/complete`).set(auth(techToken)).send({}).expect(201);
    // نفس الكود من حساب تاني مرفوض، ووقت في المستقبل مرفوض
    await http.post('/api/invoices/service').set(auth(adminToken)).send(body).expect(409);
    await http.post('/api/invoices/service').set(auth(techToken))
      .send({ ...body, clientRef: 'off_future000001', offlineCreatedAt: new Date(Date.now() + 86400_000).toISOString() }).expect(400);
  });

  it('الحذف: بلاغ أو ماكينة عليهم فواتير مبيتمسحوش، ومن غير فواتير بيتمسحوا', async () => {
    // بلاغ عليه فاتورة
    const withInv = await prisma.invoice.findFirst({ where: { ticketId: { not: null } }, select: { ticketId: true, machineId: true } });
    await http.delete(`/api/tickets/${withInv!.ticketId}`).set(auth(adminToken)).expect(409);
    await http.delete(`/api/machines/${withInv!.machineId}`).set(auth(adminToken)).expect(409);
    // بلاغ من غير فواتير
    const t = await http.post('/api/tickets').set(auth(techToken)).send({ type: 'MAINTENANCE', serialNumber: 'hp-001', description: 'هيتمسح' }).expect(201);
    await http.delete(`/api/tickets/${t.body.id}`).set(auth(techToken)).expect(403);
    await http.delete(`/api/tickets/${t.body.id}`).set(auth(adminToken)).expect(200);
    expect(await prisma.ticket.count({ where: { id: t.body.id } })).toBe(0);
    expect(await prisma.ticketEvent.count({ where: { ticketId: t.body.id } })).toBe(0);
    // ماكينة جديدة ببلاغ وقراءة: بتتمسح معاهم
    const cust = await prisma.user.findFirst({ where: { role: 'CUSTOMER' } });
    const m = await http.post('/api/machines/admin').set(auth(adminToken))
      .send({ customerId: cust!.id, brand: 'HP', model: 'Del 1', serialNumber: 'DEL-001', ownership: 'OWNED' }).expect(201);
    await http.post('/api/tickets').set(auth(adminToken)).send({ customerId: cust!.id, machineId: m.body.id, type: 'MAINTENANCE', description: 'تست' });
    const del = await http.delete(`/api/machines/${m.body.id}`).set(auth(adminToken)).expect(200);
    expect(del.body.deleted).toBe(true);
    expect(await prisma.machine.count({ where: { id: m.body.id } })).toBe(0);
    expect(await prisma.ticket.count({ where: { machineId: m.body.id } })).toBe(0);
  });

  it('الإشعارات: كل واحد يمسح إشعاراته بس', async () => {
    const tech = await prisma.user.findFirstOrThrow({ where: { role: 'TECHNICIAN' } });
    const admin = await prisma.user.findFirstOrThrow({ where: { role: 'ADMIN' } });
    const mine = await prisma.notification.create({ data: { userId: tech.id, title: 'تست', body: 'x' } });
    const other = await prisma.notification.create({ data: { userId: admin.id, title: 'تست', body: 'x' } });
    await http.delete(`/api/notifications/${other.id}`).set(auth(techToken)).expect(200);
    expect(await prisma.notification.count({ where: { id: other.id } })).toBe(1);
    await http.delete(`/api/notifications/${mine.id}`).set(auth(techToken)).expect(200);
    expect(await prisma.notification.count({ where: { id: mine.id } })).toBe(0);
    await prisma.notification.create({ data: { userId: tech.id, title: 'مقروء', body: 'x', read: true } });
    await prisma.notification.create({ data: { userId: tech.id, title: 'جديد', body: 'x' } });
    await http.delete('/api/notifications?read=true').set(auth(techToken)).expect(200);
    expect(await prisma.notification.count({ where: { userId: tech.id, read: true } })).toBe(0);
    expect(await prisma.notification.count({ where: { userId: tech.id, read: false } })).toBeGreaterThan(0);
    await http.delete('/api/notifications').set(auth(techToken)).expect(200);
    expect(await prisma.notification.count({ where: { userId: tech.id } })).toBe(0);
    expect(await prisma.notification.count({ where: { id: other.id } })).toBe(1);
  });

  it('موقع الماكينة على الخريطة: العميل صاحبها والمدير والفني المتعيّن بس', async () => {
    const pos = { lat: 30.0626, lng: 31.2497, location: 'الدور التالت' };
    // العميل يحدد موقع ماكينته
    const r = await http.put(`/api/machines/${ownedMachineId}/location`).set(auth(customerToken)).send(pos).expect(200);
    expect(r.body.lat).toBeCloseTo(30.0626);
    expect(r.body.location).toBe('الدور التالت');
    // إحداثيات غلط مرفوضة
    await http.put(`/api/machines/${ownedMachineId}/location`).set(auth(customerToken)).send({ lat: 200, lng: 31 }).expect(400);
    // ماكينة عميل تاني ممنوعة
    const other = await prisma.machine.findFirst({ where: { customerId: { not: (await prisma.machine.findUniqueOrThrow({ where: { id: ownedMachineId } })).customerId } } });
    if (other) await http.put(`/api/machines/${other.id}/location`).set(auth(customerToken)).send(pos).expect(403);
    // الفني من غير بلاغ متعيّن له على الماكينة ممنوع، وبعد التعيين مسموح
    await prisma.ticket.updateMany({ where: { machineId: ownedMachineId, technicianId: techId }, data: { technicianId: null } });
    await http.put(`/api/machines/${ownedMachineId}/location`).set(auth(techToken)).send(pos).expect(403);
    const m = await prisma.machine.findUniqueOrThrow({ where: { id: ownedMachineId } });
    const t = await prisma.ticket.create({ data: { type: 'MAINTENANCE', status: 'ASSIGNED', description: 'موقع', machineId: m.id, customerId: m.customerId, technicianId: techId, createdById: techId } });
    await http.put(`/api/machines/${ownedMachineId}/location`).set(auth(techToken)).send({ lat: 30.07, lng: 31.25 }).expect(200);
    // الفني يشوف الموقع في البلاغ، والمدير يشوفه في الخريطة
    const td = await http.get(`/api/tickets/${t.id}`).set(auth(techToken)).expect(200);
    expect(td.body.machine.lat).toBeCloseTo(30.07);
    const sites = await http.get('/api/location/sites').set(auth(adminToken)).expect(200);
    expect(sites.body.items.some((x: any) => x.id === t.id)).toBe(true);
    // الفني بيشوف بلاغاته المفتوحة بس
    const techSites = (await http.get('/api/location/sites').set(auth(techToken)).expect(200)).body;
    expect(techSites.items.every((x: any) => x.technician?.id === techId)).toBe(true);
    // الفني ميقدرش يمسح الموقع، العميل يقدر
    await http.delete(`/api/machines/${ownedMachineId}/location`).set(auth(techToken)).expect(403);
    await http.delete(`/api/machines/${ownedMachineId}/location`).set(auth(customerToken)).expect(200);
    expect((await prisma.machine.findUniqueOrThrow({ where: { id: ownedMachineId } })).lat).toBeNull();
    await prisma.ticket.delete({ where: { id: t.id } });
  });

  // ---------- الصيانة الداخلية والعربون ----------
  it('أماكن الصيانة: المدير بس يضيف، والمقفول مبيظهرش للعميل', async () => {
    await http.post('/api/service-locations').set(auth(customerToken)).send({ name: 'x' }).expect(403);
    const qena = await http.post('/api/service-locations').set(auth(adminToken)).send({ name: 'معرض قنا', address: 'قنا', phone: '01000000001' }).expect(201);
    await http.post('/api/service-locations').set(auth(adminToken)).send({ name: 'معرض قنا' }).expect(409);
    const qus = await http.post('/api/service-locations').set(auth(adminToken)).send({ name: 'معرض قوص' }).expect(201);
    await http.patch(`/api/service-locations/${qus.body.id}`).set(auth(adminToken)).send({ active: false }).expect(200);
    const forCustomer = await http.get('/api/service-locations').set(auth(customerToken)).expect(200);
    expect(forCustomer.body.map((l: any) => l.name)).toEqual(['معرض قنا']);
    const all = await http.get('/api/service-locations?all=true').set(auth(adminToken)).expect(200);
    expect(all.body).toHaveLength(2);
    expect(qena.body.active).toBe(true);
  });

  it('الصيانة الداخلية: طلب العميل ← موافقة ← استلام ← فاتورة بتخصم العربون والمخزن ← تسليم', async () => {
    const [loc, closed] = await prisma.serviceLocation.findMany({ orderBy: { id: 'asc' } });
    // مكان مقفول مرفوض
    await http.post('/api/workshop').set(auth(customerToken)).send({ machineId: ownedMachineId, locationId: closed.id, description: 'x' }).expect(400);
    // الفني ميقدرش يعمل طلب
    await http.post('/api/workshop').set(auth(techToken)).send({ machineId: ownedMachineId, locationId: loc.id, description: 'x' }).expect(403);
    const req = await http.post('/api/workshop').set(auth(customerToken))
      .send({ machineId: ownedMachineId, locationId: loc.id, description: 'الورق بيتزنق', dropOffAt: '2026-12-10' }).expect(201);
    expect(req.body.status).toBe('REQUESTED');
    const id = req.body.id;
    // طلب تاني على نفس الماكينة مرفوض
    await http.post('/api/workshop').set(auth(customerToken)).send({ machineId: ownedMachineId, locationId: loc.id, description: 'تاني' }).expect(409);
    // مينفعش تتغير الحالة قبل الموافقة، ولا الفاتورة
    await http.post(`/api/workshop/${id}/status`).set(auth(adminToken)).send({ status: 'RECEIVED' }).expect(400);
    await http.post(`/api/workshop/${id}/invoice`).set(auth(adminToken)).send({ lines: [{ description: 'مصنعية', qty: 1, unitPrice: 100 }] }).expect(400);
    await http.post(`/api/workshop/${id}/accept`).set(auth(customerToken)).send({}).expect(403);
    const acc = await http.post(`/api/workshop/${id}/accept`).set(auth(adminToken)).send({}).expect(201);
    expect(acc.body.status).toBe('ACCEPTED');

    // العربون: العميل محتاج صورة إيصال لو مش كاش، وبيبقى في انتظار المراجعة
    await http.post(`/api/workshop/${id}/deposits`).set(auth(customerToken)).send({ amount: 300, method: 'VODAFONE_CASH' }).expect(400);
    const d1 = await http.post(`/api/workshop/${id}/deposits`).set(auth(customerToken))
      .send({ amount: 300, method: 'VODAFONE_CASH', receiptUrl: '/uploads/r.jpg' }).expect(201);
    expect(d1.body.status).toBe('PENDING');
    const d2 = await http.post(`/api/workshop/${id}/deposits`).set(auth(customerToken))
      .send({ amount: 50, method: 'INSTAPAY', receiptUrl: '/uploads/r2.jpg' }).expect(201);
    await http.post(`/api/workshop/deposits/${d1.body.id}/approve`).set(auth(customerToken)).send({}).expect(403);
    expect((await http.post(`/api/workshop/deposits/${d1.body.id}/approve`).set(auth(adminToken)).send({}).expect(201)).body.status).toBe('APPROVED');
    await http.post(`/api/workshop/deposits/${d1.body.id}/approve`).set(auth(adminToken)).send({}).expect(400);
    const rej = await http.post(`/api/workshop/deposits/${d2.body.id}/reject`).set(auth(adminToken)).send({ reason: 'الإيصال مش واضح' }).expect(201);
    expect(rej.body.status).toBe('REJECTED');
    const pending = await http.get('/api/workshop/deposits?status=PENDING').set(auth(adminToken)).expect(200);
    expect(pending.body.total).toBe(0);

    // العميل ميقدرش يلغي بعد الاستلام
    const rec = await http.post(`/api/workshop/${id}/status`).set(auth(adminToken)).send({ status: 'RECEIVED', accessories: 'كابل باور' }).expect(201);
    expect(rec.body.status).toBe('RECEIVED');
    expect(rec.body.accessories).toBe('كابل باور');
    await http.post(`/api/workshop/${id}/cancel`).set(auth(customerToken)).send({ reason: 'غيرت رأيي' }).expect(400);
    await http.post(`/api/workshop/${id}/status`).set(auth(adminToken)).send({ status: 'ACCEPTED' }).expect(400);

    // الفاتورة: صنف من المخزن الرئيسي + مصنعية، والعربون المؤكد بيتخصم تلقائي
    const stock = async () => (await prisma.item.findUniqueOrThrow({ where: { id: itemId } })).warehouseQty;
    const before = await stock();
    await http.post(`/api/workshop/${id}/invoice`).set(auth(adminToken)).send({ lines: [{ itemId, qty: before + 1 }] }).expect(400);
    expect(await stock()).toBe(before);
    const inv = await http.post(`/api/workshop/${id}/invoice`).set(auth(adminToken))
      .send({ lines: [{ itemId, qty: 1 }, { description: 'مصنعية', qty: 1, unitPrice: 200 }] }).expect(201);
    expect(Number(inv.body.total)).toBe(700);
    expect(Number(inv.body.paidAmount)).toBe(300);
    expect(inv.body.status).toBe('UNPAID');
    expect(inv.body.workshopOrderId).toBe(id);
    expect(await stock()).toBe(before - 1);

    // عربون من المدير بيتأكد على طول ويتخصم من الفاتورة المفتوحة
    const d3 = await http.post(`/api/workshop/${id}/deposits`).set(auth(adminToken)).send({ amount: 100, method: 'CASH' }).expect(201);
    expect(d3.body.status).toBe('APPROVED');
    const inv2 = await http.get(`/api/invoices/${inv.body.id}`).set(auth(adminToken)).expect(200);
    expect(Number(inv2.body.paidAmount)).toBe(400);

    // الفني: ميشوفش الطلب لحد ما يتعيّن عليه، وبعدها يحرّكه لـ جاري الإصلاح/جاهزة بس
    await http.get(`/api/workshop/${id}`).set(auth(techToken)).expect(403);
    await http.post(`/api/workshop/${id}/status`).set(auth(techToken)).send({ status: 'IN_REPAIR' }).expect(403);
    await http.patch(`/api/workshop/${id}`).set(auth(adminToken)).send({ technicianId: techId }).expect(200);
    const techList = await http.get('/api/workshop').set(auth(techToken)).expect(200);
    expect(techList.body.items.map((o: any) => o.id)).toContain(id);
    await http.post(`/api/workshop/${id}/status`).set(auth(techToken)).send({ status: 'DELIVERED' }).expect(403);
    expect((await http.post(`/api/workshop/${id}/status`).set(auth(techToken)).send({ status: 'IN_REPAIR', note: 'بدأت' }).expect(201)).body.status).toBe('IN_REPAIR');
    await http.post(`/api/workshop/${id}/notes`).set(auth(techToken)).send({ note: 'محتاجة درام' }).expect(201);
    // التسليم ممنوع والفاتورة مش مدفوعة، إلا بتأكيد
    expect((await http.post(`/api/workshop/${id}/status`).set(auth(techToken)).send({ status: 'READY' }).expect(201)).body.status).toBe('READY');
    await http.post(`/api/workshop/${id}/status`).set(auth(adminToken)).send({ status: 'DELIVERED' }).expect(409);
    // إلغاء الفاتورة بيرجّع الصنف للمخزن والعربون يرجع رصيد على الطلب
    const cancelled = await http.post(`/api/invoices/${inv.body.id}/cancel`).set(auth(adminToken)).send({ reason: 'تعديل' }).expect(201);
    expect(Number(cancelled.body.refundedAmount)).toBe(0);
    expect(await stock()).toBe(before);
    expect((await prisma.deposit.findMany({ where: { orderId: id, status: 'APPROVED' } })).every((d) => Number(d.appliedAmount) === 0)).toBe(true);
    // فاتورة جديدة بتاخد العربون تاني وتدفع الباقي على طول
    const inv3 = await http.post(`/api/workshop/${id}/invoice`).set(auth(adminToken))
      .send({ lines: [{ description: 'مصنعية', qty: 1, unitPrice: 600 }], collectNow: true, method: 'CASH' }).expect(201);
    expect(inv3.body.status).toBe('PAID');
    expect(Number(inv3.body.paidAmount)).toBe(600);
    const done = await http.post(`/api/workshop/${id}/status`).set(auth(adminToken)).send({ status: 'DELIVERED' }).expect(201);
    expect(done.body.status).toBe('DELIVERED');
    expect(done.body.events.length).toBeGreaterThanOrEqual(5);
    // الطلب المقفول مبيقبلش عربون
    await http.post(`/api/workshop/${id}/deposits`).set(auth(adminToken)).send({ amount: 10, method: 'CASH' }).expect(400);
    // العميل يشوف طلبه، وعميل تاني لأ
    await http.get(`/api/workshop/${id}`).set(auth(customerToken)).expect(200);
    const mine = await http.get('/api/workshop').set(auth(customerToken)).expect(200);
    expect(mine.body.items.some((o: any) => o.id === id)).toBe(true);
  });

  it('الصيانة الداخلية من لوحة التحكم مباشرة، والإلغاء، ورد العربون، والمكان عليه طلبات ميتمسحش', async () => {
    const loc = await prisma.serviceLocation.findFirstOrThrow({ where: { active: true } });
    const m = await prisma.machine.findUniqueOrThrow({ where: { id: ownedMachineId } });
    await http.post('/api/workshop/admin').set(auth(customerToken)).send({}).expect(403);
    const o = await http.post('/api/workshop/admin').set(auth(adminToken))
      .send({ customerId: m.customerId, machineId: m.id, locationId: loc.id, description: 'مستلمة في المعرض', technicianId: techId }).expect(201);
    expect(o.body.status).toBe('RECEIVED');
    // الفني المتعيّن يشوفه
    await http.get(`/api/workshop/${o.body.id}`).set(auth(techToken)).expect(200);
    const d = await http.post(`/api/workshop/${o.body.id}/deposits`).set(auth(adminToken)).send({ amount: 250, method: 'CASH' }).expect(201);
    const ref = await http.post(`/api/workshop/deposits/${d.body.id}/refund`).set(auth(adminToken)).send({ reason: 'العميل لغى' }).expect(201);
    expect(ref.body.status).toBe('REFUNDED');
    const c = await http.post(`/api/workshop/${o.body.id}/cancel`).set(auth(adminToken)).send({ reason: 'العميل لغى' }).expect(201);
    expect(c.body.status).toBe('CANCELLED');
    await http.delete(`/api/service-locations/${loc.id}`).set(auth(adminToken)).expect(409);
    // الماكينة اللي عليها طلبات صيانة داخلية متتمسحش
    await http.delete(`/api/machines/${m.id}`).set(auth(adminToken)).expect(409);
    const stats = await http.get('/api/dashboard').set(auth(adminToken)).expect(200);
    expect(stats.body.workshop).toBeDefined();
    expect(stats.body.pendingDeposits.count).toBe(0);
  });

  it('طلبات الحبر اتلغت', async () => {
    const r = await http.post('/api/tickets').set(auth(customerToken)).send({ type: 'INK', machineId: warrantyMachineId, description: 'حبر' }).expect(400);
    expect(r.body.message).toContain('الحبر');
  });

  // ---------- الأمان ----------
  it('لوحة الإدارة: الجلسة في كوكي httpOnly، والتعديل بالكوكي محتاج هيدر الحماية', async () => {
    const res = await http.post('/api/auth/login').set('X-Client', 'admin-web')
      .send({ identifier: 'admin@test.com', password: 'admin123' }).expect(200);
    expect(res.body.token).toBeUndefined();
    const cookie = res.headers['set-cookie'][0] as string;
    expect(cookie).toContain('wecan_session=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    const c = cookie.split(';')[0];
    const H = { Cookie: c, 'X-Requested-With': 'wecan-admin' };
    const me = await http.get('/api/auth/me').set(H).expect(200);
    expect(me.body.role).toBe('ADMIN');
    // الكوكي من غير هيدر اللوحة (موقع تاني، أو تطبيق العميل على نفس الدومين) بيتجاهل
    await http.get('/api/auth/me').set('Cookie', c).expect(401);
    await http.post('/api/notifications/read-all').set('Cookie', c).send({}).expect(401);
    // تسجيل عميل جديد من تطبيق العميل والمتصفح فيه جلسة مدير مفتوحة: لازم يشتغل
    const reg = await http.post('/api/auth/register').set('Cookie', c)
      .send({ name: 'عميل من المتصفح', phone: '01255555555', password: '123456', machines: [{ model: 'x', ownership: 'OWNED', kind: 'PRINTER' }] }).expect(201);
    expect(reg.body.user.role).toBe('CUSTOMER');
    // ولو معاه Bearer، الـ Bearer هو اللي بيتحسب مش الكوكي
    expect((await http.get('/api/auth/me').set('Cookie', c).set('Authorization', `Bearer ${reg.body.token}`).expect(200)).body.role).toBe('CUSTOMER');
  });

  it('قايمة الموديلات: جاية من دفترة، البحث بأكتر من كلمة، الماكينة بتتربط بالموديل وصورته', async () => {
    // عامة عشان شاشة التسجيل (من غير تسجيل دخول)
    const all = (await http.get('/api/machine-models').expect(200)).body;
    expect(all.length).toBeGreaterThan(50);
    const found = (await http.get('/api/machine-models').query({ search: 'kyocera 4002' }).expect(200)).body;
    expect(found.map((m: any) => m.model)).toContain('TASKalfa 4002');
    const tk = found.find((m: any) => m.model === 'TASKalfa 4002');
    expect(tk.kind).toBe('COPIER');
    expect(tk.imageUrl).toMatch(/^\/catalog\/.+\.jpg$/);
    const printers = (await http.get('/api/machine-models?kind=PRINTER').expect(200)).body;
    expect(printers.every((m: any) => m.kind === 'PRINTER')).toBe(true);

    // العميل والفني ميقدروش يعدلوا القايمة
    await http.post('/api/machine-models').set(auth(customerToken)).send({ brand: 'X', model: 'Y', kind: 'PRINTER' }).expect(403);
    const created = (await http.post('/api/machine-models').set(auth(adminToken))
      .send({ brand: 'Sharp', model: 'MX-M354N', kind: 'COPIER', imageUrl: '/uploads/sharp.jpg' }).expect(201)).body;
    await http.post('/api/machine-models').set(auth(adminToken)).send({ brand: 'sharp', model: 'mx-m354n', kind: 'COPIER' }).expect(409);

    // العميل يختار من القايمة
    const m = (await http.post('/api/machines').set(auth(customerToken))
      .send({ brand: 'Sharp', model: 'MX-M354N', kind: 'COPIER', catalogId: created.id, ownership: 'OWNED' }).expect(201)).body;
    expect(m.catalogId).toBe(created.id);
    const detail = (await http.get(`/api/machines/${m.id}`).set(auth(customerToken)).expect(200)).body;
    expect(detail.catalog.imageUrl).toBe('/uploads/sharp.jpg');
    // موديل مش موجود
    await http.post('/api/machines').set(auth(customerToken))
      .send({ model: 'Z', kind: 'COPIER', catalogId: 999999, ownership: 'OWNED' }).expect(400);
    // أو يكتب الاسم يدوي من غير القايمة
    await http.post('/api/machines').set(auth(customerToken)).send({ brand: 'Toshiba', model: 'e-STUDIO 2508A', kind: 'COPIER', ownership: 'OWNED' }).expect(201);

    // موديل عليه ماكينات بيتوقف بس، والمتوقف مبيظهرش في القايمة
    expect((await http.delete(`/api/machine-models/${created.id}`).set(auth(adminToken)).expect(200)).body.deactivated).toBe(true);
    expect((await http.get('/api/machine-models?search=MX-M354N').expect(200)).body).toHaveLength(0);
    expect((await http.get('/api/machine-models?search=MX-M354N&includeInactive=true').expect(200)).body).toHaveLength(1);
    const unused = (await http.post('/api/machine-models').set(auth(adminToken)).send({ brand: 'Brother', model: 'HL-L2350DW', kind: 'PRINTER' }).expect(201)).body;
    expect((await http.delete(`/api/machine-models/${unused.id}`).set(auth(adminToken)).expect(200)).body.deleted).toBe(true);
  });

  it('حذف حساب فني: الشغل المفتوح بيمنع، ومن غير تاريخ بيتمسح، وبتاريخ بيتقفل ويتخفى', async () => {
    const mk = async (email: string, phone?: string) => (await http.post('/api/technicians').set(auth(adminToken))
      .send({ name: 'فني للحذف', email, phone, password: 'temp123' }).expect(201)).body.id as number;
    // فني جديد ملوش أي شغل: بيتمسح خالص
    const fresh = await mk('fresh@test.com');
    expect((await http.delete(`/api/technicians/${fresh}`).set(auth(adminToken)).expect(200)).body.keptHistory).toBe(false);
    expect(await prisma.user.findUnique({ where: { id: fresh } })).toBeNull();

    // فني عليه بلاغ مفتوح: ممنوع
    const busy = await mk('busy@test.com', '01233334444');
    const login = (await http.post('/api/auth/login').send({ identifier: 'busy@test.com', password: 'temp123' }).expect(200)).body.token;
    const t = (await http.post('/api/tickets').set(auth(adminToken))
      .send({ type: 'MAINTENANCE', serialNumber: 'hp-001', description: 'زيارة', technicianId: busy }).expect(201)).body;
    const blocked = await http.delete(`/api/technicians/${busy}`).set(auth(adminToken)).expect(400);
    expect(blocked.body.message).toContain('بلاغ مفتوح');
    await http.delete(`/api/technicians/${busy}`).set(auth(customerToken)).expect(403);

    // بعد ما البلاغ اتقفل: الحساب بيتقفل ويتخفى والبلاغ القديم يفضل باسمه
    await http.post(`/api/tickets/${t.id}/close`).set(auth(adminToken)).send({ reason: 'تم' }).expect(201);
    expect((await http.delete(`/api/technicians/${busy}`).set(auth(adminToken)).expect(200)).body.keptHistory).toBe(true);
    expect((await http.get('/api/technicians').set(auth(adminToken)).expect(200)).body.map((x: any) => x.id)).not.toContain(busy);
    await http.get('/api/auth/me').set(auth(login)).expect(401);
    await http.post('/api/auth/login').send({ identifier: 'busy@test.com', password: 'temp123' }).expect(401);
    expect((await http.get(`/api/tickets/${t.id}`).set(auth(adminToken)).expect(200)).body.technician.name).toBe('فني للحذف');
    await http.post('/api/tickets').set(auth(adminToken))
      .send({ type: 'MAINTENANCE', serialNumber: 'hp-001', description: 'x', technicianId: busy }).expect(400);
    await http.delete(`/api/technicians/${busy}`).set(auth(adminToken)).expect(404);
    // التليفون والإيميل اتفكوا وينفع يتسجلوا تاني
    await mk('busy@test.com', '01233334444');
  });

  it('مسح رسالة اتبعتت: بتتشال من السجل ومن إشعارات اللي وصلتهم', async () => {
    const sent = (await http.post('/api/notifications/send').set(auth(adminToken))
      .send({ audience: 'ALL_CUSTOMERS', title: 'عرض', body: 'خصم على الحبر' }).expect(201)).body;
    const has = async () => (await http.get('/api/notifications').set(auth(customerToken)).expect(200)).body.items.some((n: any) => n.title === 'عرض');
    expect(await has()).toBe(true);
    expect((await http.get('/api/notifications/broadcasts').set(auth(adminToken)).expect(200)).body.map((b: any) => b.id)).toContain(sent.id);
    await http.delete(`/api/notifications/broadcasts/${sent.id}`).set(auth(customerToken)).expect(403);
    const del = (await http.delete(`/api/notifications/broadcasts/${sent.id}`).set(auth(adminToken)).expect(200)).body;
    expect(del.removedFromInboxes).toBeGreaterThan(0);
    expect(await has()).toBe(false);
    expect((await http.get('/api/notifications/broadcasts').set(auth(adminToken)).expect(200)).body.map((b: any) => b.id)).not.toContain(sent.id);
    await http.delete(`/api/notifications/broadcasts/${sent.id}`).set(auth(adminToken)).expect(404);
  });

  it('تجديد الجلسة: توكن جديد شغال', async () => {
    const t = (await http.post('/api/auth/refresh').set(auth(customerToken)).expect(200)).body.token;
    expect(t).toBeTruthy();
    await http.get('/api/auth/me').set(auth(t)).expect(200);
    await http.post('/api/auth/refresh').expect(401);
  });

  it('الدخول بجوجل: تسجيل برقم التليفون، ربط حساب قديم، وتغيير كلمة السر من الإدارة يخرّج الأجهزة', async () => {
    expect((await http.get('/api/auth/google/config').expect(200)).body).toEqual({ enabled: true, clientId: 'test-client' });
    await http.put('/api/auth/google/config').set(auth(customerToken)).send({ clientId: '' }).expect(403);
    await http.put('/api/auth/google/config').set(auth(adminToken)).send({ clientId: 'not-a-client-id' }).expect(400);
    await http.put('/api/auth/google/config').set(auth(adminToken)).send({ clientId: '123-abc.apps.googleusercontent.com' }).expect(200);
    expect((await prisma.appSetting.findUnique({ where: { key: 'googleClientId' } }))?.value).toBe('123-abc.apps.googleusercontent.com');
    const m = [{ model: 'Canon', ownership: 'OWNED', kind: 'PRINTER' }];
    // حساب جوجل جديد: لازم يكمّل التسجيل
    const first = (await http.post('/api/auth/google').send({ idToken: 'g:111:new@gmail.com' }).expect(200)).body;
    expect(first.needsRegistration).toBe(true);
    expect(first.email).toBe('new@gmail.com');
    await http.post('/api/auth/google').send({ idToken: 'bad-token-xx' }).expect(401);
    // رقم التليفون مطلوب برضه
    await http.post('/api/auth/register').send({ name: 'عميل جوجل', googleIdToken: 'g:111:new@gmail.com', machines: m }).expect(400);
    // رقم متسجل قبل كده: مينفعش جوجل ياخده
    await http.post('/api/auth/register').send({ name: 'عميل قديم', phone: '01200000000', googleIdToken: 'g:111:new@gmail.com', machines: m }).expect(409);
    const reg = (await http.post('/api/auth/register')
      .send({ name: 'عميل جوجل', phone: '01288889999', googleIdToken: 'g:111:new@gmail.com', machines: m }).expect(201)).body;
    expect(reg.user.googleEmail).toBe('new@gmail.com');
    expect(reg.user.hasPassword).toBe(false);
    // تسجيل تاني بنفس حساب جوجل
    await http.post('/api/auth/register').send({ name: 'عميل تاني', phone: '01288880000', googleIdToken: 'g:111:new@gmail.com', machines: m }).expect(409);
    // ميقدرش يدخل بكلمة سر فاضية
    await http.post('/api/auth/login').send({ identifier: '01288889999', password: 'x' }).expect(401);
    const login = (await http.post('/api/auth/google').send({ idToken: 'g:111:new@gmail.com' }).expect(200)).body;
    expect(login.user.phone).toBe('01288889999');
    // مينفعش يفك جوجل من غير كلمة سر
    await http.delete('/api/auth/google/link').set(auth(login.token)).expect(400);
    await http.post('/api/auth/change-password').set(auth(login.token)).send({ newPassword: 'secret12' }).expect(201);
    expect((await http.get('/api/auth/me').set(auth(login.token)).expect(200)).body.hasPassword).toBe(true);
    await http.post('/api/auth/login').send({ identifier: '01288889999', password: 'secret12' }).expect(200);

    // عميل قديم يربط جوجل
    await http.post('/api/auth/google/link').set(auth(customerToken)).send({ idToken: 'g:111:new@gmail.com' }).expect(409);
    await http.post('/api/auth/google/link').set(auth(customerToken)).send({ idToken: 'g:222:old@gmail.com' }).expect(200);
    const old = (await http.post('/api/auth/google').send({ idToken: 'g:222:old@gmail.com' }).expect(200)).body;
    expect(old.user.phone).toBe('01200000000');
    await http.delete('/api/auth/google/link').set(auth(customerToken)).expect(200);
    expect((await http.post('/api/auth/google').send({ idToken: 'g:222:old@gmail.com' }).expect(200)).body.needsRegistration).toBe(true);

    // الإدارة غيّرت كلمة السر: الجلسة القديمة تبطل
    await http.post(`/api/customers/${reg.user.id}/reset-password`).set(auth(adminToken)).send({ password: 'newpass1' }).expect(201);
    await http.get('/api/auth/me').set(auth(login.token)).expect(401);
    await http.post('/api/auth/login').send({ identifier: '01288889999', password: 'newpass1' }).expect(200);
  });

  it('الحذف النهائي: بكلمة سر المدير، والعهدة والنقدية بترجع مكانها', async () => {
    const reg = (await http.post('/api/auth/register').send({
      name: 'عميل للمسح', phone: '01255556666', password: '123456', address: 'ش المسح',
      machines: [{ model: 'Kyocera', serialNumber: 'purge-1', ownership: 'OWNED', kind: 'COPIER' }],
    }).expect(201)).body;
    const custId = reg.user.id;
    await http.post('/api/custody/issue').set(auth(adminToken)).send({ technicianId: techId, lines: [{ itemId, qty: 2 }] }).expect(201);
    const qty = async () => (await prisma.custodyBalance.findFirst({ where: { technicianId: techId, itemId } }))!.qty;
    const cash = async () => Number((await http.get('/api/cash/me').set(auth(techToken))).body.balance);
    const qty0 = await qty();
    const cash0 = await cash();

    const mkTicket = async (desc: string) => {
      const t = (await http.post('/api/tickets').set(auth(adminToken))
        .send({ type: 'MAINTENANCE', serialNumber: 'purge-1', description: desc, technicianId: techId, counter: 1000, testSheetUrl: 'test.jpg' }).expect(201)).body;
      await http.post(`/api/tickets/${t.id}/start`).set(auth(techToken)).send({}).expect(201);
      const inv = (await http.post('/api/invoices/service').set(auth(techToken))
        .send({ ticketId: t.id, lines: [{ itemId, qty: 1 }, { description: 'مصنعية', qty: 1, unitPrice: 100 }] }).expect(201)).body;
      return { t, inv };
    };
    // بلاغ عليه فاتورة متدفعة
    const a = await mkTicket('عطل 1');
    await http.post(`/api/tickets/${a.t.id}/complete`).set(auth(techToken)).send({}).expect(201);
    await http.post(`/api/tickets/${a.t.id}/confirm`).set(auth(reg.token)).send({}).expect(201);
    await http.post(`/api/invoices/${a.inv.id}/pay`).set(auth(techToken)).send({}).expect(201);
    expect(await qty()).toBe(qty0 - 1);
    expect(await cash()).toBeGreaterThan(cash0);

    // مسح فاتورة لوحدها
    const pv = (await http.get(`/api/purge/invoices/${a.inv.id}`).set(auth(adminToken)).expect(200)).body;
    expect(pv.payments).toBe(1);
    await http.get(`/api/purge/invoices/${a.inv.id}`).set(auth(techToken)).expect(403);
    await http.post(`/api/purge/invoices/${a.inv.id}`).set(auth(adminToken)).send({ password: 'wrong' }).expect(400);
    await http.post(`/api/purge/invoices/${a.inv.id}`).set(auth(techToken)).send({ password: 'x' }).expect(403);
    await http.post(`/api/purge/invoices/${a.inv.id}`).set(auth(adminToken)).send({ password: 'admin123' }).expect(200);
    expect(await prisma.invoice.findUnique({ where: { id: a.inv.id } })).toBeNull();
    expect(await qty()).toBe(qty0);
    expect(await cash()).toBe(cash0);

    // مسح بلاغ عليه فاتورة
    const b = await mkTicket('عطل 2');
    expect((await http.get(`/api/purge/tickets/${b.t.id}`).set(auth(adminToken)).expect(200)).body.invoices).toBe(1);
    await http.post(`/api/purge/tickets/${b.t.id}`).set(auth(adminToken)).send({ password: 'admin123' }).expect(200);
    expect(await prisma.ticket.findUnique({ where: { id: b.t.id } })).toBeNull();
    expect(await prisma.invoice.findUnique({ where: { id: b.inv.id } })).toBeNull();
    expect(await qty()).toBe(qty0);

    // مسح العميل بكل حاجته
    const c = await mkTicket('عطل 3');
    await http.post(`/api/tickets/${c.t.id}/complete`).set(auth(techToken)).send({}).expect(201);
    await http.post(`/api/tickets/${c.t.id}/confirm`).set(auth(reg.token)).send({}).expect(201);
    await http.post(`/api/invoices/${c.inv.id}/pay`).set(auth(techToken)).send({}).expect(201);
    const prev = (await http.get(`/api/purge/customers/${custId}`).set(auth(adminToken)).expect(200)).body;
    expect(prev).toMatchObject({ machines: 1, tickets: 2, invoices: 1, paidInvoices: 1 });
    await http.post(`/api/purge/customers/${custId}`).set(auth(adminToken)).send({ password: 'nope' }).expect(400);
    const res = (await http.post(`/api/purge/customers/${custId}`).set(auth(adminToken)).send({ password: 'admin123' }).expect(200)).body;
    expect(res.deleted).toBe(true);
    expect(await prisma.machine.count({ where: { serialNumber: 'purge-1' } })).toBe(0);
    expect(await prisma.ticket.count({ where: { customerId: custId } })).toBe(0);
    expect(await prisma.invoice.count({ where: { customerId: custId } })).toBe(0);
    if (!res.keptHistory) expect(await prisma.user.findUnique({ where: { id: custId } })).toBeNull();
    await http.get('/api/auth/me').set(auth(reg.token)).expect(401);
    expect(await qty()).toBe(qty0);
    expect(await cash()).toBe(cash0);
    // الرقم ينفع يتسجل تاني
    await http.post('/api/auth/register').send({
      name: 'عميل جديد', phone: '01255556666', password: '123456',
      machines: [{ model: 'Kyocera', serialNumber: 'purge-1', ownership: 'OWNED' }],
    }).expect(201);
  });

  it('العهدة النقدية والمصروفات: الوصف إجباري، والمصروف مش أكتر من اللي مع الفني', async () => {
    const bal = async () => Number((await http.get('/api/cash/me').set(auth(techToken))).body.balance);
    const b0 = await bal();
    await http.post('/api/cash/advance').set(auth(techToken)).send({ technicianId: techId, amount: 500, note: 'سفر' }).expect(403);
    await http.post('/api/cash/advance').set(auth(adminToken)).send({ technicianId: techId, amount: 500 }).expect(400);
    const adv = (await http.post('/api/cash/advance').set(auth(adminToken))
      .send({ technicianId: techId, amount: 500, note: 'عهدة لبلاغ في السويس' }).expect(201)).body;
    expect(await bal()).toBe(b0 + 500);
    expect((await prisma.notification.findFirst({ where: { userId: techId }, orderBy: { id: 'desc' } }))!.title).toContain('عهدة');

    // الفني يسجّل مصروف
    await http.post('/api/cash/expense').set(auth(techToken)).send({ amount: 100 }).expect(400);
    await http.post('/api/cash/expense').set(auth(techToken)).send({ amount: b0 + 501, note: 'كتير قوي' }).expect(400);
    await http.post('/api/cash/expense').set(auth(customerToken)).send({ amount: 10, note: 'مش فني' }).expect(403);
    const exp = (await http.post('/api/cash/expense').set(auth(techToken))
      .send({ amount: 120.5, note: 'مواصلات رايح جاي', receiptUrl: '/uploads/r.jpg' }).expect(201)).body;
    expect(Number(exp.balance)).toBe(b0 + 500 - 120.5);
    const st = (await http.get('/api/cash/me').set(auth(techToken)).expect(200)).body;
    expect(st.items[0]).toMatchObject({ type: 'EXPENSE', note: 'مواصلات رايح جاي', receiptUrl: '/uploads/r.jpg' });
    // المدير يسجّل مصروف نيابة عن الفني
    await http.post('/api/cash/expense').set(auth(adminToken)).send({ amount: 10, note: 'أكل' }).expect(400);
    await http.post('/api/cash/expense').set(auth(adminToken)).send({ technicianId: techId, amount: 9.5, note: 'أكل' }).expect(201);
    expect(await bal()).toBe(b0 + 500 - 130);
    // لوحة التحكم ورصيد الفني متفقين
    const tech = (await http.get(`/api/technicians/${techId}`).set(auth(adminToken)).expect(200)).body;
    expect(Number(tech.cashBalance)).toBe(b0 + 370);
    const list = (await http.get('/api/cash/movements').query({ type: 'EXPENSE', technicianId: techId, pageSize: 5 }).set(auth(adminToken)).expect(200)).body;
    expect(list.items.map((m: any) => m.note)).toEqual(['أكل', 'مواصلات رايح جاي']);
    expect(Number(list.totals.EXPENSE)).toBe(130);

    // مسح الحركات الغلط: المدير بس، والعهدة مينفعش تتمسح لو اتصرف منها
    await http.delete(`/api/cash/movements/${exp.movement.id}`).set(auth(techToken)).expect(403);
    await http.delete(`/api/cash/movements/${exp.movement.id}`).set(auth(adminToken)).expect(200);
    expect(await bal()).toBe(b0 + 500 - 9.5);
    if (b0 < 9.5) await http.delete(`/api/cash/movements/${adv.movement.id}`).set(auth(adminToken)).expect(400);
    const collect = await prisma.cashMovement.findFirst({ where: { type: 'COLLECT' } });
    if (collect) await http.delete(`/api/cash/movements/${collect.id}`).set(auth(adminToken)).expect(403);
    // التسليم للإدارة بيشمل العهدة
    const now = await bal();
    await http.post('/api/cash/handover').set(auth(adminToken)).send({ technicianId: techId, amount: now }).expect(201);
    expect(await bal()).toBe(0);
  });

  it('مدير الفنيين: فريق ونقطة استلام، يوزّع البلاغات ويستلم النقدية ويصرف العهد وقطع الغيار', async () => {
    const loc1 = (await http.post('/api/service-locations').set(auth(adminToken)).send({ name: 'نقطة الأقصر' }).expect(201)).body;
    const loc2 = (await http.post('/api/service-locations').set(auth(adminToken)).send({ name: 'نقطة أسوان' }).expect(201)).body;
    const sup = (await http.post('/api/technicians').set(auth(adminToken))
      .send({ name: 'مدير الأقصر', email: 'sup1@test.com', password: 'temp123', role: 'SUPERVISOR', locationId: loc1.id }).expect(201)).body;
    const sup2 = (await http.post('/api/technicians').set(auth(adminToken))
      .send({ name: 'مدير أسوان', email: 'sup2@test.com', password: 'temp123', role: 'SUPERVISOR', locationId: loc2.id }).expect(201)).body;
    await http.post('/api/technicians').set(auth(adminToken)).send({ name: 'غلط', email: 'bad@test.com', password: 'temp123', supervisorIds: [techId] }).expect(400);
    const t2 = (await http.post('/api/technicians').set(auth(adminToken))
      .send({ name: 'فني الأقصر', email: 'tech2@test.com', password: 'temp123', supervisorIds: [sup.id] }).expect(201)).body;
    const login = async (email: string) => (await http.post('/api/auth/login').send({ identifier: email, password: 'temp123' }).expect(200)).body.token as string;
    const supTok = await login('sup1@test.com');
    const sup2Tok = await login('sup2@test.com');
    const t2Tok = await login('tech2@test.com');
    // الإدارة بتشوف المديرين في صفحة الفنيين لما تطلبهم، والافتراضي الفنيين بس (لقوايم التعيين)
    const def = (await http.get('/api/technicians').set(auth(adminToken)).expect(200)).body;
    expect(def.some((u: any) => u.id === sup.id)).toBe(false);
    const all = (await http.get('/api/technicians').query({ role: 'all' }).set(auth(adminToken)).expect(200)).body;
    expect(all.find((u: any) => u.id === sup.id)).toMatchObject({ role: 'SUPERVISOR', location: { id: loc1.id }, teamCount: 1 });
    expect(all.find((u: any) => u.id === t2.id)).toMatchObject({ supervisors: [{ id: sup.id }] });
    // مدير الفنيين ممنوع من شاشات الإدارة
    await http.get('/api/technicians').set(auth(supTok)).expect(403);
    await http.get('/api/cash/technicians').set(auth(supTok)).expect(403);

    // ---- البلاغات ----
    const quick = (await http.post('/api/tickets/quick').set(auth(supTok)).send({
      newCustomer: { name: 'عميل الأقصر', phone: '01233333301', address: 'الأقصر' }, newMachine: { model: 'MP 2014', kind: 'PRINTER' }, description: 'الورق بيتزنق',
    }).expect(201)).body;
    const tid = quick.ticketId;
    // المدير التاني ميشوفش البلاغ اللي فتحه
    await http.get(`/api/tickets/${tid}`).set(auth(sup2Tok)).expect(403);
    const l2 = (await http.get('/api/tickets').query({ pageSize: 100 }).set(auth(sup2Tok)).expect(200)).body;
    expect(l2.items.some((t: any) => t.id === tid)).toBe(false);
    const l1 = (await http.get('/api/tickets').query({ pageSize: 100 }).set(auth(supTok)).expect(200)).body;
    expect(l1.items.some((t: any) => t.id === tid)).toBe(true);
    await http.post(`/api/tickets/${tid}/assign`).set(auth(sup2Tok)).send({ technicianId: t2.id }).expect(403);
    // يعيّن من فريقه بس
    await http.post(`/api/tickets/${tid}/assign`).set(auth(supTok)).send({ technicianId: techId }).expect(403);
    await http.post(`/api/tickets/${tid}/assign`).set(auth(supTok)).send({ technicianId: t2.id }).expect(201);
    expect((await http.get(`/api/tickets/${tid}`).set(auth(t2Tok)).expect(200)).body.status).toBe('ASSIGNED');
    // بلاغ مع فني في فريق تاني مينفعش يتسحب
    const other = await prisma.ticket.findFirst({ where: { technicianId: techId, createdBy: { role: 'ADMIN' }, status: { in: ['NEW', 'ASSIGNED', 'IN_PROGRESS'] } } });
    if (other) await http.post(`/api/tickets/${other.id}/assign`).set(auth(supTok)).send({ technicianId: t2.id }).expect(403);
    // الفني بيبلغ مديره لما يخلص
    expect(await prisma.notification.count({ where: { userId: t2.id } })).toBeGreaterThan(0);

    // ---- النقدية ----
    const bal = async (tok: string) => Number((await http.get('/api/cash/me').set(auth(tok)).expect(200)).body.balance);
    await http.post('/api/cash/advance').set(auth(adminToken)).send({ technicianId: sup.id, amount: 1000, note: 'عهدة الفرع' }).expect(201);
    expect(await bal(supTok)).toBe(1000);
    await http.post('/api/cash/advance').set(auth(supTok)).send({ technicianId: techId, amount: 100, note: 'مش من فريقي' }).expect(403);
    await http.post('/api/cash/advance').set(auth(supTok)).send({ technicianId: t2.id, amount: 5000, note: 'أكتر من اللي معايا' }).expect(400);
    const adv = (await http.post('/api/cash/advance').set(auth(supTok)).send({ technicianId: t2.id, amount: 300, note: 'مواصلات بلاغ إسنا' }).expect(201)).body;
    expect(adv.myBalance).toBe('700');
    expect(await bal(t2Tok)).toBe(300);
    await http.post('/api/cash/expense').set(auth(t2Tok)).send({ amount: 50, note: 'مواصلات' }).expect(201);
    await http.post('/api/cash/receive').set(auth(techToken)).send({ technicianId: t2.id, amount: 10 }).expect(403);
    await http.post('/api/cash/receive').set(auth(supTok)).send({ technicianId: t2.id, amount: 251 }).expect(400);
    await http.post('/api/cash/receive').set(auth(supTok)).send({ technicianId: t2.id, amount: 250, note: 'باقي العهدة' }).expect(201);
    expect(await bal(t2Tok)).toBe(0);
    expect(await bal(supTok)).toBe(950);
    const team = (await http.get('/api/cash/team').set(auth(supTok)).expect(200)).body;
    expect(team.map((t: any) => t.id)).toEqual([t2.id]);
    await http.get(`/api/cash/technicians/${t2.id}`).set(auth(supTok)).expect(200);
    await http.get(`/api/cash/technicians/${techId}`).set(auth(supTok)).expect(403);
    // مسح العهدة من الإدارة بيرجّعها للمدير (لو الفني لسه معاه)
    const adv2 = (await http.post('/api/cash/advance').set(auth(supTok)).send({ technicianId: t2.id, amount: 100, note: 'غلط' }).expect(201)).body;
    expect(await bal(supTok)).toBe(850);
    await http.delete(`/api/cash/movements/${adv2.movement.id}`).set(auth(adminToken)).expect(200);
    expect(await bal(supTok)).toBe(950);
    expect(await bal(t2Tok)).toBe(0);
    // المدير بيسلّم للإدارة
    await http.post('/api/cash/handover').set(auth(adminToken)).send({ technicianId: sup.id, amount: 950 }).expect(201);
    expect(await bal(supTok)).toBe(0);

    // ---- قطع الغيار ----
    const item = (await http.post('/api/items').set(auth(adminToken)).send({ name: 'بكرة سخان', price: 400, cost: 250, warehouseQty: 5 }).expect(201)).body;
    await http.post('/api/custody/issue').set(auth(adminToken)).send({ technicianId: sup.id, lines: [{ itemId: item.id, qty: 3 }] }).expect(201);
    const qty = async (tok: string, id: number) => ((await http.get('/api/custody/me').set(auth(tok)).expect(200)).body.find((b: any) => b.itemId === id)?.qty ?? 0);
    await http.post('/api/custody/give').set(auth(supTok)).send({ technicianId: techId, lines: [{ itemId: item.id, qty: 1 }] }).expect(403);
    await http.post('/api/custody/give').set(auth(supTok)).send({ technicianId: t2.id, lines: [{ itemId: item.id, qty: 4 }] }).expect(400);
    await http.post('/api/custody/give').set(auth(supTok)).send({ technicianId: t2.id, lines: [{ itemId: item.id, qty: 2 }] }).expect(201);
    expect(await qty(supTok, item.id)).toBe(1);
    expect(await qty(t2Tok, item.id)).toBe(2);
    await http.post('/api/custody/take').set(auth(supTok)).send({ technicianId: t2.id, lines: [{ itemId: item.id, qty: 1 }] }).expect(201);
    expect(await qty(supTok, item.id)).toBe(2);
    const mv = (await http.get('/api/custody/movements').query({ technicianId: t2.id }).set(auth(supTok)).expect(200)).body;
    expect(mv.items.map((m: any) => m.type)).toEqual(['TRANSFER_OUT', 'TRANSFER_IN']);
    await http.get('/api/custody/movements').query({ technicianId: techId }).set(auth(supTok)).expect(403);
    // قطعة مش متسجلة: الشراء من النقدية مينفعش لو مفيش فلوس كفاية
    const buy = { name: 'سير درفيل', price: 150, cost: 80, qty: 2 };
    await http.post('/api/custody/purchase').set(auth(supTok)).send({ ...buy, paidFromCash: true }).expect(400);
    expect(await prisma.item.count({ where: { name: 'سير درفيل' } })).toBe(0);
    await http.post('/api/custody/purchase').set(auth(t2Tok)).send(buy).expect(403);
    await http.post('/api/custody/purchase').set(auth(supTok)).send({ name: 'x', cost: 1, qty: 1 }).expect(400);
    await http.post('/api/custody/purchase').set(auth(supTok)).send(buy).expect(201);
    const newItem = await prisma.item.findFirstOrThrow({ where: { name: 'سير درفيل' } });
    expect(Number(newItem.price)).toBe(150);
    expect(newItem.warehouseQty).toBe(0);
    expect(await qty(supTok, newItem.id)).toBe(2);
    await http.post('/api/custody/purchase').set(auth(supTok)).send(buy).expect(400); // الاسم متسجل
    await http.post('/api/cash/advance').set(auth(adminToken)).send({ technicianId: sup.id, amount: 200, note: 'شراء قطع' }).expect(201);
    await http.post('/api/custody/purchase').set(auth(supTok)).send({ itemId: newItem.id, cost: 80, qty: 1, paidFromCash: true }).expect(201);
    expect(await bal(supTok)).toBe(120);
    expect(await qty(supTok, newItem.id)).toBe(3);
    expect((await http.get('/api/custody/catalog').set(auth(supTok)).expect(200)).body.some((i: any) => i.id === newItem.id)).toBe(true);
    // الإدارة بتشوف المدير في ملخص العهدة
    const sum = (await http.get('/api/custody/summary').set(auth(adminToken)).expect(200)).body;
    expect(sum.find((t: any) => t.id === sup.id).totalQty).toBe(5);

    // ---- نقطة الاستلام ----
    const tk = (await http.get(`/api/tickets/${tid}`).set(auth(supTok)).expect(200)).body;
    const order = { customerId: tk.customerId, machineId: tk.machineId, description: 'مش بتسحب ورق' };
    await http.post('/api/workshop/admin').set(auth(supTok)).send({ ...order, locationId: loc2.id }).expect(403);
    await http.post('/api/workshop/admin').set(auth(supTok)).send({ ...order, locationId: loc1.id, technicianId: techId }).expect(403);
    const wo = (await http.post('/api/workshop/admin').set(auth(supTok)).send({ ...order, locationId: loc1.id, technicianId: t2.id }).expect(201)).body;
    expect(wo.status).toBe('RECEIVED');
    const wl = (await http.get('/api/workshop').set(auth(supTok)).expect(200)).body;
    expect(wl.items.every((o: any) => o.locationId === loc1.id)).toBe(true);
    await http.get(`/api/workshop/${wo.id}`).set(auth(sup2Tok)).expect(403);
    expect((await http.get('/api/workshop').set(auth(sup2Tok)).expect(200)).body.items.some((o: any) => o.id === wo.id)).toBe(false);
    await http.post(`/api/workshop/${wo.id}/status`).set(auth(sup2Tok)).send({ status: 'IN_REPAIR' }).expect(403);
    await http.patch(`/api/workshop/${wo.id}`).set(auth(supTok)).send({ locationId: loc2.id }).expect(403);
    await http.post(`/api/workshop/${wo.id}/status`).set(auth(supTok)).send({ status: 'READY' }).expect(201);
    await http.post(`/api/workshop/${wo.id}/status`).set(auth(supTok)).send({ status: 'DELIVERED' }).expect(201);

    // حذف المدير بيسيب فريقه من غير مدير (بعد ما يسلّم العهدة)
    await http.delete(`/api/technicians/${sup2.id}`).set(auth(adminToken)).expect(200);
  });


  it('مدير الفنيين: خريطة فريقه والبلاغات، يشغّل التتبع، ويبعت إشعار لفريقه', async () => {
    const login = async (email: string) => (await http.post('/api/auth/login').send({ identifier: email, password: 'temp123' }).expect(200)).body.token as string;
    const supTok = await login('sup1@test.com');
    await http.post('/api/technicians').set(auth(adminToken))
      .send({ name: 'مدير سوهاج', email: 'sup3@test.com', password: 'temp123', role: 'SUPERVISOR' }).expect(201);
    const sup2Tok = await login('sup3@test.com');
    const t2Tok = await login('tech2@test.com');
    const t2 = (await prisma.user.findUnique({ where: { email: 'tech2@test.com' } }))!;
    const ticket = (await prisma.ticket.findFirst({ where: { technicianId: t2.id }, orderBy: { id: 'desc' } }))!;
    await prisma.machine.update({ where: { id: ticket.machineId }, data: { lat: 25.69, lng: 32.64 } });

    // الخريطة: الفنيين بتوعه بس
    const techs = (await http.get('/api/location/technicians').set(auth(supTok)).expect(200)).body;
    expect(techs.map((t: any) => t.id)).toEqual([t2.id]);
    expect((await http.get('/api/location/technicians').set(auth(sup2Tok)).expect(200)).body).toHaveLength(0);
    await http.get('/api/location/technicians').set(auth(t2Tok)).expect(403);
    // البلاغات على الخريطة: الفني بيشوف بلاغه، والمدير التاني ميشوفش بلاغات المدير الأول
    const mine = (await http.get('/api/location/sites').set(auth(t2Tok)).expect(200)).body;
    expect(mine.items.some((x: any) => x.id === ticket.id)).toBe(true);
    expect((await http.get('/api/location/sites').set(auth(techToken)).expect(200)).body.items.some((x: any) => x.id === ticket.id)).toBe(false);
    expect((await http.get('/api/location/sites').set(auth(supTok)).expect(200)).body.items.some((x: any) => x.id === ticket.id)).toBe(true);
    expect((await http.get('/api/location/sites').set(auth(sup2Tok)).expect(200)).body.items.some((x: any) => x.id === ticket.id)).toBe(false);

    // التتبع: لفريقه بس، والفني بيوصله إشعار ويبدأ يبعت موقعه
    await http.post(`/api/location/technicians/${techId}/tracking`).set(auth(supTok)).send({ enabled: true }).expect(403);
    await http.post(`/api/location/technicians/${t2.id}/tracking`).set(auth(t2Tok)).send({ enabled: true }).expect(403);
    await http.post(`/api/location/technicians/${t2.id}/tracking`).set(auth(supTok)).send({ enabled: true }).expect(201);
    expect((await http.post('/api/location').set(auth(t2Tok)).send({ lat: 25.7, lng: 32.6 }).expect(201)).body.tracking).toBe(true);
    const after = (await http.get('/api/location/technicians').set(auth(supTok)).expect(200)).body[0];
    expect(after).toMatchObject({ trackLocation: true, lastLat: 25.7 });
    expect((await http.get(`/api/location/technicians/${t2.id}/trail`).set(auth(supTok)).expect(200)).body).toHaveLength(1);
    await http.get(`/api/location/technicians/${t2.id}/trail`).set(auth(sup2Tok)).expect(403);
    expect(await prisma.notification.findFirst({ where: { userId: t2.id, title: 'تم تفعيل مشاركة الموقع' } })).toBeTruthy();

    // إشعار للفريق
    await http.post('/api/notifications/team').set(auth(supTok)).send({ title: 'اجتماع', body: 'بكرة الساعة 9', userIds: [techId] }).expect(400);
    await http.post('/api/notifications/team').set(auth(sup2Tok)).send({ title: 'اجتماع', body: 'بكرة الساعة 9' }).expect(400);
    await http.post('/api/notifications/team').set(auth(t2Tok)).send({ title: 'اجتماع', body: 'بكرة الساعة 9' }).expect(403);
    const sent = (await http.post('/api/notifications/team').set(auth(supTok)).send({ title: 'اجتماع', body: 'بكرة الساعة 9' }).expect(201)).body;
    expect(sent.recipients).toBe(1);
    expect(await prisma.notification.findFirst({ where: { userId: t2.id, title: 'اجتماع' } })).toBeTruthy();
    expect(await prisma.notification.findFirst({ where: { userId: techId, title: 'اجتماع' } })).toBeNull();
  });

  it('مدير الفنيين يستلم ماكينة لعميل جديد، والأسعار: الشراء اختياري والفني ميبيعش بأقل من سعر البيع', async () => {
    const login = async (email: string) => (await http.post('/api/auth/login').send({ identifier: email, password: 'temp123' }).expect(200)).body.token as string;
    const supTok = await login('sup1@test.com');
    const t2Tok = await login('tech2@test.com');
    const sup = (await prisma.user.findUnique({ where: { email: 'sup1@test.com' } }))!;
    const t2 = (await prisma.user.findUnique({ where: { email: 'tech2@test.com' } }))!;

    // استلام في الورشة مع عميل وماكينة جداد
    const model = (await prisma.machineModel.findFirst())!;
    const wo = (await http.post('/api/workshop/admin').set(auth(supTok)).send({
      locationId: sup.locationId, status: 'RECEIVED', description: 'مش بتطبع',
      newCustomer: { name: 'عميل الورشة', phone: '01233333399', address: 'الأقصر - ش المحطة' }, newMachine: { model: model.model, brand: model.brand, catalogId: model.id, kind: model.kind },
    }).expect(201)).body;
    expect(wo.status).toBe('RECEIVED');
    expect(wo.newCustomer.password).toMatch(/^\d{8}$/);
    const cust = (await prisma.user.findUnique({ where: { phone: '01233333399' } }))!;
    expect(cust.role).toBe('CUSTOMER');
    expect((await prisma.machine.findFirst({ where: { customerId: cust.id } }))!.catalogId).toBe(model.id);
    // نفس التليفون تاني مرفوض، ومن غير ماكينة مرفوض
    await http.post('/api/workshop/admin').set(auth(supTok)).send({
      locationId: sup.locationId, description: 'x y', newCustomer: { name: 'تاني', phone: '01233333399' }, newMachine: { model: 'X' },
    }).expect(409);
    await http.post('/api/workshop/admin').set(auth(supTok)).send({ locationId: sup.locationId, description: 'x y' }).expect(400);

    // صنف من غير سعر بيع ولا شراء
    const free = (await http.post('/api/items').set(auth(adminToken)).send({ name: 'رول سخان علوي', kind: 'PART' }).expect(201)).body;
    expect(Number(free.price)).toBe(0);
    // مدير الفنيين يشتري قطعة من غير سعر شراء، بس لو هتتخصم من النقدية لازم السعر
    await http.post('/api/custody/purchase').set(auth(supTok)).send({ itemId: free.id, qty: 2, paidFromCash: true }).expect(400);
    await http.post('/api/custody/purchase').set(auth(supTok)).send({ itemId: free.id, qty: 2 }).expect(201);
    await http.post('/api/custody/give').set(auth(supTok)).send({ technicianId: t2.id, lines: [{ itemId: free.id, qty: 2 }] }).expect(201);

    const tk = (await http.post('/api/tickets/quick').set(auth(supTok)).send({
      customerId: cust.id, newMachine: { model: 'MP 2014' }, description: 'رول السخان', technicianId: t2.id,
    }).expect(201)).body;
    const line = (unitPrice?: number) => ({ ticketId: tk.ticketId, counter: 1000, testSheetUrl: 'test.jpg', lines: [{ itemId: free.id, qty: 1, ...(unitPrice !== undefined ? { unitPrice } : {}) }] });
    // ملوش سعر بيع: الفني لازم يكتب السعر
    await http.post('/api/invoices/service').set(auth(t2Tok)).send(line()).expect(400);
    // الإدارة حطت سعر بيع: الفني ميقدرش يكتب أقل منه، ويقدر يزوّد
    await http.patch(`/api/items/${free.id}`).set(auth(adminToken)).send({ price: 200 }).expect(200);
    const low = await http.post('/api/invoices/service').set(auth(t2Tok)).send(line(150)).expect(400);
    expect(low.body.message).toContain('200');
    const inv = (await http.post('/api/invoices/service').set(auth(t2Tok)).send(line(250)).expect(201)).body;
    expect(Number(inv.lines[0].unitPrice)).toBe(250);
  });

  it('الإدارة تحوّل بلاغ لمدير فنيين معيّن: يظهر عنده هو بس ويوزّعه على فريقه', async () => {
    const login = async (email: string) => (await http.post('/api/auth/login').send({ identifier: email, password: 'temp123' }).expect(200)).body.token as string;
    const supTok = await login('sup1@test.com');
    const sup3Tok = await login('sup3@test.com');
    const sup = (await prisma.user.findUnique({ where: { email: 'sup1@test.com' } }))!;
    const sup3 = (await prisma.user.findUnique({ where: { email: 'sup3@test.com' } }))!;
    const t2 = (await prisma.user.findUnique({ where: { email: 'tech2@test.com' } }))!;
    const cust = (await prisma.user.findUnique({ where: { phone: '01233333399' } }))!;
    const tk = (await http.post('/api/tickets/quick').set(auth(adminToken)).send({
      customerId: cust.id, newMachine: { model: 'MP 2554' }, description: 'بلاغ للتحويل',
    }).expect(201)).body.ticketId;
    const sees = async (tok: string) => (await http.get('/api/tickets').query({ pageSize: 100, search: 'بلاغ للتحويل' }).set(auth(tok)).expect(200)).body.items.some((x: any) => x.id === tk);
    // قبل التحويل: كل المديرين شايفينه
    expect(await sees(supTok)).toBe(true);
    expect(await sees(sup3Tok)).toBe(true);
    await http.post(`/api/tickets/${tk}/route`).set(auth(supTok)).send({ supervisorId: sup.id }).expect(403);
    await http.post(`/api/tickets/${tk}/route`).set(auth(adminToken)).send({ supervisorId: t2.id }).expect(400);
    const routed = (await http.post(`/api/tickets/${tk}/route`).set(auth(adminToken)).send({ supervisorId: sup.id }).expect(201)).body;
    expect(routed.supervisor).toMatchObject({ id: sup.id });
    expect(await prisma.notification.findFirst({ where: { userId: sup.id, title: { contains: `#${tk}` } } })).toBeTruthy();
    // بعد التحويل: المدير التاني ميشوفهوش ولا يقدر يعيّن
    expect(await sees(supTok)).toBe(true);
    expect(await sees(sup3Tok)).toBe(false);
    await http.get(`/api/tickets/${tk}`).set(auth(sup3Tok)).expect(403);
    await http.post(`/api/tickets/${tk}/assign`).set(auth(supTok)).send({ technicianId: t2.id }).expect(201);
    // تحويل لمدير تاني بيوصّل له، وإلغاء التحويل يرجّعه للكل
    await http.post(`/api/tickets/${tk}/route`).set(auth(adminToken)).send({ supervisorId: sup3.id }).expect(201);
    expect(await sees(sup3Tok)).toBe(true);
    expect(await sees(supTok)).toBe(false);
    await http.post(`/api/tickets/${tk}/route`).set(auth(adminToken)).send({ supervisorId: null }).expect(201);
    expect(await sees(supTok)).toBe(true);
    // المدير لما يفتح بلاغ بيبقى تبعه
    const own = (await http.post('/api/tickets/quick').set(auth(supTok)).send({ customerId: cust.id, newMachine: { model: 'X1' }, description: 'بلاغ المدير' }).expect(201)).body.ticketId;
    expect((await prisma.ticket.findUnique({ where: { id: own } }))!.supervisorId).toBe(sup.id);
  });
  it('مدير الفنيين يضيف للمخزن من غير خصم، ويصرف منه لفريقه، ويضيف قطعة من برّه لعهدة فني', async () => {
    const login = async (email: string) => (await http.post('/api/auth/login').send({ identifier: email, password: 'temp123' }).expect(200)).body.token as string;
    const supTok = await login('sup1@test.com');
    const sup = (await prisma.user.findUnique({ where: { email: 'sup1@test.com' } }))!;
    const t2 = (await prisma.user.findUnique({ where: { email: 'tech2@test.com' } }))!;
    // المخزن: يشوفه من غير سعر الشراء، ويضيف صنف جديد
    const item = (await http.post('/api/items').set(auth(supTok)).send({ name: 'درام ريكو 2014', price: 900, warehouseQty: 2 }).expect(201)).body;
    await http.post('/api/items').set(auth(supTok)).send({ name: 'درام ريكو 2014' }).expect(409);
    const list = (await http.get('/api/items').set(auth(supTok)).expect(200)).body;
    expect(list.find((i: any) => i.id === item.id)).toMatchObject({ warehouseQty: 2 });
    expect(list[0].cost).toBeUndefined();
    expect(list[0].inCustodyQty).toBeUndefined();
    // الكمية دخلت مخزن المدير مش المخزن الرئيسي
    expect((await prisma.item.findUnique({ where: { id: item.id } }))!.warehouseQty).toBe(0);
    expect(await prisma.notification.findFirst({ where: { title: { contains: 'ضاف صنف جديد لمخزنه' } } })).toBeTruthy();
    // يزوّد الكمية، والخصم والتعديل للإدارة بس
    expect((await http.post(`/api/items/${item.id}/stock`).set(auth(supTok)).send({ delta: 3 }).expect(201)).body.warehouseQty).toBe(5);
    await http.post(`/api/items/${item.id}/stock`).set(auth(supTok)).send({ delta: -1 }).expect(403);
    await http.patch(`/api/items/${item.id}`).set(auth(supTok)).send({ price: 1 }).expect(403);
    await http.get(`/api/items/${item.id}`).set(auth(supTok)).expect(403);
    // يصرف من المخزن لفني في فريقه أو لنفسه، ومش لفني برّه فريقه
    await http.post('/api/custody/issue').set(auth(supTok)).send({ technicianId: techId, lines: [{ itemId: item.id, qty: 1 }] }).expect(403);
    await http.post('/api/custody/issue').set(auth(supTok)).send({ technicianId: t2.id, lines: [{ itemId: item.id, qty: 2 }] }).expect(201);
    await http.post('/api/custody/issue').set(auth(supTok)).send({ technicianId: sup.id, lines: [{ itemId: item.id, qty: 1 }] }).expect(201);
    expect((await prisma.supervisorStock.findUnique({ where: { supervisorId_itemId: { supervisorId: sup.id, itemId: item.id } } }))!.qty).toBe(2);
    await http.post('/api/custody/issue').set(auth(supTok)).send({ technicianId: t2.id, lines: [{ itemId: item.id, qty: 3 }] }).expect(400);
    // قطعة من برّه لعهدة الفني على طول: مبتتخصمش من المخزن ولا من عهدة المدير
    const before = (await prisma.custodyBalance.findMany({ where: { technicianId: sup.id } })).map((b) => [b.itemId, b.qty]);
    await http.post('/api/custody/purchase').set(auth(supTok)).send({ technicianId: techId, name: 'جير برّه', qty: 1 }).expect(403);
    const res = (await http.post('/api/custody/purchase').set(auth(supTok)).send({ technicianId: t2.id, itemId: item.id, qty: 4, note: 'من السوق' }).expect(201)).body;
    expect(res.find((b: any) => b.itemId === item.id).qty).toBe(6);
    expect((await prisma.supervisorStock.findUnique({ where: { supervisorId_itemId: { supervisorId: sup.id, itemId: item.id } } }))!.qty).toBe(2);
    expect((await prisma.custodyBalance.findMany({ where: { technicianId: sup.id } })).map((b) => [b.itemId, b.qty])).toEqual(before);
    const mv = await prisma.custodyMovement.findFirst({ where: { technicianId: t2.id, type: 'PURCHASE' }, orderBy: { id: 'desc' } });
    expect(mv).toMatchObject({ createdById: sup.id, qty: 4 });
    expect(await prisma.notification.findFirst({ where: { userId: t2.id, title: { contains: 'ضاف قطع لعهدتك' } } })).toBeTruthy();
    // الفني ممنوع من المخزن
    const t2Tok = await login('tech2@test.com');
    await http.get('/api/items').set(auth(t2Tok)).expect(403);
  });
  it('مخزن مستقل لكل مدير فنيين: الإدارة تحوّل له وترجّع وتسوّي، وكل مدير يشوف مخزنه بس', async () => {
    const login = async (email: string) => (await http.post('/api/auth/login').send({ identifier: email, password: 'temp123' }).expect(200)).body.token as string;
    const supTok = await login('sup1@test.com');
    const sup3Tok = await login('sup3@test.com');
    const sup = (await prisma.user.findUnique({ where: { email: 'sup1@test.com' } }))!;
    const sup3 = (await prisma.user.findUnique({ where: { email: 'sup3@test.com' } }))!;
    const item = (await http.post('/api/items').set(auth(adminToken)).send({ name: 'فيوزر كانون', price: 1500, warehouseQty: 10 }).expect(201)).body;
    const qtyOf = async (tok: string) => (await http.get('/api/items').set(auth(tok)).expect(200)).body.find((i: any) => i.id === item.id).warehouseQty;
    expect(await qtyOf(supTok)).toBe(0);
    // تحويل من الرئيسي لمخزن المدير
    await http.post(`/api/supervisor-stock/${sup.id}/from-main`).set(auth(supTok)).send({ lines: [{ itemId: item.id, qty: 1 }] }).expect(403);
    await http.post(`/api/supervisor-stock/${sup.id}/from-main`).set(auth(adminToken)).send({ lines: [{ itemId: item.id, qty: 11 }] }).expect(400);
    await http.post(`/api/supervisor-stock/${sup.id}/from-main`).set(auth(adminToken)).send({ lines: [{ itemId: item.id, qty: 6 }], note: 'توريد قنا' }).expect(201);
    expect((await prisma.item.findUnique({ where: { id: item.id } }))!.warehouseQty).toBe(4);
    expect(await qtyOf(supTok)).toBe(6);
    expect(await qtyOf(sup3Tok)).toBe(0);
    expect(await prisma.notification.findFirst({ where: { userId: sup.id, title: 'الإدارة ضافت أصناف لمخزنك' } })).toBeTruthy();
    // المدير التاني ميقدرش يصرف من مخزن غيره
    const t3 = (await http.post('/api/technicians').set(auth(adminToken)).send({ name: 'فني فريق 3', email: 'tech3@test.com', password: 'temp123', supervisorIds: [sup3.id] }).expect(201)).body;
    await http.post('/api/custody/issue').set(auth(sup3Tok)).send({ technicianId: t3.id, lines: [{ itemId: item.id, qty: 1 }] }).expect(400);
    // إرجاع للرئيسي وتسوية (بسبب)
    await http.post(`/api/supervisor-stock/${sup.id}/to-main`).set(auth(adminToken)).send({ lines: [{ itemId: item.id, qty: 2 }] }).expect(201);
    expect((await prisma.item.findUnique({ where: { id: item.id } }))!.warehouseQty).toBe(6);
    await http.post(`/api/supervisor-stock/${sup.id}/adjust`).set(auth(adminToken)).send({ itemId: item.id, delta: -1 }).expect(400);
    await http.post(`/api/supervisor-stock/${sup.id}/adjust`).set(auth(adminToken)).send({ itemId: item.id, delta: -1, note: 'تالف' }).expect(201);
    await http.post(`/api/supervisor-stock/${sup.id}/adjust`).set(auth(adminToken)).send({ itemId: item.id, delta: -9, note: 'جرد' }).expect(400);
    const bal = (await http.get(`/api/supervisor-stock/${sup.id}`).set(auth(adminToken)).expect(200)).body;
    expect(bal.find((b: any) => b.itemId === item.id).qty).toBe(3);
    // السجل والملخص
    const moves = (await http.get(`/api/supervisor-stock/${sup.id}/movements`).set(auth(adminToken)).expect(200)).body.items;
    expect(moves.filter((m: any) => m.itemId === item.id).map((m: any) => [m.type, m.qty])).toEqual([['ADJUST', -1], ['TO_MAIN', -2], ['FROM_MAIN', 6]]);
    const mine = (await http.get('/api/supervisor-stock/me/movements').set(auth(supTok)).expect(200)).body.items;
    expect(mine.every((m: any) => m.supervisorId === sup.id)).toBe(true);
    await http.get(`/api/supervisor-stock/${sup.id}/movements`).set(auth(sup3Tok)).expect(403);
    const sum = (await http.get('/api/supervisor-stock').set(auth(adminToken)).expect(200)).body;
    expect(sum.find((x: any) => x.id === sup.id).totalQty).toBeGreaterThanOrEqual(3);
    expect((await http.get('/api/items').set(auth(adminToken)).expect(200)).body.find((i: any) => i.id === item.id)).toMatchObject({ warehouseQty: 6, inSupervisorsQty: 3 });
    // مدير مخزنه فيه أصناف مينفعش يتحذف
    const del = await http.delete(`/api/technicians/${sup.id}`).set(auth(adminToken));
    expect(del.status).toBe(400);
  });
  it('الفني ممكن يبقى تبع أكتر من مدير فنيين', async () => {
    const login = async (email: string) => (await http.post('/api/auth/login').send({ identifier: email, password: 'temp123' }).expect(200)).body.token as string;
    const supTok = await login('sup1@test.com');
    const sup3Tok = await login('sup3@test.com');
    const sup = (await prisma.user.findUnique({ where: { email: 'sup1@test.com' } }))!;
    const sup3 = (await prisma.user.findUnique({ where: { email: 'sup3@test.com' } }))!;
    const shared = (await http.post('/api/technicians').set(auth(adminToken))
      .send({ name: 'فني مشترك', email: 'shared@test.com', password: 'temp123', supervisorIds: [sup.id, sup3.id] }).expect(201)).body;
    const one = (await http.get(`/api/technicians/${shared.id}`).set(auth(adminToken)).expect(200)).body;
    expect(one.supervisors.map((x: any) => x.id).sort()).toEqual([sup.id, sup3.id].sort());
    // الاتنين شايفينه في فريقهم ويقدروا يتعاملوا معاه
    const inTeam = async (tok: string) => (await http.get('/api/custody/team').set(auth(tok)).expect(200)).body.some((x: any) => x.id === shared.id);
    expect(await inTeam(supTok)).toBe(true);
    expect(await inTeam(sup3Tok)).toBe(true);
    await http.get(`/api/custody/technicians/${shared.id}`).set(auth(sup3Tok)).expect(200);
    const sup1Team = (await http.get('/api/technicians').query({ role: 'all' }).set(auth(adminToken)).expect(200)).body.find((u: any) => u.id === sup.id);
    expect(sup1Team.teamCount).toBeGreaterThanOrEqual(2);
    // بلاغ متحوّل لمدير معيّن: المدير التاني مايقدرش يعيّنه حتى لو الفني في فريقه
    const cust = (await prisma.user.findUnique({ where: { phone: '01233333399' } }))!;
    const tk = (await http.post('/api/tickets/quick').set(auth(adminToken)).send({ customerId: cust.id, newMachine: { model: 'MP 301' }, description: 'بلاغ الفني المشترك' }).expect(201)).body.ticketId;
    await http.post(`/api/tickets/${tk}/route`).set(auth(adminToken)).send({ supervisorId: sup.id }).expect(201);
    await http.post(`/api/tickets/${tk}/assign`).set(auth(sup3Tok)).send({ technicianId: shared.id }).expect(403);
    await http.post(`/api/tickets/${tk}/assign`).set(auth(supTok)).send({ technicianId: shared.id }).expect(201);
    // إزالة مدير من الفني
    await http.patch(`/api/technicians/${shared.id}`).set(auth(adminToken)).send({ supervisorIds: [sup.id] }).expect(200);
    expect(await inTeam(sup3Tok)).toBe(false);
    await http.get(`/api/custody/technicians/${shared.id}`).set(auth(sup3Tok)).expect(403);
    await http.patch(`/api/technicians/${shared.id}`).set(auth(adminToken)).send({ supervisorIds: [] }).expect(200);
    expect(await inTeam(supTok)).toBe(false);
    await http.patch(`/api/technicians/${shared.id}`).set(auth(adminToken)).send({ supervisorIds: [cust.id] }).expect(400);
  });
  it('بلاغ فتحه مدير واتحوّل لمدير تاني: التاني يشوفه ويتصرف فيه، والأصناف كلها في قايمة الشراء', async () => {
    const login = async (email: string) => (await http.post('/api/auth/login').send({ identifier: email, password: 'temp123' }).expect(200)).body.token as string;
    const supTok = await login('sup1@test.com');
    const sup3Tok = await login('sup3@test.com');
    const sup = (await prisma.user.findUnique({ where: { email: 'sup1@test.com' } }))!;
    const t3 = (await prisma.user.findUnique({ where: { email: 'tech3@test.com' } }))!;
    const t2 = (await prisma.user.findUnique({ where: { email: 'tech2@test.com' } }))!;
    const cust = (await prisma.user.findUnique({ where: { phone: '01233333399' } }))!;
    // المدير 3 فتح البلاغ وعيّنه لفني من فريقه، والإدارة حوّلته للمدير 1
    const tk = (await http.post('/api/tickets/quick').set(auth(sup3Tok)).send({ customerId: cust.id, newMachine: { model: 'MP 4000' }, description: 'بلاغ اتنقل بين مديرين' }).expect(201)).body.ticketId;
    await http.post(`/api/tickets/${tk}/assign`).set(auth(sup3Tok)).send({ technicianId: t3.id }).expect(201);
    await http.post(`/api/tickets/${tk}/route`).set(auth(adminToken)).send({ supervisorId: sup.id }).expect(201);
    const list = (await http.get('/api/tickets').query({ pageSize: 100, search: 'بلاغ اتنقل' }).set(auth(supTok)).expect(200)).body.items;
    expect(list.some((x: any) => x.id === tk)).toBe(true);
    await http.get(`/api/tickets/${tk}`).set(auth(supTok)).expect(200);
    await http.get(`/api/tickets/${tk}`).set(auth(sup3Tok)).expect(403);
    // يقدر يعيد التعيين لفني من فريقه حتى لو الفني الحالي مش تبعه
    await http.post(`/api/tickets/${tk}/assign`).set(auth(supTok)).send({ technicianId: t2.id }).expect(201);
    // قايمة الشراء فيها الحبر مش قطع الغيار بس
    await http.post('/api/items').set(auth(adminToken)).send({ name: 'حبر تجربة الكتالوج', kind: 'INK', price: 300 }).expect(201);
    const cat = (await http.get('/api/custody/catalog').set(auth(supTok)).expect(200)).body;
    expect(cat.some((i: any) => i.name === 'حبر تجربة الكتالوج')).toBe(true);
  });
  it('سجل حركة المخزن الرئيسي، تنبيه النقص لكل مخزن، وتقرير قيمة المخزون', async () => {
    const supTok = (await http.post('/api/auth/login').send({ identifier: 'sup1@test.com', password: 'temp123' }).expect(200)).body.token as string;
    const sup = (await prisma.user.findUnique({ where: { email: 'sup1@test.com' } }))!;
    const item = (await http.post('/api/items').set(auth(adminToken)).send({ name: 'درام شارب', price: 150, cost: 100, warehouseQty: 10, minStock: 3 }).expect(201)).body;
    expect(item).toMatchObject({ warehouseQty: 10, minStock: 3 });
    // الخصم لازم بسبب
    await http.post(`/api/items/${item.id}/stock`).set(auth(adminToken)).send({ delta: -1 }).expect(400);
    await http.post(`/api/items/${item.id}/stock`).set(auth(adminToken)).send({ delta: -1, note: 'تالف' }).expect(201);
    await http.post(`/api/items/${item.id}/stock`).set(auth(adminToken)).send({ delta: 5, note: 'مورد' }).expect(201);
    await http.post(`/api/items/${item.id}/stock`).set(auth(adminToken)).send({ delta: -50, note: 'جرد' }).expect(400);
    // تحويل لمخزن المدير ينزّل الرئيسي تحت الحد: تنبيه للإدارة
    await http.post(`/api/supervisor-stock/${sup.id}/from-main`).set(auth(adminToken)).send({ lines: [{ itemId: item.id, qty: 12 }] }).expect(201);
    expect((await prisma.item.findUnique({ where: { id: item.id } }))!.warehouseQty).toBe(2);
    expect(await prisma.notification.findFirst({ where: { title: 'درام شارب قرب يخلص من المخزن' } })).toBeTruthy();
    // المدير يصرف من مخزنه لنفسه ورصيده يوصل للحد: تنبيه له
    await http.post('/api/custody/issue').set(auth(supTok)).send({ technicianId: sup.id, lines: [{ itemId: item.id, qty: 9 }] }).expect(201);
    expect(await prisma.notification.findFirst({ where: { userId: sup.id, title: 'درام شارب قرب يخلص من مخزنك' } })).toBeTruthy();
    // مرتجع من العهدة للرئيسي بيتسجل
    await http.post('/api/custody/return').set(auth(adminToken)).send({ technicianId: sup.id, lines: [{ itemId: item.id, qty: 1 }] }).expect(201);
    const moves = (await http.get('/api/items/movements').query({ itemId: item.id }).set(auth(adminToken)).expect(200)).body.items;
    expect(moves.map((m: any) => [m.type, m.qty, m.balance])).toEqual([
      ['RETURN', 1, 3], ['TO_SUPERVISOR', -12, 2], ['ADD', 5, 14], ['ADJUST', -1, 9], ['CREATE', 10, 10],
    ]);
    expect(moves[3].note).toBe('تالف');
    expect(moves[1].user.id).toBe(sup.id);
    await http.get('/api/items/movements').set(auth(supTok)).expect(403);
    // لوحة التحكم: كل مخزن لوحده
    const dash = (await http.get('/api/dashboard').set(auth(adminToken)).expect(200)).body;
    expect(dash.lowStock.find((i: any) => i.id === item.id)).toMatchObject({ warehouseQty: 3, minStock: 3 });
    expect(dash.lowStockSupervisors.find((x: any) => x.id === sup.id).items.find((i: any) => i.id === item.id)).toMatchObject({ qty: 3 });
    // قيمة المخزون
    const v = (await http.get('/api/dashboard/stock-value').set(auth(adminToken)).expect(200)).body;
    expect(v.main.items.find((i: any) => i.id === item.id)).toMatchObject({ qty: 3, cost: 300, value: 450 });
    expect(v.supervisors.list.find((x: any) => x.id === sup.id).cost).toBeGreaterThanOrEqual(300);
    expect(v.technicians.list.find((x: any) => x.id === sup.id).cost).toBeGreaterThanOrEqual(800);
    expect(v.total.cost).toBeCloseTo(v.main.cost + v.supervisors.cost + v.technicians.cost, 2);
    await http.get('/api/dashboard/stock-value').set(auth(supTok)).expect(403);
  });
  it('تخمين كلمة السر: بعد 5 محاولات غلط الحساب يتقفل مؤقتاً', async () => {
    for (let i = 0; i < 5; i++) {
      await http.post('/api/auth/login').send({ identifier: '01277777777', password: `wrong${i}` }).expect(401);
    }
    const blocked = await http.post('/api/auth/login').send({ identifier: '01277777777', password: 'wrong' }).expect(429);
    expect(blocked.body.message).toContain('جرّب تاني');
  });
});
