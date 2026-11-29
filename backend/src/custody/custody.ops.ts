import { BadRequestException } from '@nestjs/common';
import { CustodyMovementType, Prisma } from '@prisma/client';

type Tx = Prisma.TransactionClient;

/**
 * عمليات العهدة داخل transaction. كل الخصومات بتستخدم تحديث مشروط
 * (الكمية >= المطلوب) عشان لو حصل طلبين في نفس اللحظة ميطلعش رصيد بالسالب.
 */

export async function decrementWarehouse(tx: Tx, itemId: number, qty: number, itemName: string) {
  const res = await tx.item.updateMany({
    where: { id: itemId, warehouseQty: { gte: qty } },
    data: { warehouseQty: { decrement: qty } },
  });
  if (res.count === 0) throw new BadRequestException(`رصيد المخزن لا يكفي للصنف: ${itemName}`);
}

export async function incrementCustody(tx: Tx, technicianId: number, itemId: number, qty: number) {
  await tx.custodyBalance.upsert({
    where: { technicianId_itemId: { technicianId, itemId } },
    create: { technicianId, itemId, qty },
    update: { qty: { increment: qty } },
  });
}

export async function decrementCustody(tx: Tx, technicianId: number, itemId: number, qty: number, itemName: string) {
  const res = await tx.custodyBalance.updateMany({
    where: { technicianId, itemId, qty: { gte: qty } },
    data: { qty: { decrement: qty } },
  });
  if (res.count === 0) throw new BadRequestException(`الكمية في العهدة لا تكفي للصنف: ${itemName}`);
}

export async function recordMovement(
  tx: Tx,
  data: { technicianId: number; itemId: number; type: CustodyMovementType; qty: number; createdById: number; invoiceId?: number; note?: string },
) {
  await tx.custodyMovement.create({ data });
}
