'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { REPORT_REASON_LABEL, type AdminReportItem, type ReportStatus } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { Button, ErrorText, fmtDate, Modal } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { field, LinkBtn, PageHead, Panel, Pills, Stat, StatGrid, StatusPill, Table, td, useAdminCounts } from '../ui';

const PAGE = 10;

/** รายงานผู้ใช้: ใหม่ → กำลังตรวจ → ตรวจแล้ว (พร้อมบันทึกผลการตรวจ) */
export default function ReportsPage() {
  const { t, p } = useT();
  const { stats, refresh } = useAdminCounts();
  const [rows, setRows] = useState<AdminReportItem[] | null>(null);
  const [tab, setTab] = useState<ReportStatus>('NEW');
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<AdminReportItem | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(() => api<AdminReportItem[]>('/admin/reports').then((r) => { setRows(r); setOpen((o) => (o ? r.find((x) => x.id === o.id) ?? null : null)); }).catch((e) => setError((e as Error).message)), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(0); }, [tab, q, from, to]);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rows ?? []).filter((r) => r.status === tab
      && (!s || [r.reporter.name, r.reported.name, r.detail ?? '', r.review?.comment ?? ''].some((x) => x.toLowerCase().includes(s)))
      && (!from || r.createdAt.slice(0, 10) >= from) && (!to || r.createdAt.slice(0, 10) <= to));
  }, [rows, tab, q, from, to]);
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const shown = list.slice(page * PAGE, page * PAGE + PAGE);

  async function act(path: string, body?: unknown) {
    setBusy(true); setError('');
    try { await post(path, body); await load(); refresh(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const pill = (s: ReportStatus) => s === 'NEW' ? <StatusPill tone="warning">{t('To review', 'รอตรวจ')}</StatusPill>
    : s === 'REVIEWING' ? <StatusPill tone="info">{t('Reviewing', 'กำลังตรวจ')}</StatusPill> : <StatusPill tone="success">{t('Reviewed', 'ตรวจแล้ว')}</StatusPill>;
  const kind = (r: AdminReportItem) => r.review ? t('Tutor review', 'รีวิวติวเตอร์') : p(REPORT_REASON_LABEL[r.reason]);

  return (
    <>
      <PageHead title={t('User reports', 'รายงานผู้ใช้')} subtitle={t('Reports about accounts and content. Contact the people involved if needed, then record the outcome.', 'รายงานเกี่ยวกับบัญชีและเนื้อหา ติดต่อผู้เกี่ยวข้องถ้าจำเป็น แล้วบันทึกผลการตรวจ')} />
      <StatGrid cols={3}>
        <Stat label={t('New', 'ใหม่')} value={stats?.reports.new} />
        <Stat label={t('Reviewing', 'กำลังตรวจ')} value={stats?.reports.reviewing} />
        <Stat label={t('Reviewed', 'ตรวจแล้ว')} value={stats?.reports.resolved} />
      </StatGrid>
      <div className="flex flex-wrap items-center gap-3">
        <Pills label={t('Status', 'สถานะ')} value={tab} onChange={setTab} items={[['NEW', t('New', 'ใหม่')], ['REVIEWING', t('Reviewing', 'กำลังตรวจ')], ['RESOLVED', t('Reviewed', 'ตรวจแล้ว')]]} />
        <div className="grid w-full grid-cols-2 gap-2 sm:ml-auto sm:flex sm:w-auto sm:items-center">
          <label className="relative col-span-2">
            <span className="sr-only">{t('Search', 'ค้นหา')}</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search name or text', 'ค้นหาชื่อหรือข้อความ')} className={`${field.replace('w-full', '')} w-full pl-9 sm:w-56`} />
          </label>
          <input type="date" aria-label={t('From', 'ตั้งแต่')} value={from} onChange={(e) => setFrom(e.target.value)} className={`${field.replace('w-full', '')} w-full sm:w-36`} />
          <input type="date" aria-label={t('To', 'ถึง')} value={to} onChange={(e) => setTo(e.target.value)} className={`${field.replace('w-full', '')} w-full sm:w-36`} />
        </div>
      </div>
      <ErrorText>{error}</ErrorText>
      <Panel>
        <div className="space-y-2 md:hidden">
          {rows && !shown.length && <p className="py-8 text-center text-sm text-muted-foreground">{t('No reports', 'ไม่มีรายงาน')}</p>}
          {shown.map((r) => (
            <button key={r.id} type="button" onClick={() => { setOpen(r); setNote(r.resolutionNote ?? ''); }} className="w-full space-y-1 rounded-2xl border border-border p-3 text-left">
              <span className="flex items-center justify-between gap-2"><b className="text-sm">{kind(r)}</b>{pill(r.status)}</span>
              <span className="block text-xs text-muted-foreground">{r.reporter.name} → {r.reported.name} · {fmtDate(r.createdAt)}</span>
            </button>
          ))}
        </div>
        <div className="hidden md:block">
          <Table head={[t('Type', 'ประเภท'), t('Reported by', 'ผู้รายงาน'), t('Account / content', 'บัญชี/เนื้อหา'), t('Sent', 'วันที่ส่ง'), t('Status', 'สถานะ'), t('Action', 'จัดการ')]} empty={rows && !shown.length && t('No reports', 'ไม่มีรายงาน')}>
            {shown.map((r) => (
              <tr key={r.id}>
                <td className={td}><b>{kind(r)}</b></td>
                <td className={td}>{r.reporter.name}</td>
                <td className={td}>{r.reported.name}{(r.review?.comment || r.detail) && <span className="block max-w-56 truncate text-[11px] text-muted-foreground">{r.review?.comment || r.detail}</span>}</td>
                <td className={td}>{fmtDate(r.createdAt)}</td>
                <td className={td}>{pill(r.status)}</td>
                <td className={td}><LinkBtn onClick={() => { setOpen(r); setNote(r.resolutionNote ?? ''); }}>{t('Review', 'ตรวจสอบ')}</LinkBtn></td>
              </tr>
            ))}
          </Table>
        </div>
        {list.length > PAGE && (
          <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
            <span>{t(`Showing ${page * PAGE + 1}–${Math.min(list.length, (page + 1) * PAGE)} of ${list.length}`, `แสดง ${page * PAGE + 1}–${Math.min(list.length, (page + 1) * PAGE)} จาก ${list.length}`)}</span>
            <span className="flex items-center gap-1">
              <button type="button" aria-label={t('Previous page', 'หน้าก่อน')} disabled={page === 0} onClick={() => setPage(page - 1)} className="rounded-full p-1.5 hover:bg-lavender-soft disabled:opacity-40"><ChevronLeft className="size-4" /></button>
              <b className="text-indigo">{page + 1} / {pages}</b>
              <button type="button" aria-label={t('Next page', 'หน้าถัดไป')} disabled={page >= pages - 1} onClick={() => setPage(page + 1)} className="rounded-full p-1.5 hover:bg-lavender-soft disabled:opacity-40"><ChevronRight className="size-4" /></button>
            </span>
          </div>
        )}
      </Panel>

      {open && (
        <Modal label={t('Report', 'รายงาน')} onClose={() => setOpen(null)}>
          <div className="max-h-[75vh] space-y-3 overflow-y-auto text-left">
            <div className="flex items-start justify-between gap-2"><h3 className="text-lg font-extrabold">{kind(open)}</h3>{pill(open.status)}</div>
            <p className="text-xs text-muted-foreground">{fmtDate(open.createdAt)}</p>
            <p className="text-sm">{t('Reported', 'ถูกรายงาน')}: <Link href={`/society/u/${open.reported.id}`} className="font-bold hover:text-primary">{open.reported.name}</Link> · {t('by', 'โดย')} <Link href={`/society/u/${open.reporter.id}`} className="font-bold hover:text-primary">{open.reporter.name}</Link></p>
            {open.detail && <p className="rounded-xl bg-lavender-soft p-2.5 text-sm whitespace-pre-line">{open.detail}</p>}
            {open.review && (
              <div className="space-y-1.5 rounded-xl border border-border p-2.5 text-xs">
                <p className="font-bold">{t('Reported review', 'รีวิวที่ถูกรายงาน')} · {open.review.rating}★ {open.review.hidden && <span className="text-muted-foreground">({t('hidden', 'ซ่อนแล้ว')})</span>}</p>
                <p className="text-muted-foreground">“{open.review.comment || '—'}”</p>
                {!open.review.hidden && <Button size="sm" variant="danger" disabled={busy} onClick={() => act(`/admin/tutor/reviews/${open.review!.id}/hide`)}>{t('Hide review', 'ซ่อนรีวิว')}</Button>}
              </div>
            )}
            <div className="flex flex-wrap gap-3 text-xs font-bold">
              <Link href={`/chat/u/${open.reporter.id}`} className="text-primary hover:underline">{t('Message reporter', 'แชทหาผู้รายงาน')}</Link>
              <Link href={`/chat/u/${open.reported.id}`} className="text-primary hover:underline">{t('Message reported user', 'แชทหาผู้ถูกรายงาน')}</Link>
            </div>
            {open.status === 'RESOLVED' ? (
              <div className="rounded-xl border border-border p-2.5 text-sm">
                <p className="font-bold">{t('Outcome', 'ผลการตรวจ')}</p>
                <p className="text-muted-foreground">{open.resolutionNote || '—'}</p>
                {open.resolvedAt && <p className="text-[11px] text-muted-foreground">{fmtDate(open.resolvedAt)}</p>}
              </div>
            ) : (
              <>
                <label className="block text-sm font-bold text-indigo">{t('Outcome note', 'บันทึกผลการตรวจ')}
                  <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} placeholder={t('e.g. Warned the user / no violation found', 'เช่น ตักเตือนผู้ใช้แล้ว / ไม่พบการละเมิด')}
                    className="mt-1.5 w-full resize-none rounded-xl border border-input p-3 text-sm font-normal outline-none focus:border-primary" />
                </label>
                <div className="flex gap-2">
                  {open.status === 'NEW' && <Button variant="outline" className="flex-1" disabled={busy} onClick={() => act(`/admin/reports/${open.id}/reviewing`)}>{t('Start reviewing', 'เริ่มตรวจ')}</Button>}
                  <Button className="flex-1" disabled={busy} onClick={() => act(`/admin/reports/${open.id}/resolve`, { note: note.trim() })}>{t('Mark reviewed', 'ตรวจแล้ว')}</Button>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
