import {
  BadRequestException, ConflictException, Injectable, UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { MachineOwnership, Role, User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { LoginLimiter } from './login-limiter';
import { normalizePhone, PHONE_REGEX } from '../common/phone';
import { publicUserSelect } from '../common/user-select';
import { assertSerialForOwnership, initialStatus, normalizeSerial } from '../machines/machine.helpers';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { ChangePasswordDto, LoginDto, RegisterCustomerDto, UpdateProfileDto } from './auth.dto';

export const hashPassword = (p: string) => bcrypt.hash(p, 10);

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private notifications: NotificationsService,
  ) {}

  private token(user: Pick<User, 'id' | 'role' | 'name'>) {
    return this.jwt.sign({ sub: user.id, role: user.role, name: user.name });
  }

  private limiter = new LoginLimiter();

  async login(dto: LoginDto, ip = 'unknown') {
    const id = dto.identifier.trim();
    const account = id.includes('@') ? id.toLowerCase() : normalizePhone(id);
    this.limiter.check(ip, account);
    const user = id.includes('@')
      ? await this.prisma.user.findUnique({ where: { email: account } })
      : await this.prisma.user.findUnique({ where: { phone: account } });
    if (!user || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      this.limiter.fail(ip, account);
      throw new UnauthorizedException('بيانات الدخول غير صحيحة');
    }
    this.limiter.success(account);
    if (!user.active) throw new UnauthorizedException('الحساب موقوف، تواصل مع الإدارة');
    const profile = await this.me(user.id);
    return { token: this.token(user), user: profile };
  }

  /** تسجيل عميل جديد برقم التليفون مع ماكينة واحدة على الأقل */
  async registerCustomer(dto: RegisterCustomerDto) {
    const phone = normalizePhone(dto.phone);
    if (!PHONE_REGEX.test(phone)) throw new BadRequestException('رقم التليفون لازم يكون 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015');
    if (await this.prisma.user.findUnique({ where: { phone } })) {
      throw new ConflictException('رقم التليفون مسجل بالفعل');
    }

    const serials = dto.machines.map((m) => normalizeSerial(m.serialNumber));
    dto.machines.forEach((m, i) => assertSerialForOwnership(m.ownership, serials[i]));
    const given = serials.filter((s): s is string => !!s);
    if (new Set(given).size !== given.length) {
      throw new BadRequestException('في رقم شاسيه مكرر في الماكينات');
    }
    const existing = await this.prisma.machine.findMany({
      where: { serialNumber: { in: given } },
      select: { serialNumber: true },
    });
    if (existing.length) {
      throw new ConflictException(`رقم الشاسيه مسجل بالفعل: ${existing.map((e) => e.serialNumber).join('، ')}`);
    }

    const passwordHash = await hashPassword(dto.password);
    const user = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          role: Role.CUSTOMER,
          name: dto.name.trim(),
          phone,
          passwordHash,
          address: dto.address,
          companyName: dto.companyName,
          customerType: dto.customerType,
          customerTypeOther: dto.customerType === 'OTHER' ? dto.customerTypeOther?.trim() : null,
        },
      });
      for (const [i, m] of dto.machines.entries()) {
        const machine = await tx.machine.create({
          data: {
            customerId: u.id,
            brand: m.brand,
            model: m.model.trim(),
            serialNumber: serials[i],
            ownership: m.ownership,
            status: initialStatus(m.ownership),
            location: m.location,
            ...(m.lat != null && m.lng != null ? { lat: m.lat, lng: m.lng, locationSetAt: new Date() } : {}),
            notes: m.notes,
            testSheetUrl: m.testSheetUrl,
          },
        });
        if (m.counter !== undefined) {
          await tx.meterReading.create({
            data: { machineId: machine.id, counter: m.counter, imageUrl: m.testSheetUrl, uploadedById: u.id, notes: 'قراءة التسجيل' },
          });
        }
      }
      return u;
    });

    const pending = dto.machines.filter((m) => m.ownership !== MachineOwnership.OWNED).length;
    await this.notifications.notifyAdmins({
      title: 'عميل جديد',
      body: pending
        ? `${user.name} سجّل وعنده ${pending} ماكينة في انتظار الموافقة`
        : `${user.name} سجّل في التطبيق`,
      data: { type: 'customer', id: String(user.id) },
    });

    return { token: this.token(user), user: await this.me(user.id) };
  }

  me(userId: number) {
    return this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: publicUserSelect });
  }

  async changePassword(userId: number, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await bcrypt.compare(dto.currentPassword, user.passwordHash))) {
      throw new BadRequestException('كلمة السر الحالية غير صحيحة');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword(dto.newPassword), mustChangePassword: false },
    });
    return { ok: true };
  }

  updateProfile(userId: number, dto: UpdateProfileDto) {
    const data = { ...dto };
    if (data.customerType && data.customerType !== 'OTHER') data.customerTypeOther = null as unknown as undefined;
    return this.prisma.user.update({ where: { id: userId }, data, select: publicUserSelect });
  }
}
