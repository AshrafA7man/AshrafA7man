import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Role } from '@prisma/client';
import * as fs from 'fs';
import * as admin from 'firebase-admin';
import { PrismaService } from '../prisma/prisma.service';

export interface PushResult {
  firebase: boolean;
  devices: number;
  success: number;
  failure: number;
  errors: Record<string, number>;
}

export interface NotifyPayload {
  title: string;
  body: string;
  data?: Record<string, string>;
}

/**
 * يحفظ الإشعار في قاعدة البيانات ويرسله Push عن طريق Firebase
 * (لو ملف حساب الخدمة موجود). فشل الإرسال لا يوقف العملية الأساسية.
 */
@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger(NotificationsService.name);
  private messaging: admin.messaging.Messaging | null = null;
  /** مشروع Firebase اللي ملف حساب الخدمة تبعه (للتشخيص) */
  projectId: string | null = null;
  initError: string | null = null;

  constructor(private prisma: PrismaService) {}

  onModuleInit() {
    const path = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
    if (!path) {
      this.logger.warn('FIREBASE_SERVICE_ACCOUNT_PATH غير محدد: الإشعارات ستُحفظ فقط بدون Push');
      return;
    }
    try {
      const serviceAccount = JSON.parse(fs.readFileSync(path, 'utf8'));
      const app = admin.apps.length
        ? admin.app()
        : admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
      this.messaging = app.messaging();
      this.projectId = serviceAccount.project_id ?? null;
      this.logger.log(`Firebase Push مفعّل (المشروع: ${this.projectId})`);
    } catch (e) {
      this.initError = (e as Error).message;
      this.logger.error(`تعذّر تهيئة Firebase: ${this.initError}`);
    }
  }

  get pushEnabled() {
    return this.messaging !== null;
  }

  async notifyUsers(userIds: number[], payload: NotifyPayload): Promise<PushResult | undefined> {
    const ids = [...new Set(userIds.filter((x) => Number.isInteger(x)))];
    if (ids.length === 0) return;
    try {
      await this.prisma.notification.createMany({
        data: ids.map((userId) => ({
          userId,
          title: payload.title,
          body: payload.body,
          data: payload.data ?? undefined,
        })),
      });
      return await this.sendPush(ids, payload);
    } catch (e) {
      this.logger.error(`فشل إرسال إشعار: ${(e as Error).message}`);
      return { firebase: this.pushEnabled, devices: 0, success: 0, failure: 1, errors: { [(e as Error).message]: 1 } };
    }
  }

  async notifyAdmins(payload: NotifyPayload) {
    const admins = await this.prisma.user.findMany({
      where: { role: Role.ADMIN, active: true },
      select: { id: true },
    });
    await this.notifyUsers(admins.map((a) => a.id), payload);
  }

  /** كل مديرين الفنيين (مثلاً بلاغ جديد من عميل محتاج يتوزّع) */
  async notifySupervisors(payload: NotifyPayload) {
    const sups = await this.prisma.user.findMany({ where: { role: Role.SUPERVISOR, active: true, deletedAt: null }, select: { id: true } });
    await this.notifyUsers(sups.map((u) => u.id), payload);
  }

  /** مديرين الفنيين المسئولين عن الفني ده (لو ليه) */
  async notifySupervisorOf(technicianId: number | null | undefined, payload: NotifyPayload) {
    if (!technicianId) return;
    const t = await this.prisma.user.findUnique({ where: { id: technicianId }, select: { supervisors: { where: { deletedAt: null }, select: { id: true } } } });
    if (t?.supervisors.length) await this.notifyUsers(t.supervisors.map((s) => s.id), payload);
  }

  /** مديرين الفنيين المسئولين عن نقطة الاستلام دي */
  async notifyLocationSupervisors(locationId: number, payload: NotifyPayload) {
    const sups = await this.prisma.user.findMany({ where: { role: Role.SUPERVISOR, locationId, active: true, deletedAt: null }, select: { id: true } });
    await this.notifyUsers(sups.map((u) => u.id), payload);
  }

  async sendPush(userIds: number[], payload: NotifyPayload): Promise<PushResult> {
    const result: PushResult = { firebase: this.pushEnabled, devices: 0, success: 0, failure: 0, errors: {} };
    if (!this.messaging) return result;
    const tokens = await this.prisma.deviceToken.findMany({
      where: { userId: { in: userIds } },
      select: { token: true },
    });
    result.devices = tokens.length;
    if (tokens.length === 0) return result;
    const res = await this.messaging.sendEachForMulticast({
      tokens: tokens.map((t) => t.token),
      notification: { title: payload.title, body: payload.body },
      data: payload.data,
      android: { priority: 'high', notification: { sound: 'default' } },
    });
    // حذف التوكنات اللي مبقتش صالحة
    const invalid: string[] = [];
    result.success = res.successCount;
    result.failure = res.failureCount;
    res.responses.forEach((r, i) => {
      const code = r.error?.code;
      if (r.error) {
        const key = `${code ?? 'unknown'}: ${r.error.message}`.slice(0, 200);
        result.errors[key] = (result.errors[key] ?? 0) + 1;
      }
      if (
        code === 'messaging/registration-token-not-registered' ||
        code === 'messaging/invalid-registration-token'
      ) {
        invalid.push(tokens[i].token);
      }
    });
    if (invalid.length) {
      await this.prisma.deviceToken.deleteMany({ where: { token: { in: invalid } } });
    }
    if (res.failureCount) this.logger.warn(`Push: ${res.successCount} نجح، ${res.failureCount} فشل ${JSON.stringify(result.errors)}`);
    return result;
  }
}
