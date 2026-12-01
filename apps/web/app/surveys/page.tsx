'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ClipboardList, FilePen, History, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { EST_MINUTES, SURVEY_CATEGORIES, SURVEY_HISTORY_LABEL, type DraftSummary, type SurveyCategory, type SurveyHistoryItem, type SurveySummary } from '@tembo/shared';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { AppShell, FeedTabs, PageHeading } from '@/components/shell';
import { SurveyCard } from '@/components/survey/card';
import { Select } from '@/components/form';
import { buttonCls, Chip, cx, EmptyState, fmtDate, Progress, Spinner, Toast } from '@/components/ui';

const FILTERS = [
  { key: 'all', en: 'All', th: 'ทั้งหมด' },
  { key: 'history', en: 'History', th: 'ประวัติการตอบ' },
  { key: 'saved', en: 'Saved', th: 'บันทึกไว้' },
  { key: 'mine', en: 'My Survey', th: 'แบบสอบถามของฉัน' },
] as const;
type Filter = (typeof FILTERS)[number]['key'];

const SORTS = [
  { value: 'recommended', en: 'Recommended', th: 'แนะนำ' },
  { value: 'newest', en: 'Newest', th: 'ใหม่ล่าสุด' },
  { value: 'closing', en: 'Closing soon', th: 'ใกล้ปิดรับ' },
  { value: 'reward', en: 'Highest reward', th: 'รางวัลสูงสุด' },
  { value: 'quick', en: 'Quickest', th: 'ใช้เวลาน้อยสุด' },
  { value: 'slots', en: 'Most slots left', th: 'ที่ว่างเหลือมากสุด' },
] as const;
type Sort = (typeof SORTS)[number]['value'];
const MIN_REWARDS = [5, 10, 20, 50] as const;

/** ตัวกรองเก็บใน URL (?sort=&cat=&time=&min=&open=1&hide=1) เพื่อให้กดย้อนกลับแล้วยังอยู่ */
interface Filters { sort: Sort; cat: SurveyCategory | ''; time: number; min: number; open: boolean; hide: boolean }
function readFilters(p: URLSearchParams): Filters {
  const sort = p.get('sort');
  const cat = p.get('cat');
  return {
    sort: SORTS.some((x) => x.value === sort) ? (sort as Sort) : 'recommended',
    cat: cat && cat in SURVEY_CATEGORIES ? (cat as SurveyCategory) : '',
    time: Number(p.get('time')) || 0,
    min: Number(p.get('min')) || 0,
    open: p.get('open') === '1',
    hide: p.get('hide') === '1',
  };
}
const activeCount = (f: Filters) => [f.cat, f.time, f.min, f.open, f.hide].filter(Boolean).length;
/** ไม่ระบุเวลา = นับเป็นนานสุดตอนเรียง */
const minutesOf = (s: SurveySummary) => s.estMinutes ?? 999;

function applyFilters(rows: SurveySummary[], f: Filters) {
  const out = rows.filter((s) =>
    (!f.cat || s.category === f.cat)
    && (!f.time || (s.estMinutes !== null && s.estMinutes <= f.time))
    && (!f.min || s.rewardPerResponse >= f.min)
    && (!f.open || (s.status === 'OPEN' && s.payableResponses > 0))
    && (!f.hide || !s.responded));
  const by: Record<Sort, (a: SurveySummary, b: SurveySummary) => number> = {
    recommended: (a, b) => Number(a.responded) - Number(b.responded) || b.createdAt.localeCompare(a.createdAt),
    newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
    closing: (a, b) => a.closesAt.localeCompare(b.closesAt),
    reward: (a, b) => b.rewardPerResponse - a.rewardPerResponse,
    quick: (a, b) => minutesOf(a) - minutesOf(b),
    slots: (a, b) => b.payableResponses - a.payableResponses,
  };
  return out.sort(by[f.sort]);
}

export default function SurveysPage() {
  return <AppShell><Suspense fallback={<Spinner />}><Surveys /></Suspense></AppShell>;
}

/** Figma: SURVEY / discovery */
function Surveys() {
  const router = useRouter();
  const { t, p } = useT();
  const params = useSearchParams();
  const raw = params.get('tab') ?? params.get('filter') ?? 'all';
  const filter: Filter = FILTERS.some((f) => f.key === raw) ? (raw as Filter) : 'all';
  const [rows, setRows] = useState<SurveySummary[] | null>(null);
  const [history, setHistory] = useState<SurveyHistoryItem[] | null>(null);
  const [toast, setToast] = useState('');
  const [panel, setPanel] = useState(false);
  const mine = filter === 'mine';
  const isHistory = filter === 'history';
  const source = mine ? '/surveys/mine' : filter === 'saved' ? '/surveys/saved' : '/surveys';
  const f = readFilters(params);
  const nActive = activeCount(f);

  function setFilters(next: Partial<Filters> | null) {
    const q = new URLSearchParams();
    if (filter !== 'all') q.set('tab', filter);
    const v = next === null ? { sort: f.sort } : { ...f, ...next };
    if (v.sort && v.sort !== 'recommended') q.set('sort', v.sort);
    if ('cat' in v && v.cat) q.set('cat', v.cat);
    if ('time' in v && v.time) q.set('time', String(v.time));
    if ('min' in v && v.min) q.set('min', String(v.min));
    if ('open' in v && v.open) q.set('open', '1');
    if ('hide' in v && v.hide) q.set('hide', '1');
    const qs = q.toString();
    router.replace(qs ? `/surveys?${qs}` : '/surveys', { scroll: false });
  }

  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  useEffect(() => {
    if (isHistory) {
      setHistory(null);
      api<SurveyHistoryItem[]>('/surveys/history').then(setHistory).catch(() => setHistory([]));
      return;
    }
    setRows(null);
    api<SurveySummary[]>(source).then(setRows).catch(() => setRows([]));
    if (mine) api<DraftSummary[]>('/survey-drafts').then(setDrafts).catch(() => setDrafts([]));
  }, [source, mine, isHistory]);

  async function removeDraft(d: DraftSummary) {
    if (!window.confirm(t(`Delete the draft “${d.title || 'Untitled'}”?`, `ลบฉบับร่าง “${d.title || 'ไม่มีชื่อ'}”?`))) return;
    await api(`/survey-drafts/${d.id}`, { method: 'DELETE' }).catch(() => undefined);
    setDrafts((x) => x.filter((y) => y.id !== d.id));
    setToast(t('Draft deleted', 'ลบฉบับร่างแล้ว'));
  }

  const fKey = params.toString();
  const list = useMemo(() => (rows ? applyFilters(rows, f) : null), [rows, fKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-3">
      <PageHeading title={t('Survey', 'แบบสอบถาม')} subtitle={t('Share your thoughts and get rewarded!', 'แบ่งปันความคิดเห็นแล้วรับเหรียญ')} create={{ href: '/surveys/new', label: t('Create', 'สร้าง') }} />
      <FeedTabs active="survey" />
      <div role="tablist" aria-label={t('Filters', 'ตัวกรอง')} className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-0.5">
        {FILTERS.map((x) => <Chip key={x.key} active={filter === x.key} onClick={() => router.replace(x.key === 'all' ? '/surveys' : `/surveys?tab=${x.key}`)}>{t(x.en, x.th)}</Chip>)}
      </div>
      {isHistory ? <HistoryList items={history} /> : <>
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={() => setPanel((v) => !v)} aria-expanded={panel} aria-controls="survey-filters"
          className={cx('flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm font-bold', nActive ? 'bg-indigo text-white' : 'bg-card text-indigo shadow-card')}>
          <SlidersHorizontal className="size-4" />{t('Filter & sort', 'กรองและเรียง')}{nActive > 0 && <span className="rounded-full bg-white/25 px-1.5 text-xs">{nActive}</span>}
        </button>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {list && <span aria-live="polite">{t(`${list.length} result${list.length === 1 ? '' : 's'}`, `${list.length} รายการ`)}</span>}
          {nActive > 0 && <button type="button" onClick={() => setFilters(null)} className="flex items-center gap-0.5 font-bold text-primary underline-offset-2 hover:underline"><X className="size-3.5" />{t('Clear filters', 'ล้างตัวกรอง')}</button>}
        </div>
      </div>
      {panel && (
        <div id="survey-filters" className="grid gap-3 rounded-2xl bg-card p-4 shadow-card sm:grid-cols-2">
          <FilterField label={t('Sort by', 'เรียงตาม')}>
            <Select placeholder="" label={t('Sort by', 'เรียงตาม')} value={f.sort} onChange={(v) => setFilters({ sort: v })} options={SORTS.map((x) => ({ value: x.value, label: t(x.en, x.th) }))} />
          </FilterField>
          <FilterField label={t('Category', 'หมวดหมู่')}>
            <Select<string> placeholder="" label={t('Category', 'หมวดหมู่')} value={f.cat} onChange={(v) => setFilters({ cat: v as SurveyCategory | '' })}
              options={[{ value: '', label: t('All categories', 'ทุกหมวด') }, ...Object.entries(SURVEY_CATEGORIES).map(([k, v]) => ({ value: k, label: p(v) }))]} />
          </FilterField>
          <FilterField label={t('Completion time', 'เวลาที่ใช้ทำ')}>
            <Select<number> placeholder="" label={t('Completion time', 'เวลาที่ใช้ทำ')} value={f.time} onChange={(v) => setFilters({ time: v })}
              options={[{ value: 0, label: t('Any length', 'ไม่จำกัด') }, ...EST_MINUTES.filter((e) => e.value <= 30).map((e) => ({ value: e.value, label: t(`Up to ${e.value} min`, `ไม่เกิน ${e.value} นาที`) }))]} />
          </FilterField>
          <FilterField label={t('Reward', 'รางวัล')}>
            <Select<number> placeholder="" label={t('Reward', 'รางวัล')} value={f.min} onChange={(v) => setFilters({ min: v })}
              options={[{ value: 0, label: t('Any reward', 'ทุกจำนวน') }, ...MIN_REWARDS.map((m) => ({ value: m, label: t(`${m}+ Coins`, `${m} เหรียญขึ้นไป`) }))]} />
          </FilterField>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="size-4 accent-primary" checked={f.open} onChange={(e) => setFilters({ open: e.target.checked })} />{t('Only surveys with open slots', 'เฉพาะที่ยังมีที่ว่าง')}</label>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="size-4 accent-primary" checked={f.hide} onChange={(e) => setFilters({ hide: e.target.checked })} />{t('Hide surveys I answered', 'ซ่อนที่ตอบแล้ว')}</label>
        </div>
      )}
      {mine && drafts.length > 0 && (
        <div className="space-y-2.5">
          {drafts.map((d) => <DraftCard key={d.id} d={d} onDelete={() => removeDraft(d)} />)}
        </div>
      )}
      {list === null ? <Spinner />
        : list.length === 0 ? (
          rows?.length ? <EmptyState icon={<SlidersHorizontal />} title={t('No surveys match these filters', 'ไม่มีแบบสอบถามที่ตรงกับตัวกรอง')} text={t('Try removing a filter.', 'ลองเอาตัวกรองบางอันออก')}
            action={<button type="button" onClick={() => setFilters(null)} className={buttonCls('primary', 'sm')}>{t('Clear filters', 'ล้างตัวกรอง')}</button>} />
          : mine && drafts.length ? null : <EmptyState icon={<ClipboardList />} title={mine ? t('No surveys created yet.', 'คุณยังไม่ได้โพสต์แบบสอบถาม') : filter === 'saved' ? t('No saved surveys yet', 'ยังไม่ได้บันทึกแบบสอบถาม') : t('No open surveys yet', 'ยังไม่มีแบบสอบถามที่เปิดรับ')}
            text={mine ? t('Post a research survey and reward participants with Coin.', 'โพสต์แบบสอบถามงานวิจัย แล้วให้เหรียญเป็นรางวัลกับผู้ตอบ') : t('Be the first to post one!', 'เป็นคนแรกที่โพสต์เลย')}
            action={<Link href="/surveys/new" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Post a survey', 'โพสต์แบบสอบถาม')}</Link>} />
        ) : <div className="space-y-2.5">{list.map((s) => <SurveyCard key={s.id} s={s} onToast={setToast} />)}</div>}
      </>}
      {toast && <Toast onClose={() => setToast('')}>{toast}</Toast>}
    </div>
  );
}

/** ฉบับร่างใน "แบบสอบถามของฉัน" (Figma: My survey card + ป้าย DRAFT) */
function DraftCard({ d, onDelete }: { d: DraftSummary; onDelete: () => void }) {
  const { t } = useT();
  return (
    <article className="space-y-2.5 rounded-2xl bg-card p-4 shadow-card">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-wide text-primary">{t('SURVEY', 'แบบสอบถาม')}</p>
          <h3 className="line-clamp-2 text-lg leading-snug font-extrabold">{d.title || t('Untitled survey', 'แบบสอบถามที่ยังไม่มีชื่อ')}</h3>
        </div>
        <span className="shrink-0 rounded-full bg-coin-soft px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-warning-foreground">{t('DRAFT', 'ฉบับร่าง')}</span>
      </div>
      <div className="space-y-1">
        <p className="text-xs font-bold text-indigo">{t(`${d.stepsDone} of 4 steps complete`, `ทำแล้ว ${d.stepsDone} จาก 4 ขั้น`)}</p>
        <Progress value={(d.stepsDone / 4) * 100} />
        <p className="text-[11px] text-muted-foreground">{t('Last edited', 'แก้ไขล่าสุด')} {fmtDate(d.updatedAt)}</p>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={onDelete} aria-label={t('Delete draft', 'ลบฉบับร่าง')} className={buttonCls('outline', 'sm')}><Trash2 />{t('Delete', 'ลบ')}</button>
        <Link href={`/surveys/new?draft=${d.id}`} className={buttonCls('primary', 'sm') + ' flex-1'}><FilePen />{t('Continue editing', 'แก้ไขต่อ')}</Link>
      </div>
    </article>
  );
}

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1"><p className="text-xs font-bold text-muted-foreground">{label}</p>{children}</div>;
}

const STATE_TONE: Record<SurveyHistoryItem['state'], string> = {
  REWARDED: 'bg-success-soft text-success', WON: 'bg-success-soft text-success',
  AWAITING_DRAW: 'bg-coin-soft text-warning-foreground', SUBMITTED: 'bg-coin-soft text-warning-foreground',
  NOT_WON: 'bg-muted text-muted-foreground', STARTED: 'bg-lavender-soft text-primary',
};

/** ประวัติการตอบ: ตอบอะไรไปแล้ว ได้กี่เหรียญ หรือยังค้างอยู่ */
function HistoryList({ items }: { items: SurveyHistoryItem[] | null }) {
  const { t, p } = useT();
  if (items === null) return <Spinner />;
  if (!items.length) {
    return <EmptyState icon={<History />} title={t('No survey history yet', 'ยังไม่มีประวัติการตอบ')} text={t('Surveys you start or answer will show up here.', 'แบบสอบถามที่คุณเริ่มทำหรือตอบแล้วจะแสดงที่นี่')}
      action={<Link href="/surveys" className={buttonCls('primary', 'sm')}>{t('Find a survey', 'หาแบบสอบถาม')}</Link>} />;
  }
  const earned = items.reduce((sum, i) => sum + i.coins, 0);
  const answered = items.filter((i) => i.survey.responded).length;
  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl bg-card p-3.5 shadow-card"><p className="text-xs text-muted-foreground">{t('Surveys answered', 'ตอบแล้ว')}</p><p className="text-2xl font-extrabold">{answered.toLocaleString()}</p></div>
        <div className="rounded-2xl bg-card p-3.5 shadow-card"><p className="text-xs text-muted-foreground">{t('Coins earned', 'เหรียญที่ได้')}</p><p className="text-2xl font-extrabold">{earned.toLocaleString()}</p></div>
      </div>
      <ul className="space-y-2.5">
        {items.map((i) => (
          <li key={i.survey.id} className="flex items-center gap-3 rounded-2xl bg-card p-3.5 shadow-card">
            <div className="min-w-0 flex-1 space-y-1">
              <Link href={`/surveys/${i.survey.id}`} className="line-clamp-2 font-extrabold hover:text-primary">{i.survey.title}</Link>
              <p className="text-xs text-muted-foreground">
                {i.survey.ownerName ?? t('Anonymous', 'ไม่ระบุชื่อ')} · {i.survey.responded ? t('answered', 'ตอบเมื่อ') : t('started', 'เริ่มเมื่อ')} {fmtDate(i.at)}
              </p>
              <span className={cx('inline-block rounded-full px-2.5 py-1 text-[11px] font-extrabold', STATE_TONE[i.state])}>
                {p(SURVEY_HISTORY_LABEL[i.state])}{i.prizeRank ? t(` · prize #${i.prizeRank}`, ` · อันดับ ${i.prizeRank}`) : ''}
              </span>
            </div>
            {i.state === 'STARTED'
              ? <Link href={`/surveys/${i.survey.id}`} className={buttonCls('primary', 'sm')}>{t('Continue', 'ทำต่อ')}</Link>
              : i.coins > 0 ? <span className="shrink-0 rounded-xl bg-coin-soft px-2.5 py-1.5 text-sm font-extrabold">+{i.coins}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
