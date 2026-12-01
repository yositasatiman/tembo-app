'use client';
import { useCallback, useEffect, useState } from 'react';
import { REPORT_REASON_LABEL, type AdminReportItem } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { Button, Card, cx, ErrorText, fmtDate, SectionHeader } from '@/components/ui';
import { useT } from '@/lib/i18n';

/** รายงานผู้ใช้จากแชท — แอดมินอ่านแล้วกด "จัดการแล้ว" */
export function AdminReports() {
  const { t, p } = useT();
  const [rows, setRows] = useState<AdminReportItem[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api<AdminReportItem[]>('/admin/reports').then(setRows).catch((e) => setError((e as Error).message)), []);
  useEffect(() => { load(); }, [load]);
  async function resolve(id: string) {
    try { await post(`/admin/reports/${id}/resolve`); load(); } catch (e) { setError((e as Error).message); }
  }
  const open = rows?.filter((r) => !r.resolved) ?? [];
  return (
    <div className="space-y-4">
      <SectionHeader title={t('User reports', 'รายงานผู้ใช้')} subtitle={t('Reports sent from chat. Contact the people involved if needed, then mark it handled.', 'รายงานที่ส่งมาจากแชท ติดต่อผู้เกี่ยวข้องถ้าจำเป็น แล้วกด "จัดการแล้ว"')} />
      <ErrorText>{error}</ErrorText>
      {rows && !open.length && <Card className="py-10 text-center text-sm text-muted-foreground">{t('No open reports', 'ไม่มีรายงานที่รอจัดการ')}</Card>}
      {rows?.slice(0, 30).map((r) => (
        <Card key={r.id} className={cx('space-y-2 p-5', r.resolved && 'opacity-60')}>
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-extrabold">{p(REPORT_REASON_LABEL[r.reason])}</p>
            <span className="text-[11px] text-muted-foreground">{fmtDate(r.createdAt)}</span>
          </div>
          <p className="text-xs">{t('Reported', 'ถูกรายงาน')}: <b>{r.reported.name}</b> · {t('by', 'โดย')} {r.reporter.name}</p>
          {r.detail && <p className="rounded-xl bg-lavender-soft p-2.5 text-sm whitespace-pre-line">{r.detail}</p>}
          {r.review && (
            <div className="space-y-1 rounded-xl border border-border p-2.5 text-xs">
              <p className="font-bold">{t('Reported review', 'รีวิวที่ถูกรายงาน')} · {r.review.rating}★ {r.review.hidden && <span className="text-muted-foreground">({t('hidden', 'ซ่อนแล้ว')})</span>}</p>
              <p className="text-muted-foreground">“{r.review.comment || '—'}”</p>
              {!r.review.hidden && <Button size="sm" variant="danger" onClick={async () => { try { await post(`/admin/tutor/reviews/${r.review!.id}/hide`); load(); } catch (e) { setError((e as Error).message); } }}>{t('Hide review', 'ซ่อนรีวิว')}</Button>}
            </div>
          )}
          {r.resolved ? <p className="text-xs font-bold text-success">{t('Handled', 'จัดการแล้ว')}</p>
            : <Button size="sm" variant="outline" onClick={() => resolve(r.id)}>{t('Mark handled', 'จัดการแล้ว')}</Button>}
        </Card>
      ))}
    </div>
  );
}
