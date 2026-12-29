'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { CalendarDays, FilePen, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { bi, EVENT_CATEGORIES, EVENT_CATEGORY_LABEL, EVENT_FILTERS, pick, tagLabel, type DraftSummary, type EventFilter, type EventSummary } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { AppShell, FeedTabs, PageHeading, SubTabs } from '@/components/shell';
import { HomeLayout } from '@/components/home-layout';
import { EventCard } from '@/components/event/card';
import { Select } from '@/components/form';
import { buttonCls, cx, EmptyState, fmtDate, Spinner, Toast } from '@/components/ui';
import { useT } from '@/lib/i18n';

/** เมนู Events: All / University / Faculty / Clubs / Saved / My Events */
const FILTER_LABEL: Record<EventFilter, string> = {
  all: bi('All', 'ทั้งหมด'), UNIVERSITY: bi('University', 'มหาวิทยาลัย'), FACULTY: bi('Faculty', 'คณะ'), CLUB: bi('Clubs', 'ชมรม'),
  saved: bi('Saved', 'บันทึกไว้'), mine: bi('My Events', 'กิจกรรมของฉัน'),
};

/** My Events: กิจกรรมที่ฉันจัด (เผยแพร่ / ฉบับร่าง / ปิดแล้ว) + กิจกรรมที่ฉันเข้าร่วม */
const MINE_TABS = [
  { key: 'published', en: 'Published', th: 'เผยแพร่อยู่' },
  { key: 'drafts', en: 'Drafts', th: 'ฉบับร่าง' },
  { key: 'closed', en: 'Closed', th: 'ปิดแล้ว' },
  { key: 'joined', en: 'Joined', th: 'ที่ฉันเข้าร่วม' },
] as const;
type MineTab = (typeof MINE_TABS)[number]['key'];
const ended = (e: EventSummary) => e.status === 'ENDED' || new Date(e.endsAt) <= new Date();
const LEGACY_MINE: Record<string, MineTab> = { organizing: 'published', upcoming: 'joined', attended: 'joined', past: 'joined', cancelled: 'joined' };
const MINE_MATCH: Record<MineTab, (e: EventSummary) => boolean> = {
  published: (e) => e.isOrganizer && (e.status === 'PUBLISHED' || e.status === 'PENDING_REVIEW') && !ended(e),
  drafts: () => false,
  closed: (e) => e.isOrganizer && (ended(e) || e.status === 'CANCELLED' || e.status === 'REJECTED'),
  joined: (e) => !e.isOrganizer && (!!e.myStatus || e.myCheckedIn || e.myCancelled),
};

// ───────── ตัวกรอง (Figma: SEARCH / Event Filters) ─────────
const WHEN = [
  { value: 'any', en: 'Any time', th: 'ทุกวัน' }, { value: 'today', en: 'Today', th: 'วันนี้' },
  { value: 'week', en: 'This week', th: 'สัปดาห์นี้' }, { value: 'month', en: 'This month', th: 'เดือนนี้' },
] as const;
const DAYPART = [
  { value: 'any', en: 'Any time of day', th: 'ทุกช่วงเวลา' }, { value: 'morning', en: 'Morning', th: 'ช่วงเช้า' },
  { value: 'afternoon', en: 'Afternoon', th: 'ช่วงบ่าย' }, { value: 'evening', en: 'Evening', th: 'ช่วงเย็น' },
] as const;
const SORTS = [
  { value: 'soon', en: 'Happening soonest', th: 'ใกล้วันจัดที่สุด' }, { value: 'new', en: 'Newest', th: 'โพสต์ล่าสุด' },
  { value: 'popular', en: 'Most popular', th: 'คนเข้าร่วมมากสุด' },
] as const;
type When = (typeof WHEN)[number]['value']; type Daypart = (typeof DAYPART)[number]['value']; type Sort = (typeof SORTS)[number]['value'];
interface Filters { when: When; part: Daypart; reward: boolean; open: boolean; sort: Sort; type: string; tag: string }
const TZ = 'Asia/Bangkok';
const hourOf = (iso: string) => Number(new Date(iso).toLocaleString('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }));
const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: TZ });

function readFilters(p: URLSearchParams): Filters {
  const pickOf = <T extends string>(k: string, list: readonly { value: T }[], dflt: T) => (list.some((x) => x.value === p.get(k)) ? (p.get(k) as T) : dflt);
  return { when: pickOf('when', WHEN, 'any'), part: pickOf('part', DAYPART, 'any'), reward: p.get('reward') === '1', open: p.get('open') === '1', sort: pickOf('sort', SORTS, 'soon'), type: (EVENT_CATEGORIES as readonly string[]).includes(p.get('type') ?? '') ? p.get('type')! : '', tag: p.get('tag') ?? '' };
}
const activeCount = (f: Filters) => [f.when !== 'any', f.part !== 'any', f.reward, f.open, !!f.type, !!f.tag].filter(Boolean).length;

function applyFilters(rows: EventSummary[], f: Filters) {
  const now = new Date();
  const today = dayKey(now);
  const weekEnd = new Date(now.getTime() + 7 * 86_400_000);
  const monthKey = today.slice(0, 7);
  const out = rows.filter((e) => {
    const s = new Date(e.startsAt);
    if (f.when === 'today' && dayKey(s) !== today) return false;
    if (f.when === 'week' && s > weekEnd) return false;
    if (f.when === 'month' && dayKey(s).slice(0, 7) !== monthKey) return false;
    const h = hourOf(e.startsAt);
    if (f.part === 'morning' && h >= 12) return false;
    if (f.part === 'afternoon' && (h < 12 || h >= 17)) return false;
    if (f.part === 'evening' && h < 17) return false;
    if (f.reward && !(e.rewardPerCheckIn > 0 && e.rewardsLeft > 0)) return false;
    if (f.open && (e.registrationClosed || e.isFull)) return false;
    if (f.type && e.category !== f.type) return false;
    if (f.tag && !e.tags.includes(f.tag)) return false;
    return true;
  });
  const by: Record<Sort, (a: EventSummary, b: EventSummary) => number> = {
    soon: (a, b) => a.startsAt.localeCompare(b.startsAt),
    new: (a, b) => b.createdAt.localeCompare(a.createdAt),
    popular: (a, b) => b.registeredCount - a.registeredCount,
  };
  return out.sort(by[f.sort]);
}

export default function EventsPage() {
  return <AppShell wide><Suspense fallback={<Spinner />}><HomeLayout><Events /></HomeLayout></Suspense></AppShell>;
}

/** Figma: EVENT / Browse */
function Events() {
  const router = useRouter();
  const params = useSearchParams();
  const { t, p } = useT();
  const raw = params.get('filter') ?? 'all';
  const filter: EventFilter = (EVENT_FILTERS as readonly string[]).includes(raw) ? (raw as EventFilter) : 'all';
  const q = (params.get('q') ?? '').trim();
  const mineTab: MineTab = MINE_TABS.some((x) => x.key === params.get('tab')) ? (params.get('tab') as MineTab) : LEGACY_MINE[params.get('tab') ?? ''] ?? 'published';
  const f = readFilters(params);
  const nActive = activeCount(f);
  const [rows, setRows] = useState<EventSummary[] | null>(null);
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [panel, setPanel] = useState(false);
  const [toast, setToast] = useState<{ msg: string; undo?: () => void } | null>(null);
  const mine = filter === 'mine';

  useEffect(() => {
    setRows(null);
    const qs = new URLSearchParams();
    if (filter !== 'all') qs.set('filter', filter);
    if (q) qs.set('q', q);
    api<EventSummary[]>(`/events${qs.size ? `?${qs}` : ''}`).then(setRows).catch(() => setRows([]));
    if (mine) api<DraftSummary[]>('/event-drafts').then(setDrafts).catch(() => setDrafts([]));
  }, [filter, q, mine]);

  function go(next: Record<string, string | null>) {
    const qs = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) { if (v === null || v === '') qs.delete(k); else qs.set(k, v); }
    router.replace(qs.size ? `/events?${qs}` : '/events', { scroll: false });
  }
  const setFilters = (next: Partial<Filters> | null) => {
    if (next === null) { go({ when: null, part: null, reward: null, open: null, type: null, tag: null }); return; }
    const v = { ...f, ...next };
    go({ when: v.when === 'any' ? null : v.when, part: v.part === 'any' ? null : v.part, reward: v.reward ? '1' : null, open: v.open ? '1' : null, sort: v.sort === 'soon' ? null : v.sort, type: v.type || null, tag: v.tag || null });
  };

  async function hide(id: string) {
    const prev = rows;
    setRows((r) => r?.filter((e) => e.id !== id) ?? r);
    try {
      await post(`/events/${id}/hide`);
      setToast({ msg: t('Event hidden', 'ซ่อนกิจกรรมนี้แล้ว'), undo: async () => { await api(`/events/${id}/hide`, { method: 'DELETE' }).catch(() => undefined); setRows(prev); setToast(null); } });
    } catch (err) { setRows(prev); setToast({ msg: (err as Error).message }); }
  }
  async function removeDraft(d: DraftSummary) {
    if (!window.confirm(t(`Delete the draft “${d.title || 'Untitled'}”?`, `ลบฉบับร่าง “${d.title || 'ไม่มีชื่อ'}”?`))) return;
    await api(`/event-drafts/${d.id}`, { method: 'DELETE' }).catch(() => undefined);
    setDrafts((x) => x.filter((y) => y.id !== d.id));
    setToast({ msg: t('Draft deleted', 'ลบฉบับร่างแล้ว') });
  }

  const list = useMemo(() => {
    if (!rows) return null;
    if (mine) return rows.filter(MINE_MATCH[mineTab]);
    return applyFilters(rows, f);
  }, [rows, mine, mineTab, params.toString()]); // eslint-disable-line react-hooks/exhaustive-deps
  const showDrafts = mine && mineTab === 'drafts' && drafts.length > 0;
  // แท็กที่ใช้อยู่จริงในกิจกรรม (รวมแท็กที่ผู้จัดสร้างเอง) เรียงตามความนิยม
  const tagsInUse = useMemo(() => {
    const n = new Map<string, number>();
    for (const e of rows ?? []) for (const x of e.tags) n.set(x, (n.get(x) ?? 0) + 1);
    if (f.tag && !n.has(f.tag)) n.set(f.tag, 0);
    return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 24).map(([x]) => x);
  }, [rows, f.tag]);

  return (
    <div className="space-y-3">
      <PageHeading title={q ? t(`Search “${q}”`, `ค้นหา “${q}”`) : t('Discover Event', 'ค้นพบกิจกรรม')} subtitle={t('Meet people, learn and explore campus', 'พบเพื่อนใหม่ เรียนรู้ และออกไปสำรวจรอบ มช.')} create={{ label: t('Create', 'สร้าง') }} />
      <FeedTabs active="event" />
      <SubTabs label={t('Events', 'กิจกรรม')} items={EVENT_FILTERS.map((x) => ({ key: x, en: pick(FILTER_LABEL[x], 'en'), th: pick(FILTER_LABEL[x], 'th') }))} active={filter}
        onSelect={(x) => router.replace(x === 'all' ? `/events${q ? `?q=${encodeURIComponent(q)}` : ''}` : `/events?filter=${x}${q ? `&q=${encodeURIComponent(q)}` : ''}`)} />

      {mine ? (
        <div role="tablist" aria-label={t('My events', 'กิจกรรมของฉัน')} className="-mx-5 flex gap-1.5 overflow-x-auto px-5">
          {MINE_TABS.map((x) => {
            const n = x.key === 'drafts' ? drafts.length : rows?.filter(MINE_MATCH[x.key]).length ?? 0;
            return (
              <button key={x.key} type="button" role="tab" aria-selected={mineTab === x.key} onClick={() => go({ tab: x.key === 'published' ? null : x.key })}
                className={cx('shrink-0 rounded-full px-3 py-1.5 text-xs font-bold', mineTab === x.key ? 'bg-indigo text-white' : 'bg-card text-muted-foreground hover:text-indigo')}>
                {t(x.en, x.th)}{n > 0 && <span className="ml-1 opacity-70">{n}</span>}
              </button>
            );
          })}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => setPanel((v) => !v)} aria-expanded={panel} aria-controls="event-filters"
              className={cx('flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold', nActive ? 'bg-indigo text-white' : 'bg-card text-indigo shadow-card')}>
              <SlidersHorizontal className="size-4" />{t('Filter & sort', 'กรองและเรียง')}{nActive > 0 && <span className="rounded-full bg-white/25 px-1.5 text-xs">{nActive}</span>}
            </button>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              {list && <span aria-live="polite">{t(`${list.length} result${list.length === 1 ? '' : 's'}`, `${list.length} รายการ`)}</span>}
              {nActive > 0 && <button type="button" onClick={() => setFilters(null)} className="flex items-center gap-0.5 font-bold text-primary hover:underline"><X className="size-3.5" />{t('Clear filters', 'ล้างตัวกรอง')}</button>}
            </div>
          </div>
          {panel && (
            <div id="event-filters" className="space-y-3 rounded-2xl bg-card p-4 shadow-card">
              <ChipGroup label={t('Event type', 'ประเภทกิจกรรม')} options={[{ value: '', label: t('All types', 'ทุกประเภท') }, ...EVENT_CATEGORIES.map((c) => ({ value: c as string, label: p(EVENT_CATEGORY_LABEL[c]) }))]} value={f.type} onChange={(v) => setFilters({ type: v })} />
              {tagsInUse.length > 0 && <ChipGroup label={t('Tag', 'แท็ก')} options={[{ value: '', label: t('All tags', 'ทุกแท็ก') }, ...tagsInUse.map((x) => ({ value: x, label: p(tagLabel(x)) }))]} value={f.tag} onChange={(v) => setFilters({ tag: v })} />}
              <ChipGroup label={t('Date', 'วันที่จัด')} options={WHEN.map((x) => ({ value: x.value, label: t(x.en, x.th) }))} value={f.when} onChange={(v) => setFilters({ when: v })} />
              <ChipGroup label={t('Time', 'ช่วงเวลา')} options={DAYPART.map((x) => ({ value: x.value, label: t(x.en, x.th) }))} value={f.part} onChange={(v) => setFilters({ part: v })} />
              <ChipGroup label={t('Reward', 'รางวัล')} options={[{ value: 'all', label: t('All', 'ทั้งหมด') }, { value: 'coins', label: t('Coins for checking in', 'ได้เหรียญเมื่อเช็กอิน') }]} value={f.reward ? 'coins' : 'all'} onChange={(v) => setFilters({ reward: v === 'coins' })} />
              <ChipGroup label={t('Availability', 'การรับสมัคร')} options={[{ value: 'open', label: t('Open for registration', 'ยังเปิดรับสมัคร') }, { value: 'all', label: t('All events', 'ทุกกิจกรรม') }]} value={f.open ? 'open' : 'all'} onChange={(v) => setFilters({ open: v === 'open' })} />
              <div className="space-y-1">
                <p className="text-xs font-bold text-muted-foreground">{t('Sort by', 'เรียงตาม')}</p>
                <Select placeholder="" label={t('Sort by', 'เรียงตาม')} value={f.sort} onChange={(v) => setFilters({ sort: v })} options={SORTS.map((x) => ({ value: x.value, label: t(x.en, x.th) }))} />
              </div>
            </div>
          )}
        </>
      )}

      {showDrafts && <div className="space-y-2.5">{drafts.map((d) => <EventDraftCard key={d.id} d={d} onDelete={() => removeDraft(d)} />)}</div>}

      {list === null ? <Spinner />
        : list.length === 0 ? (
          showDrafts ? null
            : !mine && rows?.length ? (
              <EmptyState icon={<SlidersHorizontal />} title={t('No events match these filters', 'ไม่มีกิจกรรมที่ตรงกับตัวกรอง')} text={t('Try removing a filter.', 'ลองเอาตัวกรองบางอันออก')}
                action={<button type="button" onClick={() => setFilters(null)} className={buttonCls('primary', 'sm')}>{t('Clear filters', 'ล้างตัวกรอง')}</button>} />
            ) : (
              <EmptyState icon={<CalendarDays />}
                title={mine ? t('Nothing here yet', 'ยังไม่มีกิจกรรมในหมวดนี้') : filter === 'saved' ? t('No interested events yet', 'ยังไม่มีกิจกรรมที่สนใจ') : t('No open events yet', 'ยังไม่มีกิจกรรมที่เปิดรับ')}
                text={mine ? t('Events you register for or organize will show up here', 'กิจกรรมที่คุณลงทะเบียนหรือเป็นผู้จัดจะแสดงที่นี่') : filter === 'saved' ? t('Tap the bookmark on an event to keep it here.', 'กดรูปบุ๊กมาร์กบนกิจกรรมเพื่อเก็บไว้ที่นี่') : q ? t('Try a different search', 'ลองค้นหาด้วยคำอื่น') : t('Be the first to invite your friends', 'เป็นคนแรกที่ชวนเพื่อน ๆ มาร่วมงาน')}
                action={<Link href="/events/new" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Create event', 'สร้างกิจกรรม')}</Link>} />
            )
        ) : <div className="space-y-2.5">{list.map((e) => <EventCard key={e.id} e={e} onHide={mine ? undefined : hide} onToast={(msg) => setToast({ msg })} />)}</div>}
      {toast && <Toast action={toast.undo ? { label: t('Undo', 'เลิกทำ'), onClick: toast.undo } : undefined} onClose={() => setToast(null)}>{toast.msg}</Toast>}
    </div>
  );
}

function ChipGroup<V extends string>({ label, options, value, onChange }: { label: string; options: { value: V; label: string }[]; value: V; onChange: (v: V) => void }) {
  return (
    <div className="space-y-1.5" role="radiogroup" aria-label={label}>
      <p className="text-xs font-bold text-muted-foreground">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
            className={cx('rounded-full px-3 py-1.5 text-xs font-bold', value === o.value ? 'bg-primary text-white' : 'bg-lavender-soft text-primary')}>{o.label}</button>
        ))}
      </div>
    </div>
  );
}

/** ฉบับร่างกิจกรรม (แท็บ "ที่ฉันจัด") */
function EventDraftCard({ d, onDelete }: { d: DraftSummary; onDelete: () => void }) {
  const { t } = useT();
  return (
    <article className="space-y-2.5 rounded-2xl bg-card p-4 shadow-card">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-wide text-primary">{t('EVENT', 'กิจกรรม')}</p>
          <h3 className="line-clamp-2 text-lg leading-snug font-extrabold">{d.title || t('Untitled event', 'กิจกรรมที่ยังไม่มีชื่อ')}</h3>
          <p className="text-[11px] text-muted-foreground">{t('Last edited', 'แก้ไขล่าสุด')} {fmtDate(d.updatedAt)}</p>
        </div>
        <span className="shrink-0 rounded-full bg-coin-soft px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-warning-foreground">{t('DRAFT', 'ฉบับร่าง')}</span>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={onDelete} aria-label={t('Delete draft', 'ลบฉบับร่าง')} className={buttonCls('outline', 'sm')}><Trash2 />{t('Delete', 'ลบ')}</button>
        <Link href={`/events/new?draft=${d.id}`} className={buttonCls('primary', 'sm') + ' flex-1'}><FilePen />{t('Continue editing', 'แก้ไขต่อ')}</Link>
      </div>
    </article>
  );
}
