import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Role } from '@prisma/client';
import * as fs from 'fs';
import * as admin from 'firebase-admin';
import { PrismaService } from '../prisma/prisma.service';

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
      this.logger.log('Firebase Push مفعّل');
    } catch (e) {
      this.logger.error(`تعذّر تهيئة Firebase: ${(e as Error).message}`);
    }
  }

  async notifyUsers(userIds: number[], payload: NotifyPayload) {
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
      await this.sendPush(ids, payload);
    } catch (e) {
      this.logger.error(`فشل إرسال إشعار: ${(e as Error).message}`);
    }
  }

  async notifyAdmins(payload: NotifyPayload) {
    const admins = await this.prisma.user.findMany({
      where: { role: Role.ADMIN, active: true },
      select: { id: true },
    });
    await this.notifyUsers(admins.map((a) => a.id), payload);
  }

  private async sendPush(userIds: number[], payload: NotifyPayload) {
    if (!this.messaging) return;
    const tokens = await this.prisma.deviceToken.findMany({
      where: { userId: { in: userIds } },
      select: { token: true },
    });
    if (tokens.length === 0) return;
    const res = await this.messaging.sendEachForMulticast({
      tokens: tokens.map((t) => t.token),
      notification: { title: payload.title, body: payload.body },
      data: payload.data,
      android: { priority: 'high', notification: { sound: 'default', channelId: 'default' } },
    });
    // حذف التوكنات اللي مبقتش صالحة
    const invalid: string[] = [];
    res.responses.forEach((r, i) => {
      const code = r.error?.code;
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
  }
}
