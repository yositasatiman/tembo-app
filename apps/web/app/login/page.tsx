'use client';
import { FormEvent, Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { AuthMode, MeResponse, RequestOtpResponse } from '@tembo/shared';
import { PasswordInput } from '@/components/password-fields';
import { post } from '@/lib/api';
import { setupPath } from '@/lib/setup';
import { Check, ClipboardList, Coins, ShieldCheck } from 'lucide-react';
import { Button, Card, cx, ErrorText, Input, Logo, Spinner } from '@/components/ui';
import { LanguageSwitch } from '@/components/shell';
import { useT } from '@/lib/i18n';

export default function LoginPage() {
  return <Suspense fallback={<Spinner />}><Login /></Suspense>;
}

/** ปลายทางหลังเข้าสู่ระบบ: กลับไปหน้าที่ตั้งใจเปิด (เฉพาะลิงก์ในเว็บเรา) */
const safeNext = (v: string | null) => (v && v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/login') ? v : null);

function Login() {
  const router = useRouter();
  const params = useSearchParams();
  const { t } = useT();
  const next = safeNext(params.get('next'));
  const [mode, setModeState] = useState<AuthMode>(params.get('mode') === 'signup' ? 'signup' : 'signin');
  const [step, setStep] = useState<'email' | 'password' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ticket, setTicket] = useState<string | undefined>();
  const [reset, setReset] = useState(false);
  const [code, setCode] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [expiresInMin, setExpiresInMin] = useState(10);
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  function setMode(m: AuthMode) {
    setModeState(m); setStep('email'); setPassword(''); setCode(''); setTicket(undefined); setReset(false); setError('');
    const q = new URLSearchParams(params.toString());
    if (m === 'signup') q.set('mode', 'signup'); else q.delete('mode');
    router.replace(`/login${q.toString() ? `?${q}` : ''}`, { scroll: false });
  }

  /** เข้าสู่ระบบ: อีเมล → รหัสผ่าน → OTP · สมัคร: อีเมล → OTP → ตั้งรหัสผ่าน → ข้อมูลบัญชี · ลืมรหัส: OTP → ตั้งรหัสใหม่ */
  async function requestCode(e?: FormEvent, opts: { reset?: boolean } = {}) {
    e?.preventDefault();
    setError(''); setLoading(true);
    const isReset = opts.reset ?? reset;
    try {
      const r = await post<RequestOtpResponse>('/auth/otp/request', { email, mode, ...(isReset ? { reset: true } : step === 'password' || password ? { password } : {}) });
      setReset(isReset);
      setTicket(r.ticket);
      if (r.needsPassword && !r.otpSent) { setStep('password'); return; }
      setExpiresInMin(r.expiresInMin ?? 10);
      setCooldown(r.resendInSec ?? 60);
      setCode(''); setStep('code');
    } catch (err) { setError((err as Error).message); } finally { setLoading(false); }
  }

  async function verify(e: FormEvent) {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      const res = await post<{ isNew: boolean; me: MeResponse }>('/auth/otp/verify', {
        email, code, mode, referralCode: mode === 'signup' ? referralCode.trim() || undefined : undefined, ticket, reset: reset || undefined,
      });
      router.replace(setupPath(res.me) ?? next ?? '/explore');
    } catch (err) { setError((err as Error).message); } finally { setLoading(false); }
  }

  const backToEmail = () => { setStep('email'); setCode(''); setPassword(''); setTicket(undefined); setReset(false); setError(''); };
  const signup = mode === 'signup';
  const steps = signup
    ? [t('Email', 'อีเมล'), t('Code', 'รหัส OTP'), t('Terms', 'ยอมรับข้อกำหนด'), t('Profile', 'ข้อมูลบัญชี'), t('Password', 'ตั้งรหัสผ่าน')]
    : [t('Email', 'อีเมล'), t('Password', 'รหัสผ่าน'), t('Code', 'รหัส OTP')];
  const at = signup ? (step === 'code' ? 1 : 0) : step === 'email' ? 0 : step === 'password' ? 1 : 2;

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
      <Card className="overflow-hidden p-0">
        {/* สลับ เข้าสู่ระบบ / สมัครสมาชิก */}
        <div role="tablist" aria-label={t('Account', 'บัญชี')} className="grid grid-cols-2 gap-1 bg-lavender-soft p-1.5">
          {(['signin', 'signup'] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => mode !== m && setMode(m)}
              className={cx('h-11 rounded-xl text-sm font-extrabold transition', mode === m ? 'bg-card text-primary shadow-card' : 'text-indigo/60 hover:text-indigo')}>
              {m === 'signin' ? t('Sign In', 'เข้าสู่ระบบ') : t('Sign Up', 'สมัครสมาชิก')}
            </button>
          ))}
        </div>
        <div className="space-y-4 p-6">
        {/* ขั้นตอน */}
        <ol className="flex items-center gap-1.5 text-[11px] font-bold">
          {steps.map((label, i) => (
            <li key={label} className="flex min-w-0 items-center gap-1.5">
              <span className={cx('flex size-5 shrink-0 items-center justify-center rounded-full text-[10px]', i < at ? 'bg-success text-white' : i === at ? 'bg-primary text-white' : 'bg-lavender text-indigo/50')}>{i < at ? <Check className="size-3" /> : i + 1}</span>
              <span className={cx('truncate', i === at ? 'text-indigo' : 'text-muted-foreground')}>{label}</span>
              {i < steps.length - 1 && <span className="h-px w-3 shrink-0 bg-border" />}
            </li>
          ))}
        </ol>
        {step === 'email' ? (
          <form onSubmit={requestCode} className="space-y-4">
            <div>
              <h2 className="text-lg font-extrabold">{signup ? t('Create your account', 'สร้างบัญชีใหม่') : t('Welcome back', 'ยินดีต้อนรับกลับ')}</h2>
              <p className="text-sm text-muted-foreground">{signup ? t('We’ll email you a code to confirm it’s you.', 'เราจะส่งรหัสยืนยันไปที่อีเมลของคุณ') : t('Sign in with your email and password.', 'เข้าสู่ระบบด้วยอีเมลและรหัสผ่าน')}</p>
            </div>
            <Input label={t('Email', 'อีเมล')} type="email" required autoComplete="email" value={email}
              onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            {signup && <Input label={t('Referral code (optional)', 'โค้ดชวนเพื่อน (ถ้ามี)')} value={referralCode} maxLength={6}
              onChange={(e) => setReferralCode(e.target.value.toUpperCase())} placeholder={t('e.g. AB12CD', 'เช่น AB12CD')} />}
            <ErrorText>{error}</ErrorText>
            {signup && /already has an account|มีบัญชีอยู่แล้ว/.test(error) && (
              <button type="button" onClick={() => { const keep = email; setMode('signin'); setEmail(keep); }} className="w-full text-sm font-bold text-primary underline">{t('Sign in with this email', 'เข้าสู่ระบบด้วยอีเมลนี้')}</button>
            )}
            <Button className="w-full" disabled={loading || !email}>{loading ? t('Checking…', 'กำลังตรวจสอบ…') : signup ? t('Send code', 'ส่งรหัสยืนยัน') : t('Continue', 'ถัดไป')}</Button>
            {signup && <p className="text-center text-xs text-muted-foreground">{t('Get 100 Coin when you sign up', 'สมัครครั้งแรกรับ 100 เหรียญ')} · <Link href="/terms" className="font-bold text-primary underline">{t('Terms and Privacy Policy', 'ข้อกำหนดและนโยบายความเป็นส่วนตัว')}</Link></p>}
          </form>
        ) : step === 'password' ? (
          <form onSubmit={requestCode} className="space-y-4">
            <h2 className="text-lg font-extrabold">{t('Enter your password', 'ใส่รหัสผ่าน')}</h2>
            <p className="text-sm text-muted-foreground"><b>{email}</b> · {t('next we’ll email you a one-time code', 'จากนั้นเราจะส่งรหัส OTP ไปที่อีเมล')}</p>
            <PasswordInput label={t('Password', 'รหัสผ่าน')} value={password} onChange={setPassword} autoComplete="current-password" autoFocus />
            <ErrorText>{error}</ErrorText>
            <Button className="w-full" disabled={loading || !password}>{loading ? t('Checking…', 'กำลังตรวจสอบ…') : t('Continue', 'ถัดไป')}</Button>
            <div className="flex justify-between text-sm">
              <button type="button" className="text-muted-foreground underline" onClick={backToEmail}>{t('Change email', 'เปลี่ยนอีเมล')}</button>
              <button type="button" className="font-bold text-primary underline" disabled={loading} onClick={() => requestCode(undefined, { reset: true })}>{t('Forgot password?', 'ลืมรหัสผ่าน?')}</button>
            </div>
          </form>
        ) : (
          <form onSubmit={verify} className="space-y-4">
            <h2 className="text-lg font-extrabold">{t('Enter the 6-digit code', 'ใส่รหัส 6 หลัก')}</h2>
            {reset && <p className="rounded-xl bg-lavender-soft p-2.5 text-xs text-indigo">{t('Resetting your password: after this code you’ll set a new password.', 'กำลังรีเซ็ตรหัสผ่าน: ยืนยันรหัสนี้แล้วตั้งรหัสผ่านใหม่')}</p>}
            <p className="text-sm text-muted-foreground">{t('Sent to', 'ส่งไปที่')} <b>{email}</b> {t(`(valid for ${expiresInMin} minutes)`, `แล้ว (ใช้ได้ ${expiresInMin} นาที)`)}</p>
            <Input label={t('One-time code', 'รหัส OTP')} inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="000000" />
            <ErrorText>{error}</ErrorText>
            <Button className="w-full" disabled={loading || code.length !== 6}>{loading ? t('Checking…', 'กำลังตรวจสอบ…') : t('Confirm', 'ยืนยัน')}</Button>
            <div className="flex justify-between text-sm">
              <button type="button" className="text-muted-foreground underline" onClick={backToEmail}>{t('Change email', 'เปลี่ยนอีเมล')}</button>
              <button type="button" className="font-bold text-primary underline disabled:text-muted-foreground disabled:no-underline" onClick={() => requestCode()} disabled={loading || cooldown > 0}>
                {cooldown > 0 ? t(`Resend in ${cooldown}s`, `ส่งรหัสใหม่ได้ใน ${cooldown} วิ`) : t('Resend code', 'ส่งรหัสอีกครั้ง')}
              </button>
            </div>
          </form>
        )}
        <p className="border-t border-border pt-4 text-center text-sm text-muted-foreground">
          {signup ? t('Already have an account?', 'มีบัญชีอยู่แล้ว?') : t('New to TEMBO?', 'ยังไม่มีบัญชี?')}{' '}
          <button type="button" onClick={() => setMode(signup ? 'signin' : 'signup')} className="font-bold text-primary underline">{signup ? t('Sign In', 'เข้าสู่ระบบ') : t('Sign Up', 'สมัครสมาชิก')}</button>
        </p>
        </div>
      </Card>
        </div>
      </div>
    </div>
  );
}
