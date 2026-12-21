'use client';
import { useCallback, useEffect, useState } from 'react';
import { Check, Receipt, X } from 'lucide-react';
import type { AdminTopupItem, TopupStatus } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { TopupStatusBadge } from '@/components/coin/topup-status';
import { Button, Card, cx, EmptyState, ErrorText, fmtDate, Modal, SectionHeader, VerifiedBadge } from '@/components/ui';
import { useT } from '@/lib/i18n';

const baht = (n: number) => n.toLocaleString('th-TH', { maximumFractionDigits: 2 });

/** แอดมิน: ตรวจสลิปเติมเหรียญ → อนุมัติ (ใส่จำนวนเหรียญที่เติมจริงได้) หรือปฏิเสธพร้อมเหตุผล */
export function AdminTopups() {
  const { t } = useT();
  const [tab, setTab] = useState<TopupStatus>('PENDING');
  const [rows, setRows] = useState<AdminTopupItem[] | null>(null);
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState<string | null>(null);

  const load = useCallback(() => {
    setRows(null);
    api<AdminTopupItem[]>(`/admin/topups?status=${tab}`).then(setRows).catch((e) => { setError((e as Error).message); setRows([]); });
  }, [tab]);
  useEffect(() => { load(); }, [load]);

  const tabs: [TopupStatus, string][] = [['PENDING', t('Waiting', 'รอตรวจ')], ['APPROVED', t('Approved', 'อนุมัติแล้ว')], ['REJECTED', t('Rejected', 'ไม่ผ่าน')]];
  return (
    <div id="topups" className="scroll-mt-24 space-y-4">
      <SectionHeader title={t('Coin top-ups', 'คำขอเติมเหรียญ')} subtitle={t('Check each slip against the bank account (amount, date and time), then approve. 10 Coin = 1 THB.', 'ตรวจสลิปกับยอดเงินเข้าบัญชีจริง (ยอด วัน เวลา) แล้วจึงอนุมัติ · 10 เหรียญ = 1 บาท')} />
      <div className="flex gap-1.5">
        {tabs.map(([k, l]) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}
            className={cx('rounded-full px-3.5 py-1.5 text-xs font-bold', tab === k ? 'bg-primary text-white' : 'bg-lavender-soft text-primary')}>{l}</button>
        ))}
      </div>
      <ErrorText>{error}</ErrorText>
      {!rows ? <p className="text-sm text-muted-foreground">{t('Loading…', 'กำลังโหลด…')}</p>
        : !rows.length ? <EmptyState icon={<Receipt />} title={tab === 'PENDING' ? t('No slips to check', 'ไม่มีสลิปรอตรวจ') : t('Nothing here yet', 'ยังไม่มีรายการ')} />
          : <div className="space-y-3">{rows.map((r) => <Row key={r.id} r={r} onZoom={setZoom} onDone={load} />)}</div>}
      {zoom && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4" onClick={() => setZoom(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={zoom} alt={t('Transfer slip', 'สลิปการโอนเงิน')} className="max-h-full max-w-full rounded-xl" />
        </div>
      )}
    </div>
  );
}

function Row({ r, onZoom, onDone }: { r: AdminTopupItem; onZoom: (u: string) => void; onDone: () => void }) {
  const { t } = useT();
  const [credit, setCredit] = useState(String(r.coins));
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function review(approve: boolean) {
    setError('');
    const n = Number(credit);
    if (approve) {
      if (!Number.isInteger(n) || n < 1) { setError(t('Enter the Coin to add', 'กรอกจำนวนเหรียญที่จะเติม')); return; }
      if (!window.confirm(t(`Add ${n.toLocaleString()} Coin to ${r.user.name ?? r.user.email}?`, `เติม ${n.toLocaleString()} เหรียญให้ ${r.user.name ?? r.user.email}?`))) return;
    }
    setBusy(true);
    try {
      await post(`/admin/topups/${r.id}/review`, approve ? { approve, creditedCoins: n, ...(n !== r.coins && note ? { note } : {}) } : { approve, note });
      setRejecting(false); onDone();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <Card className="flex gap-4 p-4">
      <button type="button" onClick={() => onZoom(r.slipUrl)} className="shrink-0" aria-label={t('View slip', 'ดูสลิป')}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={r.slipUrl} alt={t('Slip', 'สลิป')} className="h-40 w-[92px] rounded-lg border border-border object-cover hover:opacity-90" />
      </button>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-1 font-extrabold"><span className="truncate">{r.user.name ?? r.user.email}</span>{r.user.verified && <VerifiedBadge size={15} />}</p>
            <p className="truncate text-xs text-muted-foreground">{r.user.email}</p>
          </div>
          <TopupStatusBadge s={r.status} />
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
          <span className="text-muted-foreground">{t('Amount to receive', 'ยอดที่ต้องเข้าบัญชี')}</span><b>{baht(r.amountBaht)} {t('THB', 'บาท')}</b>
          <span className="text-muted-foreground">{t('Coin requested', 'เหรียญที่ขอ')}</span><b>{r.coins.toLocaleString()}</b>
          <span className="text-muted-foreground">{t('Paid at (from member)', 'เวลาที่โอน (ผู้ใช้แจ้ง)')}</span><b>{fmtDate(r.paidAt)}</b>
          <span className="text-muted-foreground">{t('Submitted', 'ส่งเมื่อ')}</span><span>{fmtDate(r.createdAt)}</span>
        </div>
        {r.status === 'PENDING' ? (
          <div className="flex flex-wrap items-end gap-2 pt-1">
            <label className="flex flex-col gap-1 text-[11px] font-bold text-indigo">{t('Coin to add', 'เหรียญที่จะเติม')}
              <input type="number" min={1} value={credit} onChange={(e) => setCredit(e.target.value)} className="h-10 w-28 rounded-xl border border-input px-3 text-sm font-bold outline-none focus:border-primary" />
            </label>
            {Number(credit) !== r.coins && (
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={t('Why a different amount? (member sees this)', 'เหตุผลที่เติมไม่ตรงยอด (ผู้ใช้เห็น)')} className="h-10 min-w-0 flex-1 rounded-xl border border-input px-3 text-sm outline-none focus:border-primary" />
            )}
            <Button size="sm" className="h-10" disabled={busy} onClick={() => review(true)}><Check />{t('Approve', 'อนุมัติ')}</Button>
            <Button size="sm" variant="outline" className="h-10 text-destructive" disabled={busy} onClick={() => setRejecting(true)}><X />{t('Reject', 'ไม่อนุมัติ')}</Button>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {r.status === 'APPROVED' ? t(`Added ${r.creditedCoins?.toLocaleString()} Coin`, `เติมแล้ว ${r.creditedCoins?.toLocaleString()} เหรียญ`) : t('Rejected', 'ไม่อนุมัติ')}
            {r.note ? ` · ${r.note}` : ''}{r.reviewer ? ` · ${t('by', 'โดย')} ${r.reviewer}` : ''}{r.reviewedAt ? ` · ${fmtDate(r.reviewedAt)}` : ''}
          </p>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
      {rejecting && (
        <Modal label={t('Reject top-up', 'ไม่อนุมัติการเติมเหรียญ')} onClose={() => setRejecting(false)}>
          <h3 className="text-lg font-extrabold">{t('Reason for rejecting', 'เหตุผลที่ไม่อนุมัติ')}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{t('The member will see this.', 'ผู้ใช้จะเห็นข้อความนี้')}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {[t('No matching transfer found', 'ไม่พบยอดโอนเข้าบัญชี'), t('Amount doesn’t match', 'ยอดเงินไม่ตรงกับที่ขอ'), t('Slip is unclear or invalid', 'สลิปไม่ชัดหรือไม่ถูกต้อง'), t('This slip was already used', 'สลิปนี้เคยใช้แล้ว')].map((x) => (
              <button key={x} type="button" onClick={() => setNote(x)} className={cx('rounded-full px-2.5 py-1 text-[11px] font-bold', note === x ? 'bg-primary text-white' : 'bg-lavender-soft text-primary')}>{x}</button>
            ))}
          </div>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={3} className="mt-3 w-full resize-none rounded-xl border border-input p-3 text-sm outline-none focus:border-primary" />
          <ErrorText>{error}</ErrorText>
          <div className="mt-3 flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setRejecting(false)}>{t('Cancel', 'ยกเลิก')}</Button>
            <Button className="flex-1" disabled={busy || !note.trim()} onClick={() => review(false)}>{t('Reject', 'ไม่อนุมัติ')}</Button>
          </div>
        </Modal>
      )}
    </Card>
  );
}
