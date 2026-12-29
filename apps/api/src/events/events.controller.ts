import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import {
  CheckInInput, checkInSchema, CheckInSettingsInput, checkInSettingsSchema, CreateEventInput, createEventSchema, EVENT_FILTERS, EventFilter,
  RegistrationDecisionInput, registrationDecisionSchema, ReviewEventInput, reviewEventSchema, UpdateEventInput, updateEventSchema,
} from '@tembo/shared';
import { AuthGuard, AuthUser, CurrentUser, Roles, RolesGuard } from '../common/auth';
import { ZodPipe } from '../common/zod.pipe';
import { EventsService } from './events.service';

@Controller('events')
@UseGuards(AuthGuard)
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  list(@CurrentUser() u: AuthUser, @Query('filter') filter?: string, @Query('q') q?: string) {
    const f = (EVENT_FILTERS as readonly string[]).includes(filter ?? '') ? (filter as EventFilter) : 'all';
    return this.events.list(u.id, f, q?.slice(0, 100));
  }

  @Get('search')
  search(@CurrentUser() u: AuthUser, @Query() q: Record<string, string>) {
    const date = (v?: string) => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d : undefined; };
    return this.events.search(u.id, { q: q.q, category: q.category, tag: q.tag?.slice(0, 40) || undefined, from: date(q.from), to: date(q.to), location: q.location, reg: q.reg, sort: q.sort });
  }

  @Get(':id')
  detail(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.events.detail(id, u); }

  @Post()
  create(@CurrentUser() u: AuthUser, @Body(new ZodPipe(createEventSchema)) body: CreateEventInput) {
    return this.events.create(u.id, body);
  }

  @Patch(':id')
  update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(updateEventSchema)) body: UpdateEventInput) {
    return this.events.update(u.id, id, body);
  }

  @Post(':id/save')
  @HttpCode(200)
  save(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.events.save(u.id, id, true); }

  @Delete(':id/save')
  unsave(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.events.save(u.id, id, false); }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.events.cancelByOrganizer(u.id, id); }

  @Post(':id/register')
  @HttpCode(200)
  register(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.events.register(u.id, id); }

  @Delete(':id/register')
  unregister(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.events.unregister(u.id, id); }

  @Post(':id/hide')
  @HttpCode(200)
  hide(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.events.hide(u.id, id); }

  @Delete(':id/hide')
  unhide(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.events.unhide(u.id, id); }

  /** ผู้จัด: รหัสเช็กอินปัจจุบัน (เปลี่ยนทุกนาที) */
  @Get(':id/checkin-code')
  checkInCode(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.events.checkInCode(u.id, id); }

  @Post(':id/checkin')
  @HttpCode(200)
  checkIn(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(checkInSchema)) body: CheckInInput) {
    return this.events.checkIn(u.id, id, body.code);
  }

  /** ผู้จัด: สุ่มผู้โชคดี (แจกแบบสุ่ม หลังงานจบ) */
  @Post(':id/draw')
  @HttpCode(200)
  draw(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.events.draw(u.id, id); }

  /** ผู้จัด: เปิด/ปิดเช็กอิน · ช่วงเวลา · แบบ QR */
  @Patch(':id/checkin-settings')
  checkInSettings(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(checkInSettingsSchema)) body: CheckInSettingsInput) {
    return this.events.checkInSettings(u.id, id, body);
  }

  /** ผู้จัด: อนุมัติ / ปฏิเสธ / ย้ายเข้าคิวรอ */
  @Post(':id/registrations/:regId/decision')
  @HttpCode(200)
  decide(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('regId') regId: string, @Body(new ZodPipe(registrationDecisionSchema)) body: RegistrationDecisionInput) {
    return this.events.decide(u.id, id, regId, body);
  }

  /** ผู้จัด: เช็กอินให้ผู้เข้าร่วมแทน */
  @Post(':id/registrations/:regId/checkin')
  @HttpCode(200)
  checkInFor(@CurrentUser() u: AuthUser, @Param('id') id: string, @Param('regId') regId: string) {
    return this.events.checkInByOrganizer(u.id, id, regId);
  }

  @Get(':id/attendees')
  attendees(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.events.attendees(id, u); }
}

@Controller('admin/events')
@UseGuards(AuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminEventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  pending(@Query('status') status?: string) {
    return this.events.pendingReview(status === 'APPROVED' || status === 'REJECTED' ? status : 'PENDING');
  }

  @Post(':id/review')
  @HttpCode(200)
  async review(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(reviewEventSchema)) body: ReviewEventInput) {
    await this.events.review(u.id, id, body.approve, body.note);
    return { ok: true };
  }
}
