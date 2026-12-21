'use client';
import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { MeResponse, RequestOtpResponse } from '@tembo/shared';
import { PasswordInput } from '@/components/password-fields';
import { post } from '@/lib/api';
import { setupPath } from '@/lib/setup';
import { ClipboardList, Coins, ShieldCheck } from 'lucide-react';
import { Button, Card, ErrorText, Input, Logo } from '@/components/ui';
import { LanguageSwitch } from '@/components/shell';
import { useT } from '@/lib/i18n';

export default function LoginPage() {
  const router = useRouter();
  const { t } = useT();
  const [step, setStep] = useState<'email' | 'password' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ticket, setTicket] = useState<string | undefined>();
  const [reset, setReset] = useState(false);
  const [code, setCode] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  /** อีเมล → (มีรหัสผ่าน) รหัสผ่าน → OTP · (บัญชีใหม่/ลืมรหัส) → OTP แล้วตั้งรหัสผ่าน */
  async function requestCode(e?: FormEvent, opts: { reset?: boolean } = {}) {
    e?.preventDefault();
    setError(''); setLoading(true);
    const isReset = opts.reset ?? reset;
    try {
      const r = await post<RequestOtpResponse>('/auth/otp/request', { email, ...(isReset ? { reset: true } : step === 'password' || password ? { password } : {}) });
      setReset(isReset);
      setTicket(r.ticket);
      if (r.needsPassword && !r.otpSent) { setStep('password'); return; }
      setCode(''); setStep('code');
    } catch (err) { setError((err as Error).message); } finally { setLoading(false); }
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      const res = await post<{ isNew: boolean; me: MeResponse }>('/auth/otp/verify', {
        email, code, referralCode: referralCode.trim() || undefined, ticket, reset: reset || undefined,
      });
      router.replace(setupPath(res.me) ?? '/explore');
    } catch (err) { setError((err as Error).message); } finally { setLoading(false); }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-primary p-12 text-primary-foreground lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="absolute -top-24 -right-20 size-96 rounded-full bg-primary-foreground/10" />
        <div aria-hidden className="absolute -bottom-32 left-10 size-72 rounded-full bg-primary-foreground/5" />
        <span className="relative w-fit rounded-2xl bg-white px-4 py-2"><Logo size="md" /></span>
        <div className="relative space-y-6">
          <h1 className="text-4xl leading-tight font-extrabold">{t('Research surveys and campus events', 'แบบสอบถามงานวิจัยและกิจกรรม')}<br />{t('for CMU, all in one place', 'ของชาว มช. ในที่เดียว')}</h1>
          <ul className="space-y-3 text-sm opacity-90 [&_svg]:size-5">
            <li className="flex items-center gap-3"><ClipboardList />{t('Answer research surveys and earn Coin instantly', 'ตอบแบบสอบถามงานวิจัย รับเหรียญทันที')}</li>
            <li className="flex items-center gap-3"><Coins />{t('Use Coin to post your own survey and find participants faster', 'ใช้เหรียญโพสต์แบบสอบถามของตัวเอง หาคนตอบได้เร็วขึ้น')}</li>
            <li className="flex items-center gap-3"><ShieldCheck />{t('Rewards are locked in escrow before a survey opens, so every payout is guaranteed', 'รางวัลถูกพักไว้ก่อนเปิดรับ จ่ายจริงทุกครั้ง')}</li>
          </ul>
        </div>
        <p className="relative text-xs opacity-70">{t('Coin can only be used inside TEMBO and can’t be cashed out.', 'เหรียญใช้ภายในแพลตฟอร์มเท่านั้น แลกคืนเป็นเงินไม่ได้')}</p>
      </div>
      <div className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-6">
          <div className="ml-auto w-56"><LanguageSwitch compact /></div>
          <div className="flex flex-col items-center gap-2 text-center">
            <Logo size="lg" />
            <p className="text-sm text-muted-foreground lg:hidden">{t('Research surveys and campus events for CMU, all in one place', 'แบบสอบถามงานวิจัยและกิจกรรมของชาว มช. ในที่เดียว')}</p>
          </div>
      <Card className="p-6">
        {step === 'email' ? (
          <form onSubmit={requestCode} className="space-y-4">
            <h2 className="text-lg font-extrabold">{t('Log in / Sign up', 'เข้าสู่ระบบ / สมัครสมาชิก')}</h2>
            <Input label={t('Email', 'อีเมล')} type="email" required autoComplete="email" value={email}
              onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            <Input label={t('Referral code (optional)', 'โค้ดชวนเพื่อน (ถ้ามี)')} value={referralCode} maxLength={6}
              onChange={(e) => setReferralCode(e.target.value.toUpperCase())} placeholder={t('e.g. AB12CD', 'เช่น AB12CD')} />
            <ErrorText>{error}</ErrorText>
            <Button className="w-full" disabled={loading || !email}>{loading ? t('Checking…', 'กำลังตรวจสอบ…') : t('Continue', 'ถัดไป')}</Button>
            <p className="text-center text-xs text-muted-foreground">{t('Anyone can join · CMU students get 100 Coin after verifying', 'ทุกคนสมัครได้ · นักศึกษา มช. ยืนยันตัวตนรับ 100 เหรียญ')}</p>
          </form>
        ) : step === 'password' ? (
          <form onSubmit={requestCode} className="space-y-4">
            <h2 className="text-lg font-extrabold">{t('Enter your password', 'ใส่รหัสผ่าน')}</h2>
            <p className="text-sm text-muted-foreground"><b>{email}</b> · {t('next we’ll email you a one-time code', 'จากนั้นเราจะส่งรหัส OTP ไปที่อีเมล')}</p>
            <PasswordInput label={t('Password', 'รหัสผ่าน')} value={password} onChange={setPassword} autoComplete="current-password" autoFocus />
            <ErrorText>{error}</ErrorText>
            <Button className="w-full" disabled={loading || !password}>{loading ? t('Checking…', 'กำลังตรวจสอบ…') : t('Continue', 'ถัดไป')}</Button>
            <div className="flex justify-between text-sm">
              <button type="button" className="text-muted-foreground underline" onClick={() => { setStep('email'); setPassword(''); setError(''); }}>{t('Change email', 'เปลี่ยนอีเมล')}</button>
              <button type="button" className="text-primary underline" disabled={loading} onClick={() => requestCode(undefined, { reset: true })}>{t('Forgot password?', 'ลืมรหัสผ่าน?')}</button>
            </div>
          </form>
        ) : (
          <form onSubmit={verify} className="space-y-4">
            <h2 className="text-lg font-extrabold">{t('Enter the 6-digit code', 'ใส่รหัส 6 หลัก')}</h2>
            {reset && <p className="rounded-xl bg-lavender-soft p-2.5 text-xs text-indigo">{t('Resetting your password: after this code you’ll set a new password.', 'กำลังรีเซ็ตรหัสผ่าน: ยืนยันรหัสนี้แล้วตั้งรหัสผ่านใหม่')}</p>}
            <p className="text-sm text-muted-foreground">{t('Sent to', 'ส่งไปที่')} <b>{email}</b> {t('(valid for 10 minutes)', 'แล้ว (ใช้ได้ 10 นาที)')}</p>
            <Input label={t('One-time code', 'รหัส OTP')} inputMode="numeric" autoComplete="one-time-code" maxLength={6} required
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="000000" />
            <ErrorText>{error}</ErrorText>
            <Button className="w-full" disabled={loading || code.length !== 6}>{loading ? t('Checking…', 'กำลังตรวจสอบ…') : t('Confirm', 'ยืนยัน')}</Button>
            <div className="flex justify-between text-sm">
              <button type="button" className="text-muted-foreground underline" onClick={() => { setStep('email'); setCode(''); setPassword(''); setTicket(undefined); setReset(false); setError(''); }}>{t('Change email', 'เปลี่ยนอีเมล')}</button>
              <button type="button" className="text-primary underline" onClick={() => requestCode()} disabled={loading}>{t('Resend code', 'ส่งรหัสอีกครั้ง')}</button>
            </div>
          </form>
        )}
      </Card>
        </div>
      </div>
    </div>
  );
}
