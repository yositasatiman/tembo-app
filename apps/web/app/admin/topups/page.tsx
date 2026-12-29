'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminTopupItem, TopupStatus } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { Button, cx, ErrorText, fmtDate, Modal, VerifiedBadge } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { field, LinkBtn, PageHead, Panel, Pills, Stat, StatGrid, StatusPill, Table, td, useAdminCounts } from '../ui';

const baht = (n: number) => n.toLocaleString('th-TH', { maximumFractionDigits: 2 });

/** คำขอเติมเหรียญ: ตารางสลิป + แผงตรวจสลิป (ต้องติ๊กตรวจยอดและเวลาก่อนอนุมัติ) */
export default function TopupsPage() {
  const { t } = useT();
  const { stats, refresh } = useAdminCounts();
  const [tab, setTab] = useState<TopupStatus>('PENDING');
  const [rows, setRows] = useState<AdminTopupItem[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [error, setError] = useState('');
  const panel = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    setRows(null);
    api<AdminTopupItem[]>(`/admin/topups?status=${tab}`).then((r) => { setRows(r); setSel((s) => (r.some((x) => x.id === s) ? s : r[0]?.id ?? null)); })
      .catch((e) => { setError((e as Error).message); setRows([]); });
  }, [tab]);
  useEffect(() => { load(); }, [load]);
  const current = rows?.find((r) => r.id === sel) ?? null;
  const pick = (id: string) => { setSel(id); if (window.matchMedia('(max-width: 1023px)').matches) setTimeout(() => panel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); };
  const status = (s: TopupStatus) => s === 'PENDING' ? <StatusPill tone="warning">{t('Waiting', 'รอตรวจ')}</StatusPill> : s === 'APPROVED' ? <StatusPill tone="success">{t('Approved', 'อนุมัติแล้ว')}</StatusPill> : <StatusPill tone="muted">{t('Rejected', 'ไม่ผ่าน')}</StatusPill>;

  return (
    <>
      <PageHead title={t('Coin top-ups', 'คำขอเติมเหรียญ')} subtitle={t('Check each slip against the bank account (amount, date and time), then approve · 10 Coin = 1 THB', 'ตรวจสลิปกับยอดเงินเข้าบัญชีจริง (ยอด วัน เวลา) แล้วจึงอนุมัติ · 10 เหรียญ = 1 บาท')} />
      <StatGrid>
        <Stat label={t('Waiting', 'รอตรวจ')} value={stats?.topups.pending} />
        <Stat label={t('Approved', 'อนุมัติแล้ว')} value={stats?.topups.approved} />
        <Stat label={t('Rejected', 'ไม่ผ่าน')} value={stats?.topups.rejected} />
      </StatGrid>
      <Pills label={t('Status', 'สถานะ')} value={tab} onChange={setTab} items={[['PENDING', t('Waiting', 'รอตรวจ')], ['APPROVED', t('Approved', 'อนุมัติแล้ว')], ['REJECTED', t('Rejected', 'ไม่ผ่าน')]]} />
      <ErrorText>{error}</ErrorText>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Panel>
          {!rows ? <p className="py-8 text-center text-sm text-muted-foreground">{t('Loading…', 'กำลังโหลด…')}</p> : <>
            {/* มือถือ: การ์ด */}
            <div className="space-y-3 md:hidden">
              {!rows.length && <p className="py-8 text-center text-sm text-muted-foreground">{t('Nothing here', 'ไม่มีรายการ')}</p>}
              {rows.map((r) => (
                <div key={r.id} className={cx('space-y-2 rounded-2xl border p-4', sel === r.id ? 'border-primary' : 'border-border')}>
                  <p className="flex items-center gap-1 text-sm font-extrabold">{r.user.name ?? r.user.email}{r.user.verified && <VerifiedBadge size={14} />}</p>
                  <p className="text-xs text-muted-foreground">{baht(r.amountBaht)} {t('THB', 'บาท')} · {r.coins.toLocaleString()} {t('Coin', 'เหรียญ')} · {fmtDate(r.paidAt)}</p>
                  {status(r.status)}
                  <Button size="sm" className="w-full" variant={r.status === 'PENDING' ? 'primary' : 'outline'} onClick={() => pick(r.id)}>{r.status === 'PENDING' ? t('Check slip', 'ตรวจสลิป') : t('View slip', 'ดูสลิป')}</Button>
                </div>
              ))}
            </div>
            <div className="hidden md:block">
              <Table head={[t('Member', 'ผู้ใช้'), t('Amount', 'ยอดโอน'), t('Coin', 'เหรียญ'), t('Paid at', 'วันเวลา'), t('Action', 'จัดการ')]} empty={!rows.length && (tab === 'PENDING' ? t('No slips to check', 'ไม่มีสลิปรอตรวจ') : t('Nothing here', 'ไม่มีรายการ'))}>
                {rows.map((r) => (
                  <tr key={r.id} className={cx('cursor-pointer', sel === r.id && 'bg-lavender-soft/60')} onClick={() => setSel(r.id)}>
                    <td className={td}><span className="flex items-center gap-1 font-bold">{r.user.name ?? r.user.email}{r.user.verified && <VerifiedBadge size={13} />}</span><span className="text-[11px] text-muted-foreground">{r.user.email}</span></td>
                    <td className={td}>{baht(r.amountBaht)} {t('THB', 'บาท')}</td>
                    <td className={td}>{r.coins.toLocaleString()}</td>
                    <td className={td}>{fmtDate(r.paidAt)}</td>
                    <td className={td}><LinkBtn onClick={() => setSel(r.id)}>{t('View slip', 'ดูสลิป')}</LinkBtn></td>
                  </tr>
                ))}
              </Table>
            </div>
          </>}
        </Panel>
        <div ref={panel} className="scroll-mt-24 lg:sticky lg:top-[96px]">
          <SlipPanel r={current} onDone={() => { load(); refresh(); }} />
        </div>
      </div>
    </>
  );
}

function SlipPanel({ r, onDone }: { r: AdminTopupItem | null; onDone: () => void }) {
  const { t } = useT();
  const [checks, setChecks] = useState({ amount: false, time: false });
  const [credit, setCredit] = useState('');
  const [note, setNote] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setChecks({ amount: false, time: false }); setCredit(r ? String(r.coins) : ''); setNote(''); setError(''); }, [r?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function review(approve: boolean) {
    if (!r) return;
    setError('');
    const n = Number(credit);
    if (approve && (!Number.isInteger(n) || n < 1)) { setError(t('Enter the Coin to add', 'กรอกจำนวนเหรียญที่จะเติม')); return; }
    setBusy(true);
    try {
      await post(`/admin/topups/${r.id}/review`, approve ? { approve, creditedCoins: n, ...(n !== r.coins && note ? { note } : {}) } : { approve, note });
      setRejecting(false); onDone();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <Panel title={t('Check slip', 'ตรวจสลิป')}>
      {!r ? (
        <div className="flex aspect-[3/4] items-center justify-center rounded-xl border-2 border-dashed border-[#D9CFF7] text-xs text-primary">{t('Pick a request to see its slip', 'เลือกรายการเพื่อดูสลิปโอนเงิน')}</div>
      ) : (
        <div className="space-y-3">
          <button type="button" onClick={() => setZoom(true)} className="block w-full overflow-hidden rounded-xl border-2 border-dashed border-[#D9CFF7]" aria-label={t('Zoom slip', 'ขยายสลิป')}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={r.slipUrl} alt={t('Transfer slip', 'สลิปการโอนเงิน')} className="max-h-[360px] w-full bg-[#F6F3FE] object-contain" />
          </button>
          <div className="space-y-1 text-[13px]">
            <p className="flex justify-between"><span className="text-muted-foreground">{t('Amount to receive', 'ยอดที่ต้องเข้าบัญชี')}</span><b>{baht(r.amountBaht)} {t('THB', 'บาท')}</b></p>
            <p className="flex justify-between"><span className="text-muted-foreground">{t('Paid at (from member)', 'เวลาที่โอน (ผู้ใช้แจ้ง)')}</span><b>{fmtDate(r.paidAt)}</b></p>
            <p className="text-[11px] text-muted-foreground">{t('10 Coin = 1 THB', '10 เหรียญ = 1 บาท')}</p>
          </div>
          {r.status === 'PENDING' ? <>
            <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="size-4 accent-primary" checked={checks.amount} onChange={(e) => setChecks({ ...checks, amount: e.target.checked })} />{t('Amount matches the bank account', 'ยอดเงินตรงกับบัญชีจริง')}</label>
            <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="size-4 accent-primary" checked={checks.time} onChange={(e) => setChecks({ ...checks, time: e.target.checked })} />{t('Date and time match', 'วันและเวลาตรงกัน')}</label>
            <label className="block space-y-1 text-xs font-bold text-indigo">{t('Coin to add', 'เหรียญที่จะเติม')}
              <input type="number" min={1} value={credit} onChange={(e) => setCredit(e.target.value)} className={field} />
            </label>
            {Number(credit) !== r.coins && <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={t('Why a different amount? (member sees this)', 'เหตุผลที่เติมไม่ตรงยอด (ผู้ใช้เห็น)')} className={field} />}
            <ErrorText>{error}</ErrorText>
            <div className="flex gap-2">
              <Button size="sm" disabled={busy || !checks.amount || !checks.time} onClick={() => review(true)}>{t('Approve', 'อนุมัติ')}</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setRejecting(true)}>{t('Reject', 'ไม่ผ่าน')}</Button>
            </div>
            {(!checks.amount || !checks.time) && <p className="text-[11px] text-muted-foreground">{t('Tick both checks to approve.', 'ติ๊กตรวจทั้ง 2 ข้อก่อนจึงอนุมัติได้')}</p>}
          </> : (
            <p className="rounded-xl bg-[#F6F3FE] p-3 text-xs text-muted-foreground">
              {r.status === 'APPROVED' ? t(`Added ${r.creditedCoins?.toLocaleString()} Coin`, `เติมแล้ว ${r.creditedCoins?.toLocaleString()} เหรียญ`) : t('Rejected', 'ไม่ผ่าน')}
              {r.note ? ` · ${r.note}` : ''}{r.reviewer ? ` · ${t('by', 'โดย')} ${r.reviewer}` : ''}{r.reviewedAt ? ` · ${fmtDate(r.reviewedAt)}` : ''}
            </p>
          )}
        </div>
      )}
      {zoom && r && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4" onClick={() => setZoom(false)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={r.slipUrl} alt={t('Transfer slip', 'สลิปการโอนเงิน')} className="max-h-full max-w-full rounded-xl" />
        </div>
      )}
      {rejecting && (
        <Modal label={t('Reject top-up', 'ไม่อนุมัติการเติมเหรียญ')} onClose={() => setRejecting(false)}>
          <h3 className="text-lg font-extrabold">{t('Reason for rejecting', 'เหตุผลที่ไม่ผ่าน')}</h3>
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
            <Button className="flex-1" disabled={busy || !note.trim()} onClick={() => review(false)}>{t('Reject', 'ไม่ผ่าน')}</Button>
          </div>
        </Modal>
      )}
    </Panel>
  );
}
