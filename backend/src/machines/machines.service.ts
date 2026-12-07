import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { MachineOwnership, MachineStatus, Prisma, Role } from '@prisma/client';
import { AuthUser } from '../common/auth.decorators';
import { pageArgs, paged } from '../common/pagination';
import { briefUserSelect } from '../common/user-select';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AdminCreateMachineDto, ApproveMachineDto, MachineLocationDto, MachineQuery, NewMachineDto, UpdateMachineDto,
} from './machine.dto';
import { assertCounterNotBack, assertSerialForOwnership, contractData, initialStatus, isUnderWarranty, machineName, normalizeSerial, validateWarranty } from './machine.helpers';
import { NewReadingDto } from './reading.dto';

const OWNERSHIP_AR: Record<MachineOwnership, string> = {
  OWNED: 'ملك', WARRANTY: 'ضمان', RENTAL: 'إيجار',
};

@Injectable()
export class MachinesService {
  constructor(private prisma: PrismaService, private notifications: NotificationsService) {}

  private withComputed<T extends { ownership: MachineOwnership; warrantyStart: Date | null; warrantyEnd: Date | null }>(m: T) {
    return { ...m, underWarranty: isUnderWarranty(m) };
  }

  async list(user: AuthUser, q: MachineQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.MachineWhereInput = {};
    if (user.role === Role.CUSTOMER) where.customerId = user.id;
    else if (q.customerId) where.customerId = q.customerId;
    if (q.status) where.status = q.status;
    if (q.ownership) where.ownership = q.ownership;
    if (q.search) {
      where.OR = [
        { serialNumber: { contains: q.search.trim(), mode: 'insensitive' } },
        { model: { contains: q.search, mode: 'insensitive' } },
        { brand: { contains: q.search, mode: 'insensitive' } },
        { customer: { name: { contains: q.search, mode: 'insensitive' } } },
        { customer: { phone: { contains: q.search } } },
      ];
    }
    const [items, total] = await Promise.all([
      this.prisma.machine.findMany({
        where,
        include: { customer: { select: briefUserSelect }, contract: true },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.machine.count({ where }),
    ]);
    return paged(items.map((m) => this.withComputed(m)), total, page, pageSize);
  }

  async get(user: AuthUser, id: number) {
    const m = await this.prisma.machine.findUnique({
      where: { id },
      include: {
        customer: { select: { ...briefUserSelect, address: true, companyName: true } },
        contract: true,
        meterReadings: { orderBy: { createdAt: 'desc' }, take: 10, include: { uploadedBy: { select: briefUserSelect } } },
      },
    });
    if (!m) throw new NotFoundException('الماكينة غير موجودة');
    if (user.role === Role.CUSTOMER && m.customerId !== user.id) throw new ForbiddenException();
    return this.withComputed(m);
  }

  async bySerial(serial: string) {
    const sn = normalizeSerial(serial);
    if (!sn) throw new NotFoundException('مفيش ماكينة بالرقم ده');
    const m = await this.prisma.machine.findUnique({
      where: { serialNumber: sn },
      include: { customer: { select: { ...briefUserSelect, address: true } }, contract: true },
    });
    if (!m) throw new NotFoundException('مفيش ماكينة بالرقم ده');
    return this.withComputed(m);
  }

  private async assertSerialFree(serial: string | null, exceptId?: number) {
    if (!serial) return;
    const m = await this.prisma.machine.findUnique({ where: { serialNumber: serial } });
    if (m && m.id !== exceptId) throw new ConflictException('رقم الشاسيه مسجل بالفعل');
  }

  /** العميل يضيف ماكينة جديدة */
  async customerAdd(user: AuthUser, dto: NewMachineDto) {
    const serialNumber = normalizeSerial(dto.serialNumber);
    assertSerialForOwnership(dto.ownership, serialNumber);
    await this.assertSerialFree(serialNumber);
    const machine = await this.prisma.$transaction(async (tx) => {
      const m = await tx.machine.create({
        data: {
          customerId: user.id,
          brand: dto.brand,
          model: dto.model.trim(),
          serialNumber,
          ownership: dto.ownership,
          status: initialStatus(dto.ownership),
          location: dto.location,
          ...(dto.lat != null && dto.lng != null ? { lat: dto.lat, lng: dto.lng, locationSetAt: new Date() } : {}),
          notes: dto.notes,
          testSheetUrl: dto.testSheetUrl,
        },
      });
      if (dto.counter !== undefined) {
        await tx.meterReading.create({
          data: { machineId: m.id, counter: dto.counter, imageUrl: dto.testSheetUrl, uploadedById: user.id },
        });
      }
      return m;
    });
    if (machine.status === MachineStatus.PENDING) {
      await this.notifications.notifyAdmins({
        title: 'ماكينة في انتظار الموافقة',
        body: `${user.name} أضاف ماكينة ${OWNERSHIP_AR[machine.ownership]}: ${machineName(machine)}`,
        data: { type: 'machine', id: String(machine.id) },
      });
    }
    return machine;
  }

  /** المدير يضيف ماكينة لعميل وتتفعّل مباشرة */
  async adminCreate(dto: AdminCreateMachineDto) {
    const serialNumber = normalizeSerial(dto.serialNumber);
    assertSerialForOwnership(dto.ownership, serialNumber);
    await this.assertSerialFree(serialNumber);
    const customer = await this.prisma.user.findFirst({ where: { id: dto.customerId, role: Role.CUSTOMER } });
    if (!customer) throw new NotFoundException('العميل غير موجود');
    this.validateOwnershipData(dto.ownership, dto.warrantyStart, dto.warrantyEnd, !!dto.contract);
    return this.prisma.machine.create({
      data: {
        customerId: dto.customerId,
        brand: dto.brand,
        model: dto.model.trim(),
        serialNumber,
        ownership: dto.ownership,
        status: MachineStatus.ACTIVE,
        location: dto.location,
        notes: dto.notes,
        testSheetUrl: dto.testSheetUrl,
        warrantyStart: dto.warrantyStart ? new Date(dto.warrantyStart) : null,
        warrantyEnd: dto.warrantyEnd ? new Date(dto.warrantyEnd) : null,
        contract: dto.contract ? { create: contractData(dto.contract) } : undefined,
      },
      include: { contract: true },
    });
  }

  private validateOwnershipData(ownership: MachineOwnership, wStart?: string | null, wEnd?: string | null, hasContract = false) {
    if (ownership === MachineOwnership.WARRANTY) validateWarranty(wStart, wEnd);
    if (ownership === MachineOwnership.RENTAL && !hasContract) {
      throw new BadRequestException('بيانات عقد الإيجار مطلوبة');
    }
  }

  async approve(id: number, dto: ApproveMachineDto) {
    const m = await this.prisma.machine.findUnique({ where: { id }, include: { contract: true } });
    if (!m) throw new NotFoundException('الماكينة غير موجودة');
    if (m.status === MachineStatus.ACTIVE) throw new BadRequestException('الماكينة مفعّلة بالفعل');
    const ownership = dto.ownership ?? m.ownership;
    assertSerialForOwnership(ownership, m.serialNumber);
    this.validateOwnershipData(ownership, dto.warrantyStart, dto.warrantyEnd, !!dto.contract || !!m.contract);

    const updated = await this.prisma.machine.update({
      where: { id },
      data: {
        ownership,
        status: MachineStatus.ACTIVE,
        rejectReason: null,
        warrantyStart: ownership === MachineOwnership.WARRANTY && dto.warrantyStart ? new Date(dto.warrantyStart) : undefined,
        warrantyEnd: ownership === MachineOwnership.WARRANTY && dto.warrantyEnd ? new Date(dto.warrantyEnd) : undefined,
        contract:
          ownership === MachineOwnership.RENTAL && dto.contract
            ? { upsert: { create: contractData(dto.contract), update: contractData(dto.contract) } }
            : undefined,
      },
      include: { contract: true },
    });
    await this.notifications.notifyUsers([m.customerId], {
      title: 'تمت الموافقة على الماكينة',
      body: `تم تفعيل ماكينة ${machineName(m)} كـ ${OWNERSHIP_AR[ownership]}. تقدر تطلب صيانة أو حبر دلوقتي`,
      data: { type: 'machine', id: String(id) },
    });
    return updated;
  }

  async reject(id: number, reason: string) {
    const m = await this.prisma.machine.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('الماكينة غير موجودة');
    const updated = await this.prisma.machine.update({
      where: { id },
      data: { status: MachineStatus.REJECTED, rejectReason: reason },
    });
    await this.notifications.notifyUsers([m.customerId], {
      title: 'تم رفض طلب الماكينة',
      body: `ماكينة ${machineName(m)}: ${reason}`,
      data: { type: 'machine', id: String(id) },
    });
    return updated;
  }

  async update(id: number, dto: UpdateMachineDto) {
    const m = await this.prisma.machine.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('الماكينة غير موجودة');
    // نص فاضي = مسح رقم الشاسيه (مسموح للملك بس)
    const serialNumber = dto.serialNumber === undefined ? undefined : normalizeSerial(dto.serialNumber);
    assertSerialForOwnership(dto.ownership ?? m.ownership, serialNumber === undefined ? m.serialNumber : serialNumber);
    if (serialNumber) await this.assertSerialFree(serialNumber, id);
    const { contract, warrantyStart, warrantyEnd, ...rest } = dto;
    return this.prisma.machine.update({
      where: { id },
      data: {
        ...rest,
        serialNumber,
        warrantyStart: warrantyStart === undefined ? undefined : warrantyStart ? new Date(warrantyStart) : null,
        warrantyEnd: warrantyEnd === undefined ? undefined : warrantyEnd ? new Date(warrantyEnd) : null,
        contract: contract ? { upsert: { create: contractData(contract), update: contractData(contract) } } : undefined,
      },
      include: { contract: true },
    });
  }

  // ---------- قراءات العداد (ورقة التست) ----------
  async readings(user: AuthUser, machineId: number) {
    await this.get(user, machineId);
    return this.prisma.meterReading.findMany({
      where: { machineId },
      orderBy: { createdAt: 'desc' },
      include: { uploadedBy: { select: briefUserSelect } },
    });
  }

  /**
   * تحديد موقع الماكينة على الخريطة: العميل صاحبها، أو المدير، أو فني عنده بلاغ مفتوح عليها
   * (الفني ممكن يصحّح الموقع وهو عند العميل).
   */
  async setLocation(user: AuthUser, id: number, dto: MachineLocationDto | null) {
    const m = await this.prisma.machine.findUnique({ where: { id }, select: { id: true, customerId: true } });
    if (!m) throw new NotFoundException('الماكينة غير موجودة');
    if (user.role === Role.CUSTOMER && m.customerId !== user.id) throw new ForbiddenException();
    if (user.role === Role.TECHNICIAN) {
      const t = await this.prisma.ticket.findFirst({
        where: { machineId: id, technicianId: user.id, status: { in: ['ASSIGNED', 'IN_PROGRESS', 'DONE'] } },
        select: { id: true },
      });
      if (!t) throw new ForbiddenException('تقدر تحدد موقع الماكينة بس لو عليها بلاغ متعيّن لك');
    }
    const data = dto
      ? { lat: dto.lat, lng: dto.lng, locationSetAt: new Date(), ...(dto.location !== undefined ? { location: dto.location.trim() || null } : {}) }
      : { lat: null, lng: null, locationSetAt: null };
    return this.prisma.machine.update({
      where: { id },
      data,
      select: { id: true, lat: true, lng: true, location: true, locationSetAt: true },
    });
  }

  async addReading(user: AuthUser, machineId: number, dto: NewReadingDto) {
    const machine = await this.get(user, machineId);
    if (user.role === Role.CUSTOMER && machine.status !== MachineStatus.ACTIVE) {
      throw new BadRequestException('الماكينة لسه مش مفعّلة');
    }
    await assertCounterNotBack(this.prisma, machineId, dto.counter);
    if (dto.ticketId) {
      const t = await this.prisma.ticket.findUnique({ where: { id: dto.ticketId } });
      if (!t || t.machineId !== machineId) throw new BadRequestException('البلاغ لا يخص هذه الماكينة');
    }
    const reading = await this.prisma.meterReading.create({
      data: {
        machineId,
        counter: dto.counter,
        imageUrl: dto.imageUrl,
        notes: dto.notes,
        ticketId: dto.ticketId,
        uploadedById: user.id,
      },
    });
    if (user.role !== Role.ADMIN && machine.ownership === MachineOwnership.RENTAL) {
      await this.notifications.notifyAdmins({
        title: 'قراءة عداد جديدة',
        body: `${machineName(machine)}: ${dto.counter} - ${machine.customer.name}`,
        data: { type: 'machine', id: String(machineId) },
      });
    }
    return reading;
  }

  /**
   * حذف ماكينة نهائياً مع بلاغاتها وقراءات العداد والعقد.
   * لو عليها فواتير (حتى الملغية) مينفعش تتمسح عشان الحسابات: تتوقف بدل كده.
   */
  async remove(id: number) {
    const m = await this.prisma.machine.findUnique({ where: { id }, include: { _count: { select: { invoices: true, tickets: true } } } });
    if (!m) throw new NotFoundException('الماكينة غير موجودة');
    if (m._count.invoices > 0) {
      throw new ConflictException(`الماكينة عليها ${m._count.invoices} فاتورة، فمينفعش تتمسح عشان الحسابات تفضل مظبوطة. غيّر حالتها لـ "موقوفة" بدل الحذف.`);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.meterReading.deleteMany({ where: { machineId: id } });
      await tx.ticket.deleteMany({ where: { machineId: id } });
      await tx.machine.delete({ where: { id } });
    });
    return { deleted: true, tickets: m._count.tickets };
  }

}
