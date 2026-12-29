'use client';
import { AuthProgress } from '@/components/auth-progress';
import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { KeyRound } from 'lucide-react';
import type { MeResponse } from '@tembo/shared';
import { getMe, post } from '@/lib/api';
import { setupPath } from '@/lib/setup';
import { Button, Card, ErrorText, Logo, Spinner } from '@/components/ui';
import { LanguageSwitch } from '@/components/shell';
import { NewPasswordFields, passwordChecks } from '@/components/password-fields';
import { useT } from '@/lib/i18n';

/** บังคับตั้งรหัสผ่าน (สมาชิกใหม่ / สมาชิกเดิมที่ยังไม่มีรหัส / หลังกดลืมรหัสผ่าน) */
export default function SetPasswordPage() {
  const router = useRouter();
  const { t } = useT();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    getMe().then((m) => { const next = setupPath(m); if (next !== '/set-password') router.replace(next ?? '/explore'); else setMe(m); }).catch(() => router.replace('/login'));
  }, [router]);

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const m = await post<MeResponse>('/auth/password', { password: pw });
      router.replace(setupPath(m) ?? '/explore');
    } catch (err) { setError((err as Error).message); setBusy(false); }
  }

  if (!me) return <Spinner />;
  const ready = passwordChecks(pw, confirm).every((c) => c.ok);
  return (
    <div className="mx-auto max-w-md space-y-6 px-4 py-10">
      <div className="flex items-center justify-between gap-3"><Logo size="lg" /><div className="w-56"><LanguageSwitch compact /></div></div>
      <Card className="p-6">
        <form onSubmit={submit} className="space-y-4">
          <AuthProgress step={5} mode="signup" />
          <div className="flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-lavender text-primary"><KeyRound className="size-5" /></span>
            <div>
              <h1 className="text-xl font-extrabold">{t('Create your password', 'ตั้งรหัสผ่านของคุณ')}</h1>
              <p className="text-sm text-muted-foreground">{t(`For ${me.email}. From now on you’ll log in with your password and a one-time code sent to your email.`, `สำหรับ ${me.email} — ต่อไปเข้าสู่ระบบด้วยรหัสผ่าน และยืนยันด้วยรหัส OTP ทางอีเมลทุกครั้ง`)}</p>
            </div>
          </div>
          <NewPasswordFields pw={pw} setPw={setPw} confirm={confirm} setConfirm={setConfirm} />
          <ErrorText>{error}</ErrorText>
          <Button className="w-full" disabled={busy || !ready}>{busy ? t('Saving…', 'กำลังบันทึก…') : t('Save password', 'บันทึกรหัสผ่าน')}</Button>
        </form>
      </Card>
    </div>
  );
}
