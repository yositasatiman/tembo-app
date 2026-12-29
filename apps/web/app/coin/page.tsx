'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowDownLeft, ArrowUpRight, CalendarDays, Coins, Gift, History, Plus } from 'lucide-react';
import { TX_LABEL, type CoinPeriod, type WalletEntry, type WalletResponse } from '@tembo/shared';
import { api } from '@/lib/api';
import { AppShell, useMe } from '@/components/shell';
import { Button, cx, EmptyState, fmtDate, Spinner } from '@/components/ui';
import { useT, CoinWord } from '@/lib/i18n';

export default function CoinPage() {
  return <AppShell><Coin /></AppShell>;
}

/** Figma: COIN / Home + COIN / History — เติมเหรียญได้ (โอนเงิน + สลิป) แต่แลกคืนเป็นเงินหรือโอนให้กันไม่ได้ */
function Coin() {
  const { me } = useMe();
  const { t, p } = useT();
  const [w, setW] = useState<WalletResponse | null>(null);
  const [more, setMore] = useState<WalletEntry[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [period, setPeriod] = useState<CoinPeriod>('all');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setBusy(true);
    api<WalletResponse>(`/me/wallet?limit=20&period=${period}`).then((r) => { setW(r); setNext(r.nextBefore); setMore([]); }).catch(() => undefined).finally(() => setBusy(false));
  }, [me.balance, period]);

  async function loadMore() {
    if (!next) return;
    setLoading(true);
    try {
      const r = await api<WalletResponse>(`/me/wallet?limit=30&period=${period}&before=${encodeURIComponent(next)}`);
      setMore((m) => [...m, ...r.entries]); setNext(r.nextBefore);
    } finally { setLoading(false); }
  }

  if (!w) return <Spinner />;
  const entries = [...w.entries, ...more];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-[22px] font-extrabold tracking-tight"><CoinWord /></h1>
        <span className="flex items-center gap-1 rounded-full bg-coin-soft px-3 py-2 text-[13px] font-bold"><Coins className="size-4 text-warning" />{w.balance.toLocaleString()}</span>
      </div>
      <p className="text-xs text-muted-foreground">{t('Earn Coin by taking part in TEMBO, or top up (10 Coin = 1 THB). Use it to post, give rewards, book tutors and redeem gifts. Coin can’t be cashed out or transferred.', 'ได้เหรียญจากการทำกิจกรรมในแอป หรือเติมเหรียญ (10 เหรียญ = 1 บาท) ใช้โพสต์ ให้รางวัล จองติวเตอร์ และแลกของรางวัล · แลกคืนเป็นเงินหรือโอนให้กันไม่ได้')}</p>

      <section className="relative overflow-hidden rounded-3xl bg-indigo p-5 text-white shadow-float">
        <div aria-hidden className="absolute -top-10 -right-8 size-36 rounded-full bg-coin/25" />
        <p className="relative text-sm opacity-80">{t('Your Coin', 'เหรียญของคุณ')}</p>
        <p className="relative mt-1 flex items-baseline gap-2"><span className="text-[34px] leading-none font-extrabold">{w.balance.toLocaleString()}</span><span className="font-bold text-coin"><CoinWord /></span></p>
        <p className="relative mt-3 text-xs opacity-80">{me.cmuVerified ? t('Ready to post surveys, create events and sponsor friends', 'พร้อมใช้โพสต์แบบสอบถาม สร้างกิจกรรมและสนับสนุนเพื่อน') : t('Verify your @cmu.ac.th email to redeem CMU-only rewards', 'ยืนยันอีเมล @cmu.ac.th เพื่อแลกของรางวัลเฉพาะ มช.')}</p>
      </section>

      <div className="grid grid-cols-2 gap-2">
        <Link href="/coin/topup" className="flex h-[50px] items-center justify-center gap-2 rounded-[14px] bg-primary text-[15px] font-bold text-white"><Plus className="size-[18px]" />{t('Top up', 'เติมเหรียญ')}</Link>
        <Link href="/rewards" className="flex h-[50px] items-center justify-center gap-2 rounded-[14px] bg-coin text-[15px] font-bold text-indigo"><Gift className="size-[18px]" />{t('Redeem rewards', 'แลกของรางวัล')}</Link>
      </div>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <h2 className="flex items-center gap-1.5 text-[15px] font-extrabold"><History className="size-4" />{t('Coin history', 'ประวัติเหรียญ')}</h2>
          <div role="tablist" aria-label={t('Period', 'ช่วงเวลา')} className="flex gap-1 rounded-full bg-lavender-soft p-1">
            {PERIODS.map((x) => (
              <button key={x.key} type="button" role="tab" aria-selected={period === x.key} onClick={() => setPeriod(x.key)}
                className={cx('rounded-full px-3 py-1.5 text-xs font-bold whitespace-nowrap', period === x.key ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-indigo')}>{t(x.en, x.th)}</button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Stat label={t('Received', 'ได้รับ')} value={w.periodIn} icon={<ArrowDownLeft />} tone="text-success" sign="+" />
          <Stat label={t('Used', 'ใช้ไป')} value={w.periodOut} icon={<ArrowUpRight />} tone="text-destructive" sign="−" />
        </div>
        <p className="px-1 text-[11px] text-muted-foreground">
          {period === 'all' ? t(`${entries.length}${next ? '+' : ''} items, all time`, `${entries.length}${next ? '+' : ''} รายการ ทั้งหมด`)
            : period === 'semester' ? t(`${w.periodLabel ? `${p(w.periodLabel)} · ` : ''}since ${fmtDate(w.periodStart!)}`, `${w.periodLabel ? `${p(w.periodLabel)} · ` : ''}ตั้งแต่ ${fmtDate(w.periodStart!)}`)
              : t(`Since ${fmtDate(w.periodStart!)}`, `ตั้งแต่ ${fmtDate(w.periodStart!)}`)}
        </p>
        {busy ? <Spinner /> : entries.length === 0 ? <EmptyState icon={<CalendarDays />} title={period === 'all' ? t('No activity yet', 'ยังไม่มีรายการ') : t('No activity in this period', 'ไม่มีรายการในช่วงนี้')} /> : (
          <ul className="divide-y divide-border rounded-2xl bg-card px-3 shadow-card">
            {entries.map((e) => (
              <li key={e.id} className="flex items-center gap-3 py-3">
                <span className={cx('flex size-9 shrink-0 items-center justify-center rounded-xl [&_svg]:size-4', e.delta > 0 ? 'bg-success-soft text-success' : 'bg-destructive-soft text-destructive')}>{e.delta > 0 ? <ArrowDownLeft /> : <ArrowUpRight />}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold break-words">{e.memo ?? p(TX_LABEL[e.type])}</p>
                  <p className="text-[11px] text-muted-foreground"><span className="font-bold">{p(TX_LABEL[e.type])}</span> · {fmtDate(e.createdAt)}</p>
                </div>
                <span className={cx('shrink-0 text-sm font-extrabold tabular-nums', e.delta > 0 ? 'text-success' : 'text-destructive')}>
                  {e.delta > 0 ? '+' : '−'}{Math.abs(e.delta).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
        {next && <Button variant="outline" className="w-full" disabled={loading} onClick={loadMore}>{loading ? t('Loading…', 'กำลังโหลด…') : t('Load more', 'ดูเพิ่ม')}</Button>}
      </section>
    </div>
  );
}

const PERIODS: { key: CoinPeriod; en: string; th: string }[] = [
  { key: 'today', en: 'Today', th: 'วันนี้' }, { key: 'month', en: 'This month', th: 'เดือนนี้' },
  { key: 'semester', en: 'This semester', th: 'เทอมนี้' }, { key: 'all', en: 'All time', th: 'ทั้งหมด' },
];

function Stat({ label, value, icon, tone, sign }: { label: string; value: number; icon: React.ReactNode; tone: string; sign: string }) {
  return (
    <div className="rounded-2xl bg-card p-3.5 shadow-card">
      <p className={cx('flex items-center gap-1 text-xs text-muted-foreground [&_svg]:size-4', tone)}>{icon}<span className="text-muted-foreground">{label}</span></p>
      <p className={cx('mt-1 text-xl font-extrabold', tone)}>{value > 0 ? sign : ''}{value.toLocaleString()}</p>
    </div>
  );
}
