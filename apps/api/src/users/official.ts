import { Body, Controller, Get, HttpCode, NotFoundException, Post, UseGuards } from '@nestjs/common';
import { bi, OfficialPoster, officialPosterSchema } from '@tembo/shared';
import type { z } from 'zod';
import { AuthGuard, Roles, RolesGuard } from '../common/auth';
import { ZodPipe } from '../common/zod.pipe';
import { PrismaService } from '../prisma/prisma.service';

/** สิทธิ์โพสต์เนื้อหาทางการ (Feed › University / Faculty และกิจกรรมประเภทเดียวกัน) — แอดมินมอบ/ถอนด้วยอีเมล */
@Controller('admin/official-posters')
@UseGuards(AuthGuard, RolesGuard)
@Roles('ADMIN')
export class OfficialPostersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(): Promise<OfficialPoster[]> {
    const rows = await this.prisma.user.findMany({
      where: { OR: [{ canPostUniversity: true }, { canPostFaculty: true }] },
      select: { id: true, displayName: true, email: true, faculty: true, canPostUniversity: true, canPostFaculty: true }, orderBy: { email: 'asc' },
    });
    return rows.map((u) => ({ id: u.id, name: u.displayName ?? u.email, email: u.email, faculty: u.faculty, canPostUniversity: u.canPostUniversity, canPostFaculty: u.canPostFaculty }));
  }

  @Post()
  @HttpCode(200)
  async set(@Body(new ZodPipe(officialPosterSchema)) body: z.output<typeof officialPosterSchema>) {
    const u = await this.prisma.user.findFirst({ where: { OR: [{ email: body.email }, { cmuEmail: body.email }] } });
    if (!u) throw new NotFoundException(bi('No account with this email yet. Ask them to sign in to TEMBO first.', 'ยังไม่มีบัญชีที่ใช้อีเมลนี้ ให้เจ้าของอีเมลเข้าสู่ระบบ TEMBO ก่อน'));
    await this.prisma.user.update({ where: { id: u.id }, data: { canPostUniversity: body.canPostUniversity, canPostFaculty: body.canPostFaculty } });
    return { ok: true };
  }
}
