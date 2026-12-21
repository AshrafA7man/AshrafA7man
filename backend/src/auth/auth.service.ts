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
import { checkCatalogId } from '../machine-models/machine-models.module';
import { PrismaService } from '../prisma/prisma.service';
import { ChangePasswordDto, LoginDto, RegisterCustomerDto, UpdateProfileDto } from './auth.dto';
import { GOOGLE_CLIENT_KEY, GoogleVerifier } from './google-verifier';

export const hashPassword = (p: string) => bcrypt.hash(p, 10);

/** حساب اتعمل بجوجل ومعندوش كلمة سر (مفيش كلمة سر تطابق القيمة دي) */
const NO_PASSWORD = '';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private notifications: NotificationsService,
    private google: GoogleVerifier,
  ) {}

  token(user: Pick<User, 'id' | 'role' | 'name' | 'sessionVersion'>) {
    return this.jwt.sign({ sub: user.id, role: user.role, name: user.name, v: user.sessionVersion });
  }

  /** تجديد الجلسة: التطبيق بيطلب توكن جديد كل ما يتفتح، فطول ما بيستخدمه مش هيتطلب منه كلمة السر */
  async refreshToken(userId: number) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return { token: this.token(user) };
  }

  async googleConfig() {
    const ids = await this.google.clientIds();
    return { enabled: ids.length > 0, clientId: ids[0] ?? null };
  }

  /** المدير بيحط رقم تعريف جوجل من صفحة الإعدادات (فاضي = إيقاف) */
  async setGoogleClientId(value: string) {
    const v = value.trim();
    if (v && !/^[\w.-]+\.apps\.googleusercontent\.com$/.test(v)) {
      throw new BadRequestException('رقم التعريف لازم ينتهي بـ .apps.googleusercontent.com');
    }
    if (v) {
      await this.prisma.appSetting.upsert({ where: { key: GOOGLE_CLIENT_KEY }, create: { key: GOOGLE_CLIENT_KEY, value: v }, update: { value: v } });
    } else {
      await this.prisma.appSetting.deleteMany({ where: { key: GOOGLE_CLIENT_KEY } });
    }
    this.google.invalidate();
    return this.googleConfig();
  }

  /**
   * الدخول بجوجل. لو الحساب مش مربوط بعميل، بيرجع needsRegistration
   * والتطبيق يكمّل التسجيل (رقم التليفون والماكينات) بنفس التوكن.
   */
  async googleLogin(idToken: string) {
    const g = await this.google.verify(idToken);
    const user = await this.prisma.user.findUnique({ where: { googleId: g.sub } });
    if (!user || user.deletedAt) {
      return { needsRegistration: true, name: g.name ?? '', email: g.email ?? '' };
    }
    if (!user.active) throw new UnauthorizedException('الحساب موقوف، تواصل مع الإدارة');
    if (g.email && g.email !== user.googleEmail) {
      await this.prisma.user.update({ where: { id: user.id }, data: { googleEmail: g.email } });
    }
    return { token: this.token(user), user: await this.me(user.id) };
  }

  async linkGoogle(userId: number, idToken: string) {
    const g = await this.google.verify(idToken);
    const other = await this.prisma.user.findUnique({ where: { googleId: g.sub } });
    if (other && other.id !== userId) {
      throw new ConflictException('حساب جوجل ده مربوط بحساب تاني');
    }
    return this.prisma.user.update({
      where: { id: userId },
      data: { googleId: g.sub, googleEmail: g.email ?? null },
      select: publicUserSelect,
    });
  }

  async unlinkGoogle(userId: number) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.passwordHash === NO_PASSWORD) {
      throw new BadRequestException('اعمل كلمة سر الأول، عشان تقدر تدخل من غير جوجل');
    }
    return this.prisma.user.update({
      where: { id: userId },
      data: { googleId: null, googleEmail: null },
      select: publicUserSelect,
    });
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
    const google = dto.googleIdToken ? await this.google.verify(dto.googleIdToken) : null;
    if (!google && !dto.password) throw new BadRequestException('كلمة السر مطلوبة');
    if (google && (await this.prisma.user.findUnique({ where: { googleId: google.sub } }))) {
      throw new ConflictException('حساب جوجل ده مربوط بحساب تاني، ادخل بيه على طول');
    }
    const phone = normalizePhone(dto.phone);
    if (!PHONE_REGEX.test(phone)) throw new BadRequestException('رقم التليفون لازم يكون 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015');
    if (await this.prisma.user.findUnique({ where: { phone } })) {
      throw new ConflictException(google
        ? 'رقم التليفون ده مسجل بالفعل. ادخل بكلمة السر واربط جوجل من صفحة حسابي، أو كلم الإدارة لو نسيتها'
        : 'رقم التليفون مسجل بالفعل');
    }

    const serials = dto.machines.map((m) => normalizeSerial(m.serialNumber));
    dto.machines.forEach((m, i) => assertSerialForOwnership(m.ownership, serials[i]));
    for (const m of dto.machines) await checkCatalogId(this.prisma, m.catalogId);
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

    const passwordHash = dto.password ? await hashPassword(dto.password) : NO_PASSWORD;
    const user = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          role: Role.CUSTOMER,
          name: dto.name.trim(),
          phone,
          passwordHash,
          googleId: google?.sub,
          googleEmail: google?.email,
          address: dto.address,
          companyName: dto.companyName,
        },
      });
      for (const [i, m] of dto.machines.entries()) {
        const machine = await tx.machine.create({
          data: {
            customerId: u.id,
            brand: m.brand,
            model: m.model.trim(),
            kind: m.kind,
            catalogId: m.catalogId ?? null,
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

  async me(userId: number) {
    const [user, pw] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { ...publicUserSelect, location: { select: { id: true, name: true } }, supervisors: { where: { deletedAt: null }, select: { id: true, name: true } } },
      }),
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { passwordHash: true } }),
    ]);
    return { ...user, hasPassword: pw.passwordHash !== NO_PASSWORD };
  }

  async changePassword(userId: number, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.passwordHash !== NO_PASSWORD && !(await bcrypt.compare(dto.currentPassword ?? '', user.passwordHash))) {
      throw new BadRequestException('كلمة السر الحالية غير صحيحة');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword(dto.newPassword), mustChangePassword: false },
    });
    return { ok: true };
  }

  updateProfile(userId: number, dto: UpdateProfileDto) {
    return this.prisma.user.update({ where: { id: userId }, data: { ...dto }, select: publicUserSelect });
  }
}
