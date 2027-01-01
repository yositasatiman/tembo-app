import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, NotFoundException, Param, Post, Query, UseGuards } from '@nestjs/common';
import {
  bi, CHAT_RULES, fmtDMYTime, FriendRelation, FriendRequestInput, friendRequestSchema, FriendsResponse, interestLabel, INTERESTS, pick, SOCIETY_FILTERS,
  SocietyActivity, SocietyFilter, SocietyPerson, SocietyProfile, TUTOR_SUBJECT_LABEL, TutorSubject,
} from '@tembo/shared';
import type { Prisma } from '@tembo/db';
import { AuthGuard, AuthUser, CurrentUser } from '../common/auth';
import { ZodPipe } from '../common/zod.pipe';
import { NotificationsService } from '../notifications/notifications';
import { related } from '../common/relations';
import { PrismaService } from '../prisma/prisma.service';

const userSelect = { id: true, displayName: true, faculty: true, major: true, studyYear: true, cmuVerifiedAt: true, lastSeenAt: true, interests: true, skills: true, bio: true, discoverable: true } as const;
type UserRow = { id: string; displayName: string | null; faculty: string | null; major: string | null; studyYear: number | null; cmuVerifiedAt: Date | null; lastSeenAt: Date | null; interests: string[]; skills: string[]; bio: string | null; discoverable: boolean };
type FriendRow = { id: string; aId: string; bId: string; requestedById: string; status: 'PENDING' | 'ACCEPTED' | 'DECLINED'; message: string | null; createdAt: Date };
const NOT_FOUND = bi('User not found', 'ไม่พบผู้ใช้');

/**
 * Society — หาเพื่อนและเพื่อนในแพลตฟอร์ม
 * - หน้าหาเพื่อนแสดงเฉพาะคนที่เปิด "แสดงใน Society" และไม่ได้บล็อกกัน เรียงตามความสนใจที่ตรงกัน คณะ ชั้นปี และเพื่อนร่วมกัน
 * - คำขอเป็นเพื่อน: ต้องยืนยันอีเมล มช. ก่อนจึงส่งได้ · ถูกปฏิเสธแล้วฝั่งผู้ขอยังเห็นเป็น "ส่งคำขอแล้ว" (ไม่บอกว่าถูกปฏิเสธ)
 * - รับคำขอแล้ว = เป็นเพื่อน และเปิดแชทระหว่างกันให้อัตโนมัติ
 */
@Injectable()
export class SocietyService {
  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationsService) {}

  private pair(x: string, y: string) { return x < y ? { aId: x, bId: y } : { aId: y, bId: x }; }
  private otherId(f: { aId: string; bId: string }, me: string) { return f.aId === me ? f.bId : f.aId; }

  private relation(f: FriendRow | undefined, me: string): FriendRelation {
    if (!f) return 'NONE';
    if (f.status === 'ACCEPTED') return 'FRIENDS';
    if (f.requestedById === me) return 'OUTGOING'; // ทั้ง PENDING และ DECLINED
    return f.status === 'PENDING' ? 'INCOMING' : 'NONE';
  }

  private async blockedIds(me: string) {
    const rows = await this.prisma.userBlock.findMany({ where: { OR: [{ blockerId: me }, { blockedId: me }] } });
    return new Set(rows.map((r) => (r.blockerId === me ? r.blockedId : r.blockerId)));
  }

  private async friendRows(me: string) {
    return this.prisma.friendship.findMany({ where: { OR: [{ aId: me }, { bId: me }] } }) as Promise<FriendRow[]>;
  }

  /** เพื่อนของแต่ละคน (เฉพาะที่ยอมรับแล้ว) */
  private async friendSets(ids: string[]) {
    const rows = ids.length ? await this.prisma.friendship.findMany({ where: { status: 'ACCEPTED', OR: [{ aId: { in: ids } }, { bId: { in: ids } }] }, select: { aId: true, bId: true } }) : [];
    const m = new Map<string, Set<string>>();
    const add = (k: string, v: string) => { if (!m.has(k)) m.set(k, new Set()); m.get(k)!.add(v); };
    for (const r of rows) { add(r.aId, r.bId); add(r.bId, r.aId); }
    return m;
  }

  private person(u: UserRow, me: { interests: string[] }, rel: FriendRelation, requestId: string | null, mutual: number, now = new Date()): SocietyPerson {
    return {
      id: u.id, name: u.displayName || bi('TEMBO member', 'สมาชิก TEMBO'), faculty: u.faculty, major: u.major, studyYear: u.studyYear, verified: !!u.cmuVerifiedAt,
      online: !!u.lastSeenAt && now.getTime() - u.lastSeenAt.getTime() < CHAT_RULES.ONLINE_MINUTES * 60_000,
      interests: u.interests, skills: u.skills, sharedInterests: u.interests.filter((x) => me.interests.includes(x)), mutualFriends: mutual,
      relation: rel, requestId,
    };
  }

  private async viewer(me: string) {
    const v = await this.prisma.user.findUnique({ where: { id: me }, select: userSelect });
    if (!v) throw new NotFoundException(NOT_FOUND);
    return v;
  }

  async people(me: string, q: { q?: string; filter?: SocietyFilter; faculty?: string; year?: number; interest?: string; sort?: string }): Promise<SocietyPerson[]> {
    const v = await this.viewer(me);
    const filter = SOCIETY_FILTERS.includes(q.filter as SocietyFilter) ? q.filter : 'best';
    const blocked = await this.blockedIds(me);
    const term = q.q?.trim().slice(0, 80) ?? '';
    const lc = term.toLowerCase();
    // ค้นหาในฐานข้อมูลโดยตรง (ไม่ใช่กรองจาก 400 คนล่าสุด): ชื่อ สาขา คณะ ทักษะ ความสนใจ หรืออีเมลเต็ม
    let match: Prisma.UserWhereInput | undefined;
    if (term) {
      const like = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      const skillIds = (await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM "User" WHERE EXISTS (SELECT 1 FROM unnest(skills) s WHERE s ILIKE ${like}) LIMIT 300`).map((r) => r.id);
      const interestKeys = INTERESTS.filter((i) => [i, pick(interestLabel(i), 'en'), pick(interestLabel(i), 'th')].some((x) => x.toLowerCase().includes(lc)));
      match = {
        OR: [
          { displayName: { contains: term, mode: 'insensitive' } },
          { major: { contains: term, mode: 'insensitive' } },
          { faculty: { contains: term, mode: 'insensitive' } },
          ...(term.includes('@') ? [{ email: lc }, { cmuEmail: lc }] : []),
          ...(interestKeys.length ? [{ interests: { hasSome: interestKeys } }] : []),
          ...(skillIds.length ? [{ id: { in: skillIds } }] : []),
        ],
      };
    }
    const rows = await this.prisma.user.findMany({
      where: {
        id: { notIn: [me, ...blocked] }, discoverable: true, displayName: { not: null },
        ...(filter === 'faculty' && v.faculty ? { faculty: v.faculty } : {}),
        ...(filter === 'year' && v.studyYear ? { studyYear: v.studyYear } : {}),
        // ตัวกรองจากหน้าค้นหา
        ...(q.faculty ? { faculty: q.faculty } : {}),
        ...(q.year ? { studyYear: q.year } : {}),
        ...(q.interest ? { interests: { has: q.interest } } : {}),
        ...(match ?? {}),
      },
      select: userSelect, orderBy: { lastSeenAt: { sort: 'desc', nulls: 'last' } }, take: 400,
    });
    const list = rows;
    const mine = await this.friendRows(me);
    const myFriends = new Set(mine.filter((f) => f.status === 'ACCEPTED').map((f) => this.otherId(f, me)));
    const sets = await this.friendSets(list.map((u) => u.id));
    const out = list.map((u) => {
      const f = mine.find((x) => this.otherId(x, me) === u.id);
      const mutual = [...(sets.get(u.id) ?? [])].filter((x) => myFriends.has(x)).length;
      const p = this.person(u, v, this.relation(f, me), f?.id ?? null, mutual);
      const score = p.sharedInterests.length * 3 + mutual * 2 + (u.faculty && u.faculty === v.faculty ? 2 : 0) + (u.studyYear && u.studyYear === v.studyYear ? 1 : 0) + (p.online ? 0.5 : 0);
      return { p, score };
    });
    // เพื่อนแล้วไว้ท้ายสุดในหน้าหาเพื่อน
    if (q.sort === 'name') return out.sort((a, b) => (a.p.name ?? '').localeCompare(b.p.name ?? '', 'th')).slice(0, 50).map((x) => x.p);
    return out.sort((a, b) => Number(a.p.relation === 'FRIENDS') - Number(b.p.relation === 'FRIENDS') || b.score - a.score).slice(0, 50).map((x) => x.p);
  }

  async profile(me: string, id: string, role: AuthUser['role'] = 'MEMBER'): Promise<SocietyProfile> {
    const blocked = await this.blockedIds(me);
    const block = await this.prisma.userBlock.findFirst({ where: { blockerId: id, blockedId: me } });
    if (block) throw new NotFoundException(NOT_FOUND);
    const u = await this.prisma.user.findUnique({ where: { id }, select: userSelect });
    if (!u || !u.displayName) throw new NotFoundException(NOT_FOUND);
    // ซ่อนโปรไฟล์: เห็นได้เฉพาะตัวเอง คนที่รู้จักกันแล้ว (เพื่อน/ห้องแชท/เคยจองติว) หรือแอดมิน
    if (!u.discoverable && id !== me && role !== 'ADMIN' && !(await related(this.prisma, me, id))) throw new NotFoundException(NOT_FOUND);
    const v = await this.viewer(me);
    const mine = await this.friendRows(me);
    const f = mine.find((x) => this.otherId(x, me) === id);
    const myFriends = new Set(mine.filter((x) => x.status === 'ACCEPTED').map((x) => this.otherId(x, me)));
    const theirs = (await this.friendSets([id])).get(id) ?? new Set();
    const mutualIds = [...theirs].filter((x) => myFriends.has(x));
    const mutualUsers = mutualIds.length ? await this.prisma.user.findMany({ where: { id: { in: mutualIds.slice(0, 3) } }, select: { displayName: true } }) : [];
    const now = new Date();
    const [surveys, events, posts, reviews, reviewAgg] = await Promise.all([
      this.prisma.survey.findMany({ where: { ownerId: id, status: { in: ['OPEN', 'CLOSED'] } }, select: { id: true, title: true, createdAt: true, responsesCount: true }, orderBy: { createdAt: 'desc' }, take: 5 }),
      this.prisma.event.findMany({ where: { organizerId: id, status: { in: ['PUBLISHED', 'ENDED'] } }, select: { id: true, title: true, startsAt: true, createdAt: true, registeredCount: true }, orderBy: { createdAt: 'desc' }, take: 5 }),
      this.prisma.tutorPost.findMany({ where: { tutorId: id, archivedAt: null, ...(id === me ? {} : { status: 'APPROVED' as const }) }, select: { id: true, topic: true, subject: true, createdAt: true, pricePerHour: true }, orderBy: { createdAt: 'desc' }, take: 5 }),
      this.prisma.tutorReview.findFirst({ where: { post: { tutorId: id }, hiddenAt: null, comment: { not: '' } }, orderBy: { createdAt: 'desc' }, include: { author: { select: { displayName: true, cmuVerifiedAt: true } } } }),
      this.prisma.tutorReview.aggregate({ where: { post: { tutorId: id }, hiddenAt: null }, _avg: { rating: true }, _count: true }),
    ]);
    const activity: SocietyActivity[] = [
      ...surveys.map((s) => ({ type: 'SURVEY' as const, id: s.id, title: s.title, meta: bi(`Survey · ${s.responsesCount} responses`, `แบบสอบถาม · ตอบแล้ว ${s.responsesCount} คน`), at: s.createdAt.toISOString() })),
      ...events.map((e) => ({ type: 'EVENT' as const, id: e.id, title: e.title, meta: bi(`Event · ${fmtDMYTime(e.startsAt)} · ${e.registeredCount} going`, `กิจกรรม · ${fmtDMYTime(e.startsAt)} · ไป ${e.registeredCount} คน`), at: e.createdAt.toISOString() })),
      ...posts.map((p) => ({
        type: 'TUTOR' as const, id: p.id, title: p.topic, at: p.createdAt.toISOString(),
        meta: bi(`Tutor · ${pick(TUTOR_SUBJECT_LABEL[p.subject as TutorSubject] ?? p.subject, 'en')} · ฿${p.pricePerHour}/hr`, `ติวเตอร์ · ${pick(TUTOR_SUBJECT_LABEL[p.subject as TutorSubject] ?? p.subject, 'th')} · ฿${p.pricePerHour}/ชม.`),
      })),
    ].sort((a, b) => b.at.localeCompare(a.at));
    const [sCount, eCount, tCount] = await Promise.all([
      this.prisma.survey.count({ where: { ownerId: id, status: { in: ['OPEN', 'CLOSED'] } } }),
      this.prisma.event.count({ where: { organizerId: id, status: { in: ['PUBLISHED', 'ENDED'] } } }),
      this.prisma.tutorPost.count({ where: { tutorId: id, archivedAt: null, ...(id === me ? {} : { status: 'APPROVED' as const }) } }),
    ]);
    const rel = id === me ? 'NONE' : this.relation(f, me);
    return {
      ...this.person(u, v, rel, f?.id ?? null, mutualIds.length, now),
      bio: u.bio, requestMessage: rel === 'INCOMING' ? f?.message ?? null : null,
      mutualNames: mutualUsers.map((x) => x.displayName ?? ''),
      activity: activity.slice(0, 5), activityCount: sCount + eCount + tCount,
      reviews: {
        rating: reviewAgg._count ? Math.round((reviewAgg._avg.rating ?? 0) * 10) / 10 : null, count: reviewAgg._count,
        latest: reviews ? { comment: reviews.comment, reviewer: reviews.author.displayName ?? bi('Student', 'นักศึกษา') } : null,
      },
      blockedByMe: blocked.has(id) && !block, isMe: id === me,
    };
  }

  async request(me: string, input: FriendRequestInput): Promise<SocietyProfile> {
    const { userId, message } = friendRequestSchema.parse(input);
    if (userId === me) throw new BadRequestException(bi('You can’t add yourself', 'เพิ่มตัวเองเป็นเพื่อนไม่ได้'));
    const [self, other] = await Promise.all([this.prisma.user.findUnique({ where: { id: me } }), this.prisma.user.findUnique({ where: { id: userId } })]);
    if (!other || !other.displayName) throw new NotFoundException(NOT_FOUND);
    if (!self) throw new NotFoundException(bi('User not found', 'ไม่พบผู้ใช้'));
    if ((await this.blockedIds(me)).has(userId)) throw new ForbiddenException(bi('You can’t add this person', 'เพิ่มผู้ใช้นี้เป็นเพื่อนไม่ได้'));
    const key = this.pair(me, userId);
    const f = await this.prisma.friendship.findUnique({ where: { aId_bId: key } });
    const accepting = f?.status === 'PENDING' && f.requestedById !== me;
    if (!accepting) {
      // คำขอเป็นเพื่อนใหม่: เฉพาะผู้ยืนยันอีเมล มช. (รับคำขอที่คนอื่นส่งมาได้เสมอ)
      if (!self.cmuVerifiedAt) throw new ForbiddenException(bi('Verify your @cmu.ac.th email to add friends', 'ยืนยันอีเมล @cmu.ac.th ก่อนส่งคำขอเป็นเพื่อน'));
      if (!other.discoverable && !(await related(this.prisma, me, userId))) throw new NotFoundException(NOT_FOUND);
    }
    const notify = () => this.notifications.notify(this.prisma, [userId], {
      type: 'FRIEND_REQUEST', title: bi('New friend request', 'มีคำขอเป็นเพื่อนใหม่'),
      body: bi(`${self.displayName ?? 'Someone'} wants to connect${message ? `: “${message}”` : ''}`, `${self.displayName ?? 'มีคน'} อยากเป็นเพื่อนกับคุณ${message ? `: “${message}”` : ''}`), link: `/society/u/${me}`,
    });
    if (!f) {
      await this.prisma.friendship.create({ data: { ...key, requestedById: me, message: message || null } });
      await notify();
    } else if (f.status === 'PENDING' && f.requestedById !== me) {
      await this.accept(me, f.id);
    } else if (f.status === 'DECLINED' && f.requestedById !== me) {
      // เคยปฏิเสธเขาไว้ ตอนนี้เป็นฝ่ายขอเอง
      await this.prisma.friendship.update({ where: { id: f.id }, data: { status: 'PENDING', requestedById: me, message: message || null, createdAt: new Date() } });
      await notify();
    }
    return this.profile(me, userId);
  }

  private async own(me: string, id: string) {
    const f = await this.prisma.friendship.findUnique({ where: { id } });
    if (!f || (f.aId !== me && f.bId !== me)) throw new NotFoundException(bi('Request not found', 'ไม่พบคำขอ'));
    return f;
  }

  async accept(me: string, id: string): Promise<SocietyProfile> {
    const f = await this.own(me, id);
    if (f.status !== 'PENDING' || f.requestedById === me) throw new BadRequestException(bi('There is no request to accept', 'ไม่มีคำขอให้รับ'));
    const other = this.otherId(f, me);
    if ((await this.blockedIds(me)).has(other)) throw new ForbiddenException(bi('You can’t add this person', 'เพิ่มผู้ใช้นี้เป็นเพื่อนไม่ได้'));
    const meRow = await this.prisma.user.findUnique({ where: { id: me }, select: { displayName: true } });
    await this.prisma.$transaction(async (tx) => {
      await tx.friendship.update({ where: { id }, data: { status: 'ACCEPTED', acceptedAt: new Date() } });
      // เป็นเพื่อนกันแล้ว → แชทได้ทันที
      const pair = this.pair(me, other);
      await tx.conversation.upsert({ where: { aId_bId: pair }, create: { ...pair, requestedById: f.requestedById, status: 'ACCEPTED' }, update: { status: 'ACCEPTED' } });
      await this.notifications.notify(tx, [f.requestedById], {
        type: 'FRIEND_ACCEPTED', title: bi('Friend request accepted', 'รับคำขอเป็นเพื่อนแล้ว'),
        body: bi(`You and ${meRow?.displayName ?? 'your friend'} are now friends. Say hi!`, `คุณกับ ${meRow?.displayName ?? 'เพื่อน'} เป็นเพื่อนกันแล้ว ทักทายได้เลย`), link: `/society/u/${me}`,
      });
      await tx.notification.updateMany({ where: { userId: me, type: 'FRIEND_REQUEST', link: `/society/u/${other}`, readAt: null }, data: { readAt: new Date() } });
    });
    return this.profile(me, other);
  }

  async decline(me: string, id: string) {
    const f = await this.own(me, id);
    if (f.status !== 'PENDING' || f.requestedById === me) throw new BadRequestException(bi('There is no request to decline', 'ไม่มีคำขอให้ปฏิเสธ'));
    await this.prisma.friendship.update({ where: { id }, data: { status: 'DECLINED' } });
    await this.prisma.notification.updateMany({ where: { userId: me, type: 'FRIEND_REQUEST', link: `/society/u/${this.otherId(f, me)}`, readAt: null }, data: { readAt: new Date() } });
    return { ok: true };
  }

  /** ยกเลิกคำขอที่ส่งไป (ยังไม่เป็นเพื่อน) */
  async cancel(me: string, id: string) {
    const f = await this.own(me, id);
    if (f.status === 'ACCEPTED' || f.requestedById !== me) throw new BadRequestException(bi('There is no request to cancel', 'ไม่มีคำขอให้ยกเลิก'));
    await this.prisma.friendship.delete({ where: { id } });
    await this.prisma.notification.deleteMany({ where: { userId: this.otherId(f, me), type: 'FRIEND_REQUEST', link: `/society/u/${me}`, readAt: null } });
    return { ok: true };
  }

  async unfriend(me: string, userId: string) {
    const r = await this.prisma.friendship.deleteMany({ where: { ...this.pair(me, userId), status: 'ACCEPTED' } });
    if (!r.count) throw new NotFoundException(bi('You’re not friends', 'ไม่ได้เป็นเพื่อนกัน'));
    return { ok: true };
  }

  async friends(me: string): Promise<FriendsResponse> {
    const v = await this.viewer(me);
    const blocked = await this.blockedIds(me);
    const rows = (await this.friendRows(me)).filter((f) => !blocked.has(this.otherId(f, me)));
    const ids = rows.map((f) => this.otherId(f, me));
    const users = await this.prisma.user.findMany({ where: { id: { in: ids } }, select: userSelect });
    const myFriends = new Set(rows.filter((f) => f.status === 'ACCEPTED').map((f) => this.otherId(f, me)));
    const sets = await this.friendSets(ids);
    const build = (f: FriendRow) => {
      const u = users.find((x) => x.id === this.otherId(f, me))!;
      const mutual = [...(sets.get(u.id) ?? [])].filter((x) => myFriends.has(x)).length;
      return this.person(u, v, this.relation(f, me), f.id, mutual);
    };
    const friends = rows.filter((f) => f.status === 'ACCEPTED').map(build).sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
    const incoming = rows.filter((f) => f.status === 'PENDING' && f.requestedById !== me).sort((a, b) => +b.createdAt - +a.createdAt).map((f) => ({ ...build(f), message: f.message, at: f.createdAt.toISOString() }));
    const outgoing = rows.filter((f) => f.status !== 'ACCEPTED' && f.requestedById === me).sort((a, b) => +b.createdAt - +a.createdAt).map((f) => ({ ...build(f), at: f.createdAt.toISOString() }));
    return { friends, incoming, outgoing };
  }
}

@Controller('society')
@UseGuards(AuthGuard)
export class SocietyController {
  constructor(private readonly society: SocietyService) {}

  @Get('people')
  people(@CurrentUser() u: AuthUser, @Query() p: Record<string, string>) {
    const year = Number(p.year);
    return this.society.people(u.id, { q: p.q, filter: p.filter as SocietyFilter, faculty: p.faculty?.slice(0, 80) || undefined, year: Number.isInteger(year) && year > 0 ? year : undefined, interest: p.interest?.slice(0, 40) || undefined, sort: p.sort });
  }

  @Get('friends')
  friends(@CurrentUser() u: AuthUser) { return this.society.friends(u.id); }

  @Get('users/:id')
  profile(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.society.profile(u.id, id, u.role); }

  @Delete('friends/:userId')
  unfriend(@CurrentUser() u: AuthUser, @Param('userId') id: string) { return this.society.unfriend(u.id, id); }

  @Post('requests')
  @HttpCode(200)
  request(@CurrentUser() u: AuthUser, @Body(new ZodPipe(friendRequestSchema)) body: FriendRequestInput) { return this.society.request(u.id, body); }

  @Post('requests/:id/accept')
  @HttpCode(200)
  accept(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.society.accept(u.id, id); }

  @Post('requests/:id/decline')
  @HttpCode(200)
  decline(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.society.decline(u.id, id); }

  @Delete('requests/:id')
  cancel(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.society.cancel(u.id, id); }
}
