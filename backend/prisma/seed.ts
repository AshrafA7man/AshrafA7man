/**
 * ينشئ أول حساب مدير من ADMIN_EMAIL و ADMIN_PASSWORD.
 * ولو SEED_DEMO=true بيضيف بيانات تجريبية (فني، عميل، ماكينات، أصناف).
 */
import { ItemKind, MachineOwnership, MachineStatus, PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import 'dotenv/config';

const prisma = new PrismaClient();

async function main() {
  const email = (process.env.ADMIN_EMAIL || 'admin@example.com').toLowerCase();
  const password = process.env.ADMIN_PASSWORD || 'Admin@12345';
  const existing = await prisma.user.findUnique({ where: { email } });
  if (!existing) {
    await prisma.user.create({
      data: { role: Role.ADMIN, name: 'المدير', email, passwordHash: await bcrypt.hash(password, 10) },
    });
    console.log(`تم إنشاء حساب المدير: ${email}`);
  } else {
    console.log(`حساب المدير موجود بالفعل: ${email}`);
  }

  if (process.env.SEED_DEMO !== 'true') return;
  if (await prisma.user.findUnique({ where: { email: 'tech@example.com' } })) {
    console.log('البيانات التجريبية موجودة بالفعل');
    return;
  }
  const hash = await bcrypt.hash('123456', 10);
  const tech = await prisma.user.create({
    data: { role: Role.TECHNICIAN, name: 'محمد الفني', email: 'tech@example.com', phone: '01000000001', passwordHash: hash },
  });
  const customer = await prisma.user.create({
    data: { role: Role.CUSTOMER, name: 'شركة النور', phone: '01100000000', passwordHash: hash, address: 'القاهرة - مدينة نصر', customerType: 'COMMERCIAL' },
  });
  const now = new Date();
  const nextYear = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());
  await prisma.machine.create({
    data: { customerId: customer.id, brand: 'Canon', model: 'iR 2520', serialNumber: 'CN-1001', ownership: MachineOwnership.WARRANTY, status: MachineStatus.ACTIVE, warrantyStart: now, warrantyEnd: nextYear },
  });
  await prisma.machine.create({
    data: {
      customerId: customer.id, brand: 'Ricoh', model: 'MP 2014', serialNumber: 'RC-2002', ownership: MachineOwnership.RENTAL, status: MachineStatus.ACTIVE,
      contract: { create: { baseFee: 1000, baseCopies: 1000, extraCopyPrice: 1.5, initialCounter: 10000, startDate: now } },
    },
  });
  await prisma.machine.create({
    data: { customerId: customer.id, brand: 'HP', model: 'LaserJet M402', serialNumber: 'HP-3003', ownership: MachineOwnership.OWNED, status: MachineStatus.ACTIVE },
  });
  const items = await Promise.all([
    prisma.item.create({ data: { name: 'حبر Canon C-EXV33', sku: 'INK-CEXV33', kind: ItemKind.INK, unit: 'علبة', price: 850, warehouseQty: 40 } }),
    prisma.item.create({ data: { name: 'حبر Ricoh 2014', sku: 'INK-R2014', kind: ItemKind.INK, unit: 'علبة', price: 600, warehouseQty: 30 } }),
    prisma.item.create({ data: { name: 'درام يونت', sku: 'DRUM-01', kind: ItemKind.PART, price: 1500, warehouseQty: 10 } }),
    prisma.item.create({ data: { name: 'سلندر حراري', sku: 'FUSER-01', kind: ItemKind.PART, price: 2200, warehouseQty: 5 } }),
    prisma.item.create({ data: { name: 'بكرة سحب ورق', sku: 'ROLLER-01', kind: ItemKind.PART, price: 250, warehouseQty: 50 } }),
  ]);
  console.log(`بيانات تجريبية: فني tech@example.com / عميل 01100000000 (كلمة السر 123456)، ${items.length} أصناف`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
