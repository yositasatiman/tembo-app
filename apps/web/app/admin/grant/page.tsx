'use client';
import { FormEvent, useState } from 'react';
import { post } from '@/lib/api';
import { Button, ErrorText, Notice } from '@/components/ui';
import { CoinWord, useT } from '@/lib/i18n';
import { field, FieldLabel, PageHead, Panel } from '../ui';

/** เพิ่มเหรียญทดสอบ: กรอก → ตรวจสอบ → การ์ดยืนยันรายการ → เพิ่ม (บันทึกในประวัติเหรียญว่าแอดมินคนไหนเพิ่ม) */
export default function GrantPage() {
  const { t } = useT();
  const [form, setForm] = useState({ email: '', amount: '5000', memo: t('Test Coin', 'เหรียญสำหรับทดสอบระบบ') });
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => { setConfirming(false); setForm((f) => ({ ...f, [k]: e.target.value })); };

  function check(e: FormEvent) { e.preventDefault(); setError(''); setDone(''); setConfirming(true); }
  async function grant() {
    setBusy(true); setError('');
    try {
      const r = await post<{ displayName: string | null; email: string; balance: number }>('/admin/coins/grant', { ...form, amount: Number(form.amount) });
      setDone(t(`Added. ${r.displayName ?? r.email} now has ${r.balance.toLocaleString()} Coin`, `เพิ่มแล้ว — ${r.displayName ?? r.email} มี ${r.balance.toLocaleString()} เหรียญ`));
      setConfirming(false);
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  return (
    <>
      <PageHead title={t('Add test Coin', 'เพิ่มเหรียญทดสอบ')} subtitle={t('Creates new Coin in an account and records which admin added it in the Coin history', 'สร้างเหรียญใหม่เข้าบัญชี และบันทึกในประวัติเหรียญว่าแอดมินคนไหนเพิ่ม')} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title={t('Details', 'รายละเอียด')}>
          <form onSubmit={check} className="space-y-3">
            <FieldLabel label={t('Account email (login or @cmu.ac.th)', 'อีเมลของบัญชี (อีเมลล็อกอินหรือ @cmu.ac.th)')}><input type="email" required value={form.email} onChange={set('email')} className={field} /></FieldLabel>
            <FieldLabel label={t('Amount of Coin', 'จำนวนเหรียญ')}><input type="number" min={1} max={100000} required value={form.amount} onChange={set('amount')} className={field} /></FieldLabel>
            <FieldLabel label={t('Reason', 'เหตุผล')}><input required maxLength={120} value={form.memo} onChange={set('memo')} className={field} /></FieldLabel>
            {done && <Notice tone="success">{done}</Notice>}
            <Button className="w-full">{t('Check and add Coin', 'ตรวจสอบและเพิ่มเหรียญ')}</Button>
          </form>
        </Panel>
        {confirming && (
          <Panel title={t('Confirm', 'ยืนยันรายการ')}>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t('Account', 'บัญชี')}</dt><dd className="truncate font-bold">{form.email}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t('Amount', 'จำนวน')}</dt><dd className="font-extrabold text-primary">+{Number(form.amount).toLocaleString()} <CoinWord /></dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t('Reason', 'เหตุผล')}</dt><dd className="truncate">{form.memo}</dd></div>
            </dl>
            <p className="mt-3 rounded-xl bg-[#FFF1D6] p-2.5 text-xs text-[#8a5a10]">{t('This creates new Coin and can’t be undone from here.', 'รายการนี้สร้างเหรียญใหม่ และยกเลิกจากหน้านี้ไม่ได้')}</p>
            <ErrorText>{error}</ErrorText>
            <div className="mt-3 flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setConfirming(false)}>{t('Cancel', 'ยกเลิก')}</Button>
              <Button className="flex-1" disabled={busy} onClick={grant}>{busy ? t('Adding…', 'กำลังเพิ่ม…') : t('Confirm', 'ยืนยัน')}</Button>
            </div>
          </Panel>
        )}
      </div>
    </>
  );
}
