import { BadRequestException } from '@nestjs/common';
import { Prisma, PrismaClient, StockMoveType } from '@prisma/client';
import { NotificationsService } from '../notifications/notifications.service';

type Tx = Prisma.TransactionClient;

/** صنف عدّى حد إعادة الطلب نزولاً (في المخزن الرئيسي أو مخزن مدير) */
export type LowAlert = { itemId: number; name: string; unit: string; qty: number; min: number; supervisorId?: number };

/** هل الحركة دي نزّلت الرصيد لحد إعادة الطلب أو أقل (أول مرة بس عشان التنبيه ميتكررش) */
export function crossed(before: number, after: number, min: number) {
  return min > 0 && after <= min && before > min;
}

/**
 * أي تغيير في رصيد المخزن الرئيسي بيعدّي من هنا: بيحدّث الرصيد (الخصم مشروط
 * عشان ميبقاش بالسالب) وبيسجّل الحركة في سجل المخزن. بيرجّع تنبيه لو الصنف قرب يخلص.
 */
export async function changeMainStock(
  tx: Tx,
  d: { itemId: number; delta: number; type: StockMoveType; createdById?: number | null; userId?: number | null; invoiceId?: number | null; note?: string | null; itemName?: string; errorMessage?: string },
): Promise<LowAlert | null> {
  if (d.delta < 0) {
    const r = await tx.item.updateMany({ where: { id: d.itemId, warehouseQty: { gte: -d.delta } }, data: { warehouseQty: { increment: d.delta } } });
    if (r.count === 0) throw new BadRequestException(d.errorMessage ?? `رصيد المخزن لا يكفي للصنف: ${d.itemName ?? ''}`.trim());
  } else if (d.delta > 0) {
    await tx.item.update({ where: { id: d.itemId }, data: { warehouseQty: { increment: d.delta } } });
  }
  const item = await tx.item.findUniqueOrThrow({ where: { id: d.itemId }, select: { name: true, unit: true, warehouseQty: true, minStock: true } });
  await tx.stockMovement.create({
    data: {
      itemId: d.itemId, type: d.type, qty: d.delta, balance: item.warehouseQty,
      userId: d.userId ?? null, invoiceId: d.invoiceId ?? null, note: d.note || null, createdById: d.createdById ?? null,
    },
  });
  return crossed(item.warehouseQty - d.delta, item.warehouseQty, item.minStock)
    ? { itemId: d.itemId, name: item.name, unit: item.unit, qty: item.warehouseQty, min: item.minStock }
    : null;
}

const line = (a: LowAlert) => `${a.name}: باقي ${a.qty} ${a.unit}`;

/** تنبيه النقص: المخزن الرئيسي للإدارة، ومخزن المدير للمدير نفسه وللإدارة */
export async function notifyLowStock(prisma: PrismaClient | Tx, notifications: NotificationsService, alerts: (LowAlert | null | undefined)[]) {
  const list = alerts.filter((a): a is LowAlert => !!a);
  if (!list.length) return;
  try {
    const main = list.filter((a) => !a.supervisorId);
    if (main.length) {
      await notifications.notifyAdmins({
        title: main.length === 1 ? `${main[0].name} قرب يخلص من المخزن` : `${main.length} أصناف قربت تخلص من المخزن`,
        body: main.map(line).join('، ').slice(0, 200),
        data: { type: 'item' },
      });
    }
    const bySup = new Map<number, LowAlert[]>();
    for (const a of list) if (a.supervisorId) bySup.set(a.supervisorId, [...(bySup.get(a.supervisorId) ?? []), a]);
    for (const [supId, items] of bySup) {
      const sup = await prisma.user.findUnique({ where: { id: supId }, select: { name: true } });
      const body = items.map(line).join('، ').slice(0, 200);
      await notifications.notifyUsers([supId], {
        title: items.length === 1 ? `${items[0].name} قرب يخلص من مخزنك` : `${items.length} أصناف قربت تخلص من مخزنك`,
        body,
        data: { type: 'stock' },
      });
      await notifications.notifyAdmins({ title: `مخزن ${sup?.name ?? 'مدير الفنيين'} محتاج تزويد`, body, data: { type: 'technician', id: String(supId) } });
    }
  } catch {
    // التنبيه مش أساسي: ميوقّفش العملية
  }
}
