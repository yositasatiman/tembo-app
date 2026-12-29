'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { AdminOverview, SupportRequestItem } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { Button, ErrorText, fmtDate, Modal } from '@/components/ui';
import { CoinWord, useT } from '@/lib/i18n';
import { BudgetPanel, RevenuePanel } from '../panels';
import { field, PageHead, Panel, Pills, StatusPill, Table, td, useAdminCounts } from '../ui';

type Tab = 'PENDING' | 'APPROVED' | 'REJECTED';

/** คำขอสนับสนุน: อนุมัติ / ปฏิเสธ / ปรับจำนวนเหรียญ — สิทธิ์โพสต์ฟรีไม่ได้แปลว่าได้รับการสนับสนุนอัตโนมัติ */
export default function SupportPage() {
  const { t } = useT();
  const { refresh } = useAdminCounts();
  const [tab, setTab] = useState<Tab>('PENDING');
  const [rows, setRows] = useState<SupportRequestItem[] | null>(null);
  const [ov, setOv] = useState<AdminOverview | null>(null);
  const [amount, setAmount] = useState<Record<string, number>>({});
  const [rejecting, setRejecting] = useState<SupportRequestItem | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => Promise.all([
    api<SupportRequestItem[]>('/admin/policy/support').then(setRows),
    api<AdminOverview>('/admin/policy/overview').then(setOv),
  ]).catch((e) => setError((e as Error).message)), []);
  useEffect(() => { load(); }, [load]);

  async function review(r: SupportRequestItem, approve: boolean, why?: string) {
    setError('');
    try {
      await post(`/admin/policy/support/${r.kind.toLowerCase()}/${r.id}`, { approve, note: why, amount: approve ? amount[r.id] ?? r.requested : undefined });
      setRejecting(null); setNote(''); load(); refresh();
    } catch (e) { setError((e as Error).message); }
  }
  const history = (ov?.history ?? []).filter((h) => h.status === tab);
  const statusPill = (s: string) => s === 'APPROVED' ? <StatusPill tone="success">{t('Approved', 'อนุมัติ')}</StatusPill> : s === 'REJECTED' ? <StatusPill tone="muted">{t('Rejected', 'ปฏิเสธ')}</StatusPill> : <StatusPill tone="warning">{t('Pending', 'รอพิจารณา')}</StatusPill>;

  return (
    <>
      <PageHead title={t('Support requests', 'คำขอสนับสนุน')} subtitle={t('Approve, reject or adjust the Coin. A free posting quota does not mean automatic support.', 'อนุมัติ ปฏิเสธ หรือปรับจำนวนเหรียญ — สิทธิ์โพสต์ฟรีไม่ได้แปลว่าได้รับการสนับสนุนอัตโนมัติ')} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <BudgetPanel ov={ov} />
        <RevenuePanel ov={ov} />
      </div>
      <Pills label={t('Status', 'สถานะ')} value={tab} onChange={setTab} items={[['PENDING', t('Pending', 'รอพิจารณา'), rows?.length], ['APPROVED', t('Approved', 'อนุมัติแล้ว')], ['REJECTED', t('Rejected', 'ปฏิเสธ')]]} />
      <ErrorText>{error}</ErrorText>
      {tab === 'PENDING' ? (
        !rows ? <Panel><p className="py-8 text-center text-sm text-muted-foreground">{t('Loading…', 'กำลังโหลด…')}</p></Panel>
          : !rows.length ? <Panel><p className="py-10 text-center text-sm text-muted-foreground">{t('No support requests waiting', 'ไม่มีคำขอรอพิจารณา')}</p></Panel>
            : rows.map((r) => (
              <Panel key={`${r.kind}-${r.id}`}>
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <Link href={r.kind === 'SURVEY' ? `/surveys/${r.id}` : `/events/${r.id}`} className="font-extrabold hover:text-primary">{r.title}</Link>
                    <StatusPill tone="info">{r.kind === 'SURVEY' ? t('Survey', 'แบบสอบถาม') : t('Event', 'กิจกรรม')}</StatusPill>
                  </div>
                  {r.reason && <p className="rounded-xl bg-[#F6F3FE] p-3 text-sm"><b>{t('Why', 'เหตุผล')}:</b> {r.reason}</p>}
                  <p className="text-xs text-muted-foreground">
                    {r.owner.name ?? r.owner.email} · {r.owner.faculty ?? '—'} · {r.owner.email} {r.owner.verified ? '✓ CMU' : ''}<br />
                    {r.rewardPerParticipant} × {r.participants} {t('people', 'คน')} = {(r.rewardPerParticipant * r.participants).toLocaleString()} <CoinWord /> · {t('requested', 'ขอ')} <b>{r.requested}</b> · {fmtDate(r.createdAt)}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1.5 text-xs font-bold text-indigo">{t('Approve', 'อนุมัติ')}
                      <input type="number" min={1} max={r.requested} value={amount[r.id] ?? r.requested} onChange={(e) => setAmount({ ...amount, [r.id]: Number(e.target.value) })} className={`${field.replace('w-full', '')} w-24 text-right`} /> <CoinWord />
                    </label>
                    <Button size="sm" onClick={() => review(r, true)}>{t('Approve', 'อนุมัติ')}</Button>
                    <Button size="sm" variant="outline" onClick={() => setRejecting(r)}>{t('Reject', 'ปฏิเสธ')}</Button>
                  </div>
                </div>
              </Panel>
            ))
      ) : (
        <Panel>
          <Table head={[t('Post', 'โพสต์'), t('Status', 'สถานะ'), t('Requested', 'ขอ'), t('Approved', 'อนุมัติ'), t('Reached', 'เข้าร่วม')]} empty={!history.length && t('Nothing here', 'ไม่มีรายการ')}>
            {history.map((h) => (
              <tr key={`${h.kind}-${h.id}`}><td className={td}>{h.title}</td><td className={td}>{statusPill(h.status)}</td><td className={td}>{h.requested}</td><td className={td}>{h.approved}</td><td className={td}>{h.reached}/{h.participants}</td></tr>
            ))}
          </Table>
        </Panel>
      )}
      {!!ov?.history.length && (
        <Panel title={t('Campaign results', 'ผลของแต่ละแคมเปญ')}>
          <Table head={[t('Post', 'โพสต์'), t('Status', 'สถานะ'), t('Requested', 'ขอ'), t('Approved', 'อนุมัติ'), t('Reached', 'เข้าร่วม')]}>
            {ov.history.map((h) => (
              <tr key={`${h.kind}-${h.id}`}><td className={td}>{h.title}</td><td className={td}>{statusPill(h.status)}</td><td className={td}>{h.requested}</td><td className={td}>{h.approved}</td><td className={td}>{h.reached}/{h.participants}</td></tr>
            ))}
          </Table>
        </Panel>
      )}
      {rejecting && (
        <Modal label={t('Reject support', 'ปฏิเสธคำขอสนับสนุน')} onClose={() => setRejecting(null)}>
          <h3 className="text-lg font-extrabold">{t('Reason for rejecting', 'เหตุผลที่ปฏิเสธ')}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{t('The creator will see this.', 'ผู้สร้างจะเห็นข้อความนี้')} · {rejecting.title}</p>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={3} className="mt-3 w-full resize-none rounded-xl border border-input p-3 text-sm outline-none focus:border-primary" />
          <div className="mt-3 flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setRejecting(null)}>{t('Cancel', 'ยกเลิก')}</Button>
            <Button className="flex-1" disabled={!note.trim()} onClick={() => review(rejecting, false, note.trim())}>{t('Reject', 'ปฏิเสธ')}</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
