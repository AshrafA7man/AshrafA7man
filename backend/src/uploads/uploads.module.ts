import { BadRequestException, Controller, Module, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { put } from '@vercel/blob';
import { randomUUID } from 'crypto';
import * as fs from 'fs';
import { memoryStorage } from 'multer';
import { extname, join } from 'path';
import { Public } from '../common/auth.decorators';

/** مجلد الصور على السيرفر. على Vercel المساحة الوحيدة القابلة للكتابة هي /tmp (مؤقتة) */
export const uploadDir = () => process.env.UPLOAD_DIR || (process.env.VERCEL ? '/tmp/uploads' : './uploads');

/** لو فيه Vercel Blob متوصّل بالمشروع، الصور بتتخزن فيه بشكل دائم */
const useBlob = () => !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

const ALLOWED = ['.jpg', '.jpeg', '.png', '.webp', '.heic'];

/**
 * رفع صورة (ورقة التست / صور العطل). متاح بدون تسجيل دخول
 * عشان العميل يقدر يرفع ورقة التست أثناء التسجيل. صور فقط وبحد أقصى 8 ميجا.
 * بيرجع رابط نسبي (/uploads/...) لو الصورة على السيرفر، أو رابط كامل لو على Vercel Blob.
 */
@Controller('uploads')
class UploadsController {
  @Public()
  // مسار الرفع مفتوح (عشان التسجيل)، فبنحدّد عدد الصور لكل IP عشان حد ميملاش السيرفر
  @Throttle({ default: { limit: 40, ttl: 600_000 } })
  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 8 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const ok = ALLOWED.includes(extname(file.originalname).toLowerCase()) && file.mimetype.startsWith('image/');
        cb(ok ? null : new BadRequestException('مسموح برفع الصور فقط'), ok);
      },
    }),
  )
  async upload(@UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('لم يتم إرسال ملف');
    const name = `${randomUUID()}${extname(file.originalname).toLowerCase()}`;
    if (useBlob()) {
      const blob = await put(`uploads/${name}`, file.buffer, { access: 'public', contentType: file.mimetype });
      return { url: blob.url };
    }
    const dir = uploadDir();
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(join(dir, name), file.buffer);
    return { url: `/uploads/${name}` };
  }
}

@Module({ controllers: [UploadsController] })
export class UploadsModule {}
