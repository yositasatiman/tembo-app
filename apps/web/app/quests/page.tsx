'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Check, ClipboardList, Coins, Flame, History, Lock, Sparkles, Trophy, X } from 'lucide-react';
import type { QuestClaimResult, QuestHistoryItem, QuestOverview, QuestPeriod, QuestView } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { AppShell, PageHeading, useMe } from '@/components/shell';
import { Button, cx, EmptyState, fmtDate, Modal, Spinner, Toast } from '@/components/ui';
import { CoinWord, useT } from '@/lib/i18n';

const TABS = [
  { key: 'DAILY', en: 'Daily', th: 'รายวัน' },
  { key: 'WEEKLY', en: 'Weekly', th: 'รายสัปดาห์' },
  { key: 'SEMESTER', en: 'Semester', th: 'ภาคการศึกษา' },
  { key: 'history', en: 'History', th: 'ประวัติ' },
] as const;
type Tab = (typeof TABS)[number]['key'];

export default function QuestsPage() {
  return <AppShell><Suspense fallback={<Spinner />}><Quests /></Suspense></AppShell>;
}

/** Figma: QUESTS / Home + Quest Complete + Quest Locked */
function Quests() {
  const { t } = useT();
  const { reload } = useMe();
  const router = useRouter();
  const params = useSearchParams();
  const tab: Tab = TABS.some((x) => x.key === params.get('tab')) ? (params.get('tab') as Tab) : 'SEMESTER';
  const [o, setO] = useState<QuestOverview | null>(null);
  const [history, setHistory] = useState<QuestHistoryItem[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<QuestClaimResult | null>(null);
  const [locked, setLocked] = useState<QuestView | null>(null);
  const [toast, setToast] = useState('');

  useEffect(() => { api<QuestOverview>('/quests').then(setO).catch((e) => setToast((e as Error).message)); }, []);
  useEffect(() => { if (tab === 'history') api<QuestHistoryItem[]>('/quests/history').then(setHistory).catch(() => setHistory([])); }, [tab, done]);

  async function claim(q: QuestView) {
    setBusy(q.id);
    try {
      const r = await post<QuestClaimResult>(`/quests/${q.id}/claim`);
      setO(r.overview); setDone(r); reload();
    } catch (e) { setToast((e as Error).message); } finally { setBusy(null); }
  }

  if (!o) return <Spinner />;
  const map = o.quests.filter((q) => q.period === 'SEMESTER');
  const nextAfter = (q: QuestView) => (q.period === 'SEMESTER' ? map.find((x) => x.stage === (q.stage ?? 0) + 1) : o.quests.find((x) => x.period === q.period && x.status !== 'CLAIMED' && x.id !== q.id)) ?? null;

  return (
    <div className="space-y-3">
      <PageHeading title={t('Quest', 'ภารกิจ')} subtitle={t('Complete quests to earn rewards!', 'ทำภารกิจให้สำเร็จเพื่อรับรางวัล!')} />

      {/* Quest hero compact */}
      <section className="space-y-3 rounded-[20px] bg-indigo p-4 text-white shadow-card">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-white/70">{t('Quest Journey', 'เส้นทางภารกิจ')}</p>
            <p className="text-lg leading-tight font-extrabold">{o.activeToday ? t('Make today count', 'ทำวันนี้ให้คุ้ม') : t('Welcome back!', 'ยินดีต้อนรับกลับมา!')}</p>
          </div>
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-coin-soft px-2.5 py-1 text-xs font-extrabold text-indigo">
            <Flame className="size-3.5 text-warning" />{t(`${o.streak} day streak`, `ต่อเนื่อง ${o.streak} วัน`)}
          </span>
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-[11px]"><span className="text-white/80">{o.semester.label}</span><b>{t(`${o.semester.claimed} / ${o.semester.goal} quests completed`, `สำเร็จ ${o.semester.claimed} / ${o.semester.goal} ภารกิจ`)}</b></div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (o.semester.claimed / o.semester.goal) * 100)}%` }} /></div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="flex items-center gap-1 font-bold"><Trophy className="size-3.5 text-warning" />{t(`Level ${o.level} · ${o.levelName}`, `เลเวล ${o.level} · ${o.levelName}`)}</span>
          {o.nextLevelAt !== null && <span className="rounded-full bg-white/15 px-2 py-0.5 font-bold">{t(`Next: Level ${o.level + 1} at ${o.nextLevelAt} quests`, `เลเวล ${o.level + 1} เมื่อครบ ${o.nextLevelAt} ภารกิจ`)}</span>}
        </div>
      </section>

      {/* Quest tabs */}
      <div role="tablist" className="flex gap-1 rounded-full bg-card p-1 shadow-card">
        {TABS.map((x) => {
          const ready = x.key !== 'history' ? o.quests.filter((q) => q.period === x.key && q.status === 'READY').length : 0;
          return (
            <button key={x.key} type="button" role="tab" aria-selected={tab === x.key} onClick={() => router.replace(`/quests?tab=${x.key}`, { scroll: false })}
              className={cx('relative flex-1 rounded-full py-2 text-xs font-bold', tab === x.key ? 'bg-lavender text-primary' : 'text-muted-foreground hover:text-indigo')}>
              {t(x.en, x.th)}
              {ready > 0 && <span className="absolute top-1 right-1.5 size-2 rounded-full bg-destructive" aria-label={t(`${ready} ready`, `รับได้ ${ready}`)} />}
            </button>
          );
        })}
      </div>

      {tab === 'SEMESTER' && <QuestMap quests={map} busy={busy} onClaim={claim} onLocked={setLocked} />}
      {(tab === 'DAILY' || tab === 'WEEKLY') && <QuestList period={tab} quests={o.quests.filter((q) => q.period === tab)} busy={busy} onClaim={claim} />}
      {tab === 'history' && <HistoryList items={history} />}

      {/* Figma: QUESTS / Quest Complete */}
      {done && (
        <Modal label={t('Quest complete', 'ภารกิจสำเร็จ')} onClose={() => setDone(null)}>
          <button type="button" onClick={() => setDone(null)} aria-label={t('Close', 'ปิด')} className="absolute top-3 right-3 rounded-full p-1 text-muted-foreground hover:bg-lavender-soft"><X className="size-5" /></button>
          <p className="text-xl font-extrabold">{t('Quest Complete!', 'ภารกิจสำเร็จ!')}</p>
          <p className="text-xs text-muted-foreground">{t('You earned:', 'คุณได้รับ:')}</p>
          <p className="mx-auto mt-2 flex w-fit items-center gap-1.5 rounded-full bg-lavender px-4 py-1.5 text-lg font-extrabold text-indigo"><Coins className="size-5 text-warning" />+{done.reward} <CoinWord /><Sparkles className="size-4 text-primary" /></p>
          <div className="mt-3 space-y-1 rounded-2xl bg-lavender-soft/70 p-3 text-left">
            <p className="text-xs font-extrabold">{t(`${done.overview.semester.claimed} / ${done.overview.semester.goal} quests`, `${done.overview.semester.claimed} / ${done.overview.semester.goal} ภารกิจ`)}</p>
            <div className="h-1.5 overflow-hidden rounded-full bg-[#e3d8ff]"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (done.overview.semester.claimed / done.overview.semester.goal) * 100)}%` }} /></div>
            <p className="text-[11px] text-muted-foreground">{t('One step closer to your semester goal.', 'ใกล้เป้าหมายประจำเทอมไปอีกขั้น')}</p>
          </div>
          {(() => {
            const n = nextAfter(done.quest);
            return n && (
              <div className="mt-2 text-left">
                <p className="text-[10px] font-extrabold tracking-wide text-primary uppercase">{t('Up next', 'ถัดไป')}{n.stage ? ` · ${t('Quest', 'ภารกิจ')} ${String(n.stage).padStart(2, '0')}` : ''}</p>
                <p className="text-sm font-extrabold">{n.title}</p>
              </div>
            );
          })()}
          <div className="mt-4 flex gap-2">
            <Link href="/coin" className="flex h-11 flex-1 items-center justify-center rounded-xl bg-lavender-soft text-sm font-bold text-indigo">{t('My Coin', 'เหรียญของฉัน')}</Link>
            <Button type="button" className="flex-1" onClick={() => setDone(null)}>{t('Close', 'ปิด')}</Button>
          </div>
        </Modal>
      )}

      {/* Figma: QUESTS / Quest Locked */}
      {locked && (() => {
        const prev = map.find((x) => x.stage === (locked.stage ?? 1) - 1);
        return (
          <Modal label={t('Quest locked', 'ภารกิจยังล็อก')} onClose={() => setLocked(null)}>
            <button type="button" onClick={() => setLocked(null)} aria-label={t('Close', 'ปิด')} className="absolute top-3 right-3 rounded-full p-1 text-muted-foreground hover:bg-lavender-soft"><X className="size-5" /></button>
            <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-lavender text-primary"><Lock className="size-6" /></span>
            <p className="mt-2 text-lg font-extrabold">{t('Quest Locked', 'ภารกิจยังล็อกอยู่')}</p>
            <p className="text-xs text-muted-foreground">{prev && t(`Complete Quest ${String(prev.stage).padStart(2, '0')} to unlock this challenge.`, `ทำภารกิจที่ ${String(prev.stage).padStart(2, '0')} ให้สำเร็จเพื่อปลดล็อก`)}</p>
            <div className="mt-3 rounded-2xl bg-lavender-soft/70 p-3 text-left">
              <p className="text-[10px] font-extrabold tracking-wide text-primary uppercase">{t('Next', 'ถัดไป')} · {t('Quest', 'ภารกิจ')} {String(locked.stage).padStart(2, '0')}</p>
              <p className="text-sm font-extrabold">{locked.title}</p>
              <p className="text-[11px] text-muted-foreground">{locked.description} · +{locked.reward} <CoinWord /></p>
            </div>
            {prev && (
              <div className="mt-2 space-y-1 text-left">
                <p className="text-xs font-bold">{t(`Progress toward unlocking · ${prev.progress} / ${prev.target}`, `ความคืบหน้าเพื่อปลดล็อก · ${prev.progress} / ${prev.target}`)}</p>
                <div className="h-1.5 overflow-hidden rounded-full bg-[#e3d8ff]"><div className="h-full rounded-full bg-primary" style={{ width: `${(prev.progress / prev.target) * 100}%` }} /></div>
              </div>
            )}
            <div className="mt-4 flex gap-2">
              {prev && <Link href={prev.link} className="flex h-11 flex-1 items-center justify-center rounded-xl bg-lavender-soft text-sm font-bold text-indigo">{t('Go to quest', 'ไปทำภารกิจ')}</Link>}
              <Button type="button" className="flex-1" onClick={() => setLocked(null)}>{t('Close', 'ปิด')}</Button>
            </div>
          </Modal>
        );
      })()}
      {toast && <Toast onClose={() => setToast('')}>{toast}</Toast>}
    </div>
  );
}

const pad2 = (n: number | null) => String(n ?? 0).padStart(2, '0');

/** แผนที่ภารกิจภาคการศึกษา: ด่านซิกแซกต่อด้วยเส้นโค้ง */
function QuestMap({ quests, busy, onClaim, onLocked }: { quests: QuestView[]; busy: string | null; onClaim: (q: QuestView) => void; onLocked: (q: QuestView) => void }) {
  const { t } = useT();
  const ROW = 175;
  const xOf = (i: number) => (i % 2 === 0 ? 26 : 74); // % ความกว้าง
  const H = quests.length * ROW;
  const firstOpen = quests.findIndex((q) => q.status !== 'CLAIMED');
  const path = (from: number, to: number) => {
    let d = '';
    for (let i = from; i < to; i++) {
      const x1 = xOf(i); const y1 = i * ROW + 40; const x2 = xOf(i + 1); const y2 = (i + 1) * ROW + 40;
      d += `${i === from ? `M${x1} ${y1}` : ''} C${x1} ${y1 + ROW * 0.55} ${x2} ${y2 - ROW * 0.55} ${x2} ${y2} `;
    }
    return d;
  };
  const solidTo = firstOpen === -1 ? quests.length - 1 : firstOpen;
  return (
    <section aria-label={t('Semester quest map', 'แผนที่ภารกิจประจำเทอม')} className="relative rounded-[20px] bg-card px-2 py-5 shadow-card" style={{ height: H + 30 }}>
      <svg className="absolute inset-x-2 top-5" width="calc(100% - 16px)" height={H} viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" aria-hidden style={{ width: 'calc(100% - 16px)' }}>
        {solidTo > 0 && <path d={path(0, solidTo)} fill="none" stroke="var(--color-primary)" strokeWidth="4" vectorEffect="non-scaling-stroke" strokeLinecap="round" />}
        {solidTo < quests.length - 1 && <path d={path(solidTo, quests.length - 1)} fill="none" stroke="#c9bdf5" strokeWidth="3" strokeDasharray="2 7" vectorEffect="non-scaling-stroke" strokeLinecap="round" />}
      </svg>
      {quests.map((q, i) => {
        const left = xOf(i);
        const onLeft = left < 50;
        const node = q.status === 'CLAIMED'
          ? <span className="flex size-14 items-center justify-center rounded-full bg-success text-white ring-4 ring-success/20"><Check className="size-7" strokeWidth={3} /></span>
          : q.status === 'LOCKED'
            ? <span className="flex size-12 flex-col items-center justify-center rounded-full border border-border bg-card text-muted-foreground"><Lock className="size-4" /><span className="text-[9px] font-extrabold">{pad2(q.stage)}</span></span>
            : <span className={cx('flex size-14 flex-col items-center justify-center rounded-full bg-primary text-white ring-4 ring-primary/25', q.status === 'READY' && 'animate-pulse')}><ClipboardList className="size-5" /><span className="text-[9px] font-extrabold">{pad2(q.stage)}</span></span>;
        return (
          <div key={q.id} className="absolute inset-x-2" style={{ top: 20 + i * ROW }}>
            <button type="button" onClick={() => (q.status === 'LOCKED' ? onLocked(q) : undefined)} aria-label={`${t('Quest', 'ภารกิจ')} ${pad2(q.stage)}: ${q.title}`}
              className="absolute -translate-x-1/2" style={{ left: `${left}%`, top: 40 - 28 }}>{node}</button>
            <div className={cx('absolute top-0 w-[46%]', onLeft ? 'right-1' : 'left-1')}>
              {q.status === 'CLAIMED' || q.status === 'LOCKED' ? (
                <div className={cx('pt-3', onLeft ? 'text-left' : 'text-right')}>
                  <p className={cx('text-[13px] leading-tight font-extrabold', q.status === 'LOCKED' && 'text-muted-foreground')}>{q.title}</p>
                  <p className="text-[11px] text-muted-foreground">{t('Quest', 'ภารกิจ')} {pad2(q.stage)} · {q.status === 'CLAIMED' ? t('Completed', 'สำเร็จแล้ว') : t('Locked', 'ยังล็อก')}</p>
                  <span className={cx('mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold', q.status === 'CLAIMED' ? 'bg-coin-soft text-indigo' : 'bg-muted text-muted-foreground')}><Coins className="size-3 text-warning" />+{q.reward} <CoinWord /></span>
                </div>
              ) : (
                <div className="space-y-1.5 rounded-2xl bg-primary p-3 text-white shadow-card">
                  <p className="text-[10px] font-extrabold tracking-wide uppercase opacity-80">{t('Current quest', 'ภารกิจปัจจุบัน')} · {pad2(q.stage)}</p>
                  <p className="text-[13px] leading-tight font-extrabold">{q.title}</p>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-bold text-indigo"><Coins className="size-3 text-warning" />+{q.reward} <CoinWord /></span>
                  <p className="text-[11px] opacity-90">{t(`${q.progress} / ${q.target} completed`, `ทำแล้ว ${q.progress} / ${q.target}`)}</p>
                  {q.status === 'READY'
                    ? <button type="button" disabled={busy === q.id} onClick={() => onClaim(q)} className="w-full rounded-lg bg-white py-1.5 text-xs font-extrabold text-primary disabled:opacity-60">{busy === q.id ? '…' : t('Claim reward', 'รับรางวัล')}</button>
                    : <Link href={q.link} className="flex w-full items-center justify-center gap-1 rounded-lg bg-white/20 py-1.5 text-xs font-bold">{t('Go', 'ไปทำ')}<ArrowRight className="size-3.5" /></Link>}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}

function QuestList({ period, quests, busy, onClaim }: { period: QuestPeriod; quests: QuestView[]; busy: string | null; onClaim: (q: QuestView) => void }) {
  const { t } = useT();
  const resets = quests[0] ? new Date(quests[0].endsAt) : null;
  return (
    <div className="space-y-2.5">
      {resets && <p className="text-[11px] text-muted-foreground">{period === 'DAILY' ? t('New quests every day at midnight', 'ภารกิจใหม่ทุกวันตอนเที่ยงคืน') : t(`Resets ${fmtDate(resets.toISOString())}`, `เริ่มรอบใหม่ ${fmtDate(resets.toISOString())}`)}</p>}
      {quests.map((q) => (
        <article key={q.id} className={cx('flex items-center gap-3 rounded-2xl bg-card p-3.5 shadow-card', q.status === 'CLAIMED' && 'opacity-70')}>
          <span className={cx('flex size-11 shrink-0 items-center justify-center rounded-full', q.status === 'CLAIMED' ? 'bg-success text-white' : 'bg-lavender text-primary')}>
            {q.status === 'CLAIMED' ? <Check className="size-5" strokeWidth={3} /> : <Trophy className="size-5" />}
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm leading-tight font-extrabold">{q.title}</p>
              <span className="flex shrink-0 items-center gap-1 rounded-full bg-coin-soft px-2 py-0.5 text-[11px] font-bold"><Coins className="size-3 text-warning" />+{q.reward}</span>
            </div>
            <p className="text-[11px] text-muted-foreground">{q.description}</p>
            <div className="flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#e3d8ff]"><div className="h-full rounded-full bg-primary" style={{ width: `${(q.progress / q.target) * 100}%` }} /></div>
              <span className="text-[11px] font-bold">{q.progress}/{q.target}</span>
            </div>
          </div>
          {q.status === 'READY'
            ? <Button type="button" size="sm" disabled={busy === q.id} onClick={() => onClaim(q)}>{t('Claim', 'รับ')}</Button>
            : q.status === 'IN_PROGRESS'
              ? <Link href={q.link} aria-label={t('Go to quest', 'ไปทำภารกิจ')} className="flex size-9 shrink-0 items-center justify-center rounded-full bg-lavender-soft text-primary"><ArrowRight className="size-4" /></Link>
              : <span className="shrink-0 text-[11px] font-bold text-success">{t('Done', 'สำเร็จ')}</span>}
        </article>
      ))}
    </div>
  );
}

function HistoryList({ items }: { items: QuestHistoryItem[] | null }) {
  const { t } = useT();
  if (!items) return <Spinner />;
  if (!items.length) return <EmptyState icon={<History />} title={t('No rewards yet', 'ยังไม่มีประวัติรางวัล')} text={t('Rewards you claim show up here.', 'รางวัลที่รับแล้วจะแสดงที่นี่')} />;
  const label: Record<QuestPeriod, string> = { DAILY: t('Daily', 'รายวัน'), WEEKLY: t('Weekly', 'รายสัปดาห์'), SEMESTER: t('Semester', 'ภาคการศึกษา') };
  return (
    <ul className="divide-y divide-border/60 rounded-2xl bg-card shadow-card">
      {items.map((h) => (
        <li key={h.id} className="flex items-center gap-3 px-4 py-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-success-soft text-success"><Check className="size-4" strokeWidth={3} /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{h.title}</p>
            <p className="text-[11px] text-muted-foreground">{label[h.period]} · {fmtDate(h.createdAt)}</p>
          </div>
          <span className="shrink-0 text-sm font-extrabold text-success">+{h.reward} <CoinWord /></span>
        </li>
      ))}
    </ul>
  );
}
