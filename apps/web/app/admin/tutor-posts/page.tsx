'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ImageIcon } from 'lucide-react';
import { TUTOR_MODE_LABEL, TUTOR_SUBJECT_LABEL, WEEKDAY_LABEL, fmtDMYTime, type AdminTutorPostItem, type TutorPostStatus } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { Button, ErrorText, Modal } from '@/components/ui';
import { CoinWord, useT } from '@/lib/i18n';
import { LinkBtn, PageHead, Panel, Pills, Stat, StatGrid, StatusPill, Table, td, useAdminCounts } from '../ui';

/**
 * คิวตรวจโพสต์ติวเตอร์ (Tutor System Update §2)
 * อนุมัติ → แสดงต่อสาธารณะ + แจ้งเจ้าของ · ไม่อนุมัติ (ต้องมีเหตุผล) → แจ้งเจ้าของพร้อมเหตุผล แก้ไขแล้วส่งใหม่ได้
 */
export default function AdminTutorPostsPage() {
  const { t, p } = useT();
  const { stats, refresh } = useAdminCounts();
  const [tab, setTab] = useState<TutorPostStatus>('PENDING');
  const [rows, setRows] = useState<AdminTutorPostItem[] | null>(null);
  const [open, setOpen] = useState<AdminTutorPostItem | null>(null);
  const [rejecting, setRejecting] = useState<AdminTutorPostItem | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setRows(null);
    api<AdminTutorPostItem[]>(`/admin/tutor/posts?status=${tab}`).then(setRows).catch((e) => { setError((e as Error).message); setRows([]); });
  }, [tab]);
  useEffect(() => { load(); }, [load]);

  async function approve(x: AdminTutorPostItem) {
    setBusy(true); setError('');
    try { await post(`/admin/tutor/posts/${x.id}/approve`); setOpen(null); load(); refresh(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function reject(x: AdminTutorPostItem) {
    setBusy(true); setError('');
    try { await post(`/admin/tutor/posts/${x.id}/reject`, { reason: reason.trim() }); setRejecting(null); setOpen(null); setReason(''); load(); refresh(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const status = (x: AdminTutorPostItem) => x.status === 'PENDING' ? <StatusPill tone="warning">{t('Waiting', 'รอตรวจ')}</StatusPill>
    : x.status === 'REJECTED' ? <StatusPill tone="muted">{t('Not approved', 'ไม่อนุมัติ')}</StatusPill> : <StatusPill tone="success">{t('Approved', 'อนุมัติแล้ว')}</StatusPill>;
  const when = (x: AdminTutorPostItem) => fmtDMYTime(new Date(x.submittedAt ?? x.createdAt));
  const actions = (x: AdminTutorPostItem) => x.status === 'PENDING'
    ? <span className="flex gap-3"><LinkBtn disabled={busy} onClick={() => approve(x)}>{t('Approve', 'อนุมัติ')}</LinkBtn><LinkBtn danger onClick={() => { setRejecting(x); setReason(''); }}>{t('Reject', 'ไม่อนุมัติ')}</LinkBtn></span>
    : <LinkBtn onClick={() => setOpen(x)}>{t('Details', 'รายละเอียด')}</LinkBtn>;

  return (
    <>
      <PageHead title={t('Tutor posts to review', 'โพสต์ติวเตอร์รอตรวจ')} subtitle={t('Only approved posts are shown publicly and can be booked', 'เฉพาะโพสต์ที่อนุมัติแล้วเท่านั้นที่แสดงต่อสาธารณะและจองได้')} />
      <StatGrid>
        <Stat label={t('Waiting', 'รอตรวจ')} value={stats?.tutorPosts.pending} />
        <Stat label={t('Approved', 'อนุมัติแล้ว')} value={stats?.tutorPosts.approved} />
        <Stat label={t('Not approved', 'ไม่อนุมัติ')} value={stats?.tutorPosts.rejected} />
      </StatGrid>
      <Pills label={t('Status', 'สถานะ')} value={tab} onChange={setTab} items={[['PENDING', t('Waiting', 'รอตรวจ')], ['APPROVED', t('Approved', 'อนุมัติแล้ว')], ['REJECTED', t('Not approved', 'ไม่อนุมัติ')]]} />
      <ErrorText>{error}</ErrorText>
      <Panel>
        {!rows ? <p className="py-8 text-center text-sm text-muted-foreground">{t('Loading…', 'กำลังโหลด…')}</p> : <>
          <div className="space-y-3 md:hidden">
            {!rows.length && <p className="py-8 text-center text-sm text-muted-foreground">{t('Nothing here', 'ไม่มีรายการ')}</p>}
            {rows.map((x) => (
              <div key={x.id} className="space-y-2 rounded-2xl border border-border p-4">
                <button type="button" onClick={() => setOpen(x)} className="text-left text-sm font-extrabold hover:text-primary">{x.topic}</button>
                <p className="text-xs text-muted-foreground">{x.tutor.name} · {p(TUTOR_SUBJECT_LABEL[x.subject])} · {x.pricePerHour.toLocaleString()} <CoinWord />/{t('hr', 'ชม.')} · {when(x)}</p>
                {status(x)}
                {x.status === 'PENDING' && <div className="grid grid-cols-2 gap-2"><Button size="sm" disabled={busy} onClick={() => approve(x)}>{t('Approve', 'อนุมัติ')}</Button><Button size="sm" variant="outline" onClick={() => { setRejecting(x); setReason(''); }}>{t('Reject', 'ไม่อนุมัติ')}</Button></div>}
              </div>
            ))}
          </div>
          <div className="hidden md:block">
            <Table head={[t('Post', 'โพสต์'), t('Tutor', 'ผู้โพสต์'), t('Price / format', 'ราคา / รูปแบบ'), t('Submitted', 'วันเวลาที่ส่ง'), t('Status', 'สถานะ'), t('Action', 'จัดการ')]}
              empty={!rows.length && (tab === 'PENDING' ? t('No tutor posts waiting for review', 'ไม่มีโพสต์ติวเตอร์รอตรวจ') : t('Nothing here', 'ไม่มีรายการ'))}>
              {rows.map((x) => (
                <tr key={x.id}>
                  <td className={td}>
                    <span className="flex items-center gap-2.5">
                      <Cover url={x.coverUrl} size="size-10" />
                      <span className="min-w-0"><button type="button" onClick={() => setOpen(x)} className="text-left font-bold hover:text-primary">{x.topic}</button><span className="block text-[11px] text-muted-foreground">{p(TUTOR_SUBJECT_LABEL[x.subject])}</span></span>
                    </span>
                  </td>
                  <td className={td}>{x.tutor.name}<span className="block text-[11px] text-muted-foreground">{x.tutorEmail ?? '—'}</span></td>
                  <td className={td}>{x.pricePerHour.toLocaleString()} <CoinWord />/{t('hr', 'ชม.')}<span className="block text-[11px] text-muted-foreground">{p(TUTOR_MODE_LABEL[x.mode])}</span></td>
                  <td className={td}>{when(x)}</td>
                  <td className={td}>{status(x)}</td>
                  <td className={td}>{actions(x)}</td>
                </tr>
              ))}
            </Table>
          </div>
        </>}
      </Panel>

      {open && (
        <Modal label={open.topic} onClose={() => setOpen(null)}>
          <div className="max-h-[75vh] space-y-3 overflow-y-auto text-left">
            <div className="flex gap-3">
              <Cover url={open.coverUrl} size="size-20" />
              <div className="min-w-0">
                <p className="text-lg leading-tight font-extrabold">{open.topic}</p>
                <p className="text-xs text-muted-foreground">{p(TUTOR_SUBJECT_LABEL[open.subject])} · {open.pricePerHour.toLocaleString()} <CoinWord />/{t('hr', 'ชม.')} · {p(TUTOR_MODE_LABEL[open.mode])}{open.place ? ` · ${open.place}` : ''}</p>
                <div className="mt-1">{status(open)}</div>
              </div>
            </div>
            <dl className="space-y-1.5 text-xs">
              <Row k={t('Posted by', 'ผู้โพสต์')} v={`${open.tutor.name}${open.tutorEmail ? ` · ${open.tutorEmail}` : ''}${open.tutor.verified ? '' : t(' (CMU not verified)', ' (ยังไม่ยืนยัน มช.)')}`} />
              <Row k={t('Submitted', 'วันเวลาที่ส่ง')} v={when(open)} />
              <Row k={t('Experience', 'ประสบการณ์')} v={open.experience} />
              <Row k={t('Lesson lengths', 'ความยาวคาบ')} v={open.durations.map((d) => t(`${d} min`, `${d} นาที`)).join(' · ')} />
              <Row k={t('Available', 'เวลาว่าง')} v={open.availability.map((w) => `${p(WEEKDAY_LABEL[w.day])} ${w.start}–${w.end}`).join(', ')} />
              {open.tags.length > 0 && <Row k={t('Tags', 'แท็ก')} v={open.tags.join(', ')} />}
            </dl>
            <p className="rounded-xl bg-lavender-soft/60 p-3 text-sm whitespace-pre-line">{open.description}</p>
            {open.reviewNote && <p className="rounded-xl bg-muted p-2.5 text-xs">{t('Reason', 'เหตุผล')}: {open.reviewNote}</p>}
            {open.status === 'APPROVED' && <Link href={`/tutors/${open.id}`} className="text-xs font-bold text-primary underline">{t('Open public page', 'เปิดหน้าโพสต์')}</Link>}
            <ErrorText>{error}</ErrorText>
            {open.status === 'PENDING' && (
              <div className="flex gap-2 pt-1">
                <Button className="flex-1" disabled={busy} onClick={() => approve(open)}>{t('Approve', 'อนุมัติ')}</Button>
                <Button variant="outline" className="flex-1" onClick={() => { setRejecting(open); setReason(''); setOpen(null); }}>{t('Reject', 'ไม่อนุมัติ')}</Button>
              </div>
            )}
          </div>
        </Modal>
      )}
      {rejecting && (
        <Modal label={t('Reject tutor post', 'ไม่อนุมัติโพสต์ติวเตอร์')} onClose={() => setRejecting(null)}>
          <h3 className="text-lg font-extrabold">{t('Reason for rejecting', 'เหตุผลที่ไม่อนุมัติ')}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{t('Required. The tutor will see this and can edit and resubmit.', 'จำเป็นต้องระบุ ผู้โพสต์จะเห็นเหตุผลนี้ และแก้ไขแล้วส่งใหม่ได้')} · {rejecting.topic}</p>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} rows={3} aria-label={t('Reason', 'เหตุผล')} className="mt-3 w-full resize-none rounded-xl border border-input p-3 text-sm outline-none focus:border-primary" />
          <ErrorText>{error}</ErrorText>
          <div className="mt-3 flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setRejecting(null)}>{t('Cancel', 'ยกเลิก')}</Button>
            <Button className="flex-1" disabled={busy || reason.trim().length < 3} onClick={() => reject(rejecting)}>{t('Reject', 'ไม่อนุมัติ')}</Button>
          </div>
        </Modal>
      )}
    </>
  );
}

function Cover({ url, size }: { url: string | null; size: string }) {
  return (
    <span className={`${size} flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-lavender text-primary/60`}>
      {url ? <img src={url} alt="" className="size-full object-cover" /> : <ImageIcon className="size-5" />}
    </span>
  );
}
function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex gap-3"><dt className="w-28 shrink-0 text-muted-foreground">{k}</dt><dd className="min-w-0 font-bold">{v}</dd></div>;
}
