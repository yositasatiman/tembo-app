'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { AdminDisputeItem } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { Button, Card, ErrorText, fmtDate, SectionHeader } from '@/components/ui';
import { useT } from '@/lib/i18n';

/** การจองติวเตอร์ที่ 2 ฝ่ายแจ้งผลไม่ตรงกัน — แอดมินเลือกผลสุดท้าย */
export function AdminDisputes() {
  const { t } = useT();
  const [rows, setRows] = useState<AdminDisputeItem[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api<AdminDisputeItem[]>('/admin/tutor/disputes').then(setRows).catch((e) => setError((e as Error).message)), []);
  useEffect(() => { load(); }, [load]);
  const label = (r: string | null) => ({ HAPPENED: t('the lesson happened', 'ได้เรียนแล้ว'), TUTOR_NO_SHOW: t('the tutor didn’t show', 'ติวเตอร์ไม่มา'), LEARNER_NO_SHOW: t('the student didn’t show', 'ผู้เรียนไม่มา') }[r ?? ''] ?? t('no answer', 'ยังไม่ตอบ'));
  async function resolve(id: string, outcome: 'COMPLETED' | 'REFUNDED' | 'NO_SHOW') {
    try { await post(`/admin/tutor/bookings/${id}/resolve`, { outcome }); load(); } catch (e) { setError((e as Error).message); }
  }
  return (
    <div className="space-y-4">
      <SectionHeader title={t('Tutor booking disputes', 'ข้อพิพาทการจองติวเตอร์')} subtitle={t('Both sides reported different outcomes. Ask them in chat if needed, then decide. “Completed” and “Refunded” return the deposit; “No-show” forfeits it.', 'ทั้ง 2 ฝ่ายแจ้งผลไม่ตรงกัน สอบถามได้ทางแชทก่อนตัดสิน “เรียนแล้ว” และ “คืนเงิน” จะคืนมัดจำ ส่วน “ผู้เรียนไม่มา” จะริบมัดจำ')} />
      <ErrorText>{error}</ErrorText>
      {rows?.length === 0 && <Card className="py-10 text-center text-sm text-muted-foreground">{t('No disputes', 'ไม่มีข้อพิพาท')}</Card>}
      {rows?.map((r) => (
        <Card key={r.id} className="space-y-2 p-5">
          <Link href={`/tutors/${r.post.id}`} className="font-extrabold hover:text-primary">{r.post.topic}</Link>
          <p className="text-xs text-muted-foreground">{r.code} · {fmtDate(r.startsAt)} · {t('deposit', 'มัดจำ')} {r.deposit}</p>
          <p className="text-sm">{t('Student', 'ผู้เรียน')} <b>{r.learner.name}</b>: {label(r.learnerReport)}</p>
          <p className="text-sm">{t('Tutor', 'ติวเตอร์')} <b>{r.tutor.name}</b>: {label(r.tutorReport)}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" onClick={() => resolve(r.id, 'COMPLETED')}>{t('Lesson happened', 'เรียนแล้ว')}</Button>
            <Button size="sm" variant="outline" onClick={() => resolve(r.id, 'REFUNDED')}>{t('Tutor no-show (refund)', 'ติวเตอร์ไม่มา (คืนเงิน)')}</Button>
            <Button size="sm" variant="danger" onClick={() => resolve(r.id, 'NO_SHOW')}>{t('Student no-show', 'ผู้เรียนไม่มา')}</Button>
          </div>
        </Card>
      ))}
    </div>
  );
}
