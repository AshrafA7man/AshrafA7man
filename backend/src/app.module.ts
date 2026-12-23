import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ServeStaticModule } from '@nestjs/serve-static';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { existsSync } from 'fs';
import { resolve } from 'path';
import { AuthModule } from './auth/auth.module';
import { CashModule } from './cash/cash.module';
import { JwtAuthGuard, RolesGuard } from './common/guards';
import { CustodyModule } from './custody/custody.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { HealthController } from './health.controller';
import { SupervisorStockModule } from './stock/supervisor-stock.module';
import { InvoicesModule } from './invoices/invoices.module';
import { ItemsModule } from './items/items.module';
import { LocationModule } from './location/location.module';
import { McpModule } from './mcp/mcp.module';
import { INTERNAL_HEADER, INTERNAL_SECRET } from './mcp/internal-secret';
import { MachineModelsModule } from './machine-models/machine-models.module';
import { PurgeModule } from './purge/purge.module';
import { MachinesModule } from './machines/machines.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PrismaModule } from './prisma/prisma.service';
import { TicketsModule } from './tickets/tickets.module';
import { uploadDir, UploadsModule } from './uploads/uploads.module';
import { UsersModule } from './users/users.module';
import { WorkshopModule } from './workshop/workshop.module';

/** لوحة الإدارة المبنية (admin-web/dist) بتتخدم من نفس السيرفر لو موجودة */
const adminDir = resolve(process.env.ADMIN_WEB_DIR || '../admin-web/dist');
const adminStatic = existsSync(resolve(adminDir, 'index.html'))
  ? [ServeStaticModule.forRoot({ rootPath: adminDir, exclude: ['/api/(.*)', '/uploads/(.*)'] })]
  : [];

@Module({
  imports: [
    SupervisorStockModule,
    ConfigModule.forRoot({ isGlobal: true }),
    // حد عام لعدد الطلبات لكل IP (حماية من إساءة الاستخدام). مقفول في بيئة الاختبار.
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 600 }],
      // مقفول في الاختبار، ومتجاهَل للنداءات الداخلية من الـ MCP (ترويسة سرية عشوائية لكل تشغيل)
      skipIf: (ctx) => {
        if (process.env.NODE_ENV === 'test') return true;
        const req = ctx.switchToHttp().getRequest();
        return req?.headers?.[INTERNAL_HEADER] === INTERNAL_SECRET;
      },
    }),
    ServeStaticModule.forRoot({
      rootPath: resolve(uploadDir()),
      serveRoot: '/uploads',
      serveStaticOptions: { index: false, fallthrough: false },
    }),
    ...adminStatic,
    PrismaModule,
    NotificationsModule,
    AuthModule,
    UsersModule,
    MachinesModule,
    MachineModelsModule,
    PurgeModule,
    TicketsModule,
    ItemsModule,
    CustodyModule,
    InvoicesModule,
    CashModule,
    WorkshopModule,
    DashboardModule,
    LocationModule,
    UploadsModule,
    McpModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
