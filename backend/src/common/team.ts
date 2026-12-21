import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Prisma, PrismaClient, Role } from '@prisma/client';
import { AuthUser } from './auth.decorators';

type Db = PrismaClient | Prisma.TransactionClient;

/** الحسابات اللي ممكن يبقى معاها نقدية أو عهدة قطع غيار */
export const HOLDER_ROLES: Role[] = [Role.TECHNICIAN, Role.SUPERVISOR];

export const isSupervisor = (u: AuthUser) => u.role === Role.SUPERVISOR;

/** فني شغال في فريق مدير الفنيين ده */
export async function teamMember(db: Db, supervisorId: number, technicianId: number) {
  const tech = await db.user.findFirst({
    where: { id: technicianId, role: Role.TECHNICIAN, deletedAt: null },
    include: { supervisors: { where: { id: supervisorId }, select: { id: true } } },
  });
  if (!tech) throw new BadRequestException('الفني غير موجود');
  if (!tech.supervisors.length) throw new ForbiddenException('الفني ده مش في فريقك');
  return tech;
}

/** نقطة الاستلام اللي مدير الفنيين مسئول عنها */
export async function supervisorLocation(db: Db, supervisorId: number) {
  const u = await db.user.findUnique({ where: { id: supervisorId }, select: { locationId: true } });
  return u?.locationId ?? null;
}
