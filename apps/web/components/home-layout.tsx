'use client';
import { createContext, CSSProperties, FormEvent, ReactNode, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight, BellRing, CalendarDays, Clock3, ExternalLink, Flame, GraduationCap, Hourglass, Megaphone, MessageCircle, Send, ShieldAlert, Sun, Trophy, Users, X,
} from 'lucide-react';
import {
  AD_PLACEMENT_LABEL, AD_PLACEMENTS, type ActiveAds, type AdPlacement, type ConversationSummary, type QuestOverview, type QuestPeriod,
  type ReminderItem, type RemindersResponse,
} from '@tembo/shared';
import { api, post } from '@/lib/api';
import { useMe } from '@/components/shell';
import { useAds } from '@/components/ads';
import { ChatDockSlot, useChatPopup } from '@/components/chat/popup';
import { cx, ErrorText, VerifiedBadge } from '@/components/ui';
import { CoinWord, useT } from '@/lib/i18n';

/**
 * Figma: Feed — Desktop · Tablet · Mobile
 * Desktop (≥1280): แบนเนอร์บน (ค้างใต้แถบหัว) + 3 คอลัมน์ — ซ้าย/ขวาอยู่กับที่ สูงพอดีจอ เลื่อนภายในได้ · เลื่อนเฉพาะฟีดตรงกลาง
 *   คอลัมน์ขวา: Reminder → แชทล่าสุด 3–4 ห้อง → หน้าต่างแชท (ทีละ 1 ห้อง) วางต่อใต้รายชื่อ
 * Tablet (≥768): ฟีด + คอลัมน์ขวาที่อยู่กับที่ · Mobile: เรียงลงมา + แถบแชทด้านล่าง
 */
const InquiryCtx = createContext<(p: AdPlacement) => void>(() => undefined);

/** วัดขอบล่างของแบนเนอร์ที่ค้างอยู่ → ใช้เป็นจุดเริ่มของคอลัมน์ซ้าย/ขวา */
function useStickyBottom() {
  const ref = useRef<HTMLDivElement>(null);
  const [bottom, setBottom] = useState(160);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setBottom(Math.round((parseFloat(getComputedStyle(el).top) || 0) + el.offsetHeight));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, []);
  return { ref, bottom };
}

const SIDE = 'md:sticky md:top-[var(--dash-top)] md:h-[calc(100dvh-var(--dash-top))]';

/**
 * คอลัมน์ข้างที่เลื่อนแยกจากฟีด: ซ่อนแถบเลื่อน (แสดงแบบบางเมื่อเอาเมาส์วาง/โฟกัสในคอลัมน์)
 * และมีเงาจางที่ขอบล่างเมื่อยังมีเนื้อหาต่อ
 */
function SideColumn({ className, children }: { className: string; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const check = () => setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 4);
    check();
    el.addEventListener('scroll', check, { passive: true });
    const ro = new ResizeObserver(check);
    ro.observe(el);
    for (const c of Array.from(el.children)) ro.observe(c);
    return () => { el.removeEventListener('scroll', check); ro.disconnect(); };
  }, []);
  return (
    <div className={cx('relative', SIDE, className)}>
      <aside ref={box} className="tembo-side-scroll flex h-full flex-col gap-4 pb-4 md:overflow-y-auto md:overscroll-contain">{children}</aside>
      <div aria-hidden className={cx('pointer-events-none absolute inset-x-0 bottom-0 hidden h-12 bg-gradient-to-t from-background to-transparent transition-opacity duration-200 md:block', more ? 'opacity-100' : 'opacity-0')} />
    </div>
  );
}

export function HomeLayout({ ads: given, children }: { ads?: ActiveAds | null; children: ReactNode }) {
  const own = useAds();
  const ads = given === undefined ? own : given;
  const [inquiry, setInquiry] = useState<AdPlacement | null>(null);
  const quests = useQuests();
  const reminders = useReminders();
  const { ref, bottom } = useStickyBottom();
  const chatOpen = useDockedChatOpen();
  return (
    <InquiryCtx.Provider value={setInquiry}>
    <div className="pb-20 md:-mb-16 md:pb-0" style={{ '--dash-top': `${bottom}px` } as CSSProperties}>
      {/* แถบหัว + แบนเนอร์ยาวด้านบน ค้างอยู่ตลอดเวลาเลื่อน */}
      <div ref={ref} className="sticky top-[60px] z-30 -mx-5 -mt-4 bg-background px-5 pt-3 pb-3 md:top-[68px] md:-mx-6 md:px-6 xl:top-[72px]">
        <TopAd ads={ads} onInquiry={setInquiry} />
      </div>
      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_256px] xl:grid-cols-[300px_minmax(0,680px)_300px] xl:justify-center">
        <SideColumn className="hidden xl:block">
          <SideAd ads={ads} onInquiry={setInquiry} />
          <QuestHero q={quests} />
          <QuestCategories q={quests} />
        </SideColumn>
        <section className="min-w-0 space-y-3 md:min-h-[calc(100dvh-var(--dash-top))] md:pb-6">
          <div className="space-y-4 md:hidden">
            <QuestHero q={quests} />
            <ReminderCard data={reminders} />
          </div>
          {children}
        </section>
        <SideColumn className="hidden md:block">
          <div className="xl:hidden"><QuestHero q={quests} /></div>
          {/* เปิดแชทอยู่ (จอกว้าง) → ย่อ Reminder เหลือ 1 รายการ ให้หน้าต่างแชทมีที่พอ */}
          <ReminderCard data={reminders} limit={chatOpen ? 1 : 3} />
          <ChatPanel compact={chatOpen} />
          {/* หน้าต่างแชทที่เปิดอยู่ (จอ ≥ 1280px) วางต่อใต้รายชื่อแชท กว้างเท่ากัน */}
          <ChatDockSlot className="-mt-2 flex min-h-[300px] flex-1 flex-col" />
          {/* แท็บเล็ต: กล่องโฆษณาอยู่ท้ายคอลัมน์ขวา */}
          <div className="xl:hidden"><SideAd ads={ads} onInquiry={setInquiry} /></div>
        </SideColumn>
      </div>
      <ChatDock />
      {inquiry && <AdInquiryModal placement={inquiry} onClose={() => setInquiry(null)} />}
    </div>
    </InquiryCtx.Provider>
  );
}

function useQuests() {
  const [q, setQ] = useState<QuestOverview | null>(null);
  useEffect(() => { api<QuestOverview>('/quests').then(setQ).catch(() => undefined); }, []);
  return q;
}
/** มีหน้าต่างแชทวางอยู่ในคอลัมน์ขวา (จอ ≥ 1280px) */
function useDockedChatOpen() {
  const { current } = useChatPopup();
  const [xl, setXl] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1280px)');
    const sync = () => setXl(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return xl && !!current;
}
function useReminders() {
  const [r, setR] = useState<RemindersResponse | null>(null);
  useEffect(() => { api<RemindersResponse>('/reminders').then(setR).catch(() => setR({ items: [] })); }, []);
  return r;
}

const card = 'rounded-[20px] bg-card shadow-card';

// ───────── โฆษณา: ยังไม่มีผู้ลง → ปุ่ม "สนใจลงโฆษณา" ─────────

function TopAd({ ads, onInquiry }: { ads: ActiveAds | null; onInquiry: (p: AdPlacement) => void }) {
  const { t } = useT();
  const b = ads?.banners[0];
  if (b) {
    const inner = (
      <>
        <span className="rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-bold text-indigo">{t('Sponsored', 'ได้รับการสนับสนุน')}</span>
        <span className="min-w-0 flex-1 truncate text-[15px] font-extrabold text-indigo">{b.title}{b.body && <span className="ml-2 font-medium text-indigo/70">{b.body}</span>}</span>
        {b.linkUrl && <span className="flex shrink-0 items-center gap-1 rounded-full bg-indigo px-4 py-2 text-xs font-bold text-white">{t('Learn more', 'ดูเพิ่มเติม')}<ExternalLink className="size-3.5" /></span>}
      </>
    );
    const cls = 'flex min-h-[56px] items-center gap-3 rounded-[20px] bg-gradient-to-r from-[#d9d0ff] to-[#ffe3a6] px-4 py-2 md:min-h-[90px] md:px-5 md:py-3';
    return b.linkUrl
      ? <a href={b.linkUrl} target="_blank" rel="noopener noreferrer sponsored" onClick={() => { post(`/ads/${b.id}/click`, {}).catch(() => undefined); }} className={cls}>{inner}</a>
      : <div className={cls}>{inner}</div>;
  }
  return (
    <div className="flex min-h-[56px] items-center gap-3 rounded-[20px] bg-gradient-to-r from-[#d9d0ff] to-[#ffe3a6] px-4 py-2 md:min-h-[90px] md:px-5 md:py-3">
      <span className="hidden rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-bold text-indigo sm:inline">{t('Ad space', 'พื้นที่โฆษณา')}</span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block text-[13px] font-extrabold text-indigo md:text-[15px]">{t('Reach CMU students here', 'โปรโมตถึงนักศึกษา มช. ตรงนี้')}</span>
        <span className="hidden text-xs text-indigo/70 sm:block">{t('Shops, clubs and campaigns: put your banner in front of every TEMBO user.', 'ร้านค้า ชมรม หรือแคมเปญ ลงแบนเนอร์ให้ผู้ใช้ TEMBO ทุกคนเห็น')}</span>
      </span>
      <button type="button" onClick={() => onInquiry('TOP_BANNER')} className="shrink-0 rounded-full bg-indigo px-4 py-2 text-xs font-bold text-white hover:bg-indigo/90">{t('Advertise with us', 'สนใจลงโฆษณา')}</button>
    </div>
  );
}

/** กล่องโฆษณา 300 × 250 (เดสก์ท็อป: คอลัมน์ซ้าย · แท็บเล็ต: คอลัมน์ขวา) */
export function SideAd({ ads, onInquiry }: { ads?: ActiveAds | null; onInquiry: (p: AdPlacement) => void }) {
  const { t } = useT();
  const placement: AdPlacement = 'SIDEBAR';
  const s = ads?.side;
  if (s) {
    const inner = (
      <>
        <span className="rounded-full bg-lavender-soft px-2 py-0.5 text-[10px] font-bold text-muted-foreground">{t('Sponsored', 'ได้รับการสนับสนุน')} · {s.advertiser}</span>
        {s.imageUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={s.imageUrl} alt="" className="mt-2 aspect-[300/170] w-full rounded-2xl object-cover" />
          : <span className="mt-2 flex aspect-[300/170] items-center justify-center rounded-2xl bg-gradient-to-br from-[#d9d0ff] to-[#ffe3a6] text-indigo"><Megaphone className="size-8" /></span>}
        <span className="mt-2.5 block text-sm font-extrabold">{s.title}</span>
        {s.body && <span className="line-clamp-3 block text-xs text-muted-foreground">{s.body}</span>}
      </>
    );
    return s.linkUrl
      ? <a href={s.linkUrl} target="_blank" rel="noopener noreferrer sponsored" onClick={() => { post(`/ads/${s.id}/click`, {}).catch(() => undefined); }} className={cx(card, 'block p-3 hover:shadow-float')}>{inner}</a>
      : <div className={cx(card, 'p-3')}>{inner}</div>;
  }
  return (
    <div className={cx(card, 'p-3')}>
      <span className="rounded-full bg-lavender-soft px-2 py-0.5 text-[10px] font-bold text-muted-foreground">{t('Ad space', 'พื้นที่โฆษณา')}</span>
      <div className="mt-2 flex aspect-[300/170] flex-col items-center justify-center gap-1 rounded-2xl bg-gradient-to-br from-[#d9d0ff] to-[#ffe3a6] text-indigo">
        <Megaphone className="size-8" />
        <span className="text-sm font-extrabold">{t('Your ad here · 300 × 250', 'โฆษณาของคุณ · 300 × 250')}</span>
      </div>
      <p className="mt-2.5 text-sm font-extrabold">{t('Promote to CMU students', 'โปรโมตถึงนักศึกษา มช.')}</p>
      <p className="text-xs text-muted-foreground">{t('Tell us what you want to promote. An admin will reply in chat.', 'บอกเราว่าอยากโปรโมตอะไร แอดมินจะตอบกลับในแชท')}</p>
      <button type="button" onClick={() => onInquiry(placement)} className="mt-2.5 h-9 w-full rounded-full bg-indigo text-xs font-bold text-white hover:bg-indigo/90">{t('Advertise with us', 'สนใจลงโฆษณา')}</button>
    </div>
  );
}

/** ฟอร์มสนใจลงโฆษณา → ส่งข้อความหาแอดมินในแชท แล้วเปิดห้องแชทนั้น */
function AdInquiryModal({ placement, onClose }: { placement: AdPlacement; onClose: () => void }) {
  const { t, p } = useT();
  const router = useRouter();
  const [where, setWhere] = useState<AdPlacement>(placement);
  const [org, setOrg] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const r = await post<{ conversationId: string }>('/ads/inquiry', { placement: where, organization: org, note });
      router.push(`/chat/${r.conversationId}`);
    } catch (err) { setError((err as Error).message); setBusy(false); }
  }
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-indigo/30 p-0 backdrop-blur-[2px] sm:items-center sm:p-5" onClick={onClose}>
      <form role="dialog" aria-modal="true" aria-label={t('Advertise with TEMBO', 'สนใจลงโฆษณากับ TEMBO')} onSubmit={submit} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md space-y-3 rounded-t-3xl bg-card p-5 shadow-float sm:rounded-3xl">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-lavender text-primary"><Megaphone className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-extrabold">{t('Advertise with TEMBO', 'สนใจลงโฆษณากับ TEMBO')}</h2>
            <p className="text-xs text-muted-foreground">{t('We’ll send this to an admin in chat. They’ll reply with prices and formats.', 'เราจะส่งข้อความนี้ถึงแอดมินในแชท แอดมินจะตอบกลับเรื่องราคาและรูปแบบ')}</p>
          </div>
          <button type="button" aria-label={t('Close', 'ปิด')} onClick={onClose} className="rounded-full p-1 text-muted-foreground hover:bg-lavender-soft"><X className="size-5" /></button>
        </div>
        <fieldset className="space-y-1.5">
          <legend className="mb-1.5 text-sm font-bold">{t('Where would you like to appear?', 'อยากลงตำแหน่งไหน')}</legend>
          <div className="flex flex-wrap gap-1.5">
            {AD_PLACEMENTS.map((x) => (
              <button key={x} type="button" aria-pressed={where === x} onClick={() => setWhere(x)}
                className={cx('rounded-full px-3 py-1.5 text-xs font-bold', where === x ? 'bg-indigo text-white' : 'bg-lavender-soft text-indigo hover:bg-lavender')}>{p(AD_PLACEMENT_LABEL[x])}</button>
            ))}
          </div>
        </fieldset>
        <label className="block space-y-1 text-sm"><span className="font-bold">{t('Shop / club / organization (optional)', 'ร้าน / ชมรม / หน่วยงาน (ไม่บังคับ)')}</span>
          <input value={org} onChange={(e) => setOrg(e.target.value)} maxLength={100} className="h-11 w-full rounded-xl border border-border bg-card px-3 outline-none focus:border-primary" />
        </label>
        <label className="block space-y-1 text-sm"><span className="font-bold">{t('What do you want to promote? (optional)', 'อยากโปรโมตอะไร (ไม่บังคับ)')}</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} placeholder={t('e.g. 20% off for students, 2 weeks', 'เช่น ส่วนลด 20% สำหรับนักศึกษา ลง 2 สัปดาห์')}
            className="w-full rounded-xl border border-border bg-card p-3 outline-none focus:border-primary" />
        </label>
        <ErrorText>{error}</ErrorText>
        <button disabled={busy} className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-white disabled:opacity-60">
          <Send className="size-4" />{busy ? t('Sending…', 'กำลังส่ง…') : t('Send to admin in chat', 'ส่งข้อความหาแอดมิน')}
        </button>
      </form>
    </div>
  );
}

// ───────── ภารกิจ ─────────

function QuestHero({ q }: { q: QuestOverview | null }) {
  const { t, p } = useT();
  const now = q?.quests.filter((x) => x.period !== 'SEMESTER') ?? [];
  const done = now.filter((x) => x.status === 'READY' || x.status === 'CLAIMED').length;
  const next = now.find((x) => x.status === 'IN_PROGRESS');
  return (
    <Link href="/quests" className="block rounded-[20px] bg-indigo p-4 text-white shadow-card">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 leading-tight">
          <p className="text-[11px] text-white/70">{t('Your quests', 'ภารกิจของคุณ')}</p>
          <p className="truncate text-[15px] font-extrabold">{next ? p(next.title) : t('Make today count', 'ทำวันนี้ให้คุ้ม')}</p>
        </div>
        {!!q?.streak && <span className="flex shrink-0 items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold text-[#ffd36e]"><Flame className="size-3.5" />{t(`${q.streak}-day streak`, `ต่อเนื่อง ${q.streak} วัน`)}</span>}
      </div>
      <div className="mt-3 flex justify-between text-[11px]"><span className="text-white/70">{t('Progress', 'ความคืบหน้า')}</span><b>{t(`${done} / ${now.length} quests`, `${done} / ${now.length} ภารกิจ`)}</b></div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full bg-white" style={{ width: `${now.length ? (done / now.length) * 100 : 0}%` }} /></div>
      <div className="mt-3 flex items-center justify-between text-xs">
        <span className="flex items-center gap-1.5 font-bold"><Trophy className="size-4 text-[#ffd36e]" />{q ? t(`Level ${q.level} · ${p(q.levelName)}`, `เลเวล ${q.level} · ${p(q.levelName)}`) : '…'}</span>
        <b className="text-[#ffd36e]">+{q?.totalClaimed ?? 0} <CoinWord /></b>
      </div>
    </Link>
  );
}

const PERIODS: { key: QuestPeriod; en: string; th: string; icon: typeof Sun; bg: string; fg: string }[] = [
  { key: 'DAILY', en: 'Daily', th: 'รายวัน', icon: Sun, bg: 'bg-coin-soft', fg: 'text-warning-foreground' },
  { key: 'WEEKLY', en: 'Weekly', th: 'รายสัปดาห์', icon: CalendarDays, bg: 'bg-lavender', fg: 'text-primary' },
  { key: 'SEMESTER', en: 'Semester', th: 'ภาคการศึกษา', icon: GraduationCap, bg: 'bg-success-soft', fg: 'text-success' },
];
function QuestCategories({ q }: { q: QuestOverview | null }) {
  const { t } = useT();
  const daily = q?.quests.find((x) => x.period === 'DAILY');
  const hours = daily ? Math.max(0, Math.ceil((Date.parse(daily.endsAt) - Date.now()) / 3_600_000)) : null;
  return (
    <div className={cx(card, 'p-4')}>
      <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-extrabold">{t('Quest categories', 'หมวดภารกิจ')}</h3>
        {hours !== null && <span className="text-[11px] font-bold text-primary">{t(`Resets in ${hours}h`, `รีเซ็ตใน ${hours} ชม.`)}</span>}</div>
      <div className="space-y-1">
        {PERIODS.map((x) => {
          const list = q?.quests.filter((y) => y.period === x.key) ?? [];
          const done = list.filter((y) => y.status === 'READY' || y.status === 'CLAIMED').length;
          const left = list.filter((y) => y.status !== 'CLAIMED').reduce((a, y) => a + y.reward, 0);
          return (
            <Link key={x.key} href={`/quests#${x.key.toLowerCase()}`} className="flex items-center gap-3 rounded-xl p-1.5 hover:bg-lavender-soft/60">
              <span className={cx('flex size-10 items-center justify-center rounded-xl', x.bg, x.fg)}><x.icon className="size-5" /></span>
              <span className="min-w-0 flex-1 leading-tight"><b className="block text-sm">{t(x.en, x.th)}</b><span className={cx('text-[11px] font-bold', x.fg)}>{t(`${done} of ${list.length} done`, `เสร็จ ${done} จาก ${list.length}`)}</span></span>
              {left > 0 && <span className="rounded-full bg-coin-soft px-2.5 py-1 text-[11px] font-extrabold">+{left}</span>}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

// ───────── Reminder: กำหนดการส่วนตัวที่ใกล้ถึง ─────────

const KIND: Record<ReminderItem['kind'], { icon: typeof CalendarDays; tile: string; en: string; th: string }> = {
  EVENT: { icon: CalendarDays, tile: 'bg-lavender text-primary', en: 'Event', th: 'กิจกรรม' },
  WAITLIST: { icon: Hourglass, tile: 'bg-coin-soft text-warning-foreground', en: 'Waitlist', th: 'รอคิว' },
  HOSTING: { icon: Users, tile: 'bg-success-soft text-success', en: 'Hosting', th: 'คุณจัด' },
  LESSON: { icon: GraduationCap, tile: 'bg-[#e3efff] text-[#2f6fd6]', en: 'Lesson', th: 'คาบติว' },
  TUTOR_NOTE: { icon: BellRing, tile: 'bg-[#fde3e3] text-destructive', en: 'Tutoring update', th: 'อัปเดตการติว' },
};

function ReminderCard({ data, limit = 3 }: { data: RemindersResponse | null; limit?: number }) {
  const { t, p, lang } = useT();
  const [all, setAll] = useState(false);
  if (!data) return <div className={cx(card, 'h-40 shrink-0 animate-pulse')} />;
  const items = all ? data.items : data.items.slice(0, limit);
  const locale = lang === 'th' ? 'th-TH' : 'en-GB';
  return (
    <div className={cx(card, 'shrink-0 p-4')}>
      <div className="mb-2.5 flex items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-full bg-lavender text-primary"><BellRing className="size-4" /></span>
        <h3 className="text-[17px] font-extrabold">{t('Reminder', 'กำหนดการของฉัน')}</h3>
        {data.items.length > limit && <button type="button" onClick={() => setAll(!all)} className="ml-auto text-xs font-bold text-primary">{all ? t('Show less', 'ย่อ') : t(`All ${data.items.length}`, `ทั้งหมด ${data.items.length}`)}</button>}
      </div>
      {!items.length ? (
        <div className="flex flex-col items-center gap-1 py-3 text-center">
          <Clock3 className="size-6 text-muted-foreground/60" />
          <p className="text-xs text-muted-foreground">{t('Nothing coming up. Events you join and lessons you book show up here.', 'ยังไม่มีกำหนดการ กิจกรรมที่ลงทะเบียนและคาบติวที่จองจะขึ้นที่นี่')}</p>
        </div>
      ) : (
        <ul className="space-y-1">
          {items.map((i) => {
            const k = KIND[i.kind];
            const d = new Date(i.at);
            const note = i.kind === 'TUTOR_NOTE';
            return (
              <li key={i.id}>
                <Link href={i.link} className="flex gap-2.5 rounded-xl p-1.5 hover:bg-lavender-soft/60">
                  {/* ป้ายวันที่ */}
                  <span className={cx('flex size-11 shrink-0 flex-col items-center justify-center rounded-xl leading-none', k.tile)}>
                    {note ? <k.icon className="size-5" /> : <>
                      <b className="text-[17px] font-extrabold">{d.getDate()}</b>
                      <span className="mt-0.5 text-[10px] font-bold">{d.toLocaleDateString(locale, { month: 'short' })}</span>
                    </>}
                  </span>
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="flex items-center gap-1 text-[10px] font-bold text-muted-foreground"><k.icon className="size-3" />{t(k.en, k.th)}</span>
                    <b className="block truncate text-[13px]">{p(i.title)}</b>
                    {i.detail && <span className="block truncate text-[11px] text-muted-foreground">{p(i.detail)}</span>}
                    <span className={cx('mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold', i.urgent ? 'bg-[#fde3e3] text-destructive' : 'bg-lavender-soft text-primary')}>{p(i.when)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ───────── แชท: ลิงก์ไปหน้าแชทเต็ม ─────────

function useChats() {
  const [rows, setRows] = useState<ConversationSummary[] | null>(null);
  useEffect(() => { api<ConversationSummary[]>('/chat').then(setRows).catch(() => setRows([])); }, []);
  const visible = rows?.filter((c) => c.status === 'ACCEPTED' || c.incoming) ?? null;
  const unread = visible?.reduce((a, c) => a + c.unread + (c.incoming ? 1 : 0), 0) ?? 0;
  return { rows: visible, unread };
}
const ago = (iso: string, lang: 'en' | 'th') => {
  const m = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (m < 60) return lang === 'th' ? `${m} นาที` : `${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return lang === 'th' ? `${h} ชม.` : `${h} h`;
  return lang === 'th' ? `${Math.round(h / 24)} วัน` : `${Math.round(h / 24)} d`;
};
const AV = ['bg-[#dff5e8] text-success', 'bg-coin-soft text-warning-foreground', 'bg-lavender text-primary'];

/** จำนวนห้องล่าสุดที่แสดง: จอสูง 4 ห้อง · จอเตี้ย 3 ห้อง */
function useRowCount() {
  const [n, setN] = useState(3);
  useEffect(() => {
    const mq = window.matchMedia('(min-height: 900px)');
    const sync = () => setN(mq.matches ? 4 : 3);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  return n;
}

function ChatPanel({ compact = false }: { compact?: boolean }) {
  const { t, lang } = useT();
  const popup = useChatPopup();
  const { rows, unread } = useChats();
  const count = useRowCount() - (compact ? 1 : 0);
  return (
    <div className="shrink-0 space-y-2">
      <div className="flex items-center gap-2 px-1">
        <h3 className="text-[17px] font-extrabold">{t('Chat', 'แชท')}</h3>
        {unread > 0 && <span className="rounded-full bg-lavender px-2 py-0.5 text-[11px] font-bold text-primary">{t(`${unread} new`, `ใหม่ ${unread}`)}</span>}
        {/* ไปหน้าแชทเต็ม (การค้นหาคนแยกอยู่ที่ช่องค้นหาด้านบน) */}
        <Link href="/chat" className="ml-auto flex items-center gap-1 rounded-full bg-lavender-soft px-3 py-1.5 text-xs font-bold text-primary hover:bg-lavender">
          <MessageCircle className="size-3.5" />{t('Open Chat', 'เปิดหน้าแชท')}<ArrowUpRight className="size-3.5" />
        </Link>
      </div>
      {rows === null ? <div className={cx(card, 'h-32 animate-pulse')} /> : !rows.length ? (
        <div className={cx(card, 'p-4 text-center text-xs text-muted-foreground')}>{t('No chats yet', 'ยังไม่มีแชท')}</div>
      ) : (
        <div className={cx(card, 'divide-y divide-border/60 overflow-hidden p-1')}>
          {rows.slice(0, count).map((c, i) => {
            const active = popup.current === c.id;
            return (
              <Link key={c.id} href={`/chat/${c.id}`} aria-current={active || undefined}
                onClick={(e) => { if (window.matchMedia('(min-width: 768px)').matches) { e.preventDefault(); popup.open(c.id); } }}
                className={cx('flex items-center gap-3 rounded-2xl p-2.5 transition', active ? 'bg-lavender' : 'hover:bg-lavender-soft/70')}>
                <span className="relative shrink-0">
                  <span className={cx('flex size-10 items-center justify-center rounded-full text-base font-extrabold', AV[i % 3])}>{c.other.name.slice(0, 1).toUpperCase()}</span>
                  {c.other.online && <span className="absolute right-0 bottom-0 size-3 rounded-full border-2 border-card bg-success" />}
                </span>
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="flex items-center justify-between gap-2"><b className="flex min-w-0 items-center gap-1 text-sm"><span className="truncate">{c.other.name}</span>{c.other.verified && <VerifiedBadge size={13} />}</b><span className="shrink-0 text-[10px] text-muted-foreground">{ago(c.lastMessageAt, lang)}</span></span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-muted-foreground">{c.incoming ? t('Wants to chat with you', 'ส่งคำขอแชทมา') : c.last ? `${c.last.mine ? t('You: ', 'คุณ: ') : ''}${c.last.body || t('Shared an activity', 'แชร์กิจกรรม')}` : ''}</span>
                    {c.unread > 0 && <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-white">{c.unread}</span>}
                  </span>
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** มือถือ: แถบแชทติดด้านล่าง → หน้าแชทเต็ม */
function ChatDock() {
  const { t } = useT();
  const { rows, unread } = useChats();
  return (
    <Link href="/chat" className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center gap-3 border-t border-border bg-card/95 px-5 backdrop-blur md:hidden">
      <span className="flex size-10 items-center justify-center rounded-full bg-lavender text-primary"><MessageCircle className="size-5" /></span>
      <b className="text-[15px]">{t('Chat', 'แชท')}</b>
      {unread > 0 && <span className="rounded-full bg-lavender px-2 py-0.5 text-[11px] font-bold text-primary">{t(`${unread} new`, `ใหม่ ${unread}`)}</span>}
      <span className="ml-auto flex -space-x-2">
        {rows?.slice(0, 3).map((c, i) => <span key={c.id} className={cx('flex size-8 items-center justify-center rounded-full border-2 border-card text-xs font-extrabold', AV[i % 3])}>{c.other.name.slice(0, 1).toUpperCase()}</span>)}
      </span>
    </Link>
  );
}

// ───────── แจ้งยืนยันอีเมล (Figma: Verify notice) ─────────

export function VerifyNotice() {
  const { me } = useMe();
  const { t } = useT();
  if (me.cmuVerified) return null;
  return (
    <div className="flex items-center gap-2.5 rounded-2xl bg-[#fde3e3] px-4 py-3 text-xs text-indigo">
      <ShieldAlert className="size-5 shrink-0 text-destructive" />
      <span><b className="text-destructive">{t('Verify your @cmu.ac.th email', 'ยืนยันอีเมล @cmu.ac.th')}</b> {t('to get the blue badge and redeem CMU-only rewards.', 'เพื่อรับติ๊กฟ้า และแลกของรางวัลเฉพาะ มช.')} <Link href="/me#cmu" className="font-bold underline">{t('Verify now', 'ยืนยันเลย')}</Link></span>
    </div>
  );
}
