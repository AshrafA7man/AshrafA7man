import { BadRequestException } from '@nestjs/common';
import { Machine, MachineOwnership, MachineStatus, Prisma, PrismaClient } from '@prisma/client';

export function normalizeSerial(serial?: string | null): string | null {
  const s = (serial ?? '').trim().toUpperCase().replace(/\s+/g, '');
  return s || null;
}

/** اسم الماكينة في الإشعارات: الموديل (ورقم الشاسيه لو موجود) */
export function machineName(m: { model: string; serialNumber?: string | null }) {
  return m.serialNumber ? `${m.model} (${m.serialNumber})` : m.model;
}

/** رقم الشاسيه مطلوب للضمان بس */
export function assertSerialForOwnership(ownership: MachineOwnership, serial: string | null | undefined) {
  if (ownership !== MachineOwnership.OWNED && !serial) {
    throw new BadRequestException('رقم الشاسيه مطلوب لماكينات الضمان');
  }
}

/** الماكينة الملك تتفعّل على طول، والضمان محتاج موافقة المدير */
export function initialStatus(ownership: MachineOwnership): MachineStatus {
  return ownership === MachineOwnership.OWNED ? MachineStatus.ACTIVE : MachineStatus.PENDING;
}

/** هل الماكينة داخل فترة الضمان في تاريخ معين؟ */
export function isUnderWarranty(machine: Pick<Machine, 'ownership' | 'warrantyStart' | 'warrantyEnd'>, at = new Date()) {
  if (machine.ownership !== MachineOwnership.WARRANTY || !machine.warrantyEnd) return false;
  if (machine.warrantyStart && at < machine.warrantyStart) return false;
  return at <= machine.warrantyEnd;
}

/** الماكينة مشمولة (بنودها بدون مقابل افتراضياً): ضمان ساري */
export function isCovered(machine: Pick<Machine, 'ownership' | 'warrantyStart' | 'warrantyEnd'>, at = new Date()) {
  return isUnderWarranty(machine, at);
}

export function validateWarranty(start?: string | null, end?: string | null) {
  if (!end) throw new BadRequestException('تاريخ نهاية الضمان مطلوب');
  if (start && new Date(start) > new Date(end)) {
    throw new BadRequestException('تاريخ بداية الضمان بعد تاريخ نهايته');
  }
}

/** العداد مبيرجعش لورا: لازم يكون >= آخر قراءة مسجلة */
export async function assertCounterNotBack(prisma: PrismaClient | Prisma.TransactionClient, machineId: number, counter: number) {
  const last = await prisma.meterReading.findFirst({ where: { machineId }, orderBy: { createdAt: 'desc' } });
  if (last && counter < last.counter) {
    throw new BadRequestException(`قراءة العداد (${counter}) أقل من آخر قراءة مسجلة (${last.counter})`);
  }
}
