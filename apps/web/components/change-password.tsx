'use client';
import { FormEvent, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { post } from '@/lib/api';
import { Button, Card, ErrorText } from '@/components/ui';
import { NewPasswordFields, PasswordInput, passwordChecks } from '@/components/password-fields';
import { useT } from '@/lib/i18n';

/** เปลี่ยนรหัสผ่าน (หน้าตั้งค่าโปรไฟล์) — ต้องใส่รหัสเดิม */
export function ChangePassword() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try { await post('/auth/password', { password: pw, currentPassword: cur }); setDone(true); setOpen(false); setCur(''); setPw(''); setConfirm(''); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  return (
    <Card className="mx-auto max-w-xl space-y-3 p-6">
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-2xl bg-lavender text-primary"><KeyRound className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="font-extrabold">{t('Password', 'รหัสผ่าน')}</h2>
          <p className="text-xs text-muted-foreground">{done ? t('Password changed.', 'เปลี่ยนรหัสผ่านแล้ว') : t('Log in with your password + an email code every time.', 'เข้าสู่ระบบด้วยรหัสผ่าน + รหัส OTP ทางอีเมลทุกครั้ง')}</p>
        </div>
        {!open && <Button size="sm" variant="outline" onClick={() => { setOpen(true); setDone(false); }}>{t('Change', 'เปลี่ยนรหัสผ่าน')}</Button>}
      </div>
      {open && (
        <form onSubmit={submit} className="space-y-3 border-t border-border pt-3">
          <PasswordInput label={t('Current password', 'รหัสผ่านปัจจุบัน')} value={cur} onChange={setCur} autoComplete="current-password" autoFocus />
          <NewPasswordFields pw={pw} setPw={setPw} confirm={confirm} setConfirm={setConfirm} />
          <ErrorText>{error}</ErrorText>
          <div className="flex gap-2">
            <Button size="sm" disabled={busy || !cur || !passwordChecks(pw, confirm).every((c) => c.ok)}>{busy ? t('Saving…', 'กำลังบันทึก…') : t('Save', 'บันทึก')}</Button>
            <Button size="sm" type="button" variant="outline" onClick={() => { setOpen(false); setError(''); }}>{t('Cancel', 'ยกเลิก')}</Button>
          </div>
        </form>
      )}
    </Card>
  );
}
