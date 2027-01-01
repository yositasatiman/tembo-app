import {
  BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, NotFoundException, Param, Post, Query, UseGuards,
} from '@nestjs/common';
import { Prisma } from '@tembo/db';
import {
  AdminReportItem, bi, CHAT_RULES, ChatMessageItem, ChatProfile, ChatRequestInput, chatRequestSchema, ChatShareType, ChatUser,
  ConversationDetail, ConversationSummary, fmtDMYTime, ReportReason, ReportUserInput, reportUserSchema, SendMessageInput, sendMessageSchema, SharedCard, resolveReportSchema } from '@tembo/shared';
import { AuthGuard, AuthUser, CurrentUser, Roles, RolesGuard } from '../common/auth';
import { ZodPipe } from '../common/zod.pipe';
import { NotificationsService } from '../notifications/notifications';
import { related, sharesBooking } from '../common/relations';
import { PrismaService } from '../prisma/prisma.service';
import { TutorsService } from '../tutors/tutors.service';

type UserRow = { id: string; displayName: string | null; faculty: string | null; studyYear: number | null; cmuVerifiedAt: Date | null; lastSeenAt: Date | null; interests?: string[] };
type ConvRow = Prisma.ConversationGetPayload<{ include: { a: true; b: true } }>;
const userSelect = { id: true, displayName: true, faculty: true, studyYear: true, cmuVerifiedAt: true, lastSeenAt: true, interests: true } as const;
const CANT_CHAT = bi('You can’t chat with this person', 'แชทกับผู้ใช้นี้ไม่ได้');
const NOT_FOUND = bi('Conversation not found', 'ไม่พบห้องแชท');

/**
 * แชท 1:1
 * - เริ่มคุยต้องส่งคำขอ อีกฝ่ายรับแล้วจึงส่งข้อความได้ (กันสแปม) ผู้ส่งคำขอต้องยืนยันอีเมล มช. แล้ว
 * - เห็นห้องได้เฉพาะ 2 คนในห้อง บล็อกแล้วส่งข้อความหรือส่งคำขอไม่ได้ทั้ง 2 ทาง
 * - ข้อความใหม่: หน้าเว็บดึงซ้ำเป็นระยะ (polling) และแจ้งเตือน 1 รายการต่อห้องจนกว่าจะเปิดอ่าน
 */
@Injectable()
export class ChatService {
  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationsService, private readonly tutors: TutorsService) {}

  private chatUser(u: UserRow, now = new Date()): ChatUser {
    return {
      id: u.id, name: u.displayName || bi('TEMBO member', 'สมาชิก TEMBO'), faculty: u.faculty, studyYear: u.studyYear, verified: !!u.cmuVerifiedAt,
      online: !!u.lastSeenAt && now.getTime() - u.lastSeenAt.getTime() < CHAT_RULES.ONLINE_MINUTES * 60_000,
    };
  }
  private pair(x: string, y: string) { return x < y ? { aId: x, bId: y } : { aId: y, bId: x }; }
  private other(c: ConvRow, me: string) { return c.aId === me ? c.b : c.a; }
  private myReadAt(c: { aId: string; aReadAt: Date | null; bReadAt: Date | null }, me: string) { return c.aId === me ? c.aReadAt : c.bReadAt; }
  private otherReadAt(c: { aId: string; aReadAt: Date | null; bReadAt: Date | null }, me: string) { return c.aId === me ? c.bReadAt : c.aReadAt; }

  private async blocked(me: string, other: string) {
    const rows = await this.prisma.userBlock.findMany({ where: { OR: [{ blockerId: me, blockedId: other }, { blockerId: other, blockedId: me }] } });
    return { byMe: rows.some((r) => r.blockerId === me), byOther: rows.some((r) => r.blockerId === other) };
  }

  private async member(me: string, id: string) {
    const c = await this.prisma.conversation.findUnique({ where: { id }, include: { a: true, b: true } });
    if (!c || (c.aId !== me && c.bId !== me)) throw new NotFoundException(NOT_FOUND);
    // คำขอที่ถูกปฏิเสธ ฝั่งผู้รับไม่เห็นอีก
    if (c.status === 'DECLINED' && c.requestedById !== me) throw new NotFoundException(NOT_FOUND);
    return c;
  }

  async searchUsers(me: string, q: string): Promise<ChatUser[]> {
    const term = q.trim();
    if (term.length < 2) return [];
    const blocks = await this.prisma.userBlock.findMany({ where: { OR: [{ blockerId: me }, { blockedId: me }] } });
    const hide = [me, ...blocks.map((b) => (b.blockerId === me ? b.blockedId : b.blockerId))];
    const rows = await this.prisma.user.findMany({
      where: {
        // ไม่ค้นเจอคนที่ซ่อนโปรไฟล์ (ทั้งจากชื่อและอีเมล)
        id: { notIn: hide }, displayName: { not: null }, discoverable: true,
        OR: [{ displayName: { contains: term, mode: 'insensitive' } }, ...(term.includes('@') ? [{ email: term.toLowerCase() }, { cmuEmail: term.toLowerCase() }] : [])],
      },
      select: userSelect, orderBy: { displayName: 'asc' }, take: 20,
    });
    return rows.map((u) => this.chatUser(u));
  }

  async profile(me: string, otherId: string, role: AuthUser['role'] = 'MEMBER'): Promise<ChatProfile> {
    if (otherId === me) throw new BadRequestException(bi('This is you', 'นี่คือบัญชีของคุณเอง'));
    const [u, mine] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: otherId }, select: { ...userSelect, discoverable: true } }),
      this.prisma.user.findUnique({ where: { id: me }, select: { interests: true } }),
    ]);
    if (!u) throw new NotFoundException(bi('User not found', 'ไม่พบผู้ใช้'));
    const b = await this.blocked(me, otherId);
    if (b.byOther) throw new NotFoundException(bi('User not found', 'ไม่พบผู้ใช้'));
    // คนที่ซ่อนโปรไฟล์: เห็นได้เฉพาะคนที่รู้จักกันแล้ว (เพื่อน/ห้องแชท/เคยจองติว) หรือแอดมิน
    if (!u.discoverable && role !== 'ADMIN' && !(await related(this.prisma, me, otherId))) throw new NotFoundException(bi('User not found', 'ไม่พบผู้ใช้'));
    const c = await this.prisma.conversation.findUnique({ where: { aId_bId: this.pair(me, otherId) } });
    const visible = c && !(c.status === 'DECLINED' && c.requestedById !== me);
    return {
      ...this.chatUser(u), sharedInterests: (u.interests ?? []).filter((x) => mine?.interests.includes(x)),
      conversation: visible ? { id: c.id, status: c.status, requestedByMe: c.requestedById === me } : null,
      blockedByMe: b.byMe,
    };
  }

  async request(me: string, input: ChatRequestInput): Promise<ConversationSummary> {
    const { userId: otherId, intro } = chatRequestSchema.parse(input);
    if (otherId === me) throw new BadRequestException(bi('You can’t chat with yourself', 'แชทกับตัวเองไม่ได้'));
    const [self, other] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: me } }),
      this.prisma.user.findUnique({ where: { id: otherId } }),
    ]);
    if (!other) throw new NotFoundException(bi('User not found', 'ไม่พบผู้ใช้'));
    if (!self) throw new NotFoundException(bi('User not found', 'ไม่พบผู้ใช้'));
    const b = await this.blocked(me, otherId);
    if (b.byMe || b.byOther) throw new ForbiddenException(CANT_CHAT);

    const key = this.pair(me, otherId);
    const existing = await this.prisma.conversation.findUnique({ where: { aId_bId: key } });
    // ตอบ/ต่อห้องที่มีอยู่แล้ว หรืออีกฝ่ายเป็นคนทักมาก่อน = ไม่ใช่การเริ่มทักคนแปลกหน้า
    const replying = !!existing && (existing.status === 'ACCEPTED' || existing.requestedById !== me);
    // คนที่ซ่อนโปรไฟล์: ส่งคำขอได้เฉพาะคนที่รู้จักกันแล้ว
    if (!other.discoverable && !replying && !(await related(this.prisma, me, otherId))) throw new NotFoundException(bi('User not found', 'ไม่พบผู้ใช้'));
    // ยังไม่ยืนยันอีเมล มช. (เช่น ติวเตอร์ภายนอก): ทักได้เฉพาะคนที่เคยจองติวกัน หรือตอบคำขอที่อีกฝ่ายส่งมาก่อน — กันบัญชีสแปมไล่ทักนักศึกษา
    if (!self.cmuVerifiedAt && !replying && !(await sharesBooking(this.prisma, me, otherId))) {
      throw new ForbiddenException(bi('Verify your @cmu.ac.th email to start new chats. You can still reply to people who message you and chat with your tutoring bookings.', 'ยืนยันอีเมล @cmu.ac.th ก่อนเริ่มแชทใหม่ · ยังตอบคนที่ทักมาก่อน และแชทกับคู่จองติวได้'));
    }
    const notifyRequest = (id: string) => this.notifications.notify(this.prisma, [otherId], {
      type: 'CHAT_REQUEST', title: bi('New chat request', 'มีคำขอแชทใหม่'),
      body: bi(`${self.displayName ?? 'Someone'} wants to chat with you`, `${self.displayName ?? 'มีคน'} อยากคุยกับคุณ`), link: `/chat/${id}`,
    });
    if (!existing) {
      const c = await this.prisma.conversation.create({ data: { ...key, requestedById: me, intro: intro || null } });
      await notifyRequest(c.id);
      return this.summary(me, c.id);
    }
    if (existing.status === 'ACCEPTED' || (existing.status === 'PENDING' && existing.requestedById === me)) return this.summary(me, existing.id);
    if (existing.status === 'PENDING') {
      // อีกฝ่ายขอมาก่อนแล้ว → ถือว่ารับคำขอ
      return this.respond(me, existing.id, true);
    }
    // ถูกปฏิเสธ: ผู้ขอเดิมขอใหม่ได้หลัง 7 วัน / อีกฝ่ายเป็นคนขอใหม่ได้ทันที
    if (existing.requestedById === me && Date.now() - existing.createdAt.getTime() < 7 * 86_400_000) {
      throw new BadRequestException(bi('Your request wasn’t accepted. You can try again in a few days.', 'คำขอยังไม่ได้รับการตอบรับ ลองใหม่ได้ภายหลัง'));
    }
    const c = await this.prisma.conversation.update({ where: { id: existing.id }, data: { status: 'PENDING', requestedById: me, intro: intro || null, createdAt: new Date(), lastMessageAt: new Date() } });
    await notifyRequest(c.id);
    return this.summary(me, c.id);
  }

  /**
   * ติดต่อแอดมิน (เช่น สนใจลงโฆษณา): เปิดห้องแชทกับแอดมินคนแรกของระบบแบบไม่ต้องรอรับคำขอ แล้วส่งข้อความให้ทันที
   * ไม่ต้องยืนยันอีเมล มช. (ผู้ลงโฆษณาอาจเป็นคนนอก)
   */
  async contactAdmin(me: string, body: string): Promise<{ conversationId: string }> {
    const admin = await this.prisma.user.findFirst({ where: { role: 'ADMIN', id: { not: me } }, orderBy: { createdAt: 'asc' } });
    if (!admin) throw new NotFoundException(bi('No admin is available right now', 'ยังไม่มีแอดมินให้ติดต่อ'));
    const key = this.pair(me, admin.id);
    const now = new Date();
    const c = await this.prisma.conversation.upsert({
      where: { aId_bId: key },
      create: { ...key, requestedById: me, status: 'ACCEPTED', lastMessageAt: now },
      update: { status: 'ACCEPTED' },
    });
    await this.send(me, c.id, { body, clientId: `contact-${now.getTime()}-${Math.random().toString(36).slice(2, 10)}` });
    return { conversationId: c.id };
  }

  async respond(me: string, id: string, accept: boolean): Promise<ConversationSummary> {
    const c = await this.member(me, id);
    if (c.status !== 'PENDING' || c.requestedById === me) throw new BadRequestException(bi('There is no request to answer', 'ไม่มีคำขอให้ตอบ'));
    if (accept) {
      const b = await this.blocked(me, this.other(c, me).id);
      if (b.byMe || b.byOther) throw new ForbiddenException(CANT_CHAT);
    }
    await this.prisma.conversation.update({ where: { id }, data: accept ? { status: 'ACCEPTED', lastMessageAt: new Date() } : { status: 'DECLINED' } });
    if (accept) {
      const meRow = c.aId === me ? c.a : c.b;
      await this.notifications.notify(this.prisma, [c.requestedById], {
        type: 'CHAT_ACCEPTED', title: bi('Chat request accepted', 'รับคำขอแชทแล้ว'),
        body: bi(`${meRow.displayName ?? 'Your friend'} accepted. Say hi!`, `${meRow.displayName ?? 'เพื่อน'} รับคำขอแล้ว ทักทายได้เลย`), link: `/chat/${id}`,
      });
      return this.summary(me, id);
    }
    return { ...(await this.summary(me, id, true)), status: 'DECLINED' };
  }

  /** ผู้ขอยกเลิกคำขอที่ยังไม่ได้ตอบ */
  async cancelRequest(me: string, id: string) {
    const c = await this.member(me, id);
    if (c.requestedById !== me || c.status === 'ACCEPTED') throw new BadRequestException(bi('There is no request to cancel', 'ไม่มีคำขอให้ยกเลิก'));
    await this.prisma.conversation.delete({ where: { id } });
    await this.prisma.notification.deleteMany({ where: { type: 'CHAT_REQUEST', link: `/chat/${id}`, readAt: null } });
    return { ok: true };
  }

  private async unreadMap(me: string, ids?: string[]) {
    const rows = await this.prisma.$queryRaw<{ id: string; n: bigint }[]>`
      SELECT m."conversationId" AS id, count(*) AS n FROM "ChatMessage" m
      JOIN "Conversation" c ON c.id = m."conversationId"
      WHERE (c."aId" = ${me} OR c."bId" = ${me}) AND c.status = 'ACCEPTED' AND m."senderId" <> ${me}
        AND m."createdAt" > COALESCE(CASE WHEN c."aId" = ${me} THEN c."aReadAt" ELSE c."bReadAt" END, 'epoch'::timestamp)
        ${ids ? Prisma.sql`AND c.id IN (${Prisma.join(ids.length ? ids : [''])})` : Prisma.empty}
      GROUP BY 1`;
    return new Map(rows.map((r) => [r.id, Number(r.n)]));
  }

  /** จำนวนข้อความที่ยังไม่อ่าน + คำขอที่รอตอบ (ใช้แสดงตัวเลขที่ไอคอนแชท) */
  async unreadTotal(me: string) {
    const [m, requests] = await Promise.all([
      this.unreadMap(me),
      this.prisma.conversation.count({ where: { status: 'PENDING', requestedById: { not: me }, OR: [{ aId: me }, { bId: me }] } }),
    ]);
    return { unread: [...m.values()].reduce((s, n) => s + n, 0), requests };
  }

  private async summaries(me: string, rows: ConvRow[]): Promise<ConversationSummary[]> {
    if (!rows.length) return [];
    const ids = rows.map((c) => c.id);
    const [unread, last] = await Promise.all([
      this.unreadMap(me, ids),
      this.prisma.chatMessage.findMany({ where: { conversationId: { in: ids } }, orderBy: [{ conversationId: 'asc' }, { createdAt: 'desc' }], distinct: ['conversationId'] }),
    ]);
    const now = new Date();
    return rows.map((c) => {
      const l = last.find((m) => m.conversationId === c.id);
      return {
        id: c.id, other: this.chatUser(this.other(c, me), now), status: c.status,
        incoming: c.status === 'PENDING' && c.requestedById !== me, intro: c.intro,
        last: l ? { body: l.body, mine: l.senderId === me, at: l.createdAt.toISOString(), share: (l.shareType as ChatShareType | null) ?? null } : null,
        unread: unread.get(c.id) ?? 0, lastMessageAt: c.lastMessageAt.toISOString(),
      };
    });
  }

  private async summary(me: string, id: string, includeDeclined = false) {
    const c = await this.prisma.conversation.findUnique({ where: { id }, include: { a: true, b: true } });
    if (!c || (!includeDeclined && c.status === 'DECLINED' && c.requestedById !== me)) throw new NotFoundException(NOT_FOUND);
    return (await this.summaries(me, [c]))[0];
  }

  async list(me: string, q = ''): Promise<ConversationSummary[]> {
    const rows = await this.prisma.conversation.findMany({
      where: {
        OR: [{ aId: me }, { bId: me }],
        NOT: { status: 'DECLINED', requestedById: { not: me } },
      },
      include: { a: true, b: true }, orderBy: { lastMessageAt: 'desc' }, take: 100,
    });
    const term = q.trim().toLowerCase();
    const filtered = term ? rows.filter((c) => (this.other(c, me).displayName ?? '').toLowerCase().includes(term)) : rows;
    return this.summaries(me, filtered);
  }

  private async cards(rows: { shareType: string | null; shareId: string | null }[]): Promise<Map<string, SharedCard>> {
    const sIds = rows.filter((r) => r.shareType === 'SURVEY' && r.shareId).map((r) => r.shareId!);
    const eIds = rows.filter((r) => r.shareType === 'EVENT' && r.shareId).map((r) => r.shareId!);
    const [surveys, events] = await Promise.all([
      sIds.length ? this.prisma.survey.findMany({ where: { id: { in: sIds } }, select: { id: true, title: true, status: true, estMinutes: true, rewardPerResponse: true, closesAt: true } }) : [],
      eIds.length ? this.prisma.event.findMany({ where: { id: { in: eIds } }, select: { id: true, title: true, status: true, startsAt: true, endsAt: true, location: true } }) : [],
    ]);
    const tIds = rows.filter((r) => r.shareType === 'TUTOR' && r.shareId).map((r) => r.shareId!);
    const now = new Date();
    const out = new Map<string, SharedCard>();
    for (const c of await this.tutors.cards(tIds)) out.set(`TUTOR:${c.id}`, c);
    for (const s of surveys) {
      out.set(`SURVEY:${s.id}`, {
        type: 'SURVEY', id: s.id, title: s.title, available: s.status === 'OPEN' && s.closesAt > now,
        meta: [s.estMinutes ? bi(`${s.estMinutes} min`, `${s.estMinutes} นาที`) : '', s.rewardPerResponse > 0 ? bi(`+${s.rewardPerResponse} Coin`, `+${s.rewardPerResponse} เหรียญ`) : ''].filter(Boolean).join(' · '),
      });
    }
    for (const e of events) {
      out.set(`EVENT:${e.id}`, { type: 'EVENT', id: e.id, title: e.title, available: e.status === 'PUBLISHED' && e.endsAt > now, meta: `${fmtDMYTime(e.startsAt)} · ${e.location}` });
    }
    return out;
  }

  async detail(me: string, id: string, before?: Date): Promise<ConversationDetail> {
    const c = await this.member(me, id);
    const rows = await this.prisma.chatMessage.findMany({
      where: { conversationId: id, ...(before ? { createdAt: { lt: before } } : {}) },
      orderBy: { createdAt: 'desc' }, take: CHAT_RULES.PAGE + 1,
    });
    const page = rows.slice(0, CHAT_RULES.PAGE).reverse();
    // เปิดห้อง = อ่านแล้ว + เคลียร์แจ้งเตือนของห้องนี้
    if (c.status === 'ACCEPTED' && !before) {
      await this.prisma.conversation.update({ where: { id }, data: c.aId === me ? { aReadAt: new Date() } : { bReadAt: new Date() } });
      await this.prisma.notification.updateMany({ where: { userId: me, link: `/chat/${id}`, readAt: null }, data: { readAt: new Date() } });
    }
    const otherRead = this.otherReadAt(c, me);
    const cards = await this.cards(page);
    const b = await this.blocked(me, this.other(c, me).id);
    const sum = await this.summary(me, id, true);
    return {
      ...sum, unread: 0, blockedByMe: b.byMe, blockedMe: b.byOther, hasMore: rows.length > CHAT_RULES.PAGE,
      messages: page.map((m) => this.item(m, me, otherRead, cards)),
    };
  }

  private item(m: { id: string; body: string; senderId: string; createdAt: Date; shareType: string | null; shareId: string | null; clientId: string | null }, me: string, otherRead: Date | null, cards: Map<string, SharedCard>): ChatMessageItem {
    return {
      id: m.id, body: m.body, mine: m.senderId === me, createdAt: m.createdAt.toISOString(),
      read: m.senderId === me && !!otherRead && otherRead >= m.createdAt,
      share: m.shareType && m.shareId ? cards.get(`${m.shareType}:${m.shareId}`) ?? { type: m.shareType as ChatShareType, id: m.shareId, title: bi('No longer available', 'ไม่มีแล้ว'), meta: '', available: false } : null,
      clientId: m.clientId,
    };
  }

  async send(me: string, id: string, input: SendMessageInput): Promise<ChatMessageItem> {
    const m = sendMessageSchema.parse(input);
    const c = await this.member(me, id);
    if (c.status !== 'ACCEPTED') throw new ForbiddenException(bi('Wait until they accept your request', 'รออีกฝ่ายรับคำขอก่อนจึงส่งข้อความได้'));
    const other = this.other(c, me);
    const b = await this.blocked(me, other.id);
    if (b.byMe || b.byOther) throw new ForbiddenException(CANT_CHAT);
    // ส่งซ้ำด้วย clientId เดิม (เน็ตหลุดแล้วกดส่งใหม่) → คืนข้อความเดิม
    const dup = await this.prisma.chatMessage.findUnique({ where: { senderId_clientId: { senderId: me, clientId: m.clientId } } });
    if (dup) {
      if (dup.conversationId !== id) throw new BadRequestException(bi('Duplicate message', 'ข้อความซ้ำ'));
      return this.item(dup, me, this.otherReadAt(c, me), await this.cards([dup]));
    }
    if (m.share) {
      const ok = m.share.type === 'SURVEY'
        ? await this.prisma.survey.count({ where: { id: m.share.id } })
        : m.share.type === 'TUTOR'
          ? await this.prisma.tutorPost.count({ where: { id: m.share.id, archivedAt: null, status: 'APPROVED' } })
          : await this.prisma.event.count({ where: { id: m.share.id, status: { in: ['PUBLISHED', 'ENDED'] } } });
      if (!ok) throw new BadRequestException(bi('That activity can’t be shared', 'แชร์กิจกรรมนี้ไม่ได้'));
    }
    const now = new Date();
    const msg = await this.prisma.$transaction(async (tx) => {
      const row = await tx.chatMessage.create({ data: { conversationId: id, senderId: me, body: m.body, shareType: m.share?.type ?? null, shareId: m.share?.id ?? null, clientId: m.clientId, createdAt: now } });
      await tx.conversation.update({ where: { id }, data: { lastMessageAt: now, ...(c.aId === me ? { aReadAt: now } : { bReadAt: now }) } });
      // แจ้งเตือน 1 รายการต่อห้องจนกว่าจะเปิดอ่าน
      const pending = await tx.notification.count({ where: { userId: other.id, type: 'CHAT_MESSAGE', link: `/chat/${id}`, readAt: null } });
      if (!pending) {
        const sender = c.aId === me ? c.a : c.b;
        const preview = m.body ? (m.body.length > 80 ? `${m.body.slice(0, 80)}…` : m.body) : bi('Shared an activity', 'แชร์กิจกรรม');
        await this.notifications.notify(tx, [other.id], { type: 'CHAT_MESSAGE', title: bi(`New message from ${sender.displayName ?? 'a friend'}`, `ข้อความใหม่จาก ${sender.displayName ?? 'เพื่อน'}`), body: preview, link: `/chat/${id}` });
      }
      return row;
    });
    return this.item(msg, me, this.otherReadAt(c, me), await this.cards([msg]));
  }

  async block(me: string, otherId: string, on: boolean) {
    if (otherId === me) throw new BadRequestException(bi('You can’t block yourself', 'บล็อกตัวเองไม่ได้'));
    if (!(await this.prisma.user.count({ where: { id: otherId } }))) throw new NotFoundException(bi('User not found', 'ไม่พบผู้ใช้'));
    if (on) await this.prisma.userBlock.createMany({ data: [{ blockerId: me, blockedId: otherId }], skipDuplicates: true });
    else await this.prisma.userBlock.deleteMany({ where: { blockerId: me, blockedId: otherId } });
    return { blocked: on };
  }

  async report(me: string, otherId: string, input: ReportUserInput) {
    const r = reportUserSchema.parse(input);
    if (otherId === me) throw new BadRequestException(bi('You can’t report yourself', 'รายงานตัวเองไม่ได้'));
    if (!(await this.prisma.user.count({ where: { id: otherId } }))) throw new NotFoundException(bi('User not found', 'ไม่พบผู้ใช้'));
    if (r.conversationId) await this.member(me, r.conversationId);
    await this.prisma.userReport.create({ data: { reporterId: me, reportedId: otherId, reason: r.reason, detail: r.detail || null, conversationId: r.conversationId ?? null } });
    return { ok: true };
  }

  async adminReports(): Promise<AdminReportItem[]> {
    const rows = await this.prisma.userReport.findMany({
      include: { reporter: { select: userSelect }, reported: { select: userSelect } },
      orderBy: [{ resolvedAt: { sort: 'asc', nulls: 'first' } }, { createdAt: 'desc' }], take: 500,
    });
    const revIds = rows.map((r) => r.reviewId).filter((x): x is string => !!x);
    const reviews = revIds.length ? await this.prisma.tutorReview.findMany({ where: { id: { in: revIds } } }) : [];
    return rows.map((r) => {
      const rv = reviews.find((x) => x.id === r.reviewId);
      return {
        id: r.id, reporter: this.chatUser(r.reporter), reported: this.chatUser(r.reported), reason: r.reason as ReportReason,
        detail: r.detail, conversationId: r.conversationId, createdAt: r.createdAt.toISOString(), resolved: !!r.resolvedAt,
        status: r.resolvedAt ? 'RESOLVED' : r.reviewingAt ? 'REVIEWING' : 'NEW', resolutionNote: r.resolutionNote, resolvedAt: r.resolvedAt?.toISOString() ?? null,
        review: rv ? { id: rv.id, postId: rv.postId, comment: rv.comment, rating: rv.rating, hidden: !!rv.hiddenAt } : null,
      };
    });
  }

  /** แอดมินเริ่มตรวจรายงาน → สถานะ "กำลังตรวจ" */
  async reviewReport(id: string) {
    const r = await this.prisma.userReport.updateMany({ where: { id, resolvedAt: null }, data: { reviewingAt: new Date() } });
    if (!r.count) throw new NotFoundException(bi('Report not found', 'ไม่พบรายงาน'));
    return { ok: true };
  }

  async resolveReport(id: string, note = '') {
    const r = await this.prisma.userReport.updateMany({ where: { id, resolvedAt: null }, data: { resolvedAt: new Date(), resolutionNote: note || null } });
    if (!r.count) throw new NotFoundException(bi('Report not found', 'ไม่พบรายงาน'));
    return { ok: true };
  }
}

@Controller('chat')
@UseGuards(AuthGuard)
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get()
  list(@CurrentUser() u: AuthUser, @Query('q') q?: string) { return this.chat.list(u.id, q ?? ''); }

  @Get('unread')
  unread(@CurrentUser() u: AuthUser) { return this.chat.unreadTotal(u.id); }

  @Get('users')
  users(@CurrentUser() u: AuthUser, @Query('q') q?: string) { return this.chat.searchUsers(u.id, q ?? ''); }

  @Get('users/:id')
  profile(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.chat.profile(u.id, id, u.role); }

  @Post('users/:id/block')
  @HttpCode(200)
  block(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.chat.block(u.id, id, true); }

  @Delete('users/:id/block')
  unblock(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.chat.block(u.id, id, false); }

  @Post('users/:id/report')
  @HttpCode(200)
  report(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(reportUserSchema)) body: ReportUserInput) { return this.chat.report(u.id, id, body); }

  @Post('requests')
  @HttpCode(200)
  request(@CurrentUser() u: AuthUser, @Body(new ZodPipe(chatRequestSchema)) body: ChatRequestInput) { return this.chat.request(u.id, body); }

  @Get(':id')
  detail(@CurrentUser() u: AuthUser, @Param('id') id: string, @Query('before') before?: string) {
    const b = before ? new Date(before) : undefined;
    return this.chat.detail(u.id, id, b && !Number.isNaN(b.getTime()) ? b : undefined);
  }

  @Post(':id/accept')
  @HttpCode(200)
  accept(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.chat.respond(u.id, id, true); }

  @Post(':id/decline')
  @HttpCode(200)
  decline(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.chat.respond(u.id, id, false); }

  @Delete(':id/request')
  cancel(@CurrentUser() u: AuthUser, @Param('id') id: string) { return this.chat.cancelRequest(u.id, id); }

  @Post(':id/messages')
  @HttpCode(200)
  send(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body(new ZodPipe(sendMessageSchema)) body: SendMessageInput) { return this.chat.send(u.id, id, body); }
}

@Controller('admin/reports')
@UseGuards(AuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminReportsController {
  constructor(private readonly chat: ChatService) {}

  @Get()
  list() { return this.chat.adminReports(); }

  @Post(':id/reviewing')
  @HttpCode(200)
  reviewing(@Param('id') id: string) { return this.chat.reviewReport(id); }

  @Post(':id/resolve')
  @HttpCode(200)
  resolve(@Param('id') id: string, @Body(new ZodPipe(resolveReportSchema)) body: { note: string }) { return this.chat.resolveReport(id, body.note); }
}
