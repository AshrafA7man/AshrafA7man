/**
 * اختبار متكامل لدورة العمل الكاملة على قاعدة بيانات حقيقية:
 * تسجيل عميل ← موافقة الماكينة ← بلاغ ← تعيين ← فاتورة تخصم من العهدة
 * ← تأكيد العميل ← فاتورة إيجار ← إلغاء فاتورة ← تسليم النقدية
 */
import { BadRequestException, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaExceptionFilter } from '../src/common/prisma-exception.filter';

const prisma = new PrismaClient();

describe('دورة العمل الكاملة', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let adminToken: string;
  let customerToken: string;
  let techToken: string;
  let techId: number;
  let ownedMachineId: number;
  let rentalMachineId: number;
  let itemId: number;
  let ticketId: number;
  let serviceInvoiceId: number;

  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    await prisma.$executeRawUnsafe(`
      TRUNCATE "Notification","DeviceToken","Payment","Counter","CashMovement","CustodyMovement","InvoiceLine","Invoice",
      "CustodyBalance","Item","TicketEvent","MeterReading","Ticket","RentalContract","Machine","User"
      RESTART IDENTITY CASCADE`);
    await prisma.user.create({
      data: { role: Role.ADMIN, name: 'مدير', email: 'admin@test.com', passwordHash: await bcrypt.hash('admin123', 10) },
    });

    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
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
      .send({ name: 'عميل', phone: '01200000000', password: '123456', customerType: 'INDIVIDUAL', machines: [] })
      .expect(400);
  });

  it('رقم التليفون لازم يكون موبايل مصري 11 رقم', async () => {
    const m = [{ model: 'x', ownership: 'OWNED' }];
    for (const phone of ['0120000000', '01300000000', '012000000001', '1200000000']) {
      await http.post('/api/auth/register').send({ name: 'عميل', phone, password: '123456', customerType: 'INDIVIDUAL', machines: m }).expect(400);
    }
  });

  it('التسجيل محتاج تصنيف العميل، و"أخرى" محتاج كتابة التصنيف', async () => {
    const m = [{ model: 'x', serialNumber: 'TYPE-1', ownership: 'OWNED' }];
    await http.post('/api/auth/register').send({ name: 'عميل', phone: '01200000009', password: '123456', machines: m }).expect(400);
    await http.post('/api/auth/register').send({ name: 'عميل', phone: '01200000009', password: '123456', customerType: 'OTHER', machines: m }).expect(400);
  });

  it('العميل يسجّل برقم التليفون مع ماكينتين', async () => {
    const res = await http.post('/api/auth/register').send({
      name: 'شركة الأمل', phone: '0120 000 0000', password: '123456', address: 'الجيزة', customerType: 'GOVERNMENT',
      machines: [
        { model: 'HP M402', serialNumber: 'hp-001', ownership: 'OWNED' },
        { model: 'Ricoh MP2014', serialNumber: 'rc-002', ownership: 'RENTAL', testSheetUrl: '/uploads/x.jpg', counter: 5000 },
      ],
    }).expect(201);
    customerToken = res.body.token;
    const machines = await http.get('/api/machines').set(auth(customerToken)).expect(200);
    expect(machines.body.total).toBe(2);
    const owned = machines.body.items.find((m: any) => m.ownership === 'OWNED');
    const rental = machines.body.items.find((m: any) => m.ownership === 'RENTAL');
    expect(owned.status).toBe('ACTIVE');
    expect(owned.serialNumber).toBe('HP-001');
    expect(rental.status).toBe('PENDING');
    ownedMachineId = owned.id;
    rentalMachineId = rental.id;
  });

  it('رقم تليفون أو شاسيه مكرر مرفوض', async () => {
    await http.post('/api/auth/register')
      .send({ name: 'عميل مكرر', phone: '01200000000', password: '123456', customerType: 'INDIVIDUAL', machines: [{ model: 'a', serialNumber: 'zzz-1', ownership: 'OWNED' }] })
      .expect(409);
    await http.post('/api/auth/register')
      .send({ name: 'عميل مكرر', phone: '01299999999', password: '123456', customerType: 'INDIVIDUAL', machines: [{ model: 'a', serialNumber: 'HP-001', ownership: 'OWNED' }] })
      .expect(409);
  });

  it('رقم الشاسيه اختياري للملك ومطلوب للضمان والإيجار', async () => {
    await http.post('/api/auth/register')
      .send({ name: 'عميل إيجار', phone: '01277777777', password: '123456', customerType: 'INDIVIDUAL', machines: [{ model: 'r', ownership: 'RENTAL' }] })
      .expect(400);
    const res = await http.post('/api/auth/register')
      .send({ name: 'عميل بدون شاسيه', phone: '01288888888', password: '123456', customerType: 'INDIVIDUAL', machines: [{ model: 'Canon', ownership: 'OWNED' }, { model: 'Canon 2', serialNumber: '', ownership: 'OWNED' }] })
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
      .send({ type: 'MAINTENANCE', machineId: rentalMachineId, description: 'عطل' })
      .expect(400);
  });

  it('المدير يوافق على ماكينة الإيجار مع بيانات العقد', async () => {
    await http.post(`/api/machines/${rentalMachineId}/approve`).set(auth(adminToken)).send({}).expect(400);
    const res = await http.post(`/api/machines/${rentalMachineId}/approve`).set(auth(adminToken)).send({
      contract: { baseFee: 1000, baseCopies: 1000, extraCopyPrice: 1.5, initialCounter: 5000, startDate: '2026-01-01' },
    }).expect(201);
    expect(res.body.status).toBe('ACTIVE');
    expect(res.body.contract.baseCopies).toBe(1000);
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
      .send({ type: 'MAINTENANCE', machineId: ownedMachineId, description: 'الورق بيقف جوه' }).expect(201);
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
      { itemId, qty: 2, unitPrice: 1, covered: true }, // الفني ميقدرش يغيّر السعر أو يخليها مجانية على ماكينة ملك
      { description: 'مصنعية', qty: 1, unitPrice: 200 },
    ];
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

  it('فاتورة الإيجار: المبلغ الثابت + النسخ الزيادة', async () => {
    await http.post(`/api/machines/${rentalMachineId}/readings`).set(auth(customerToken))
      .send({ counter: 4000 }).expect(400); // أقل من آخر قراءة
    await http.post(`/api/machines/${rentalMachineId}/readings`).set(auth(customerToken))
      .send({ counter: 6200, imageUrl: '/uploads/test.jpg' }).expect(201);
    const preview = await http.get(`/api/invoices/rental-preview?machineId=${rentalMachineId}`).set(auth(adminToken)).expect(200);
    expect(preview.body.previousCounter).toBe(5000);
    expect(preview.body.currentCounter).toBe(6200);
    expect(preview.body.calculation.extraCopies).toBe(200);
    expect(Number(preview.body.calculation.total)).toBe(1300);

    const inv = await http.post('/api/invoices/rental').set(auth(adminToken)).send({
      machineId: rentalMachineId, previousCounter: 5000, currentCounter: 6200,
      periodStart: '2026-01-01', periodEnd: '2026-01-31',
    }).expect(201);
    expect(Number(inv.body.total)).toBe(1300);
    expect(inv.body.lines).toHaveLength(2);
    // الفاتورة الجاية بتبدأ من العداد ده
    const next = await http.get(`/api/invoices/rental-preview?machineId=${rentalMachineId}`).set(auth(adminToken)).expect(200);
    expect(next.body.previousCounter).toBe(6200);
    // العميل يشوف فواتيره
    const mine = await http.get('/api/invoices').set(auth(customerToken)).expect(200);
    expect(mine.body.total).toBe(3); // فاتورة الصيانة + الفاتورة اللي الفني لغاها + الإيجار
  });

  it('إلغاء الفاتورة يرجّع الأصناف للعهدة ويلغي التحصيل', async () => {
    await http.post(`/api/invoices/${serviceInvoiceId}/cancel`).set(auth(adminToken)).send({ reason: 'خطأ' }).expect(201);
    expect((await prisma.custodyBalance.findFirst({ where: { technicianId: techId, itemId } }))!.qty).toBe(5);
    const cash = await http.get('/api/cash/me').set(auth(techToken)).expect(200);
    expect(Number(cash.body.balance)).toBe(0);
    await http.post(`/api/invoices/${serviceInvoiceId}/cancel`).set(auth(adminToken)).send({ reason: 'تاني' }).expect(400);
  });

  it('تسليم النقدية مينفعش يكون أكبر من الرصيد', async () => {
    const t = await http.post('/api/tickets').set(auth(techToken))
      .send({ type: 'INK', serialNumber: 'hp-001', description: 'طلب حبر' }).expect(201);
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
    expect(tickets.body.byCustomerType.GOVERNMENT).toBeGreaterThanOrEqual(1);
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

  it('إلغاء فاتورة الفني لسه شايل فلوسها: بيترد من رصيده', async () => {
    const t = await http.post('/api/tickets').set(auth(techToken)).send({ type: 'INK', serialNumber: 'hp-001', description: 'حبر تاني' }).expect(201);
    const inv = await http.post('/api/invoices/service').set(auth(techToken)).send({ ticketId: t.body.id, lines: [{ itemId, qty: 1 }] }).expect(201);
    await http.post(`/api/tickets/${t.body.id}/complete`).set(auth(techToken)).send({}).expect(201);
    await http.post(`/api/tickets/${t.body.id}/confirm`).set(auth(customerToken)).send({}).expect(201);
    await http.post(`/api/invoices/${inv.body.id}/pay`).set(auth(techToken)).send({}).expect(201);
    const res = await http.post(`/api/invoices/${inv.body.id}/cancel`).set(auth(adminToken)).send({ reason: 'غلط' }).expect(201);
    expect(Number(res.body.refundedAmount)).toBe(0);
    expect(Number((await http.get('/api/cash/me').set(auth(techToken))).body.balance)).toBe(0);
  });

  it('أرقام الفواتير متسلسلة من غير فجوات حتى لو حفظ فشل', async () => {
    const t = await http.post('/api/tickets').set(auth(techToken)).send({ type: 'INK', serialNumber: 'hp-001', description: 'حبر' }).expect(201);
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

  it('بلاغ بعميل جديد ورقم شاسيه مكرر: مفيش عميل يتيم', async () => {
    const before = await prisma.user.count();
    await http.post('/api/tickets/quick').set(auth(adminToken)).send({
      type: 'MAINTENANCE', description: 'عطل',
      newCustomer: { name: 'عميل يتيم', phone: '01099990001' },
      newMachine: { model: 'X', serialNumber: 'hp-001' },
    }).expect(409);
    expect(await prisma.user.count()).toBe(before);
    const ok = await http.post('/api/tickets/quick').set(auth(adminToken)).send({
      type: 'MAINTENANCE', description: 'عطل',
      newCustomer: { name: 'عميل جديد', phone: '01099990001' },
      newMachine: { model: 'X' },
    }).expect(201);
    expect(ok.body.ticketId).toBeTruthy();
    expect(ok.body.password).toMatch(/^\d{8}$/);
    const login = await http.post('/api/auth/login').send({ identifier: '01099990001', password: ok.body.password }).expect(200);
    expect(login.body.user.mustChangePassword).toBe(true);
  });

  it('عقد بنهاية قبل البداية، وعداد أقل من عداد البداية: مرفوضين', async () => {
    const c = await prisma.user.findFirst({ where: { phone: '01200000000' } });
    await http.post('/api/machines/admin').set(auth(adminToken)).send({
      customerId: c!.id, model: 'R', serialNumber: 'RENT-BAD', ownership: 'RENTAL',
      contract: { baseFee: 100, baseCopies: 100, extraCopyPrice: 1, startDate: '2026-12-07', endDate: '2026-01-01' },
    }).expect(400);
    const m = await http.post('/api/machines/admin').set(auth(adminToken)).send({
      customerId: c!.id, model: 'R', serialNumber: 'RENT-OK', ownership: 'RENTAL',
      contract: { baseFee: 100, baseCopies: 100, extraCopyPrice: 1, initialCounter: 5000, startDate: '2026-01-01' },
    }).expect(201);
    const r = await http.post(`/api/machines/${m.body.id}/readings`).set(auth(adminToken)).send({ counter: 3000 }).expect(400);
    expect(r.body.message).toContain('عداد بداية العقد');
    await http.post(`/api/machines/${m.body.id}/readings`).set(auth(adminToken)).send({ counter: 5100 }).expect(201);
  });

  it('سعر التكلفة بيتسجل على بند الفاتورة والربح بيتحسب', async () => {
    await http.patch(`/api/items/${itemId}`).set(auth(adminToken)).send({ cost: 300 }).expect(200);
    await http.post('/api/custody/issue').set(auth(adminToken)).send({ technicianId: techId, lines: [{ itemId, qty: 1 }] }).expect(201);
    const t = await http.post('/api/tickets').set(auth(techToken)).send({ type: 'INK', serialNumber: 'hp-001', description: 'حبر' }).expect(201);
    const inv = await http.post('/api/invoices/service').set(auth(techToken)).send({ ticketId: t.body.id, lines: [{ itemId, qty: 1 }] }).expect(201);
    const line = await prisma.invoiceLine.findFirst({ where: { invoiceId: inv.body.id } });
    expect(Number(line!.unitCost)).toBe(300);
    const fin = await http.get('/api/dashboard/finance?from=2026-01-01&to=2026-12-31').set(auth(adminToken)).expect(200);
    expect(fin.body.cost).toBeGreaterThanOrEqual(300);
    expect(fin.body.profit).toBe(Math.round((fin.body.revenue - fin.body.cost) * 100) / 100);
  });

  it('فاتورة من غير نت: المزامنة المتكررة متعملش فاتورة تانية ولا تخصم العهدة مرتين', async () => {
    await http.post('/api/custody/issue').set(auth(adminToken)).send({ technicianId: techId, lines: [{ itemId, qty: 1 }] }).expect(201);
    const t = await http.post('/api/tickets').set(auth(techToken)).send({ type: 'INK', serialNumber: 'hp-001', description: 'حبر أوفلاين' }).expect(201);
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
    const t = await http.post('/api/tickets').set(auth(techToken)).send({ type: 'INK', serialNumber: 'hp-001', description: 'هيتمسح' }).expect(201);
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
    await http.get('/api/location/sites').set(auth(techToken)).expect(403);
    // الفني ميقدرش يمسح الموقع، العميل يقدر
    await http.delete(`/api/machines/${ownedMachineId}/location`).set(auth(techToken)).expect(403);
    await http.delete(`/api/machines/${ownedMachineId}/location`).set(auth(customerToken)).expect(200);
    expect((await prisma.machine.findUniqueOrThrow({ where: { id: ownedMachineId } })).lat).toBeNull();
    await prisma.ticket.delete({ where: { id: t.id } });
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
    const me = await http.get('/api/auth/me').set('Cookie', cookie.split(';')[0]).expect(200);
    expect(me.body.role).toBe('ADMIN');
  });

  it('تخمين كلمة السر: بعد 5 محاولات غلط الحساب يتقفل مؤقتاً', async () => {
    for (let i = 0; i < 5; i++) {
      await http.post('/api/auth/login').send({ identifier: '01277777777', password: `wrong${i}` }).expect(401);
    }
    const blocked = await http.post('/api/auth/login').send({ identifier: '01277777777', password: 'wrong' }).expect(429);
    expect(blocked.body.message).toContain('جرّب تاني');
  });
});
