'use client';
import type { AdminOverview } from '@tembo/shared';
import { CoinWord, useT } from '@/lib/i18n';
import { Panel } from './ui';

/** งบสนับสนุน: แถบความคืบหน้า + ทั้งหมด / ใช้ไป / รอพิจารณา / คงเหลือ */
export function BudgetPanel({ ov }: { ov: AdminOverview | null }) {
  const { t } = useT();
  const b = ov?.budget;
  const pct = b && b.total ? Math.min(100, Math.round((b.used / b.total) * 100)) : 0;
  return (
    <Panel title={t(`Support budget · ${pct}% used`, `งบสนับสนุน · ใช้ไป ${pct}%`)}>
      <div className="h-2 overflow-hidden rounded-full bg-[#EEE9FB]"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.max(pct, b?.used ? 2 : 0)}%` }} /></div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([[t('Total', 'ทั้งหมด'), b?.total], [t('Used', 'ใช้ไป'), b?.used], [t('Pending', 'รอพิจารณา'), b?.pending], [t('Remaining', 'คงเหลือ'), b?.remaining]] as const).map(([k, v]) => (
          <div key={k} className="rounded-xl bg-[#F6F3FE] px-3 py-2.5">
            <p className="text-[11px] text-muted-foreground">{k}</p>
            <p className="text-lg font-extrabold text-indigo tabular-nums">{v === undefined ? '—' : v.toLocaleString()}</p>
          </div>
        ))}
      </div>
      {b && <p className="mt-3 text-[11px] text-muted-foreground">{t(`Max ${b.maxPerPost} per post · ${b.maxPerParticipant} per participant`, `สูงสุด ${b.maxPerPost} ต่อโพสต์ · ${b.maxPerParticipant} ต่อผู้เข้าร่วม 1 คน`)}</p>}
    </Panel>
  );
}

/** รายได้แพลตฟอร์ม (เหรียญ) */
export function RevenuePanel({ ov }: { ov: AdminOverview | null }) {
  const { t } = useT();
  const r = ov?.revenue;
  const row = (k: string, v?: number) => <div className="flex items-center justify-between py-1.5 text-[13px]"><span className="text-indigo">{k}</span><b className="tabular-nums">{v === undefined ? '—' : v.toLocaleString()}</b></div>;
  return (
    <Panel title={t('Platform revenue (Coin)', 'รายได้แพลตฟอร์ม (เหรียญ)')}>
      {row(t('Posting fees', 'ค่าโพสต์'), r?.postFees)}
      {row(t('Tutor fees', 'ค่าธรรมเนียมติวเตอร์'), r?.tutorFees)}
      <div className="mt-1 flex items-center justify-between border-t border-border pt-2.5 text-sm"><span className="text-indigo">{t('Total', 'รวม')}</span><b className="text-base">{r ? r.total.toLocaleString() : '—'} <CoinWord /></b></div>
    </Panel>
  );
}
