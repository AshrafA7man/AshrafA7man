import { BadRequestException } from '@nestjs/common';
import { Machine, MachineOwnership, MachineStatus, Prisma, PrismaClient } from '@prisma/client';
import { ContractDto } from './machine.dto';

export function normalizeSerial(serial?: string | null): string | null {
  const s = (serial ?? '').trim().toUpperCase().replace(/\s+/g, '');
  return s || null;
}

/** اسم الماكينة في الإشعارات: الموديل (ورقم الشاسيه لو موجود) */
export function machineName(m: { model: string; serialNumber?: string | null }) {
  return m.serialNumber ? `${m.model} (${m.serialNumber})` : m.model;
}

/** رقم الشاسيه مطلوب للضمان والإيجار بس */
export function assertSerialForOwnership(ownership: MachineOwnership, serial: string | null | undefined) {
  if (ownership !== MachineOwnership.OWNED && !serial) {
    throw new BadRequestException('رقم الشاسيه مطلوب لماكينات الضمان والإيجار');
  }
}

/** الماكينة الملك تتفعّل على طول، والضمان والإيجار محتاجين موافقة المدير */
export function initialStatus(ownership: MachineOwnership): MachineStatus {
  return ownership === MachineOwnership.OWNED ? MachineStatus.ACTIVE : MachineStatus.PENDING;
}

/** هل الماكينة داخل فترة الضمان في تاريخ معين؟ */
export function isUnderWarranty(machine: Pick<Machine, 'ownership' | 'warrantyStart' | 'warrantyEnd'>, at = new Date()) {
  if (machine.ownership !== MachineOwnership.WARRANTY || !machine.warrantyEnd) return false;
  if (machine.warrantyStart && at < machine.warrantyStart) return false;
  return at <= machine.warrantyEnd;
}

/** الماكينة مشمولة (بنودها بدون مقابل افتراضياً): ضمان ساري أو عقد إيجار */
export function isCovered(machine: Pick<Machine, 'ownership' | 'warrantyStart' | 'warrantyEnd'>, at = new Date()) {
  return machine.ownership === MachineOwnership.RENTAL || isUnderWarranty(machine, at);
}

export function contractData(c: ContractDto) {
  if (c.endDate && new Date(c.endDate) < new Date(c.startDate)) {
    throw new BadRequestException('تاريخ نهاية العقد قبل تاريخ بدايته');
  }
  return {
    baseFee: c.baseFee,
    baseCopies: c.baseCopies,
    extraCopyPrice: c.extraCopyPrice,
    initialCounter: c.initialCounter ?? 0,
    startDate: new Date(c.startDate),
    endDate: c.endDate ? new Date(c.endDate) : null,
  };
}

export function validateWarranty(start?: string | null, end?: string | null) {
  if (!end) throw new BadRequestException('تاريخ نهاية الضمان مطلوب');
  if (start && new Date(start) > new Date(end)) {
    throw new BadRequestException('تاريخ بداية الضمان بعد تاريخ نهايته');
  }
}

/** العداد مبيرجعش لورا: لازم يكون >= عداد بداية العقد وآخر قراءة وعداد آخر فاتورة إيجار */
export async function assertCounterNotBack(prisma: PrismaClient | Prisma.TransactionClient, machineId: number, counter: number) {
  const [contract, last, lastInvoice] = await Promise.all([
    prisma.rentalContract.findUnique({ where: { machineId } }),
    prisma.meterReading.findFirst({ where: { machineId }, orderBy: { createdAt: 'desc' } }),
    prisma.invoice.findFirst({
      where: { machineId, type: 'RENTAL', status: { not: 'CANCELLED' }, currentCounter: { not: null } },
      orderBy: { currentCounter: 'desc' },
    }),
  ]);
  const floors: [number, string][] = [];
  if (contract) floors.push([contract.initialCounter, 'عداد بداية العقد']);
  if (last) floors.push([last.counter, 'آخر قراءة مسجلة']);
  if (lastInvoice?.currentCounter != null) floors.push([lastInvoice.currentCounter, `عداد آخر فاتورة إيجار (#${lastInvoice.number})`]);
  const floor = floors.sort((a, b) => b[0] - a[0])[0];
  if (floor && counter < floor[0]) {
    throw new BadRequestException(`قراءة العداد (${counter}) أقل من ${floor[1]} (${floor[0]})`);
  }
}
