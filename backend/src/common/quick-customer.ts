import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { MachineStatus, Prisma, PrismaClient, Role } from '@prisma/client';
import { randomInt } from 'crypto';
import { hashPassword } from '../auth/auth.service';
import { checkCatalogId } from '../machine-models/machine-models.module';
import { normalizeSerial } from '../machines/machine.helpers';
import { normalizePhone, PHONE_REGEX } from './phone';
import { QuickCustomerDto, QuickMachineDto } from '../tickets/tickets.dto';

export interface QuickInput {
  customerId?: number;
  newCustomer?: QuickCustomerDto;
  newMachine: QuickMachineDto;
}

/**
 * عميل موجود أو جديد + ماكينة جديدة (البلاغ السريع والاستلام في الورشة).
 * التحقق بيحصل الأول برة الـ transaction، والإنشاء جواها.
 */
export async function prepareQuick(prisma: PrismaClient, dto: QuickInput) {
  if (!dto.customerId && !dto.newCustomer) throw new BadRequestException('اختار العميل أو اكتب بيانات عميل جديد');
  let phone: string | null = null;
  if (dto.newCustomer) {
    phone = normalizePhone(dto.newCustomer.phone);
    if (!PHONE_REGEX.test(phone)) throw new BadRequestException('رقم التليفون لازم يكون 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015');
    if (await prisma.user.findUnique({ where: { phone } })) throw new ConflictException('رقم التليفون مستخدم بالفعل');
  } else {
    const c = await prisma.user.findFirst({ where: { id: dto.customerId, role: Role.CUSTOMER } });
    if (!c) throw new NotFoundException('العميل غير موجود');
  }
  const serialNumber = normalizeSerial(dto.newMachine.serialNumber);
  await checkCatalogId(prisma, dto.newMachine.catalogId);
  if (serialNumber && (await prisma.machine.findUnique({ where: { serialNumber } }))) {
    throw new ConflictException('رقم الشاسيه مسجل بالفعل');
  }
  // كلمة سر مؤقتة بتتولد على السيرفر وبترجع مرة واحدة بس
  const password = dto.newCustomer ? String(randomInt(10_000_000, 99_999_999)) : null;
  const passwordHash = password ? await hashPassword(password) : null;
  return { phone, serialNumber, password, passwordHash };
}

export async function createQuick(tx: Prisma.TransactionClient, dto: QuickInput, prep: Awaited<ReturnType<typeof prepareQuick>>) {
  let customerId = dto.customerId!;
  if (dto.newCustomer) {
    const c = await tx.user.create({
      data: {
        role: Role.CUSTOMER,
        name: dto.newCustomer.name.trim(),
        phone: prep.phone,
        address: dto.newCustomer.address || null,
        passwordHash: prep.passwordHash!,
        mustChangePassword: true,
      },
    });
    customerId = c.id;
  }
  const machine = await tx.machine.create({
    data: {
      customerId, brand: dto.newMachine.brand || null, model: dto.newMachine.model.trim(), kind: dto.newMachine.kind,
      catalogId: dto.newMachine.catalogId ?? null, serialNumber: prep.serialNumber,
      ownership: 'OWNED', status: MachineStatus.ACTIVE,
    },
  });
  return { customerId, machine };
}
