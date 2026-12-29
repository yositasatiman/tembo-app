'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { EVENT_CATEGORY_LABEL, facultyLabel, type AdminEventFilter, type EventCategory } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { Button, ErrorText, fmtDate, Modal } from '@/components/ui';
import { eventTimeShort } from '@/components/event/util';
import { useT } from '@/lib/i18n';
import { LinkBtn, PageHead, Panel, Pills, Stat, StatGrid, StatusPill, Table, td, useAdminCounts } from '../ui';

interface AdminEvent {
  id: string; title: string; description: string; hostName: string; category: EventCategory; location: string;
  startsAt: string; endsAt: string; capacity: number | null; registrationUrl: string | null; coverUrl: string | null;
  rewardPerCheckIn: number; rewardSlots: number; createdAt: string; status: string; reviewNote: string | null; reviewedAt: string | null;
  organizer: { displayName: string | null; email: string; cmuEmail: string | null; faculty: string | null };
}

/** กิจกรรมรอตรวจ: อนุมัติ → ขึ้นฟีดทันทีและหักค่าโพสต์ · ไม่อนุมัติ → คืนเหรียญทั้งหมดให้ผู้จัด */
export default function AdminEventsPage() {
  const { t, p, lang } = useT();
  const { stats, refresh } = useAdminCounts();
  const [tab, setTab] = useState<AdminEventFilter>('PENDING');
  const [rows, setRows] = useState<AdminEvent[] | null>(null);
  const [open, setOpen] = useState<AdminEvent | null>(null);
  const [rejecting, setRejecting] = useState<AdminEvent | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setRows(null);
    api<AdminEvent[]>(`/admin/events?status=${tab}`).then(setRows).catch((e) => { setError((e as Error).message); setRows([]); });
  }, [tab]);
  useEffect(() => { load(); }, [load]);

  async function review(e: AdminEvent, approve: boolean, why?: string) {
    setBusy(true); setError('');
    try { await post(`/admin/events/${e.id}/review`, { approve, note: why }); setRejecting(null); setOpen(null); setNote(''); load(); refresh(); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  const status = (e: AdminEvent) => e.status === 'PENDING_REVIEW' ? <StatusPill tone="warning">{t('Waiting', 'รอตรวจ')}</StatusPill>
    : e.status === 'REJECTED' ? <StatusPill tone="muted">{t('Not approved', 'ไม่อนุมัติ')}</StatusPill> : <StatusPill tone="success">{t('Approved', 'อนุมัติแล้ว')}</StatusPill>;

  return (
    <>
      <PageHead title={t('Events to review', 'กิจกรรมรอตรวจ')} subtitle={t('Approved events go live right away and the posting fee is charged / Rejected events get all their Coin back', 'อนุมัติแล้วกิจกรรมจะขึ้นฟีดทันทีและค่าโพสต์ถูกหัก / ไม่อนุมัติ ระบบคืนเหรียญทั้งหมดให้ผู้จัด')} />
      <StatGrid cols={4}>
        <Stat label={t('Waiting', 'รอตรวจ')} value={stats?.events.pending} />
        <Stat label={t('Approved', 'อนุมัติแล้ว')} value={stats?.events.approved} />
        <Stat label={t('Not approved', 'ไม่อนุมัติ')} value={stats?.events.rejected} />
        <Stat label={t('Reviewed in total', 'ตรวจแล้วทั้งหมด')} value={stats?.events.reviewed} />
      </StatGrid>
      <Pills label={t('Status', 'สถานะ')} value={tab} onChange={setTab} items={[['PENDING', t('Waiting', 'รอตรวจ')], ['APPROVED', t('Approved', 'อนุมัติแล้ว')], ['REJECTED', t('Not approved', 'ไม่อนุมัติ')]]} />
      <ErrorText>{error}</ErrorText>
      <Panel>
        {!rows ? <p className="py-8 text-center text-sm text-muted-foreground">{t('Loading…', 'กำลังโหลด…')}</p> : <>
          <div className="space-y-3 md:hidden">
            {!rows.length && <p className="py-8 text-center text-sm text-muted-foreground">{t('Nothing here', 'ไม่มีรายการ')}</p>}
            {rows.map((e) => (
              <div key={e.id} className="space-y-2 rounded-2xl border border-border p-4">
                <button type="button" onClick={() => setOpen(e)} className="text-left text-sm font-extrabold hover:text-primary">{e.title}</button>
                <p className="text-xs text-muted-foreground">{e.organizer.displayName ?? e.organizer.email} · {fmtDate(e.createdAt)}</p>
                {status(e)}
                {e.status === 'PENDING_REVIEW' && <div className="grid grid-cols-2 gap-2"><Button size="sm" disabled={busy} onClick={() => review(e, true)}>{t('Approve', 'อนุมัติ')}</Button><Button size="sm" variant="outline" onClick={() => setRejecting(e)}>{t('Reject', 'ไม่อนุมัติ')}</Button></div>}
              </div>
            ))}
          </div>
          <div className="hidden md:block">
            <Table head={[t('Event', 'กิจกรรม'), t('Organizer', 'ผู้จัด'), t('Submitted', 'วันที่ส่ง'), t('Status', 'สถานะ'), t('Action', 'จัดการ')]} empty={!rows.length && (tab === 'PENDING' ? t('No events waiting for review', 'ไม่มีกิจกรรมรอตรวจ') : t('Nothing here', 'ไม่มีรายการ'))}>
              {rows.map((e) => (
                <tr key={e.id}>
                  <td className={td}><button type="button" onClick={() => setOpen(e)} className="text-left font-bold hover:text-primary">{e.title}</button><span className="block text-[11px] text-muted-foreground">{p(EVENT_CATEGORY_LABEL[e.category])} · {eventTimeShort(e.startsAt, e.endsAt, lang)}</span></td>
                  <td className={td}>{e.organizer.displayName ?? '—'}<span className="block text-[11px] text-muted-foreground">{e.organizer.cmuEmail ?? e.organizer.email}</span></td>
                  <td className={td}>{fmtDate(e.createdAt)}</td>
                  <td className={td}>{status(e)}</td>
                  <td className={td}>
                    {e.status === 'PENDING_REVIEW' ? <span className="flex gap-3"><LinkBtn disabled={busy} onClick={() => review(e, true)}>{t('Approve', 'อนุมัติ')}</LinkBtn><LinkBtn onClick={() => setRejecting(e)}>{t('Reject', 'ไม่อนุมัติ')}</LinkBtn></span>
                      : <LinkBtn onClick={() => setOpen(e)}>{t('Details', 'รายละเอียด')}</LinkBtn>}
                  </td>
                </tr>
              ))}
            </Table>
          </div>
        </>}
      </Panel>
      <p className="text-[11px] text-muted-foreground">{t('Rejecting returns all the organizer’s Coin.', 'ไม่อนุมัติแล้วระบบคืนเหรียญให้ผู้จัด')}</p>

      {open && (
        <Modal label={open.title} onClose={() => setOpen(null)}>
          <div className="max-h-[70vh] space-y-2 overflow-y-auto text-left">
            <Link href={`/events/${open.id}`} className="text-lg font-extrabold hover:text-primary">{open.title}</Link>
            <p className="text-xs text-muted-foreground">{p(EVENT_CATEGORY_LABEL[open.category])} · {t('by', 'โดย')} {open.hostName} · {eventTimeShort(open.startsAt, open.endsAt, lang)} · {open.location}</p>
            <p className="text-sm whitespace-pre-line">{open.description}</p>
            <p className="text-xs text-muted-foreground">
              {t('Posted by', 'ผู้โพสต์')}: {open.organizer.displayName} · {open.organizer.faculty ? p(facultyLabel(open.organizer.faculty)) : ''} · {open.organizer.cmuEmail ?? t(`${open.organizer.email} (CMU not verified)`, `${open.organizer.email} (ยังไม่ยืนยัน มช.)`)}<br />
              {open.capacity ? t(`${open.capacity} spots`, `รับ ${open.capacity} คน`) : t('Unlimited spots', 'ไม่จำกัดจำนวน')}
              {open.rewardPerCheckIn > 0 && t(` · reward ${open.rewardPerCheckIn} × ${open.rewardSlots} people`, ` · รางวัล ${open.rewardPerCheckIn} × ${open.rewardSlots} คน`)}
              {open.registrationUrl && <> · <a href={open.registrationUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline">{t('Form', 'ฟอร์ม')}</a></>}
            </p>
            {open.reviewNote && <p className="rounded-xl bg-muted p-2.5 text-xs">{t('Note', 'หมายเหตุ')}: {open.reviewNote}</p>}
            {open.status === 'PENDING_REVIEW' && <div className="flex gap-2 pt-2"><Button className="flex-1" disabled={busy} onClick={() => review(open, true)}>{t('Approve', 'อนุมัติ')}</Button><Button variant="outline" className="flex-1" onClick={() => { setRejecting(open); setOpen(null); }}>{t('Reject', 'ไม่อนุมัติ')}</Button></div>}
          </div>
        </Modal>
      )}
      {rejecting && (
        <Modal label={t('Reject event', 'ไม่อนุมัติกิจกรรม')} onClose={() => setRejecting(null)}>
          <h3 className="text-lg font-extrabold">{t('Reason for rejecting', 'เหตุผลที่ไม่อนุมัติ')}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{t('The organizer will see this.', 'ผู้จัดจะเห็นข้อความนี้')} · {rejecting.title}</p>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={3} className="mt-3 w-full resize-none rounded-xl border border-input p-3 text-sm outline-none focus:border-primary" />
          <ErrorText>{error}</ErrorText>
          <div className="mt-3 flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setRejecting(null)}>{t('Cancel', 'ยกเลิก')}</Button>
            <Button className="flex-1" disabled={busy || !note.trim()} onClick={() => review(rejecting, false, note.trim())}>{t('Reject', 'ไม่อนุมัติ')}</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
