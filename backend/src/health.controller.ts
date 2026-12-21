import { Controller, Get } from '@nestjs/common';
import { Public } from './common/auth.decorators';
import { PrismaService } from './prisma/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private prisma: PrismaService) {}

  @Public() @Get()
  async health() {
    await this.prisma.$queryRaw`SELECT 1`;
    return { ok: true, time: new Date().toISOString() };
  }

  /** آخر نسخة APK منشورة (من version.json في الـ release)، لصفحة التحميل. */
  @Public() @Get('app-version')
  async appVersion() {
    const now = Date.now();
    if (cached && now - cached.at < 5 * 60_000) return cached.data;
    try {
      const res = await fetch(`${RELEASE_URL}/version.json?t=${now}`, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(String(res.status));
      const j = (await res.json()) as { build?: unknown; minBuild?: unknown; date?: unknown };
      const data = { build: Number(j.build) || null, minBuild: Number(j.minBuild) || null, date: typeof j.date === 'string' ? j.date : null };
      cached = { at: now, data };
      return data;
    } catch {
      return cached?.data ?? { build: null, minBuild: null, date: null };
    }
  }
}

const RELEASE_URL = 'https://github.com/AshrafA7man/AshrafA7man/releases/download/apps';
let cached: { at: number; data: { build: number | null; minBuild: number | null; date: string | null } } | null = null;
