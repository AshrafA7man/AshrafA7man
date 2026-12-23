/* eslint-disable @typescript-eslint/no-explicit-any */
// كتالوج أدوات الـ MCP. كل أداة بتترجم لنداء API داخلي، فالصلاحيات بتتطبّق تلقائياً
// حسب دور الحساب (عميل/فني/مدير فنيين/إدارة). الوصف بيوضّح مين يقدر يستخدمها.

type Args = Record<string, any>;
export interface ToolDef {
  name: string;
  description: string;
  inputSchema: any;
  build: (a: Args) => { method: string; path: string; query?: Record<string, unknown>; body?: unknown };
}

const S = {
  int: (description: string) => ({ type: 'integer', description }),
  num: (description: string) => ({ type: 'number', description }),
  str: (description: string) => ({ type: 'string', description }),
  bool: (description: string) => ({ type: 'boolean', description }),
  enum: (e: string[], description: string) => ({ type: 'string', enum: e, description }),
  arr: (items: any, description: string) => ({ type: 'array', items, description }),
};
const obj = (properties: any, required: string[] = [], additionalProperties = false) => ({
  type: 'object',
  properties,
  required,
  additionalProperties,
});
/** الباقي بعد استبعاد مفاتيح التحكم - يتبعت كجسم الطلب */
const rest = (a: Args, omit: string[]) => {
  const o: Args = {};
  for (const [k, v] of Object.entries(a)) if (!omit.includes(k) && v !== undefined) o[k] = v;
  return o;
};
const linesSchema = S.arr(obj({ itemId: S.int('رقم الصنف'), qty: S.int('الكمية (أكبر من صفر)') }, ['itemId', 'qty']), 'الأصناف وكمياتها');
const page = { page: S.int('رقم الصفحة'), pageSize: S.int('عدد العناصر في الصفحة') };

export const TOOLS: ToolDef[] = [
  // ---------- عام ----------
  {
    name: 'whoami',
    description: 'بيانات الحساب الحالي (الاسم، الدور، الصلاحيات). ابدأ بيها عشان تعرف الحساب يقدر يعمل إيه.',
    inputSchema: obj({}),
    build: () => ({ method: 'GET', path: '/auth/me' }),
  },

  // ---------- البلاغات ----------
  {
    name: 'ticket_list',
    description: 'قائمة البلاغات. العميل يشوف بلاغاته، الفني بلاغاته، مدير الفنيين فريقه، الإدارة الكل.',
    inputSchema: obj({
      scope: S.enum(['open', 'closed'], 'مفتوحة أو مغلقة'),
      status: S.str('حالة محددة: NEW / ASSIGNED / IN_PROGRESS / DONE / CLOSED / CANCELLED'),
      type: S.str('نوع البلاغ'),
      technicianId: S.int('فلترة بفني (للإدارة/المدير)'),
      customerId: S.int('فلترة بعميل (للإدارة/المدير)'),
      search: S.str('بحث'),
      sort: S.enum(['created', 'updated'], 'الترتيب'),
      ...page,
    }),
    build: (a) => ({ method: 'GET', path: '/tickets', query: a }),
  },
  { name: 'ticket_get', description: 'تفاصيل بلاغ واحد بما فيها سجل الأحداث.', inputSchema: obj({ id: S.int('رقم البلاغ') }, ['id']), build: (a) => ({ method: 'GET', path: `/tickets/${a.id}` }) },
  {
    name: 'ticket_create',
    description: 'فتح بلاغ صيانة. العميل على ماكينته، أو الإدارة/الفني على ماكينة موجودة (machineId أو serialNumber).',
    inputSchema: obj(
      {
        machineId: S.int('رقم الماكينة'),
        serialNumber: S.str('رقم الشاسيه (بديل لـ machineId)'),
        description: S.str('وصف المشكلة'),
        counter: S.int('قراءة العداد (اختياري)'),
        testSheetUrl: S.str('رابط صورة ورقة التست (اختياري)'),
        images: S.arr(S.str('رابط صورة'), 'صور العطل (اختياري)'),
        technicianId: S.int('تعيين فني مباشرة (إدارة فقط)'),
      },
      ['description'],
    ),
    build: (a) => ({ method: 'POST', path: '/tickets', body: a }),
  },
  {
    name: 'ticket_quick_create',
    description: 'إنشاء سريع لبلاغ مع عميل/ماكينة جديدة (إدارة أو مدير فنيين).',
    inputSchema: obj(
      {
        description: S.str('وصف المشكلة'),
        technicianId: S.int('تعيين فني (اختياري)'),
        customerId: S.int('عميل موجود (اختياري)'),
        newCustomer: obj({ name: S.str('الاسم'), phone: S.str('التليفون'), address: S.str('العنوان') }, ['name', 'phone']),
        newMachine: obj({ model: S.str('الموديل'), brand: S.str('الماركة'), kind: S.str('النوع'), serialNumber: S.str('الشاسيه') }, ['model']),
      },
      ['description', 'newMachine'],
    ),
    build: (a) => ({ method: 'POST', path: '/tickets/quick', body: a }),
  },
  { name: 'ticket_assign', description: 'تعيين فني لبلاغ (إدارة/مدير فنيين).', inputSchema: obj({ id: S.int('رقم البلاغ'), technicianId: S.int('رقم الفني'), note: S.str('ملاحظة') }, ['id', 'technicianId']), build: (a) => ({ method: 'POST', path: `/tickets/${a.id}/assign`, body: rest(a, ['id']) }) },
  { name: 'ticket_route', description: 'تحويل بلاغ لمدير فنيين معيّن، أو إرجاعه للإدارة (supervisorId=null). إدارة فقط.', inputSchema: obj({ id: S.int('رقم البلاغ'), supervisorId: S.int('رقم مدير الفنيين، أو اتركه فاضي للإرجاع للإدارة') }, ['id']), build: (a) => ({ method: 'POST', path: `/tickets/${a.id}/route`, body: { supervisorId: a.supervisorId ?? null } }) },
  {
    name: 'ticket_action',
    description: 'إجراء على البلاغ: start/complete (الفني)، confirm/reopen (العميل)، close/cancel (إدارة/مدير؛ العميل يلغي بلاغ جديد). reason مطلوب مع reopen/close/cancel.',
    inputSchema: obj(
      { id: S.int('رقم البلاغ'), action: S.enum(['start', 'complete', 'confirm', 'reopen', 'close', 'cancel'], 'الإجراء'), note: S.str('ملاحظة (start/complete/confirm)'), reason: S.str('السبب (reopen/close/cancel)') },
      ['id', 'action'],
    ),
    build: (a) => {
      const withReason = ['reopen', 'close', 'cancel'].includes(a.action);
      return { method: 'POST', path: `/tickets/${a.id}/${a.action}`, body: withReason ? { reason: a.reason } : { note: a.note } };
    },
  },
  { name: 'ticket_add_note', description: 'إضافة ملاحظة على بلاغ (أي طرف مصرّح له بالبلاغ).', inputSchema: obj({ id: S.int('رقم البلاغ'), note: S.str('الملاحظة') }, ['id', 'note']), build: (a) => ({ method: 'POST', path: `/tickets/${a.id}/notes`, body: { note: a.note } }) },
  { name: 'ticket_update', description: 'تعديل بيانات بلاغ (إدارة فقط).', inputSchema: obj({ id: S.int('رقم البلاغ'), description: S.str('الوصف'), type: S.str('النوع'), images: S.arr(S.str('رابط'), 'صور') }, ['id'], true), build: (a) => ({ method: 'PATCH', path: `/tickets/${a.id}`, body: rest(a, ['id']) }) },

  // ---------- العملاء ----------
  { name: 'customer_list', description: 'قائمة العملاء (إدارة فقط).', inputSchema: obj({ search: S.str('بحث'), ...page }), build: (a) => ({ method: 'GET', path: '/customers', query: a }) },
  { name: 'customer_get', description: 'تفاصيل عميل (إدارة فقط).', inputSchema: obj({ id: S.int('رقم العميل') }, ['id']), build: (a) => ({ method: 'GET', path: `/customers/${a.id}` }) },
  { name: 'customer_create', description: 'إضافة عميل جديد (إدارة فقط).', inputSchema: obj({ name: S.str('الاسم'), phone: S.str('التليفون (11 رقم)'), password: S.str('كلمة سر مبدئية (6 حروف على الأقل)'), address: S.str('العنوان'), companyName: S.str('اسم الشركة') }, ['name', 'phone', 'password']), build: (a) => ({ method: 'POST', path: '/customers', body: a }) },
  { name: 'customer_update', description: 'تعديل بيانات عميل (إدارة فقط).', inputSchema: obj({ id: S.int('رقم العميل'), name: S.str('الاسم'), phone: S.str('التليفون'), address: S.str('العنوان'), companyName: S.str('الشركة'), active: S.bool('نشط') }, ['id']), build: (a) => ({ method: 'PATCH', path: `/customers/${a.id}`, body: rest(a, ['id']) }) },

  // ---------- الفنيين ومديري الفنيين ----------
  { name: 'technician_list', description: 'قائمة الفنيين ومديري الفنيين (إدارة فقط).', inputSchema: obj({ search: S.str('بحث'), role: S.enum(['all', 'TECHNICIAN', 'SUPERVISOR'], 'النوع'), supervisorId: S.int('فنيي مدير معيّن'), ...page }), build: (a) => ({ method: 'GET', path: '/technicians', query: a }) },
  { name: 'technician_get', description: 'تفاصيل فني/مدير فنيين (إدارة فقط).', inputSchema: obj({ id: S.int('الرقم') }, ['id']), build: (a) => ({ method: 'GET', path: `/technicians/${a.id}` }) },
  { name: 'technician_create', description: 'إضافة فني أو مدير فنيين (إدارة فقط).', inputSchema: obj({ name: S.str('الاسم'), email: S.str('الإيميل'), password: S.str('كلمة السر (6 حروف على الأقل)'), phone: S.str('التليفون'), role: S.enum(['TECHNICIAN', 'SUPERVISOR'], 'النوع'), supervisorIds: S.arr(S.int('رقم مدير'), 'مديرو الفنيين المسؤولون'), locationId: S.int('نقطة الاستلام') }, ['name', 'email', 'password']), build: (a) => ({ method: 'POST', path: '/technicians', body: a }) },
  { name: 'technician_update', description: 'تعديل فني/مدير فنيين (إدارة فقط).', inputSchema: obj({ id: S.int('الرقم'), name: S.str('الاسم'), email: S.str('الإيميل'), phone: S.str('التليفون'), active: S.bool('نشط'), trackLocation: S.bool('تتبّع الموقع'), supervisorIds: S.arr(S.int('رقم'), 'المديرون'), locationId: S.int('نقطة الاستلام') }, ['id']), build: (a) => ({ method: 'PATCH', path: `/technicians/${a.id}`, body: rest(a, ['id']) }) },

  // ---------- الماكينات ----------
  { name: 'machine_list', description: 'قائمة الماكينات. العميل يشوف ماكيناته، الإدارة الكل.', inputSchema: obj({ customerId: S.int('عميل معيّن'), search: S.str('بحث'), status: S.str('الحالة'), ...page }, [], true), build: (a) => ({ method: 'GET', path: '/machines', query: a }) },
  { name: 'machine_get', description: 'تفاصيل ماكينة.', inputSchema: obj({ id: S.int('رقم الماكينة') }, ['id']), build: (a) => ({ method: 'GET', path: `/machines/${a.id}` }) },
  { name: 'machine_create_admin', description: 'إضافة ماكينة لعميل (إدارة فقط).', inputSchema: obj({ customerId: S.int('رقم العميل'), model: S.str('الموديل'), brand: S.str('الماركة'), kind: S.str('النوع'), serialNumber: S.str('الشاسيه'), ownership: S.str('الملكية') }, ['customerId', 'model'], true), build: (a) => ({ method: 'POST', path: '/machines/admin', body: a }) },
  { name: 'machine_update', description: 'تعديل ماكينة (إدارة فقط).', inputSchema: obj({ id: S.int('رقم الماكينة') }, ['id'], true), build: (a) => ({ method: 'PATCH', path: `/machines/${a.id}`, body: rest(a, ['id']) }) },
  { name: 'machine_approve', description: 'الموافقة على ماكينة في انتظار المراجعة (إدارة فقط).', inputSchema: obj({ id: S.int('رقم الماكينة') }, ['id']), build: (a) => ({ method: 'POST', path: `/machines/${a.id}/approve` }) },
  { name: 'machine_reject', description: 'رفض ماكينة في انتظار المراجعة (إدارة فقط).', inputSchema: obj({ id: S.int('رقم الماكينة'), reason: S.str('السبب') }, ['id'], true), build: (a) => ({ method: 'POST', path: `/machines/${a.id}/reject`, body: rest(a, ['id']) }) },
  { name: 'machine_readings', description: 'قراءات عداد ماكينة.', inputSchema: obj({ id: S.int('رقم الماكينة') }, ['id']), build: (a) => ({ method: 'GET', path: `/machines/${a.id}/readings` }) },
  { name: 'machine_add_reading', description: 'تسجيل قراءة عداد لماكينة.', inputSchema: obj({ id: S.int('رقم الماكينة'), counter: S.int('قراءة العداد'), imageUrl: S.str('صورة'), notes: S.str('ملاحظات') }, ['id', 'counter']), build: (a) => ({ method: 'POST', path: `/machines/${a.id}/readings`, body: rest(a, ['id']) }) },

  // ---------- كتالوج الموديلات ----------
  { name: 'machine_model_list', description: 'كتالوج موديلات الماكينات.', inputSchema: obj({ search: S.str('بحث') }, [], true), build: (a) => ({ method: 'GET', path: '/machine-models', query: a }) },
  { name: 'machine_model_create', description: 'إضافة موديل للكتالوج (إدارة فقط).', inputSchema: obj({ brand: S.str('الماركة'), model: S.str('الموديل') }, ['model'], true), build: (a) => ({ method: 'POST', path: '/machine-models', body: a }) },

  // ---------- المخزن ----------
  { name: 'item_list', description: 'أصناف المخزن. المدير يشوف رصيد مخزنه، الإدارة المخزن الرئيسي.', inputSchema: obj({ search: S.str('بحث'), kind: S.str('النوع: PART / INK / OTHER'), includeInactive: S.enum(['true'], 'عرض الموقوفة') }), build: (a) => ({ method: 'GET', path: '/items', query: a }) },
  { name: 'item_get', description: 'تفاصيل صنف (إدارة فقط).', inputSchema: obj({ id: S.int('رقم الصنف') }, ['id']), build: (a) => ({ method: 'GET', path: `/items/${a.id}` }) },
  { name: 'item_create', description: 'إضافة صنف. الإدارة للمخزن الرئيسي، مدير الفنيين لمخزنه.', inputSchema: obj({ name: S.str('الاسم'), sku: S.str('الكود'), kind: S.enum(['PART', 'INK', 'OTHER'], 'النوع'), unit: S.str('الوحدة'), price: S.num('سعر البيع'), cost: S.num('التكلفة'), warehouseQty: S.int('الكمية الافتتاحية'), minStock: S.int('حد إعادة الطلب') }, ['name']), build: (a) => ({ method: 'POST', path: '/items', body: a }) },
  { name: 'item_update', description: 'تعديل صنف (إدارة فقط).', inputSchema: obj({ id: S.int('رقم الصنف'), name: S.str('الاسم'), sku: S.str('الكود'), kind: S.str('النوع'), unit: S.str('الوحدة'), price: S.num('السعر'), cost: S.num('التكلفة'), active: S.bool('نشط'), minStock: S.int('حد إعادة الطلب') }, ['id']), build: (a) => ({ method: 'PATCH', path: `/items/${a.id}`, body: rest(a, ['id']) }) },
  { name: 'item_adjust_stock', description: 'تعديل رصيد صنف: موجب=توريد، سالب=خصم (لازم سبب مع الخصم). الإدارة للرئيسي، المدير يضيف لمخزنه فقط.', inputSchema: obj({ id: S.int('رقم الصنف'), delta: S.int('التغيير (+/-)'), note: S.str('السبب (إجباري مع الخصم)') }, ['id', 'delta']), build: (a) => ({ method: 'POST', path: `/items/${a.id}/stock`, body: rest(a, ['id']) }) },
  { name: 'item_movements', description: 'سجل حركة المخزن الرئيسي (إدارة فقط).', inputSchema: obj({ itemId: S.int('صنف معيّن'), type: S.str('نوع الحركة'), ...page }), build: (a) => ({ method: 'GET', path: '/items/movements', query: a }) },

  // ---------- العهدة ----------
  { name: 'custody_me', description: 'عهدتي (فني/مدير فنيين).', inputSchema: obj({}), build: () => ({ method: 'GET', path: '/custody/me' }) },
  { name: 'custody_summary', description: 'ملخص عهد كل الفنيين (إدارة فقط).', inputSchema: obj({}), build: () => ({ method: 'GET', path: '/custody/summary' }) },
  { name: 'custody_technician', description: 'عهدة فني معيّن (إدارة/مدير فنيين لفريقه).', inputSchema: obj({ id: S.int('رقم الفني') }, ['id']), build: (a) => ({ method: 'GET', path: `/custody/technicians/${a.id}` }) },
  { name: 'custody_movements', description: 'حركة العهدة.', inputSchema: obj({ technicianId: S.int('فني'), itemId: S.int('صنف'), type: S.str('نوع الحركة'), ...page }), build: (a) => ({ method: 'GET', path: '/custody/movements', query: a }) },
  { name: 'custody_issue', description: 'صرف أصناف لعهدة فني. الإدارة من المخزن الرئيسي، مدير الفنيين من مخزنه لفريقه.', inputSchema: obj({ technicianId: S.int('رقم الفني'), lines: linesSchema, note: S.str('ملاحظة') }, ['technicianId', 'lines']), build: (a) => ({ method: 'POST', path: '/custody/issue', body: a }) },
  { name: 'custody_return', description: 'إرجاع أصناف من عهدة فني للمخزن الرئيسي (إدارة فقط).', inputSchema: obj({ technicianId: S.int('رقم الفني'), lines: linesSchema, note: S.str('ملاحظة') }, ['technicianId', 'lines']), build: (a) => ({ method: 'POST', path: '/custody/return', body: a }) },
  { name: 'custody_purchase', description: 'مدير الفنيين اشترى قطعة من برّه وضافها لعهدته أو لعهدة فني في فريقه.', inputSchema: obj({ itemId: S.int('صنف موجود'), name: S.str('اسم قطعة جديدة'), qty: S.int('الكمية'), price: S.num('سعر البيع'), cost: S.num('سعر الشراء'), unit: S.str('الوحدة'), note: S.str('ملاحظة'), paidFromCash: S.bool('اتدفعت من نقدية المدير'), technicianId: S.int('تضاف لعهدة فني بدل المدير') }, ['qty']), build: (a) => ({ method: 'POST', path: '/custody/purchase', body: a }) },

  // ---------- الفواتير ----------
  { name: 'invoice_list', description: 'قائمة الفواتير. العميل فواتيره، الفني فواتيره، الإدارة الكل.', inputSchema: obj({ type: S.str('النوع'), status: S.str('الحالة'), customerId: S.int('عميل'), technicianId: S.int('فني'), ticketId: S.int('بلاغ'), from: S.str('من تاريخ'), to: S.str('إلى تاريخ'), ...page }), build: (a) => ({ method: 'GET', path: '/invoices', query: a }) },
  { name: 'invoice_get', description: 'تفاصيل فاتورة.', inputSchema: obj({ id: S.int('رقم الفاتورة') }, ['id']), build: (a) => ({ method: 'GET', path: `/invoices/${a.id}` }) },
  {
    name: 'invoice_create_service',
    description: 'إنشاء فاتورة خدمة لبلاغ (فني/إدارة). البنود أصناف (itemId) أو وصف حر (description + unitPrice).',
    inputSchema: obj(
      {
        ticketId: S.int('رقم البلاغ'),
        lines: S.arr(obj({ itemId: S.int('رقم صنف'), description: S.str('وصف بند حر'), qty: S.int('الكمية'), unitPrice: S.num('سعر الوحدة'), covered: S.bool('مشمول بالضمان') }, ['qty']), 'بنود الفاتورة'),
        discount: S.num('خصم'),
        notes: S.str('ملاحظات'),
        collectNow: S.bool('تحصيل فوري'),
        paidToOffice: S.bool('اتدفع لخزنة الإدارة'),
        method: S.str('طريقة الدفع'),
      },
      ['ticketId', 'lines'],
    ),
    build: (a) => ({ method: 'POST', path: '/invoices/service', body: a }),
  },
  { name: 'invoice_pay', description: 'تسجيل دفعة على فاتورة (فني/إدارة).', inputSchema: obj({ id: S.int('رقم الفاتورة'), amount: S.num('المبلغ'), method: S.str('طريقة الدفع'), paidAt: S.str('تاريخ الدفع'), note: S.str('ملاحظة') }, ['id'], true), build: (a) => ({ method: 'POST', path: `/invoices/${a.id}/pay`, body: rest(a, ['id']) }) },
  { name: 'invoice_cancel', description: 'إلغاء فاتورة (إدارة؛ الفني لفاتورته قبل موافقة العميل).', inputSchema: obj({ id: S.int('رقم الفاتورة'), reason: S.str('السبب') }, ['id', 'reason']), build: (a) => ({ method: 'POST', path: `/invoices/${a.id}/cancel`, body: { reason: a.reason } }) },

  // ---------- النقدية ----------
  { name: 'cash_me', description: 'رصيد النقدية اللي معايا (فني/مدير فنيين).', inputSchema: obj({}), build: () => ({ method: 'GET', path: '/cash/me' }) },
  { name: 'cash_technicians', description: 'نقدية كل الفنيين (إدارة فقط).', inputSchema: obj({}), build: () => ({ method: 'GET', path: '/cash/technicians' }) },
  { name: 'cash_technician', description: 'كشف نقدية فني معيّن (إدارة/مدير فنيين).', inputSchema: obj({ id: S.int('رقم الفني') }, ['id']), build: (a) => ({ method: 'GET', path: `/cash/technicians/${a.id}` }) },
  { name: 'cash_movements', description: 'كل حركات النقدية (إدارة فقط).', inputSchema: obj({ ...page }, [], true), build: (a) => ({ method: 'GET', path: '/cash/movements', query: a }) },
  { name: 'cash_receive', description: 'مدير الفنيين يستلم نقدية من فني في فريقه.', inputSchema: obj({ technicianId: S.int('رقم الفني'), amount: S.num('المبلغ'), note: S.str('ملاحظة') }, ['technicianId', 'amount'], true), build: (a) => ({ method: 'POST', path: '/cash/receive', body: a }) },
  { name: 'cash_expense', description: 'تسجيل مصروف من النقدية (إدارة/فني/مدير فنيين).', inputSchema: obj({ amount: S.num('المبلغ'), note: S.str('الوصف') }, ['amount'], true), build: (a) => ({ method: 'POST', path: '/cash/expense', body: a }) },
  { name: 'cash_handover', description: 'تسليم نقدية للخزنة (إدارة فقط).', inputSchema: obj({}, [], true), build: (a) => ({ method: 'POST', path: '/cash/handover', body: a }) },

  // ---------- الصيانة الداخلية (الورشة) ----------
  { name: 'workshop_list', description: 'طلبات الصيانة الداخلية.', inputSchema: obj({ status: S.str('الحالة'), ...page }, [], true), build: (a) => ({ method: 'GET', path: '/workshop', query: a }) },
  { name: 'workshop_get', description: 'تفاصيل طلب صيانة داخلية.', inputSchema: obj({ id: S.int('رقم الطلب') }, ['id']), build: (a) => ({ method: 'GET', path: `/workshop/${a.id}` }) },
  { name: 'workshop_create_admin', description: 'إنشاء طلب صيانة داخلية (إدارة/مدير فنيين).', inputSchema: obj({}, [], true), build: (a) => ({ method: 'POST', path: '/workshop/admin', body: a }) },
  { name: 'workshop_action', description: 'إجراء على طلب الصيانة: accept/reject/status/cancel.', inputSchema: obj({ id: S.int('رقم الطلب'), action: S.enum(['accept', 'reject', 'status', 'cancel'], 'الإجراء'), status: S.str('الحالة الجديدة (مع status)'), reason: S.str('السبب (reject/cancel)'), note: S.str('ملاحظة') }, ['id', 'action']), build: (a) => ({ method: 'POST', path: `/workshop/${a.id}/${a.action}`, body: rest(a, ['id', 'action']) }) },
  { name: 'workshop_add_note', description: 'ملاحظة على طلب صيانة.', inputSchema: obj({ id: S.int('رقم الطلب'), note: S.str('الملاحظة') }, ['id', 'note']), build: (a) => ({ method: 'POST', path: `/workshop/${a.id}/notes`, body: { note: a.note } }) },
  { name: 'workshop_invoice', description: 'عمل فاتورة لطلب صيانة داخلية (إدارة فقط).', inputSchema: obj({ id: S.int('رقم الطلب'), lines: S.arr(obj({ itemId: S.int('صنف'), description: S.str('وصف'), qty: S.int('كمية'), unitPrice: S.num('سعر') }, ['qty']), 'البنود'), discount: S.num('خصم'), notes: S.str('ملاحظات') }, ['id', 'lines']), build: (a) => ({ method: 'POST', path: `/workshop/${a.id}/invoice`, body: rest(a, ['id']) }) },

  // ---------- نقاط الاستلام ----------
  { name: 'location_list', description: 'نقاط الاستلام/الفروع.', inputSchema: obj({ all: S.enum(['true'], 'عرض الكل') }), build: (a) => ({ method: 'GET', path: '/service-locations', query: a }) },
  { name: 'location_create', description: 'إضافة نقطة استلام (إدارة فقط).', inputSchema: obj({ name: S.str('الاسم') }, ['name'], true), build: (a) => ({ method: 'POST', path: '/service-locations', body: a }) },

  // ---------- مخازن مديري الفنيين ----------
  { name: 'supstock_summary', description: 'ملخص مخازن كل مديري الفنيين (إدارة فقط).', inputSchema: obj({}), build: () => ({ method: 'GET', path: '/supervisor-stock' }) },
  { name: 'supstock_balances', description: 'أرصدة مخزن مدير فنيين (إدارة فقط).', inputSchema: obj({ id: S.int('رقم المدير') }, ['id']), build: (a) => ({ method: 'GET', path: `/supervisor-stock/${a.id}` }) },
  { name: 'supstock_movements', description: 'حركة مخزن مدير فنيين (إدارة فقط).', inputSchema: obj({ id: S.int('رقم المدير'), ...page }, ['id']), build: (a) => ({ method: 'GET', path: `/supervisor-stock/${a.id}/movements`, query: rest(a, ['id']) }) },
  { name: 'supstock_from_main', description: 'تحويل أصناف من المخزن الرئيسي لمخزن مدير فنيين (إدارة فقط).', inputSchema: obj({ id: S.int('رقم المدير'), lines: linesSchema, note: S.str('ملاحظة') }, ['id', 'lines']), build: (a) => ({ method: 'POST', path: `/supervisor-stock/${a.id}/from-main`, body: rest(a, ['id']) }) },
  { name: 'supstock_to_main', description: 'إرجاع أصناف من مخزن مدير فنيين للمخزن الرئيسي (إدارة فقط).', inputSchema: obj({ id: S.int('رقم المدير'), lines: linesSchema, note: S.str('ملاحظة') }, ['id', 'lines']), build: (a) => ({ method: 'POST', path: `/supervisor-stock/${a.id}/to-main`, body: rest(a, ['id']) }) },
  { name: 'supstock_adjust', description: 'تسوية مخزن مدير فنيين: تالف أو جرد (إدارة فقط، لازم سبب).', inputSchema: obj({ id: S.int('رقم المدير'), itemId: S.int('رقم الصنف'), delta: S.int('التغيير (+/-)'), note: S.str('السبب') }, ['id', 'itemId', 'delta', 'note']), build: (a) => ({ method: 'POST', path: `/supervisor-stock/${a.id}/adjust`, body: rest(a, ['id']) }) },

  // ---------- الخريطة ----------
  { name: 'map_technicians', description: 'مواقع الفنيين الحالية (إدارة/مدير فنيين).', inputSchema: obj({}), build: () => ({ method: 'GET', path: '/location/technicians' }) },
  { name: 'map_sites', description: 'مواقع البلاغات المفتوحة على الخريطة.', inputSchema: obj({}), build: () => ({ method: 'GET', path: '/location/sites' }) },
  { name: 'map_trail', description: 'مسار تحرّك فني خلال ساعات (إدارة/مدير فنيين).', inputSchema: obj({ id: S.int('رقم الفني'), hours: S.int('عدد الساعات') }, ['id']), build: (a) => ({ method: 'GET', path: `/location/technicians/${a.id}/trail`, query: rest(a, ['id']) }) },
  { name: 'map_set_tracking', description: 'تشغيل/إيقاف تتبّع موقع فني (إدارة/مدير فنيين).', inputSchema: obj({ id: S.int('رقم الفني'), enabled: S.bool('تشغيل') }, ['id'], true), build: (a) => ({ method: 'POST', path: `/location/technicians/${a.id}/tracking`, body: rest(a, ['id']) }) },

  // ---------- لوحة التحكم والتقارير ----------
  { name: 'dashboard_stats', description: 'إحصائيات لوحة التحكم (إدارة فقط).', inputSchema: obj({}), build: () => ({ method: 'GET', path: '/dashboard' }) },
  { name: 'report_technicians', description: 'تقرير أداء الفنيين (إدارة فقط).', inputSchema: obj({ days: S.int('عدد الأيام') }), build: (a) => ({ method: 'GET', path: '/dashboard/technicians', query: a }) },
  { name: 'report_finance', description: 'التقرير المالي لفترة (إدارة فقط).', inputSchema: obj({ from: S.str('من تاريخ YYYY-MM-DD'), to: S.str('إلى تاريخ YYYY-MM-DD') }), build: (a) => ({ method: 'GET', path: '/dashboard/finance', query: a }) },
  { name: 'report_tickets', description: 'تقرير حركة البلاغات (إدارة فقط).', inputSchema: obj({ days: S.int('عدد الأيام') }), build: (a) => ({ method: 'GET', path: '/dashboard/tickets', query: a }) },
  { name: 'stock_value', description: 'قيمة المخزون: الرئيسي + مخازن المديرين + عهد الفنيين (إدارة فقط).', inputSchema: obj({}), build: () => ({ method: 'GET', path: '/dashboard/stock-value' }) },

  // ---------- الإشعارات ----------
  { name: 'notifications_list', description: 'إشعاراتي.', inputSchema: obj({ pageSize: S.int('عدد') }), build: (a) => ({ method: 'GET', path: '/notifications', query: a }) },
  { name: 'notification_send', description: 'إرسال إشعار (إدارة فقط).', inputSchema: obj({ title: S.str('العنوان'), body: S.str('النص') }, ['title', 'body'], true), build: (a) => ({ method: 'POST', path: '/notifications/send', body: a }) },
  { name: 'notification_team', description: 'إرسال إشعار لفريق مدير الفنيين (مدير فنيين فقط).', inputSchema: obj({ title: S.str('العنوان'), body: S.str('النص') }, ['title', 'body'], true), build: (a) => ({ method: 'POST', path: '/notifications/team', body: a }) },
];

export const TOOL_MAP: Record<string, ToolDef> = Object.fromEntries(TOOLS.map((t) => [t.name, t]));
