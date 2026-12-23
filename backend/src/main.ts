import 'reflect-metadata';
import { BadRequestException, RequestMethod, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { existsSync } from 'fs';
import { resolve } from 'path';
import { ValidationError } from 'class-validator';
import { AppModule } from './app.module';
import { PrismaExceptionFilter } from './common/prisma-exception.filter';

function firstMessage(errors: ValidationError[]): string {
  for (const e of errors) {
    if (e.constraints) return Object.values(e.constraints)[0];
    if (e.children?.length) {
      const m = firstMessage(e.children);
      if (m) return m;
    }
  }
  return 'البيانات المرسلة غير صحيحة';
}

async function bootstrap() {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET غير محدد في ملف .env');
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // السيستم ورا nginx (وDocker): نصدّق X-Forwarded-For من الشبكات الداخلية بس، عشان الـ IP الحقيقي
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'default-src': ["'self'"],
          // نسخة المتصفح من التطبيقات (Flutter) بتشغّل محرك الرسم WebAssembly
          // + زرار "الدخول بحساب جوجل" (Google Identity Services)
          'script-src': ["'self'", "'wasm-unsafe-eval'", 'https://accounts.google.com/gsi/client'],
          // الرسومات البيانية والخرايط بتحط style جوه العناصر
          'style-src': ["'self'", "'unsafe-inline'", 'https://accounts.google.com/gsi/style'],
          'frame-src': ["'self'", 'https://accounts.google.com/gsi/'],
          'img-src': ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org', 'https://*.tile.openstreetmap.org'],
          // Flutter بيجيب خطوط احتياطية (رموز/إيموجي) من Google Fonts لو احتاجها
          'font-src': ["'self'", 'data:', 'https://fonts.gstatic.com'],
          'connect-src': ["'self'", 'https://fonts.gstatic.com', 'https://tile.openstreetmap.org', 'https://accounts.google.com/gsi/'],
          'frame-ancestors': ["'none'"],
          'object-src': ["'none'"],
          'base-uri': ["'self'"],
          'form-action': ["'self'"],
          'upgrade-insecure-requests': null,
        },
      },
      // HSTS بيتبعت بس على HTTPS (المتصفح بيتجاهله على HTTP)
      strictTransportSecurity: { maxAge: 31536000, includeSubDomains: false },
      crossOriginEmbedderPolicy: false,
      // نافذة اختيار حساب جوجل لازم تقدر ترجع النتيجة للصفحة
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      crossOriginResourcePolicy: { policy: 'same-origin' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );
  // CORS: مقفول افتراضياً (اللوحة على نفس الدومين، وتطبيقات الموبايل مش محتاجاه).
  // لو احتجت دومين تاني: CORS_ORIGINS=https://a.com,https://b.com
  const origins = (process.env.CORS_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
  if (origins.length) app.enableCors({ origin: origins, credentials: true });
  // حماية CSRF لجلسة الكوكي: الكوكي مبيتقريش غير مع هيدر لوحة الإدارة (شوف jwt.strategy.ts).
  // طلب من غير الهيدر بيتعامل كأنه من غير تسجيل دخول، فالتسجيل والدخول من تطبيق العميل شغالين
  // حتى لو المتصفح فيه جلسة مدير مفتوحة.
  // مسارات اكتشاف OAuth لازم تكون على الجذر (من غير /api) عشان عملاء الـ MCP يلاقوها
  app.setGlobalPrefix('api', {
    exclude: [
      { path: '.well-known/oauth-authorization-server', method: RequestMethod.GET },
      { path: '.well-known/oauth-protected-resource', method: RequestMethod.GET },
      { path: '.well-known/oauth-protected-resource/*', method: RequestMethod.GET },
    ],
  });
  app.useGlobalFilters(new PrismaExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      exceptionFactory: (errors) => new BadRequestException(firstMessage(errors)),
    }),
  );
  const port = Number(process.env.PORT) || 3000;
  // نسخة المتصفح (PWA) من تطبيق العملاء والفنيين: /customer/app و /technician/app
  // (صفحة كل تطبيق والـ manifest جايين من لوحة الإدارة المبنية)
  const webappsDir = resolve(process.env.WEBAPPS_DIR || '../webapps');
  if (existsSync(webappsDir)) {
    app.useStaticAssets(webappsDir, {
      index: 'index.html',
      // ملفات Flutter أسماءها ثابتة، فلازم المتصفح يتأكد من النسخة كل مرة (ETag بيخليها سريعة)
      setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache'),
    });
  }

  await app.listen(port, '0.0.0.0');
  console.log(`API شغال على http://localhost:${port}/api`);
}
bootstrap();
