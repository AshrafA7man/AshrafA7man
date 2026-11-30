# توثيق الـ API

- العنوان الأساسي: `/api`
- كل الطلبات (ما عدا المذكور إنه عام) محتاجة الهيدر `Authorization: Bearer <token>`
- الأخطاء بترجع بالشكل `{ "statusCode": 400, "message": "رسالة بالعربي" }`
- المبالغ بترجع كنص (مثلاً `"1300.00"`) عشان الدقة
- القوائم بتقبل `page` و `pageSize` وبترجع `{ items, total, page, pageSize, pages }`

الأدوار: **A** = مدير، **T** = فني، **C** = عميل

## الدخول والحساب
| الطريقة | المسار | مين | الوصف |
|---|---|---|---|
| POST | `/auth/login` | عام | `{ identifier, password }`. الـ identifier إيميل (مدير / فني) أو رقم تليفون (عميل) |
| POST | `/auth/register` | عام | تسجيل عميل: `{ name, phone, password, address?, companyName?, machines: [...] }` وماكينة واحدة على الأقل |
| GET | `/auth/me` | الكل | بيانات المستخدم. لو `mustChangePassword = true` لازم التطبيق يطلب تغيير كلمة السر |
| PATCH | `/auth/me` | الكل | تعديل الاسم والعنوان |
| POST | `/auth/change-password` | الكل | `{ currentPassword, newPassword }` |
| POST | `/uploads` | عام | رفع صورة (multipart، الحقل `file`)، وبيرجع `{ url }` |

بيانات الماكينة في التسجيل: `{ model, serialNumber, ownership: OWNED|WARRANTY|RENTAL, brand?, location?, testSheetUrl?, counter? }`
- `OWNED` بتتفعّل على طول
- `WARRANTY` و `RENTAL` بتبقى `PENDING` لحد ما المدير يوافق

## الفنيين والعملاء (A)
| الطريقة | المسار | الوصف |
|---|---|---|
| POST | `/technicians` | `{ name, email, password, phone? }`. الفني لازم يغيّر كلمة السر أول دخول |
| GET | `/technicians` | القائمة مع عدد البلاغات المفتوحة والرصيد النقدي |
| GET | `/technicians/:id` | التفاصيل + العهدة |
| PATCH | `/technicians/:id` | تعديل البيانات، و `active: false` لإيقاف الحساب |
| POST | `/technicians/:id/reset-password` | `{ password }` |
| GET/POST/PATCH | `/customers`، `/customers/:id` | نفس الفكرة للعملاء |

## الماكينات
| الطريقة | المسار | مين | الوصف |
|---|---|---|---|
| GET | `/machines` | الكل | العميل بيشوف ماكيناته بس. فلاتر: `status, ownership, customerId, search` |
| GET | `/machines/:id` | الكل | التفاصيل + العقد + آخر قراءات + `underWarranty` |
| GET | `/machines/by-serial/:serial` | A, T | البحث برقم الشاسيه |
| POST | `/machines` | C | العميل يضيف ماكينة |
| POST | `/machines/admin` | A | إضافة ماكينة لعميل (بتتفعّل على طول) |
| PATCH | `/machines/:id` | A | تعديل |
| POST | `/machines/:id/approve` | A | الموافقة. للضمان: `{ warrantyStart, warrantyEnd }`. للإيجار: `{ contract: { baseFee, baseCopies, extraCopyPrice, initialCounter, startDate } }` |
| POST | `/machines/:id/reject` | A | `{ reason }` |
| GET | `/machines/:id/readings` | الكل | قراءات العداد |
| POST | `/machines/:id/readings` | الكل | رفع ورقة تست: `{ counter, imageUrl?, notes?, ticketId? }` |

## البلاغات
الحالات: `NEW` ← `ASSIGNED` ← `IN_PROGRESS` ← `DONE` ← `CLOSED`، أو `CANCELLED`

| الطريقة | المسار | مين | الوصف |
|---|---|---|---|
| GET | `/tickets` | الكل | كل واحد بيشوف بلاغاته. فلاتر: `status, scope=open\|closed, type, technicianId, customerId, machineId, search` |
| GET | `/tickets/:id` | الكل | التفاصيل + سجل الأحداث + الفواتير |
| POST | `/tickets` | الكل | `{ type: MAINTENANCE\|INK, machineId \| serialNumber, description, images?, testSheetUrl?, counter?, technicianId? }`. لو الفني هو اللي عمله، بيتعيّن له تلقائياً |
| POST | `/tickets/:id/assign` | A | `{ technicianId }`، وبيبعت إشعار للفني والعميل |
| POST | `/tickets/:id/start` | T | بدء العمل |
| POST | `/tickets/:id/complete` | T | إنهاء العمل وإرسال الفاتورة للعميل. لازم يكون فيه فاتورة غير ملغية على البلاغ |
| POST | `/tickets/:id/confirm` | C | "إتمام وموافقة": البلاغ يتقفل وكل فواتيره تتعلّم `customerApprovedAt` |
| POST | `/tickets/:id/reopen` | C | `{ reason }`: اعتراض على الشغل أو الفاتورة، فيرجع للفني |
| POST | `/tickets/:id/close` | A | إغلاق يدوي `{ reason }` |
| POST | `/tickets/:id/cancel` | A, C | `{ reason }`. العميل يقدر يلغي بس لو البلاغ لسه `NEW` |
| POST | `/tickets/:id/notes` | الكل | ملاحظة `{ reason }` |
| PATCH | `/tickets/:id` | A | تعديل النوع أو الوصف |

## المخزن والعهدة
| الطريقة | المسار | مين | الوصف |
|---|---|---|---|
| GET/POST/PATCH | `/items` | A | الأصناف `{ name, price, sku?, kind: PART\|INK\|OTHER, unit?, warehouseQty? }` |
| POST | `/items/:id/stock` | A | `{ delta }`: موجب للتوريد وسالب للخصم |
| POST | `/custody/issue` | A | صرف للفني `{ technicianId, lines: [{ itemId, qty }] }` |
| POST | `/custody/return` | A | مرتجع للمخزن (نفس الشكل) |
| GET | `/custody/me` | T | عهدتي |
| GET | `/custody/technicians/:id` | A | عهدة فني |
| GET | `/custody/movements` | A, T | سجل الحركات: `ISSUE`، `RETURN`، `CONSUME`، `REVERSE` |

## الفواتير
| الطريقة | المسار | مين | الوصف |
|---|---|---|---|
| GET | `/invoices` | الكل | كل واحد بيشوف فواتيره، ومعاها `totals` حسب الحالة |
| GET | `/invoices/:id` | الكل | التفاصيل |
| POST | `/invoices/service` | T, A | فاتورة صيانة / حبر (التفاصيل تحت) |
| GET | `/invoices/rental-preview?machineId=` | A | حساب مقترح لفاتورة الإيجار من آخر قراءة |
| POST | `/invoices/rental` | A | `{ machineId, previousCounter, currentCounter, periodStart, periodEnd, baseFee?, baseCopies?, extraCopyPrice?, extraLines?, discount?, notes? }` |
| POST | `/invoices/:id/pay` | T, A | تسجيل الدفع. الفني يقدر يسجّله بس بعد موافقة العميل، والمبلغ بيتسجل في عهدته النقدية |
| POST | `/invoices/:id/cancel` | A, T | `{ reason }`: الأصناف ترجع لعهدة الفني والتحصيل يتلغي. الفني يقدر يلغي فاتورته بس لو العميل لسه موافقش عليها ومتحصّلتش |

**فاتورة الصيانة:** `{ ticketId, lines: [...], discount?, notes?, collectNow? }`
- بند صنف `{ itemId, qty }`: بيتخصم من عهدة الفني، وسعره سعر الصنف (المدير بس يقدر يغيّر السعر)
- بند خدمة `{ description, qty, unitPrice }`: مصنعية أو زيارة
- `covered`: البند مشمول بالضمان أو العقد، وده بيخلي سعره صفر. لو مش محدد، بيتحدد على حسب الماكينة (ضمان ساري أو إيجار). الفني ميقدرش يخلي بند مجاني على ماكينة مش مشمولة
- لو الكمية في العهدة مش كفاية، الفاتورة كلها بتترفض ومفيش أي حاجة بتتغير
- `collectNow: true` (للمدير بس): المبلغ اتحصّل كاش عن طريق الفني المتعيّن، فالفاتورة بتبقى مدفوعة وبيتسجل المبلغ عليه. الفني بيسجّل التحصيل بعد موافقة العميل من `/invoices/:id/pay`
- فاتورة إجماليها صفر بتتعلّم مدفوعة تلقائياً

**حساب الإيجار:** النسخ = العداد الحالي − العداد السابق. الإجمالي = المبلغ الثابت + (النسخ الزيادة عن الأساسي × سعر النسخة الزيادة)

## العهدة النقدية
| الطريقة | المسار | مين | الوصف |
|---|---|---|---|
| GET | `/cash/me` | T | رصيدي وحركاتي |
| GET | `/cash/technicians` | A | رصيد كل الفنيين |
| GET | `/cash/technicians/:id` | A | كشف حساب فني |
| POST | `/cash/handover` | A | استلام فلوس من الفني `{ technicianId, amount, note? }`، وميقدرش يكون أكبر من الرصيد |

## الإشعارات
| الطريقة | المسار | الوصف |
|---|---|---|
| GET | `/notifications` | القائمة + عدد غير المقروء `unread` |
| POST | `/notifications/:id/read` | تعليم إشعار كمقروء |
| POST | `/notifications/read-all` | تعليم الكل كمقروء |
| POST | `/notifications/device-token` | تسجيل توكن Firebase للجهاز `{ token }` |
| DELETE | `/notifications/device-token/:token` | عند تسجيل الخروج |

الإشعار بيحمل `data: { type: ticket|machine|invoice|custody|cash|customer, id }`، والتطبيق بيستخدمها عشان يفتح الشاشة المناسبة.

## لوحة التحكم
`GET /dashboard` (A): البلاغات حسب الحالة، الماكينات المنتظرة الموافقة، الفواتير غير المدفوعة، تحصيل الشهر، الفلوس اللي مع الفنيين، والأصناف اللي رصيدها قليل.
