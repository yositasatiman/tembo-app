import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import {
  bookingOutcomeSchema, cancelBookingSchema, CreateBookingInput, createBookingSchema, CreateTutorPostInput, createTutorPostSchema,
  rejectTutorPostSchema, reportReviewSchema, resolveBookingSchema, TutorReviewInput, tutorReviewSchema, UpdateTutorPostInput, updateTutorPostSchema,
} from '@tembo/shared';
import type { z } from 'zod';
import { AuthGuard, AuthUser, CurrentUser, Roles, RolesGuard } from '../common/auth';
import { ZodPipe } from '../common/zod.pipe';
import { TutorsService } from './tutors.service';

const num = (v?: string) => (v === undefined || v === '' ? undefined : Number(v));

@Controller('tutors')
@UseGuards(AuthGuard)
export class TutorsController {
  constructor(private readonly tutors: TutorsService) {}

  @Get()
  list(@CurrentUser() u: AuthUser, @Query() q: Record<string, string>) {
    const filter = (['all', 'mytutor', 'board', 'saved'] as const).find((x) => x === q.filter) ?? 'all';
    return this.tutors.list(u.id, { filter, q: q.q, subject: q.subject, mode: q.mode, maxPrice: num(q.maxPrice), minPrice: num(q.minPrice), faculty: q.faculty?.slice(0, 80) || undefined, minRating: num(q.minRating), when: q.when, part: q.part, sort: q.sort });
  }

  @Get('board')
  board(@CurrentUser() u: AuthUser) { return this.tutors.board(u.id); }

  @Post()
  create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(createTutorPostSchema)) body: CreateTutorPostInput) { return this.tutors.create(u.id, body); }

  @Get(':id')
  detail(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.tutors.detail(u.id, id, new Date(), u.role === 'ADMIN'); }

  @Get(':id/slots')
  slots(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('date') date: string, @Query('minutes') minutes: string) {
    return this.tutors.slots(u.id, id, date ?? '', Number(minutes) || 60);
  }

  @Patch(':id')
  update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(updateTutorPostSchema)) body: UpdateTutorPostInput) { return this.tutors.update(u.id, id, body); }

  @Post(':id/save')
  @HttpCode(200)
  save(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.tutors.save(u.id, id, true); }

  @Delete(':id/save')
  unsave(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.tutors.save(u.id, id, false); }

  @Delete(':id')
  archive(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.tutors.archive(u.id, id); }

  @Post(':id/book')
  @HttpCode(200)
  book(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(createBookingSchema)) body: CreateBookingInput) { return this.tutors.book(u.id, id, body); }

  @Post('reviews/:id/report')
  @HttpCode(200)
  reportReview(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(reportReviewSchema)) body: z.output<typeof reportReviewSchema>) {
    return this.tutors.reportReview(u.id, id, body.reason, body.detail);
  }
}

@Controller('bookings')
@UseGuards(AuthGuard)
export class BookingsController {
  constructor(private readonly tutors: TutorsService) {}

  @Get()
  list(@CurrentUser() u: AuthUser, @Query('role') role?: string) { return this.tutors.myBookings(u.id, role === 'tutor' ? 'tutor' : 'learner'); }

  @Get(':id')
  detail(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.tutors.bookingDetail(u.id, id); }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(cancelBookingSchema)) body: z.output<typeof cancelBookingSchema>) { return this.tutors.cancel(u.id, id, body.reason); }

  /** ชำระยอดคงเหลือผ่าน TEMBO หลังเรียนเสร็จ */
  @Post(':id/pay')
  @HttpCode(200)
  pay(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.tutors.payRemaining(u.id, id); }

  @Post(':id/report')
  @HttpCode(200)
  report(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(bookingOutcomeSchema)) body: z.output<typeof bookingOutcomeSchema>) { return this.tutors.report(u.id, id, body.outcome); }

  @Post(':id/review')
  @HttpCode(200)
  review(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(tutorReviewSchema)) body: TutorReviewInput) { return this.tutors.review(u.id, id, body); }
}

@Controller('admin/tutor')
@UseGuards(AuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminTutorController {
  constructor(private readonly tutors: TutorsService) {}

  /** คิวตรวจโพสต์ติวเตอร์ */
  @Get('posts')
  posts(@Query('status') status?: string) {
    return this.tutors.adminPosts((['PENDING', 'APPROVED', 'REJECTED'] as const).find((x) => x === status) ?? 'PENDING');
  }

  @Get('posts/:id')
  post(@Param('id') id: string) { return this.tutors.adminPost(id); }

  @Post('posts/:id/approve')
  @HttpCode(200)
  approve(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.tutors.approvePost(u.id, id); }

  @Post('posts/:id/reject')
  @HttpCode(200)
  reject(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(rejectTutorPostSchema)) body: z.output<typeof rejectTutorPostSchema>) { return this.tutors.rejectPost(u.id, id, body.reason); }

  @Get('disputes')
  disputes(@Query('status') status?: string) { return this.tutors.disputes(status === 'decided'); }

  @Post('bookings/:id/resolve')
  @HttpCode(200)
  resolve(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(resolveBookingSchema)) body: z.output<typeof resolveBookingSchema>) { return this.tutors.resolve(u.id, id, body.outcome, body.note); }

  @Post('reviews/:id/hide')
  @HttpCode(200)
  hide(@Param('id') id: string) { return this.tutors.hideReview(id); }
}
