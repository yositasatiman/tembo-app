import { BadRequestException, Controller, Get, HttpCode, Injectable, NotFoundException, Param, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Throttle } from '@nestjs/throttler';
import { bi, IMAGE_RULES, UploadedImage } from '@tembo/shared';
import type { Request, Response } from 'express';
import sharp from 'sharp';
import { ACCESS_COOKIE, AuthGuard, AuthUser, CurrentUser, verifyAccessToken } from '../common/auth';
import { PrismaService } from '../prisma/prisma.service';

/** ชนิดไฟล์ที่ยอมรับ (ตรวจจากเนื้อไฟล์จริงด้วย sharp ไม่เชื่อ Content-Type อย่างเดียว) */
const ACCEPTED = new Set(['jpeg', 'png', 'webp', 'gif', 'avif', 'heif']);

@Injectable()
export class ImagesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * รับรูปที่ครอปจากเบราว์เซอร์แล้ว → ปรับมาตรฐานที่เซิร์ฟเวอร์:
   * หมุนตาม EXIF, ย่อให้พอดี 1600×900 (ไม่ขยายรูปเล็ก), แปลงเป็น WebP คุณภาพ 82, ตัด metadata (EXIF/GPS) ทิ้งทั้งหมด
   */
  async upload(user: AuthUser, body: unknown, kind: 'COVER' | 'SLIP' = 'COVER'): Promise<UploadedImage> {
    if (!Buffer.isBuffer(body) || body.length === 0) throw new BadRequestException(bi('Choose an image to upload', 'กรุณาเลือกรูปที่จะอัปโหลด'));
    if (body.length > IMAGE_RULES.MAX_UPLOAD_BYTES) throw new BadRequestException(bi('The image is too large', 'รูปใหญ่เกินไป'));
    const since = new Date(Date.now() - 3_600_000);
    if ((await this.prisma.image.count({ where: { ownerId: user.id, createdAt: { gte: since } } })) >= IMAGE_RULES.MAX_PER_HOUR) {
      throw new BadRequestException(bi('Too many uploads. Try again in an hour.', 'อัปโหลดรูปบ่อยเกินไป ลองใหม่ในอีก 1 ชั่วโมง'));
    }
    let out: { data: Buffer; info: sharp.OutputInfo };
    try {
      const img = sharp(body, { limitInputPixels: 40_000_000, failOn: 'error' });
      const meta = await img.metadata();
      if (!meta.format || !ACCEPTED.has(meta.format)) throw new Error('format');
      out = await img
        .rotate()
        // สลิปเป็นแนวตั้งและต้องอ่านตัวเลขได้ชัด → ย่อให้พอดี 1200×2400 คุณภาพสูงกว่า
        .resize(kind === 'SLIP'
          ? { width: 1200, height: 2400, fit: 'inside', withoutEnlargement: true }
          : { width: IMAGE_RULES.COVER_WIDTH, height: IMAGE_RULES.COVER_HEIGHT, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: kind === 'SLIP' ? 88 : IMAGE_RULES.QUALITY, effort: 4 })
        .toBuffer({ resolveWithObject: true });
    } catch {
      throw new BadRequestException(bi('This file is not a supported image (JPG, PNG, WebP, GIF, HEIC)', 'ไฟล์นี้ไม่ใช่รูปที่รองรับ (JPG, PNG, WebP, GIF, HEIC)'));
    }
    const row = await this.prisma.image.create({
      data: { ownerId: user.id, kind, mime: 'image/webp', width: out.info.width, height: out.info.height, size: out.data.length, data: new Uint8Array(out.data) },
      select: { id: true, width: true, height: true, size: true },
    });
    return { ...row, url: `/api/images/${row.id}` };
  }

  async get(id: string) {
    const row = await this.prisma.image.findUnique({ where: { id }, select: { mime: true, data: true, kind: true, ownerId: true } });
    if (!row) throw new NotFoundException(bi('Image not found', 'ไม่พบรูป'));
    return row;
  }
}

@Controller('images')
export class ImagesController {
  constructor(private readonly images: ImagesService, private readonly jwt: JwtService, private readonly prisma: PrismaService) {}

  /** body = ไฟล์รูปดิบ (Content-Type: image/*) — ดู express.raw ใน main.ts */
  @Post()
  @HttpCode(201)
  @UseGuards(AuthGuard)
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  upload(@CurrentUser() user: AuthUser, @Req() req: Request, @Query('kind') kind?: string) {
    return this.images.upload(user, req.body, kind === 'slip' ? 'SLIP' : 'COVER');
  }

  /** รูปเปิดดูได้โดยไม่ต้องล็อกอิน (ใช้ในการ์ด/แชร์ลิงก์) · id ไม่เปลี่ยน = cache ได้ตลอด */
  @Get(':id')
  async get(@Param('id') id: string, @Req() req: Request, @Res() res: Response) {
    const img = await this.images.get(id);
    if (img.kind === 'SLIP') {
      // สลิปโอนเงิน: เจ้าของหรือแอดมินเท่านั้น (คนอื่นเห็นเหมือนไม่มีรูปนี้)
      const u = await verifyAccessToken(this.jwt, this.prisma, req.cookies?.[ACCESS_COOKIE]);
      const viewer = u ? { sub: u.id, role: u.role } : null;
      if (!viewer || (viewer.sub !== img.ownerId && viewer.role !== 'ADMIN')) throw new NotFoundException(bi('Image not found', 'ไม่พบรูป'));
    }
    res.setHeader('Content-Type', img.mime);
    res.setHeader('Cache-Control', img.kind === 'SLIP' ? 'private, max-age=3600' : 'public, max-age=31536000, immutable');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(Buffer.from(img.data));
  }
}
