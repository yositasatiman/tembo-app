import { Controller, Get, Injectable, Query, UseGuards } from '@nestjs/common';
import { bi, EXPLORE_SORTS, ExploreSort, FEED_TABS, FeedItem, FeedTab, preferenceKeywords, scoreFeedItem, type EventSummary, type SurveySummary } from '@tembo/shared';
import { AuthGuard, AuthUser, CurrentUser } from '../common/auth';
import { EventsService } from '../events/events.service';
import { PrismaService } from '../prisma/prisma.service';
import { SurveysService } from '../surveys/surveys.service';
import { TutorsService } from '../tutors/tutors.service';

type Ranked = FeedItem & { relevant: boolean; at: string };

/**
 * เมนูหลัก 2 หน้า
 * - All (explore): ทุกบริการรวมกัน — newest ใหม่สุด / closing ใกล้หมดเขต / rewards รางวัลสูงสุด / saved ที่บันทึกไว้ (ทุกประเภท)
 * - Feed: foryou ตามความสนใจ (scoreFeedItem) / faculty เกี่ยวกับคณะของฉัน / university เนื้อหาทางการระดับมหาวิทยาลัย
 */
@Injectable()
export class FeedService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly surveys: SurveysService,
    private readonly events: EventsService,
    private readonly tutors: TutorsService,
  ) {}

  private async viewer(viewerId: string) {
    const [user, saved] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: viewerId }, select: { interests: true, interestTopics: true, preferenceText: true, faculty: true, studyYear: true } }),
      this.prisma.eventSave.findMany({ where: { userId: viewerId }, orderBy: { createdAt: 'desc' }, take: 20, select: { event: { select: { tags: true } } } }),
    ]);
    return { ...user, topics: user.interestTopics, keywords: preferenceKeywords(user.preferenceText), savedTags: [...new Set(saved.flatMap((x) => x.event.tags))] };
  }

  /** แบบสอบถามที่ผู้ดูทำได้ (ไม่ใช่ของตัวเอง ยังไม่ตอบ ยังมีที่ว่าง และอยู่ในกลุ่มเป้าหมาย) */
  private openSurveys(list: SurveySummary[], user: { faculty: string | null; studyYear: number | null }) {
    return list.filter((s) => !s.isMine && !s.responded && s.status === 'OPEN' && s.payableResponses > 0
      && (!s.eligibleFaculties.length || (!!user.faculty && s.eligibleFaculties.includes(user.faculty)))
      && (!s.eligibleYears.length || (!!user.studyYear && s.eligibleYears.includes(user.studyYear))));
  }

  async feed(viewerId: string, tab: FeedTab): Promise<FeedItem[]> {
    const [user, surveys, events] = await Promise.all([this.viewer(viewerId), this.surveys.list(viewerId, 100), this.events.list(viewerId, 'all')]);
    const now = Date.now();
    let s = this.openSurveys(surveys, user);
    let e = events.filter((x) => !x.isOrganizer);

    if (tab === 'faculty' || tab === 'university') {
      // ผู้โพสต์: คณะ + สิทธิ์โพสต์ทางการ
      const [owners, organizers] = await Promise.all([
        this.prisma.survey.findMany({ where: { id: { in: s.map((x) => x.id) } }, select: { id: true, owner: { select: { faculty: true, canPostUniversity: true, canPostFaculty: true, role: true } } } }),
        this.prisma.event.findMany({ where: { id: { in: e.map((x) => x.id) } }, select: { id: true, organizer: { select: { faculty: true } } } }),
      ]);
      const ownerOf = new Map(owners.map((o) => [o.id, o.owner]));
      const orgFaculty = new Map(organizers.map((o) => [o.id, o.organizer.faculty]));
      if (tab === 'university') {
        e = e.filter((x) => x.category === 'UNIVERSITY');
        s = s.filter((x) => { const o = ownerOf.get(x.id); return !!o && (o.canPostUniversity || o.role === 'ADMIN'); });
      } else {
        const f = user.faculty;
        e = f ? e.filter((x) => x.eligibleFaculties.includes(f) || (x.category === 'FACULTY' && orgFaculty.get(x.id) === f)) : [];
        s = f ? s.filter((x) => x.eligibleFaculties.includes(f) || ownerOf.get(x.id)?.faculty === f) : [];
      }
    }

    const items: Ranked[] = [
      ...s.map((survey) => { const sc = scoreFeedItem({ kind: 'survey', survey }, user, now); return { kind: 'survey' as const, id: survey.id, score: sc.score, reasons: sc.reasons, relevant: sc.relevant, at: survey.createdAt, survey }; }),
      ...e.map((event) => { const sc = scoreFeedItem({ kind: 'event', event }, user, now); return { kind: 'event' as const, id: event.id, score: sc.score, reasons: sc.reasons, relevant: sc.relevant, at: event.createdAt, event }; }),
    ];
    let out: Ranked[];
    if (tab === 'foryou') {
      const relevant = items.filter((i) => i.relevant);
      out = (relevant.length ? relevant : items).sort((a, b) => b.score - a.score || b.at.localeCompare(a.at));
    } else {
      // Faculty / University: ใหม่สุดก่อน (ไม่ต้องจับคู่ความสนใจ)
      out = items.sort((a, b) => b.at.localeCompare(a.at));
    }
    return out.slice(0, 60).map(({ relevant: _r, at: _a, ...rest }) => rest as FeedItem);
  }

  async explore(viewerId: string, sort: ExploreSort): Promise<FeedItem[]> {
    if (sort === 'saved') return this.saved(viewerId);
    const [user, surveys, events, tutors] = await Promise.all([
      this.viewer(viewerId), this.surveys.list(viewerId, 100), this.events.list(viewerId, 'all'), this.tutors.list(viewerId, { sort: 'newest' }),
    ]);
    const now = Date.now();
    const s = this.openSurveys(surveys, user);
    const e = events.filter((x) => !x.isOrganizer);
    const t = tutors.filter((x) => !x.isMine);
    const item = (kind: 'survey' | 'event' | 'tutor', x: SurveySummary | EventSummary | (typeof t)[number]): FeedItem =>
      kind === 'survey' ? { kind, id: x.id, score: 0, reasons: [], survey: x as SurveySummary }
        : kind === 'event' ? { kind, id: x.id, score: 0, reasons: [], event: x as EventSummary }
          : { kind, id: x.id, score: 0, reasons: [], tutor: x as (typeof t)[number] };

    if (sort === 'closing') {
      // มีกำหนดปิด: แบบสอบถาม = วันปิดรับ / กิจกรรม = ปิดรับสมัคร (หรือเวลาเริ่ม) — ติวเตอร์ไม่มีกำหนดปิด
      const rows = [
        ...s.map((x) => ({ at: x.closesAt, it: item('survey', x) })),
        ...e.filter((x) => !x.registrationClosed && !x.isFull && !x.myStatus).map((x) => ({ at: x.registrationClosesAt ?? x.startsAt, it: item('event', x) })),
      ].filter((r) => new Date(r.at).getTime() > now);
      return rows.sort((a, b) => a.at.localeCompare(b.at)).slice(0, 60).map((r) => ({ ...r.it, reasons: [closingReason(r.at, now)] }));
    }
    if (sort === 'rewards') {
      const rows = [
        ...s.filter((x) => x.rewardPerResponse > 0).map((x) => ({ v: x.rewardPerResponse, at: x.closesAt, it: item('survey', x) })),
        ...e.filter((x) => x.rewardPerCheckIn > 0 && x.rewardsLeft > 0 && !x.registrationClosed).map((x) => ({ v: x.rewardPerCheckIn, at: x.startsAt, it: item('event', x) })),
      ];
      return rows.sort((a, b) => b.v - a.v || a.at.localeCompare(b.at)).slice(0, 60).map((r) => r.it);
    }
    // newest
    const rows = [
      ...s.map((x) => ({ at: x.createdAt, it: item('survey', x) })),
      ...e.map((x) => ({ at: x.createdAt, it: item('event', x) })),
      ...t.map((x) => ({ at: x.createdAt, it: item('tutor', x) })),
    ];
    return rows.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 60).map((r) => r.it);
  }

  /** Saved รวมทุกประเภท เรียงตามเวลาที่บันทึก (ล่าสุดก่อน) */
  private async saved(viewerId: string): Promise<FeedItem[]> {
    const [surveys, events, tutors, sTimes, eTimes] = await Promise.all([
      this.surveys.saved(viewerId), this.events.list(viewerId, 'saved'), this.tutors.savedWithTime(viewerId),
      this.prisma.surveySave.findMany({ where: { userId: viewerId }, select: { surveyId: true, createdAt: true } }),
      this.prisma.eventSave.findMany({ where: { userId: viewerId }, select: { eventId: true, createdAt: true } }),
    ]);
    const sAt = new Map(sTimes.map((x) => [x.surveyId, x.createdAt.toISOString()]));
    const eAt = new Map(eTimes.map((x) => [x.eventId, x.createdAt.toISOString()]));
    const rows: { at: string; it: FeedItem }[] = [
      ...surveys.map((x) => ({ at: sAt.get(x.id) ?? x.createdAt, it: { kind: 'survey' as const, id: x.id, score: 0, reasons: [], survey: x } })),
      ...events.map((x) => ({ at: eAt.get(x.id) ?? x.createdAt, it: { kind: 'event' as const, id: x.id, score: 0, reasons: [], event: x } })),
      ...tutors.map((x) => ({ at: x.savedAt.toISOString(), it: { kind: 'tutor' as const, id: x.s.id, score: 0, reasons: [], tutor: x.s } })),
    ];
    return rows.sort((a, b) => b.at.localeCompare(a.at)).map((r) => r.it);
  }
}

function closingReason(at: string, now: number) {
  const h = (new Date(at).getTime() - now) / 3_600_000;
  if (h < 24) return bi(`Closes in ${Math.max(1, Math.round(h))} h`, `ปิดในอีก ${Math.max(1, Math.round(h))} ชม.`);
  const d = Math.round(h / 24);
  return bi(`Closes in ${d} day${d > 1 ? 's' : ''}`, `ปิดในอีก ${d} วัน`);
}

@Controller()
@UseGuards(AuthGuard)
export class FeedController {
  constructor(private readonly feed: FeedService) {}

  @Get('feed')
  get(@CurrentUser() u: AuthUser, @Query('tab') tab?: string) {
    return this.feed.feed(u.id, (FEED_TABS as readonly string[]).includes(tab ?? '') ? (tab as FeedTab) : 'foryou');
  }

  @Get('explore')
  explore(@CurrentUser() u: AuthUser, @Query('sort') sort?: string) {
    return this.feed.explore(u.id, (EXPLORE_SORTS as readonly string[]).includes(sort ?? '') ? (sort as ExploreSort) : 'newest');
  }
}
