import { BadRequestException } from '@nestjs/common';
import { Machine, MachineOwnership, MachineStatus } from '@prisma/client';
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
