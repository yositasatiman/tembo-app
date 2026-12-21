'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { BadgeCheck, BookOpen, CalendarDays, GraduationCap, Pencil, SlidersHorizontal, Star, Users, Wallet, X } from 'lucide-react';
import {
  TUTOR_FILTERS, TUTOR_SUBJECT_LABEL, TUTOR_SUBJECTS, type DraftSummary, type TutorBoard, type TutorBookingItem, type TutorFilter, type TutorPostSummary,
} from '@tembo/shared';
import { api } from '@/lib/api';
import { AppShell, FeedTabs, PageHeading, SubTabs } from '@/components/shell';
import { HomeLayout } from '@/components/home-layout';
import { BookingCard, fmtSlot, RatingLine, TutorAvatar, TutorCard } from '@/components/tutor/ui';
import { cx, EmptyState, Spinner } from '@/components/ui';
import { useT, CoinWord } from '@/lib/i18n';

/** เมนู Tutor: All (รายชื่อติวเตอร์) / Classes (คลาสเรียน) / My Bookings / My Classes */
const TABS: Record<TutorFilter, { en: string; th: string }> = {
  all: { en: 'All', th: 'ติวเตอร์ทั้งหมด' }, classes: { en: 'Classes', th: 'คลาสเรียน' },
  bookings: { en: 'My Bookings', th: 'การจองของฉัน' }, myclasses: { en: 'My Classes', th: 'คลาสของฉัน' },
};
/** ลิงก์เดิม (?filter=class/booked/board/mytutor) ยังใช้ได้ */
const LEGACY: Record<string, TutorFilter> = { class: 'myclasses', board: 'myclasses', booked: 'bookings', mytutor: 'bookings' };
const FILTER_KEYS = ['subject', 'mode', 'when', 'part', 'minRating', 'maxPrice', 'sort'] as const;

export default function TutorsPage() {
  return <AppShell wide><Suspense fallback={<Spinner />}><HomeLayout><Tutors /></HomeLayout></Suspense></AppShell>;
}

/** Figma: TUTOR / Browse + SEARCH / Tutor Filters */
function Tutors() {
  const { t } = useT();
  const router = useRouter();
  const params = useSearchParams();
  const raw = params.get('filter') ?? 'all';
  const filter: TutorFilter = (TUTOR_FILTERS as readonly string[]).includes(raw) ? (raw as TutorFilter) : LEGACY[raw] ?? 'all';
  const q = (params.get('q') ?? '').trim();

  function go(next: Record<string, string | null>) {
    const qs = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) { if (v === null || v === '') qs.delete(k); else qs.set(k, v); }
    router.replace(qs.size ? `/tutors?${qs}` : '/tutors', { scroll: false });
  }

  return (
    <div className="space-y-3">
      <PageHeading title={q ? t(`Search “${q}”`, `ค้นหา “${q}”`) : t('Find a tutor', 'หาติวเตอร์')} subtitle={t('Learn faster with verified student tutors', 'เรียนเก่งขึ้นกับรุ่นพี่ที่ยืนยันตัวตนแล้ว')} create={{ label: t('Create', 'สร้าง') }} />
      <FeedTabs active="tutor" />
      <SubTabs label={t('Tutor', 'ติวเตอร์')} items={TUTOR_FILTERS.map((x) => ({ key: x, ...TABS[x] }))} active={filter} onSelect={(x) => router.replace(x === 'all' ? '/tutors' : `/tutors?filter=${x}`)} />
      {filter === 'all' || filter === 'classes' ? <PostList filter={filter} params={params} go={go} />
        : filter === 'myclasses' ? <MyClasses params={params} go={go} />
          : <Bookings role="learner" />}
    </div>
  );
}

function PostList({ filter, params, go }: { filter: TutorFilter; params: URLSearchParams; go: (n: Record<string, string | null>) => void }) {
  const { t, p } = useT();
  const [rows, setRows] = useState<TutorPostSummary[] | null>(null);
  const [panel, setPanel] = useState(false);
  const qs = new URLSearchParams();
  for (const k of ['q', ...FILTER_KEYS]) { const v = params.get(k); if (v) qs.set(k, v); }
  const key = qs.toString();
  const tutorId = params.get('tutor');
  useEffect(() => { setRows(null); api<TutorPostSummary[]>(`/tutors${key ? `?${key}` : ''}`).then(setRows).catch(() => setRows([])); }, [key]);
  const shown = rows && tutorId ? rows.filter((r) => r.tutor.id === tutorId) : rows;
  const nActive = FILTER_KEYS.filter((k) => k !== 'sort' && params.get(k)).length;
  const v = (k: string, d = '') => params.get(k) ?? d;
  const clear = () => go(Object.fromEntries(FILTER_KEYS.map((k) => [k, null])));

  return (
    <>
      {tutorId && shown?.[0] && (
        <p className="flex items-center justify-between rounded-2xl bg-lavender-soft p-3 text-xs text-indigo">{t(`Classes by ${shown[0].tutor.name}`, `คลาสของ ${shown[0].tutor.name}`)}<button type="button" onClick={() => go({ tutor: null })} className="font-bold text-primary">{t('Show all', 'ดูทั้งหมด')}</button></p>
      )}
      {(
        <>
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => setPanel((x) => !x)} aria-expanded={panel}
              className={cx('flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold', nActive ? 'bg-indigo text-white' : 'bg-card text-indigo shadow-card')}>
              <SlidersHorizontal className="size-4" />{t('Filter & sort', 'กรองและเรียง')}{nActive > 0 && <span className="rounded-full bg-white/25 px-1.5 text-xs">{nActive}</span>}
            </button>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              {rows && <span aria-live="polite">{t(`${rows.length} tutor${rows.length === 1 ? '' : 's'}`, `${rows.length} คน`)}</span>}
              {nActive > 0 && <button type="button" onClick={clear} className="flex items-center gap-0.5 font-bold text-primary hover:underline"><X className="size-3.5" />{t('Clear filters', 'ล้างตัวกรอง')}</button>}
            </div>
          </div>
          {panel && (
            <div className="space-y-3 rounded-2xl bg-card p-4 shadow-card">
              <Group label={t('Topic', 'วิชา')} value={v('subject')} onChange={(x) => go({ subject: x })}
                options={[{ value: '', label: t('All', 'ทั้งหมด') }, ...TUTOR_SUBJECTS.map((s) => ({ value: s, label: p(TUTOR_SUBJECT_LABEL[s]) }))]} />
              <Group label={t('Availability', 'เวลาว่าง')} value={v('when')} onChange={(x) => go({ when: x })}
                options={[{ value: 'today', label: t('Today', 'วันนี้') }, { value: 'week', label: t('This week', 'สัปดาห์นี้') }, { value: '', label: t('Anytime', 'เมื่อไรก็ได้') }]} />
              <Group label={t('Time', 'ช่วงเวลา')} value={v('part')} onChange={(x) => go({ part: x })}
                options={[{ value: '', label: t('Any', 'ทุกช่วง') }, { value: 'morning', label: t('Morning', 'เช้า') }, { value: 'afternoon', label: t('Afternoon', 'บ่าย') }, { value: 'evening', label: t('Evening', 'เย็น') }]} />
              <Group label={t('Format', 'รูปแบบ')} value={v('mode')} onChange={(x) => go({ mode: x })}
                options={[{ value: '', label: t('Any', 'ทั้งหมด') }, { value: 'ONLINE', label: t('Online', 'ออนไลน์') }, { value: 'ONSITE', label: t('On-site', 'เจอตัว') }]} />
              <Group label={t('Price per hour', 'ราคาต่อชั่วโมง')} value={v('maxPrice')} onChange={(x) => go({ maxPrice: x })}
                options={[{ value: '', label: t('Any', 'ทุกราคา') }, { value: '150', label: '≤ 150' }, { value: '250', label: '≤ 250' }, { value: '400', label: '≤ 400' }]} />
              <Group label={t('Rating', 'คะแนนรีวิว')} value={v('minRating')} onChange={(x) => go({ minRating: x })}
                options={[{ value: '', label: t('Any', 'ทั้งหมด') }, { value: '4', label: '4+ ★' }, { value: '4.5', label: '4.5+ ★' }]} />
              <Group label={t('Sort by', 'เรียงตาม')} value={v('sort', 'rating')} onChange={(x) => go({ sort: x === 'rating' ? null : x })}
                options={[{ value: 'rating', label: t('Highest rated', 'คะแนนสูงสุด') }, { value: 'popular', label: t('Most booked', 'จองมากสุด') }, { value: 'soon', label: t('Available soonest', 'ว่างเร็วสุด') }, { value: 'price_low', label: t('Price: low to high', 'ราคาน้อยไปมาก') }, { value: 'price_high', label: t('Price: high to low', 'ราคามากไปน้อย') }]} />
            </div>
          )}
        </>
      )}
      {shown === null || shown === undefined ? <Spinner /> : !shown.length ? (
        nActive ? <EmptyState icon={<SlidersHorizontal />} title={t('No tutors match these filters', 'ไม่มีติวเตอร์ที่ตรงกับตัวกรอง')} action={<button type="button" onClick={clear} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Clear filters', 'ล้างตัวกรอง')}</button>} />
            : <EmptyState icon={<GraduationCap />} title={t('No tutors yet', 'ยังไม่มีติวเตอร์')} text={t('Good at something? Be the first to teach.', 'เก่งวิชาไหน มาเป็นติวเตอร์คนแรกกัน')} action={<Link href="/tutors/new" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Become a tutor', 'สมัครเป็นติวเตอร์')}</Link>} />
      ) : filter === 'all' && !tutorId ? <div className="space-y-3">{groupByTutor(shown).map((g) => <TutorPersonCard key={g.tutor.id} g={g} onOpen={() => go({ filter: 'classes', tutor: g.tutor.id })} />)}</div>
        : <div className="space-y-3">{shown.map((x) => <TutorCard key={x.id} p={x} />)}</div>}
    </>
  );
}

type TutorGroup = { tutor: TutorPostSummary['tutor']; posts: TutorPostSummary[]; rating: number | null; count: number; minPrice: number; nextSlot: string | null };
/** รวมโพสต์ตามติวเตอร์ (เมนู All = รายชื่อติวเตอร์) */
function groupByTutor(rows: TutorPostSummary[]): TutorGroup[] {
  const m = new Map<string, TutorPostSummary[]>();
  for (const r of rows) m.set(r.tutor.id, [...(m.get(r.tutor.id) ?? []), r]);
  return [...m.values()].map((posts) => {
    const count = posts.reduce((s, x) => s + x.ratingCount, 0);
    const sum = posts.reduce((s, x) => s + (x.rating ?? 0) * x.ratingCount, 0);
    const slots = posts.map((x) => x.nextSlot).filter((x): x is string => !!x).sort();
    return { tutor: posts[0].tutor, posts, rating: count ? Math.round((sum / count) * 10) / 10 : null, count, minPrice: Math.min(...posts.map((x) => x.pricePerHour)), nextSlot: slots[0] ?? null };
  });
}

function TutorPersonCard({ g, onOpen }: { g: TutorGroup; onOpen: () => void }) {
  const { t, lang } = useT();
  return (
    <article className="space-y-2.5 rounded-[20px] bg-card p-4 shadow-card">
      <div className="flex items-start gap-3">
        <TutorAvatar name={g.tutor.name} />
        <div className="min-w-0 flex-1">
          <Link href={`/society/u/${g.tutor.id}`} className="flex items-center gap-1 text-[15px] font-extrabold hover:text-primary">{g.tutor.name}{g.tutor.verified && <BadgeCheck className="size-4 shrink-0 text-success" />}</Link>
          <RatingLine rating={g.rating} count={g.count} />
        </div>
        <div className="shrink-0 text-right leading-tight">
          <p className="text-[10px] text-muted-foreground">{t('from', 'เริ่มต้น')}</p>
          <p className="text-lg font-extrabold">{g.minPrice.toLocaleString()} <CoinWord /></p>
          <p className="text-[10px] text-muted-foreground">{t('per hour', 'ต่อชั่วโมง')}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {g.posts.map((x) => <Link key={x.id} href={`/tutors/${x.id}`} className="rounded-full bg-lavender px-2.5 py-1 text-[11px] font-bold text-indigo hover:bg-primary hover:text-white">{x.topic}</Link>)}
      </div>
      <div className="flex items-center justify-between gap-2">
        {g.nextSlot ? <span className="flex items-center gap-1.5 text-xs font-bold text-success"><CalendarDays className="size-4" />{fmtSlot(g.nextSlot, t, lang)}</span> : <span className="text-xs text-muted-foreground">{t('No free time soon', 'ยังไม่มีเวลาว่างเร็ว ๆ นี้')}</span>}
        <button type="button" onClick={onOpen} className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white hover:bg-primary/90">{t(`${g.posts.length} class${g.posts.length > 1 ? 'es' : ''}`, `ดู ${g.posts.length} คลาส`)}</button>
      </div>
    </article>
  );
}

/** My Classes: คลาสที่ฉันเปิดสอน (Draft / Published / Paused) + ตารางสอน (ผู้จอง) */
function MyClasses({ params, go }: { params: URLSearchParams; go: (n: Record<string, string | null>) => void }) {
  const { t } = useT();
  const view = params.get('view') === 'schedule' ? 'schedule' : 'classes';
  return (
    <div className="space-y-3">
      <div role="tablist" className="flex gap-1 rounded-full bg-card p-1 shadow-card">
        {([['classes', 'My classes', 'คลาสที่เปิดสอน'], ['schedule', 'Teaching schedule', 'ตารางสอน']] as const).map(([k, en, th]) => (
          <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => go({ view: k === 'classes' ? null : k })}
            className={cx('flex-1 rounded-full py-2 text-xs font-bold', view === k ? 'bg-indigo text-white' : 'text-muted-foreground')}>{t(en, th)}</button>
        ))}
      </div>
      {view === 'classes' ? <Board /> : <Bookings role="tutor" />}
    </div>
  );
}

function Group({ label, options, value, onChange }: { label: string; options: { value: string; label: string }[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5" role="radiogroup" aria-label={label}>
      <p className="text-xs font-bold text-muted-foreground">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button key={o.value || 'any'} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
            className={cx('rounded-full px-3 py-1.5 text-xs font-bold', value === o.value ? 'bg-primary text-white' : 'bg-lavender-soft text-primary')}>{o.label}</button>
        ))}
      </div>
    </div>
  );
}

function Bookings({ role }: { role: 'learner' | 'tutor' }) {
  const { t } = useT();
  const [rows, setRows] = useState<TutorBookingItem[] | null>(null);
  useEffect(() => { setRows(null); api<TutorBookingItem[]>(`/bookings?role=${role}`).then(setRows).catch(() => setRows([])); }, [role]);
  if (!rows) return <Spinner />;
  if (!rows.length) return role === 'tutor'
    ? <EmptyState icon={<BookOpen />} title={t('No classes yet', 'ยังไม่มีคลาส')} text={t('When students book you, their lessons show up here.', 'เมื่อมีคนจองเรียนกับคุณ คาบเรียนจะแสดงที่นี่')} action={<Link href="/tutors?filter=myclasses" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('My board', 'บอร์ดของฉัน')}</Link>} />
    : <EmptyState icon={<CalendarDays />} title={t('No bookings yet', 'ยังไม่มีการจอง')} text={t('Book a tutor and your lessons show up here.', 'จองติวเตอร์แล้วคาบเรียนจะแสดงที่นี่')} action={<Link href="/tutors" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Find a tutor', 'หาติวเตอร์')}</Link>} />;
  const active = rows.filter((b) => ['UPCOMING', 'IN_PROGRESS', 'AWAITING', 'DISPUTED'].includes(b.phase));
  const past = rows.filter((b) => !active.includes(b));
  return (
    <div className="space-y-3">
      {active.length > 0 && <section className="space-y-2"><h2 className="text-xs font-extrabold text-muted-foreground">{t('Upcoming & to confirm', 'กำลังจะถึง / รอยืนยัน')}</h2>{active.map((b) => <BookingCard key={b.id} b={b} />)}</section>}
      {past.length > 0 && <section className="space-y-2"><h2 className="text-xs font-extrabold text-muted-foreground">{t('History', 'ประวัติ')}</h2>{past.map((b) => <BookingCard key={b.id} b={b} />)}</section>}
    </div>
  );
}

/** บอร์ดติวเตอร์: สถิติ + โพสต์ของฉัน */
function Board() {
  const { t } = useT();
  const [b, setB] = useState<TutorBoard | null>(null);
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  useEffect(() => { api<DraftSummary[]>('/tutor-drafts').then(setDrafts).catch(() => undefined); }, []);
  useEffect(() => { api<TutorBoard>('/tutors/board').then(setB).catch(() => setB({ posts: [], stats: { upcoming: 0, completed: 0, students: 0, earned: 0, rating: null, ratingCount: 0 } })); }, []);
  if (!b) return <Spinner />;
  const s = b.stats;
  const stat = (icon: React.ReactNode, label: string, value: string) => (
    <div className="rounded-2xl bg-card p-3 shadow-card"><p className="flex items-center gap-1 text-[11px] text-muted-foreground">{icon}{label}</p><p className="text-lg font-extrabold">{value}</p></div>
  );
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {stat(<CalendarDays className="size-3.5" />, t('Upcoming classes', 'คลาสที่จะถึง'), String(s.upcoming))}
        {stat(<BookOpen className="size-3.5" />, t('Lessons taught', 'สอนไปแล้ว'), String(s.completed))}
        {stat(<Users className="size-3.5" />, t('Students', 'ผู้เรียน'), String(s.students))}
        {stat(<Wallet className="size-3.5" />, t('Earned (after fee)', 'รายได้ (หลังหักค่าธรรมเนียม)'), t(`${s.earned.toLocaleString()} Coin`, `${s.earned.toLocaleString()} เหรียญ`))}
      </div>
      {s.rating !== null && <p className="flex items-center gap-1 text-sm"><Star className="size-4 fill-warning text-warning" /><b>{s.rating.toFixed(1)}</b><span className="text-muted-foreground">{t(`from ${s.ratingCount} reviews`, `จาก ${s.ratingCount} รีวิว`)}</span></p>}
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-extrabold">{t('My posts', 'โพสต์ของฉัน')}</h2>
        <Link href="/tutors/new" className="text-xs font-bold text-primary">{t('+ New post', '+ โพสต์ใหม่')}</Link>
      </div>
      {drafts.map((d) => (
        <div key={d.id} className="flex items-center gap-3 rounded-2xl bg-card p-3.5 shadow-card">
          <span className="rounded-full bg-coin-soft px-2.5 py-1 text-[10px] font-extrabold text-warning-foreground">{t('DRAFT', 'ฉบับร่าง')}</span>
          <p className="min-w-0 flex-1 truncate text-sm font-bold">{d.title || t('Untitled post', 'โพสต์ที่ยังไม่มีชื่อ')}</p>
          <button type="button" onClick={async () => { await api(`/tutor-drafts/${d.id}`, { method: 'DELETE' }).catch(() => undefined); setDrafts((x) => x.filter((y) => y.id !== d.id)); }} aria-label={t('Delete draft', 'ลบฉบับร่าง')} className="text-muted-foreground hover:text-destructive"><X className="size-4" /></button>
          <Link href={`/tutors/new?draft=${d.id}`} className="text-xs font-bold text-primary">{t('Continue', 'แก้ต่อ')}</Link>
        </div>
      ))}
      {!b.posts.length && !drafts.length ? (
        <EmptyState icon={<GraduationCap />} title={t('You’re not tutoring yet', 'คุณยังไม่ได้เป็นติวเตอร์')} text={t('Share what you teach and when students can book you.', 'บอกว่าสอนอะไร และนักศึกษาจองคุณได้เมื่อไร')} action={<Link href="/tutors/new" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Create a tutor post', 'สร้างโพสต์ติวเตอร์')}</Link>} />
      ) : b.posts.map((p) => (
        <div key={p.id} className="space-y-2">
          <TutorCard p={p} />
          <div className="flex justify-end gap-3 px-1 text-xs font-bold">
            <span className={cx(p.open ? 'text-success' : 'text-muted-foreground')}>{p.open ? t('Taking bookings', 'เปิดรับจองอยู่') : t('Bookings closed', 'ปิดรับจองอยู่')}</span>
            <Link href={`/tutors/${p.id}/edit`} className="flex items-center gap-1 text-primary"><Pencil className="size-3.5" />{t('Edit', 'แก้ไข')}</Link>
          </div>
        </div>
      ))}
    </div>
  );
}
