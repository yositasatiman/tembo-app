'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { MessageCircle } from 'lucide-react';
import type { AdminDisputeItem } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { Button, cx, ErrorText, fmtDate } from '@/components/ui';
import { CoinWord, useT } from '@/lib/i18n';
import { PageHead, Panel, Pills, StatusPill, useAdminCounts } from '../ui';

type Decision = 'COMPLETED' | 'REFUNDED' | 'NO_SHOW' | 'OTHER';
type Tab = 'pending' | 'decided';

/** ข้อพิพาทติวเตอร์: ทั้ง 2 ฝ่ายแจ้งผลไม่ตรงกัน — ดูรายงาน สอบถามในแชท แล้วตัดสิน */
export default function DisputesPage() {
  const { t } = useT();
  const { stats, refresh } = useAdminCounts();
  const [tab, setTab] = useState<Tab>('pending');
  const [rows, setRows] = useState<AdminDisputeItem[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [deposit, setDeposit] = useState<'REFUND' | 'FORFEIT'>('REFUND');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setRows(null);
    api<AdminDisputeItem[]>(`/admin/tutor/disputes${tab === 'decided' ? '?status=decided' : ''}`)
      .then((r) => { setRows(r); setSel((s) => (r.some((x) => x.id === s) ? s : r[0]?.id ?? null)); })
      .catch((e) => { setError((e as Error).message); setRows([]); });
  }, [tab]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setDecision(null); setNote(''); setDeposit('REFUND'); }, [sel]);

  const label = (r: string | null) => ({ HAPPENED: t('The lesson happened', 'ได้เรียนแล้ว'), TUTOR_NO_SHOW: t('The tutor didn’t show', 'ติวเตอร์ไม่มา'), LEARNER_NO_SHOW: t('The student didn’t show', 'ผู้เรียนไม่มา') }[r ?? ''] ?? t('No answer yet', 'ยังไม่ตอบ'));
  const outcomeLabel: Record<string, string> = { COMPLETED: t('Lesson happened', 'เรียนแล้ว'), REFUNDED: t('Refunded', 'คืนเงิน'), NO_SHOW: t('Student no-show', 'ผู้เรียนไม่มา') };
  const cur = rows?.find((r) => r.id === sel) ?? null;
  const outcome = decision === 'OTHER' ? (deposit === 'REFUND' ? 'REFUNDED' : 'NO_SHOW') : decision;

  async function confirm() {
    if (!cur || !outcome) return;
    setBusy(true); setError('');
    try { await post(`/admin/tutor/bookings/${cur.id}/resolve`, { outcome, note: note.trim() }); load(); refresh(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const decisions: [Decision, string, string][] = [
    ['COMPLETED', t('Lesson happened', 'เรียนแล้ว'), t('Pay the tutor, return deposit', 'จ่ายติวเตอร์ คืนมัดจำ')],
    ['REFUNDED', t('Refund', 'คืนเงิน'), t('Tutor didn’t show', 'ติวเตอร์ไม่มา')],
    ['NO_SHOW', t('Student no-show', 'ผู้เรียนไม่มา'), t('Deposit forfeited', 'ริบมัดจำ')],
    ['OTHER', t('Other', 'อื่น ๆ'), t('Write the details', 'ระบุรายละเอียด')],
  ];

  return (
    <>
      <PageHead title={t('Tutor disputes', 'ข้อพิพาทติวเตอร์')} subtitle={t('Both sides reported different outcomes. Ask them in chat if needed, then decide.', 'ทั้ง 2 ฝ่ายแจ้งผลไม่ตรงกัน สอบถามทางแชทได้ก่อนตัดสิน')} />
      <Pills label={t('Status', 'สถานะ')} value={tab} onChange={setTab} items={[['pending', t('Waiting for a decision', 'รอตัดสิน'), stats?.disputes.pending], ['decided', t('Decided', 'ตัดสินแล้ว'), stats?.disputes.decided]]} />
      <ErrorText>{error}</ErrorText>
      <div className="grid items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <Panel>
          {!rows ? <p className="py-6 text-center text-sm text-muted-foreground">{t('Loading…', 'กำลังโหลด…')}</p>
            : !rows.length ? <p className="py-6 text-center text-sm text-muted-foreground">{tab === 'pending' ? t('No disputes', 'ไม่มีข้อพิพาท') : t('Nothing decided yet', 'ยังไม่มีรายการที่ตัดสิน')}</p>
              : <ul className="-m-1 space-y-1">
                {rows.map((r) => (
                  <li key={r.id}>
                    <button type="button" onClick={() => setSel(r.id)} aria-current={sel === r.id}
                      className={cx('w-full rounded-xl px-3 py-2.5 text-left', sel === r.id ? 'bg-lavender-soft ring-1 ring-primary/30' : 'hover:bg-lavender-soft/60')}>
                      <span className="block truncate text-sm font-bold">{r.post.topic}</span>
                      <span className="block text-[11px] text-muted-foreground">{r.code} · {r.learner.name} ↔ {r.tutor.name}</span>
                      <span className="block text-[11px] text-muted-foreground">{fmtDate(r.startsAt)}</span>
                    </button>
                  </li>
                ))}
              </ul>}
        </Panel>
        {cur && (
          <Panel title={t('Details and decision', 'รายละเอียดและคำตัดสิน')}>
            <div className="space-y-4">
              <div>
                <Link href={`/tutors/${cur.post.id}`} className="font-extrabold hover:text-primary">{cur.post.topic}</Link>
                <p className="text-xs text-muted-foreground">{cur.code} · {fmtDate(cur.startsAt)} · {cur.minutes} {t('min', 'นาที')} · {t('paid', 'ค่าเรียน')} {cur.deposit} <CoinWord /></p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {([['LEARNER', t('Student', 'ผู้เรียน'), cur.learner, cur.learnerReport], ['TUTOR', t('Tutor', 'ติวเตอร์'), cur.tutor, cur.tutorReport]] as const).map(([k, role, who, rep]) => (
                  <div key={k} className="rounded-2xl bg-[#F6F3FE] p-3">
                    <p className="text-[11px] font-bold text-muted-foreground">{t(`${role} says`, `${role}แจ้งว่า`)}</p>
                    <p className="text-sm font-extrabold text-indigo">{label(rep)}</p>
                    <p className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="truncate">{who.name}</span>
                      <Link href={`/chat/u/${who.id}`} className="inline-flex shrink-0 items-center gap-1 font-bold text-primary hover:underline"><MessageCircle className="size-3.5" />{t('Open chat', 'เปิดแชทสอบถาม')}</Link>
                    </p>
                  </div>
                ))}
              </div>
              {tab === 'decided' ? (
                <div className="space-y-1 rounded-2xl border border-border p-3 text-sm">
                  <p><b>{t('Decision', 'คำตัดสิน')}:</b> {outcomeLabel[cur.status] ?? cur.status} <StatusPill tone="success">{t('Decided', 'ตัดสินแล้ว')}</StatusPill></p>
                  {cur.adminNote && <p className="text-muted-foreground">{cur.adminNote}</p>}
                  {cur.adminDecidedAt && <p className="text-[11px] text-muted-foreground">{fmtDate(cur.adminDecidedAt)}</p>}
                </div>
              ) : (
                <>
                  <div>
                    <p className="mb-2 text-sm font-bold text-indigo">{t('Decision', 'คำตัดสิน')}</p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {decisions.map(([k, title, hint]) => (
                        <button key={k} type="button" aria-pressed={decision === k} onClick={() => setDecision(k)}
                          className={cx('rounded-2xl border px-3 py-2.5 text-left', decision === k ? 'border-primary bg-lavender-soft' : 'border-border hover:bg-lavender-soft/60')}>
                          <span className="block text-sm font-extrabold">{title}</span>
                          <span className="block text-[11px] text-muted-foreground">{hint}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="block text-sm font-bold text-indigo">{t('Details', 'รายละเอียด')}{decision === 'OTHER' && ' *'}
                    <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={3} placeholder={t('Both sides will see this note', 'ทั้ง 2 ฝ่ายจะเห็นข้อความนี้')}
                      className="mt-1.5 w-full resize-none rounded-xl border border-input p-3 text-sm font-normal outline-none focus:border-primary" />
                  </label>
                  {decision === 'OTHER' && (
                    <div>
                      <p className="mb-2 text-sm font-bold text-indigo">{t('Deposit', 'การจัดการมัดจำ')}</p>
                      <div className="flex gap-2">
                        {([['REFUND', t('Return deposit', 'คืนมัดจำ')], ['FORFEIT', t('Forfeit deposit', 'ริบมัดจำ')]] as const).map(([k, l]) => (
                          <button key={k} type="button" aria-pressed={deposit === k} onClick={() => setDeposit(k)}
                            className={cx('rounded-full px-4 py-1.5 text-xs font-bold', deposit === k ? 'bg-primary text-white' : 'bg-lavender-soft text-indigo')}>{l}</button>
                        ))}
                      </div>
                    </div>
                  )}
                  <Button disabled={busy || !outcome || (decision === 'OTHER' && !note.trim())} onClick={confirm}>{t('Confirm decision', 'ยืนยันคำตัดสิน')}</Button>
                </>
              )}
            </div>
          </Panel>
        )}
      </div>
    </>
  );
}
