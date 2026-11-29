import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Response } from 'express';

/** تحويل أخطاء قاعدة البيانات الشائعة لرسائل عربية مفهومة */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter {
  catch(e: Prisma.PrismaClientKnownRequestError, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const map: Record<string, [number, string]> = {
      P2002: [HttpStatus.CONFLICT, 'القيمة مسجلة بالفعل'],
      P2025: [HttpStatus.NOT_FOUND, 'العنصر غير موجود'],
      P2003: [HttpStatus.BAD_REQUEST, 'العنصر مرتبط ببيانات أخرى'],
    };
    const [status, message] = map[e.code] ?? [HttpStatus.INTERNAL_SERVER_ERROR, 'حدث خطأ في قاعدة البيانات'];
    res.status(status).json({ statusCode: status, message });
  }
}
