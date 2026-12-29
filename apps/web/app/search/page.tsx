'use client';
import { FormEvent, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CalendarDays, ClipboardList, GraduationCap, Search, SlidersHorizontal, UsersRound, X } from 'lucide-react';
import {
  EVENT_CATEGORIES, EVENT_CATEGORY_LABEL, EVENT_TAG_GROUPS, FACULTIES, facultyLabel, INTERESTS, interestLabel, STUDY_YEARS, SURVEY_CATEGORIES, tagLabel,
  TUTOR_SUBJECT_LABEL, TUTOR_SUBJECTS, type EventSummary, type SocietyPerson, type SurveySummary, type TutorPostSummary,
} from '@tembo/shared';
import { api } from '@/lib/api';
import { AppShell } from '@/components/shell';
import { EventCard } from '@/components/event/card';
import { SurveyCard } from '@/components/survey/card';
import { TutorCard } from '@/components/tutor/ui';
import { PersonCard } from '@/components/society/ui';
import { Select } from '@/components/form';
import { cx, EmptyState, Spinner, Toast } from '@/components/ui';
import { useT } from '@/lib/i18n';

export default function SearchPage() {
  return <AppShell><Suspense fallback={<Spinner />}><SearchView /></Suspense></AppShell>;
}

type Tab = 'all' | 'people' | 'events' | 'surveys' | 'tutors';
const TABS: { key: Tab; en: string; th: string; icon: typeof Search }[] = [
  { key: 'all', en: 'All', th: 'ทั้งหมด', icon: Search },
  { key: 'people', en: 'People', th: 'ผู้คน', icon: UsersRound },
  { key: 'events', en: 'Events', th: 'กิจกรรม', icon: CalendarDays },
  { key: 'surveys', en: 'Surveys', th: 'แบบสอบถาม', icon: ClipboardList },
  { key: 'tutors', en: 'Tutors', th: 'ติวเตอร์', icon: GraduationCap },
];
/** ตัวกรองของแต่ละหมวด (เก็บใน URL เพื่อแชร์ลิงก์และกดย้อนกลับได้) */
const FILTER_KEYS: Record<Exclude<Tab, 'all'>, string[]> = {
  people: ['faculty', 'year', 'interest', 'sort'],
  events: ['category', 'tag', 'from', 'to', 'location', 'reg', 'sort'],
  surveys: ['category', 'minReward', 'closing', 'sort'],
  tutors: ['subject', 'faculty', 'minPrice', 'maxPrice', 'sort'],
};
const SORT_DEFAULT: Record<Exclude<Tab, 'all'>, string> = { people: 'best', events: 'soon', surveys: 'new', tutors: 'rating' };

interface Results { people: SocietyPerson[] | null; events: EventSummary[] | null; surveys: SurveySummary[] | null; tutors: TutorPostSummary[] | null }
const EMPTY: Results = { people: null, events: null, surveys: null, tutors: null };

/**
 * หน้าค้นหา (เปิดจากแถบค้นหาด้านบน): ผู้คน · กิจกรรม · แบบสอบถาม · ติวเตอร์
 * แต่ละหมวดมีตัวกรองและการเรียงของตัวเอง · ค้นจากข้อมูลจริงฝั่งเซิร์ฟเวอร์
 */
function SearchView() {
  const router = useRouter();
  const params = useSearchParams();
  const { t, p } = useT();
  const tab: Tab = TABS.some((x) => x.key === params.get('tab')) ? (params.get('tab') as Tab) : 'all';
  const q = (params.get('q') ?? '').trim();
  const [text, setText] = useState(q);
  const [res, setRes] = useState<Results>(EMPTY);
  const [panel, setPanel] = useState(false);
  const [toast, setToast] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { setText(q); }, [q]);
  useEffect(() => { if (!q) input.current?.focus(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const get = (k: string) => params.get(k) ?? '';
  function go(next: Record<string, string | null>, replace = true) {
    const qs = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) { if (v === null || v === '') qs.delete(k); else qs.set(k, v); }
    const url = qs.size ? `/search?${qs}` : '/search';
    if (replace) router.replace(url, { scroll: false }); else router.push(url, { scroll: false });
  }
  function submit(e: FormEvent) { e.preventDefault(); go({ q: text.trim() || null }); }
  function switchTab(k: Tab) {
    // เปลี่ยนหมวด: เก็บคำค้นไว้ ล้างตัวกรองของหมวดเดิม
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    if (k !== 'all') qs.set('tab', k);
    router.replace(qs.size ? `/search?${qs}` : '/search', { scroll: false });
    setPanel(false);
  }
  const active = tab === 'all' ? [] : FILTER_KEYS[tab].filter((k) => get(k) && !(k === 'sort' && get(k) === SORT_DEFAULT[tab]));
  const clear = () => go(Object.fromEntries((tab === 'all' ? [] : FILTER_KEYS[tab]).map((k) => [k, null])));

  const key = params.toString();
  useEffect(() => {
    setRes(EMPTY);
    const enc = encodeURIComponent;
    const pick = (keys: string[]) => keys.filter((k) => get(k)).map((k) => `&${k}=${enc(get(k))}`).join('');
    const want = (k: Tab) => tab === 'all' || tab === k;
    // ผู้คน: ต้องมีคำค้นหรือตัวกรอง (ไม่แสดงรายชื่อทั้งหมด)
    if (want('people')) {
      const has = q.length >= 1 || (tab === 'people' && ['faculty', 'year', 'interest'].some((k) => get(k)));
      if (has) api<SocietyPerson[]>(`/society/people?q=${enc(q)}${tab === 'people' ? pick(FILTER_KEYS.people) : ''}`).then((r) => setRes((x) => ({ ...x, people: r }))).catch(() => setRes((x) => ({ ...x, people: [] })));
      else setRes((x) => ({ ...x, people: [] }));
    }
    if (want('events')) api<EventSummary[]>(`/events/search?q=${enc(q)}${tab === 'events' ? pick(FILTER_KEYS.events) : ''}`).then((r) => setRes((x) => ({ ...x, events: r }))).catch(() => setRes((x) => ({ ...x, events: [] })));
    if (want('surveys')) api<SurveySummary[]>(`/surveys/search?q=${enc(q)}${tab === 'surveys' ? pick(FILTER_KEYS.surveys) : ''}`).then((r) => setRes((x) => ({ ...x, surveys: r }))).catch(() => setRes((x) => ({ ...x, surveys: [] })));
    if (want('tutors')) api<TutorPostSummary[]>(`/tutors?q=${enc(q)}${tab === 'tutors' ? pick(FILTER_KEYS.tutors) : ''}`).then((r) => setRes((x) => ({ ...x, tutors: r }))).catch(() => setRes((x) => ({ ...x, tutors: [] })));
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = { people: res.people?.length, events: res.events?.length, surveys: res.surveys?.length, tutors: res.tutors?.length };
  const updatePerson = (u: SocietyPerson) => setRes((x) => ({ ...x, people: x.people?.map((y) => (y.id === u.id ? u : y)) ?? null }));

  return (
    <div className="space-y-3">
      <form onSubmit={submit} role="search" className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" />
        <input ref={input} value={text} onChange={(e) => setText(e.target.value)} aria-label={t('Search TEMBO', 'ค้นหาใน TEMBO')} enterKeyHint="search"
          placeholder={t('Search people, events, surveys and tutors', 'ค้นหาผู้คน กิจกรรม แบบสอบถาม และติวเตอร์')}
          className="h-[52px] w-full rounded-2xl border border-[#E4DEF7] bg-card pr-24 pl-12 text-[15px] shadow-card outline-none focus:border-primary" />
        {text && <button type="button" aria-label={t('Clear search', 'ล้างคำค้น')} onClick={() => { setText(''); go({ q: null }); input.current?.focus(); }} className="absolute top-1/2 right-[72px] -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-lavender-soft"><X className="size-4" /></button>}
        <button className="absolute top-1/2 right-1.5 h-10 -translate-y-1/2 rounded-xl bg-primary px-4 text-sm font-bold text-white">{t('Search', 'ค้นหา')}</button>
      </form>

      <div role="tablist" aria-label={t('Search in', 'ค้นหาใน')} className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-0.5 md:mx-0 md:px-0">
        {TABS.map((x) => {
          const n = x.key === 'all' ? undefined : counts[x.key];
          return (
            <button key={x.key} type="button" role="tab" aria-selected={tab === x.key} onClick={() => switchTab(x.key)}
              className={cx('flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-bold whitespace-nowrap [&_svg]:size-4', tab === x.key ? 'bg-primary text-white shadow-[0_4px_12px_rgba(108,62,224,0.3)]' : 'bg-card text-primary hover:bg-lavender-soft')}>
              <x.icon />{t(x.en, x.th)}{n !== undefined && tab !== x.key && <span className="opacity-70">{n}</span>}
            </button>
          );
        })}
      </div>

      {tab !== 'all' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" onClick={() => setPanel((v) => !v)} aria-expanded={panel} aria-controls="search-filters"
              className={cx('flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold', active.length ? 'bg-indigo text-white' : 'bg-card text-indigo shadow-card')}>
              <SlidersHorizontal className="size-4" />{t('Filter & sort', 'กรองและเรียง')}{active.length > 0 && <span className="rounded-full bg-white/25 px-1.5 text-xs">{active.length}</span>}
            </button>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              {counts[tab] !== undefined && <span aria-live="polite">{t(`${counts[tab]} results`, `${counts[tab]} รายการ`)}</span>}
              {active.length > 0 && <button type="button" onClick={clear} className="flex items-center gap-0.5 font-bold text-primary hover:underline"><X className="size-3.5" />{t('Clear filters', 'ล้างตัวกรอง')}</button>}
            </div>
          </div>
          {panel && (
            <div id="search-filters" className="grid gap-3 rounded-2xl bg-card p-4 shadow-card sm:grid-cols-2">
              {tab === 'people' && <>
                <Pick label={t('Faculty', 'คณะ')} value={get('faculty')} onChange={(v) => go({ faculty: v })} all={t('All faculties', 'ทุกคณะ')} options={FACULTIES.map((f) => ({ value: f, label: p(facultyLabel(f)) }))} />
                <Pick label={t('Year', 'ชั้นปี')} value={get('year')} onChange={(v) => go({ year: v })} all={t('All years', 'ทุกชั้นปี')} options={STUDY_YEARS.map((y) => ({ value: String(y), label: t(`Year ${y}${y === 6 ? '+' : ''}`, `ปี ${y}${y === 6 ? '+' : ''}`) }))} />
                <Pick label={t('Interest', 'ความสนใจ')} value={get('interest')} onChange={(v) => go({ interest: v })} all={t('Any interest', 'ทุกความสนใจ')} options={INTERESTS.map((i) => ({ value: i, label: p(interestLabel(i)) }))} />
                <Pick label={t('Sort by', 'เรียงตาม')} value={get('sort') || 'best'} onChange={(v) => go({ sort: v === 'best' ? null : v })} options={[{ value: 'best', label: t('Best match', 'ตรงกับฉันที่สุด') }, { value: 'name', label: t('Name A–Z', 'ชื่อ ก–ฮ') }]} />
              </>}
              {tab === 'events' && <>
                <Pick label={t('Event type', 'ประเภทกิจกรรม')} value={get('category')} onChange={(v) => go({ category: v })} all={t('All types', 'ทุกประเภท')} options={EVENT_CATEGORIES.map((c) => ({ value: c, label: p(EVENT_CATEGORY_LABEL[c]) }))} />
                <Pick label={t('Tag', 'แท็ก')} value={get('tag')} onChange={(v) => go({ tag: v })} all={t('All tags', 'ทุกแท็ก')} options={[...EVENT_TAG_GROUPS.flatMap((g) => g.tags.map((x) => ({ value: x.key, label: p(tagLabel(x.key)) }))), ...(get('tag') && !EVENT_TAG_GROUPS.some((g) => g.tags.some((x) => x.key === get('tag'))) ? [{ value: get('tag'), label: get('tag') }] : [])]} />
                <DateRange from={get('from')} to={get('to')} onChange={(from, to) => go({ from, to })} />
                <label className="space-y-1"><span className="block text-xs font-bold text-muted-foreground">{t('Location', 'สถานที่')}</span>
                  <input defaultValue={get('location')} key={get('location')} onBlur={(e) => go({ location: e.target.value.trim() || null })} onKeyDown={(e) => { if (e.key === 'Enter') go({ location: e.currentTarget.value.trim() || null }); }}
                    placeholder={t('e.g. Ang Kaew, Zoom', 'เช่น อ่างแก้ว, Zoom')} className="h-10 w-full rounded-xl border border-[#E4DEF7] bg-card px-3 text-sm outline-none focus:border-primary" />
                </label>
                <Pick label={t('Registration', 'สถานะการลงทะเบียน')} value={get('reg')} onChange={(v) => go({ reg: v })} all={t('Any', 'ทั้งหมด')} options={[{ value: 'open', label: t('Open now', 'เปิดรับอยู่') }, { value: 'upcoming', label: t('Opens soon', 'ยังไม่เปิดรับ') }, { value: 'full', label: t('Full (waitlist)', 'เต็มแล้ว (คิวรอ)') }, { value: 'closed', label: t('Closed', 'ปิดรับแล้ว') }]} />
                <Pick label={t('Sort by', 'เรียงตาม')} value={get('sort') || 'soon'} onChange={(v) => go({ sort: v === 'soon' ? null : v })} options={[{ value: 'soon', label: t('Happening soonest', 'ใกล้วันจัดที่สุด') }, { value: 'new', label: t('Newest', 'โพสต์ล่าสุด') }, { value: 'popular', label: t('Most popular', 'คนเข้าร่วมมากสุด') }]} />
              </>}
              {tab === 'surveys' && <>
                <Pick label={t('Category', 'หมวดหมู่')} value={get('category')} onChange={(v) => go({ category: v })} all={t('All categories', 'ทุกหมวด')} options={Object.entries(SURVEY_CATEGORIES).map(([k, v]) => ({ value: k, label: p(v) }))} />
                <Pick label={t('Reward', 'รางวัล')} value={get('minReward')} onChange={(v) => go({ minReward: v })} all={t('Any reward', 'ทุกรางวัล')} options={[1, 5, 10, 20].map((n) => ({ value: String(n), label: t(`${n}+ Coin`, `${n} เหรียญขึ้นไป`) }))} />
                <Pick label={t('Open until', 'ระยะเวลาที่เปิดรับ')} value={get('closing')} onChange={(v) => go({ closing: v })} all={t('Any time', 'ทั้งหมด')} options={[{ value: 'today', label: t('Closes today', 'ปิดภายในวันนี้') }, { value: 'week', label: t('Closes within 7 days', 'ปิดภายใน 7 วัน') }, { value: 'month', label: t('Closes within 30 days', 'ปิดภายใน 30 วัน') }]} />
                <Pick label={t('Sort by', 'เรียงตาม')} value={get('sort') || 'new'} onChange={(v) => go({ sort: v === 'new' ? null : v })} options={[{ value: 'new', label: t('Newest', 'ล่าสุด') }, { value: 'reward', label: t('Highest reward', 'รางวัลสูงสุด') }, { value: 'closing', label: t('Closing soonest', 'ใกล้ปิดรับ') }]} />
              </>}
              {tab === 'tutors' && <>
                <Pick label={t('Subject', 'วิชาที่สอน')} value={get('subject')} onChange={(v) => go({ subject: v })} all={t('All subjects', 'ทุกวิชา')} options={TUTOR_SUBJECTS.map((s) => ({ value: s, label: p(TUTOR_SUBJECT_LABEL[s]) }))} />
                <Pick label={t('Tutor’s faculty', 'คณะของติวเตอร์')} value={get('faculty')} onChange={(v) => go({ faculty: v })} all={t('All faculties', 'ทุกคณะ')} options={FACULTIES.map((f) => ({ value: f, label: p(facultyLabel(f)) }))} />
                <PriceRange min={get('minPrice')} max={get('maxPrice')} onChange={(minPrice, maxPrice) => go({ minPrice, maxPrice })} />
                <Pick label={t('Sort by', 'เรียงตาม')} value={get('sort') || 'rating'} onChange={(v) => go({ sort: v === 'rating' ? null : v })} options={[{ value: 'rating', label: t('Top rated', 'คะแนนสูงสุด') }, { value: 'price_low', label: t('Price: low to high', 'ราคาต่ำ → สูง') }, { value: 'price_high', label: t('Price: high to low', 'ราคาสูง → ต่ำ') }, { value: 'popular', label: t('Most booked', 'จองมากสุด') }, { value: 'newest', label: t('Newest', 'ล่าสุด') }]} />
              </>}
            </div>
          )}
        </>
      )}

      {tab === 'all' ? (
        <div className="space-y-5">
          {!q && <p className="px-1 text-sm text-muted-foreground">{t('Type to search, or pick a category to browse with filters.', 'พิมพ์คำค้น หรือเลือกหมวดเพื่อค้นหาด้วยตัวกรอง')}</p>}
          {q && <Section title={t('People', 'ผู้คน')} n={res.people?.length} onMore={() => switchTab('people')}>{res.people?.slice(0, 3).map((u) => <PersonCard key={u.id} u={u} onChange={updatePerson} onError={setToast} />)}</Section>}
          <Section title={t('Events', 'กิจกรรม')} n={res.events?.length} onMore={() => switchTab('events')}>{res.events?.slice(0, 3).map((e) => <EventCard key={e.id} e={e} onToast={setToast} />)}</Section>
          <Section title={t('Surveys', 'แบบสอบถาม')} n={res.surveys?.length} onMore={() => switchTab('surveys')}>{res.surveys?.slice(0, 3).map((s) => <SurveyCard key={s.id} s={s} onToast={setToast} />)}</Section>
          <Section title={t('Tutors', 'ติวเตอร์')} n={res.tutors?.length} onMore={() => switchTab('tutors')}>{res.tutors?.slice(0, 3).map((x) => <TutorCard key={x.id} p={x} onToast={setToast} />)}</Section>
        </div>
      ) : (
        <List
          rows={res[tab] as unknown[] | null}
          empty={tab === 'people' && !q && !active.length ? t('Type a name, skill or interest, or use the filters.', 'พิมพ์ชื่อ ทักษะ หรือความสนใจ หรือใช้ตัวกรอง') : undefined}
          onClear={active.length ? clear : undefined}
          render={(x: unknown) => tab === 'people' ? <PersonCard key={(x as SocietyPerson).id} u={x as SocietyPerson} onChange={updatePerson} onError={setToast} />
            : tab === 'events' ? <EventCard key={(x as EventSummary).id} e={x as EventSummary} onToast={setToast} />
              : tab === 'surveys' ? <SurveyCard key={(x as SurveySummary).id} s={x as SurveySummary} onToast={setToast} />
                : <TutorCard key={(x as TutorPostSummary).id} p={x as TutorPostSummary} onToast={setToast} />}
        />
      )}
      {toast && <Toast onClose={() => setToast('')}>{toast}</Toast>}
    </div>
  );
}

function List<T>({ rows, render, empty, onClear }: { rows: T[] | null; render: (x: T) => React.ReactNode; empty?: string; onClear?: () => void }) {
  const { t } = useT();
  if (!rows) return <Spinner />;
  if (!rows.length) return (
    <EmptyState icon={<Search />} title={empty ?? t('No results', 'ไม่พบผลลัพธ์')} text={empty ? undefined : t('Try other words or remove a filter.', 'ลองใช้คำอื่น หรือเอาตัวกรองบางอันออก')}
      action={onClear ? <button type="button" onClick={onClear} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Clear filters', 'ล้างตัวกรอง')}</button> : undefined} />
  );
  return <div className="space-y-2.5">{rows.map(render)}</div>;
}

function Section({ title, n, onMore, children }: { title: string; n?: number; onMore: () => void; children: React.ReactNode }) {
  const { t } = useT();
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-[15px] font-extrabold text-indigo">{title}{n !== undefined && <span className="ml-1.5 text-xs font-bold text-muted-foreground">{n}</span>}</h2>
        {!!n && n > 0 && <button type="button" onClick={onMore} className="text-xs font-bold text-primary hover:underline">{t('See all', 'ดูทั้งหมด')} →</button>}
      </div>
      {n === undefined ? <Spinner /> : n === 0 ? <p className="rounded-2xl bg-card px-4 py-5 text-center text-sm text-muted-foreground shadow-card">{t('No results', 'ไม่พบผลลัพธ์')}</p> : <div className="space-y-2.5">{children}</div>}
    </section>
  );
}

function Pick({ label, value, onChange, options, all }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; all?: string }) {
  const opts = useMemo(() => (all ? [{ value: '', label: all }, ...options] : options), [all, options]);
  return (
    <div className="space-y-1">
      <p className="text-xs font-bold text-muted-foreground">{label}</p>
      <Select label={label} placeholder={all ?? ''} value={value} onChange={(v) => onChange(v)} options={opts} />
    </div>
  );
}

function DateRange({ from, to, onChange }: { from: string; to: string; onChange: (from: string | null, to: string | null) => void }) {
  const { t } = useT();
  // ส่งเป็นช่วงเวลาไทย [from 00:00, to+1 00:00)
  const iso = (d: string, add = 0) => (d ? new Date(new Date(`${d}T00:00:00+07:00`).getTime() + add * 86_400_000).toISOString() : null);
  const day = (v: string) => (v ? new Date(new Date(v).getTime() + 7 * 3_600_000).toISOString().slice(0, 10) : '');
  const f = day(from); const tt = to ? day(new Date(new Date(to).getTime() - 86_400_000).toISOString()) : '';
  const cls = 'h-10 w-full min-w-0 rounded-xl border border-[#E4DEF7] bg-card px-2 text-sm outline-none focus:border-primary';
  return (
    <div className="space-y-1">
      <p className="text-xs font-bold text-muted-foreground">{t('Date', 'วันที่จัด')}</p>
      <div className="flex items-center gap-1.5">
        <input type="date" aria-label={t('From', 'ตั้งแต่')} value={f} onChange={(e) => onChange(iso(e.target.value), to || null)} className={cls} />
        <span className="text-xs text-muted-foreground">–</span>
        <input type="date" aria-label={t('To', 'ถึง')} value={tt} min={f || undefined} onChange={(e) => onChange(from || null, iso(e.target.value, 1))} className={cls} />
      </div>
    </div>
  );
}

function PriceRange({ min, max, onChange }: { min: string; max: string; onChange: (min: string | null, max: string | null) => void }) {
  const { t } = useT();
  const cls = 'h-10 w-full min-w-0 rounded-xl border border-[#E4DEF7] bg-card px-3 text-sm outline-none focus:border-primary';
  const num = (v: string) => (v.trim() && Number(v) >= 0 ? String(Math.floor(Number(v))) : null);
  return (
    <div className="space-y-1">
      <p className="text-xs font-bold text-muted-foreground">{t('Price per hour (Coin)', 'ราคาต่อชั่วโมง (เหรียญ)')}</p>
      <div className="flex items-center gap-1.5">
        <input type="number" min={0} inputMode="numeric" aria-label={t('Minimum price', 'ราคาต่ำสุด')} placeholder={t('Min', 'ต่ำสุด')} defaultValue={min} key={`a${min}`} onBlur={(e) => onChange(num(e.target.value), max || null)} className={cls} />
        <span className="text-xs text-muted-foreground">–</span>
        <input type="number" min={0} inputMode="numeric" aria-label={t('Maximum price', 'ราคาสูงสุด')} placeholder={t('Max', 'สูงสุด')} defaultValue={max} key={`b${max}`} onBlur={(e) => onChange(min || null, num(e.target.value))} className={cls} />
      </div>
    </div>
  );
}

