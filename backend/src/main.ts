import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { ValidationError } from 'class-validator';
import { AppModule } from './app.module';
import { PrismaExceptionFilter } from './common/prisma-exception.filter';
import { CSRF_HEADER, CSRF_VALUE, readCookie, SESSION_COOKIE } from './common/session';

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
          'script-src': ["'self'"],
          // الرسومات البيانية والخرايط بتحط style جوه العناصر
          'style-src': ["'self'", "'unsafe-inline'"],
          'img-src': ["'self'", 'data:', 'blob:', 'https://*.tile.openstreetmap.org'],
          'font-src': ["'self'", 'data:'],
          'connect-src': ["'self'"],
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
      crossOriginResourcePolicy: { policy: 'same-origin' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );
  // CORS: مقفول افتراضياً (اللوحة على نفس الدومين، وتطبيقات الموبايل مش محتاجاه).
  // لو احتجت دومين تاني: CORS_ORIGINS=https://a.com,https://b.com
  const origins = (process.env.CORS_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
  if (origins.length) app.enableCors({ origin: origins, credentials: true });
  // حماية CSRF لجلسة الكوكي: أي تعديل لازم يبقى معاه هيدر مخصوص (المواقع التانية متقدرش تبعته)
  app.use((req: Request, res: Response, next: NextFunction) => {
    const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (unsafe && !req.headers.authorization && readCookie(req, SESSION_COOKIE) && req.headers[CSRF_HEADER] !== CSRF_VALUE) {
      res.status(403).json({ statusCode: 403, message: 'الطلب مرفوض (حماية الجلسة)' });
      return;
    }
    next();
  });
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new PrismaExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      exceptionFactory: (errors) => new BadRequestException(firstMessage(errors)),
    }),
  );
  const port = Number(process.env.PORT) || 3000;
  await app.listen(port, '0.0.0.0');
  console.log(`API شغال على http://localhost:${port}/api`);
}
bootstrap();
