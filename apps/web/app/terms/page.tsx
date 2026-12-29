'use client';
import { AuthProgress } from '@/components/auth-progress';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle2, ScrollText } from 'lucide-react';
import { TERMS_VERSION, type MeResponse } from '@tembo/shared';
import { getMe, post } from '@/lib/api';
import { setupPath } from '@/lib/setup';
import { Button, Card, cx, ErrorText, Logo, Spinner } from '@/components/ui';
import { LanguageSwitch } from '@/components/shell';
import { TermsContent } from '@/components/terms-content';
import { useT } from '@/lib/i18n';

/**
 * ข้อกำหนดการใช้งาน + นโยบายความเป็นส่วนตัว
 * - ยังไม่ยอมรับฉบับปัจจุบัน (สมัครใหม่ หรือบัญชีเดิม) → ต้องเลื่อนอ่านจนจบ ติ๊กยอมรับ แล้วจึงใช้งานต่อได้
 * - ยอมรับแล้ว / ยังไม่ล็อกอิน → อ่านอย่างเดียว
 */
export default function TermsPage() {
  const router = useRouter();
  const { t } = useT();
  const [me, setMe] = useState<MeResponse | null | undefined>(undefined);
  const [read, setRead] = useState(false);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => { getMe().then(setMe).catch(() => setMe(null)); }, []);
  // เนื้อหาสั้นกว่ากล่อง (จอใหญ่) = อ่านครบแล้ว
  useEffect(() => {
    const el = box.current;
    if (el && el.scrollHeight <= el.clientHeight + 8) setRead(true);
  }, [me]);

  async function accept() {
    setBusy(true); setError('');
    try {
      const m = await post<MeResponse>('/me/terms', { version: TERMS_VERSION });
      router.replace(setupPath(m) ?? '/explore');
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }

  if (me === undefined) return <Spinner />;
  const mustAccept = !!me && !me.termsAccepted;
  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 py-8">
      <div className="flex items-center justify-between gap-3"><Logo size="lg" /><div className="w-56"><LanguageSwitch compact /></div></div>
      {!mustAccept && (
        <button type="button" onClick={() => (history.length > 1 ? router.back() : router.push(me ? '/explore' : '/login'))} className="flex items-center gap-1 text-sm font-bold text-muted-foreground hover:text-indigo">
          <ArrowLeft className="size-4" />{t('Back', 'กลับ')}
        </button>
      )}
      <Card className="space-y-4 p-5 sm:p-6">
        {mustAccept && !me!.hasPassword && <AuthProgress step={3} mode="signup" />}
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-lavender text-primary"><ScrollText className="size-5" /></span>
          <div>
            <h1 className="text-xl font-extrabold">{t('Terms of Use and Privacy Policy', 'ข้อกำหนดการใช้งานและนโยบายความเป็นส่วนตัว')}</h1>
            <p className="text-sm text-muted-foreground">{mustAccept
              ? (me!.profileDone ? t('We’ve updated our terms. Please read and accept them to keep using TEMBO.', 'เรามีข้อกำหนดฉบับใหม่ กรุณาอ่านและกดยอมรับเพื่อใช้งาน TEMBO ต่อ')
                : t('Please read and accept before you start using TEMBO.', 'กรุณาอ่านและกดยอมรับก่อนเริ่มใช้งาน TEMBO'))
              : me?.termsAccepted ? t('You have accepted this version.', 'คุณยอมรับฉบับนี้แล้ว') : t('Please read before you sign up.', 'กรุณาอ่านก่อนสมัครสมาชิก')}</p>
          </div>
        </div>
        <div ref={box} onScroll={(e) => { const el = e.currentTarget; if (el.scrollTop + el.clientHeight >= el.scrollHeight - 24) setRead(true); }}
          className={cx('rounded-2xl border border-border bg-lavender-soft/30 p-4', mustAccept && 'max-h-[55vh] overflow-y-auto')}>
          <TermsContent />
        </div>
        {mustAccept ? (
          <div className="space-y-3">
            {!read && <p className="text-xs font-bold text-warning-foreground">{t('Scroll to the end to continue.', 'เลื่อนอ่านให้จบก่อนจึงจะกดยอมรับได้')}</p>}
            <label className={cx('flex cursor-pointer items-start gap-2.5 rounded-xl p-2 text-sm', !read && 'pointer-events-none opacity-50')}>
              <input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={agree} disabled={!read} onChange={(e) => setAgree(e.target.checked)} />
              <span>{t('I have read and accept the Terms of Use and Privacy Policy, and agree that TEMBO may process my personal data as described.', 'ฉันได้อ่านและยอมรับข้อกำหนดการใช้งานและนโยบายความเป็นส่วนตัว และยินยอมให้ TEMBO ประมวลผลข้อมูลส่วนบุคคลของฉันตามที่ระบุไว้')}</span>
            </label>
            <ErrorText>{error}</ErrorText>
            <Button className="w-full" disabled={!agree || busy} onClick={accept}>{busy ? t('Saving…', 'กำลังบันทึก…') : t('Accept and continue', 'ยอมรับและดำเนินการต่อ')}</Button>
          </div>
        ) : me?.termsAccepted ? (
          <p className="flex items-center gap-1.5 text-sm font-bold text-success"><CheckCircle2 className="size-4" />{t('Accepted', 'ยอมรับแล้ว')}</p>
        ) : !me ? (
          <Link href="/login?mode=signup" className="flex h-11 items-center justify-center rounded-full bg-primary text-sm font-bold text-white">{t('Sign up', 'สมัครสมาชิก')}</Link>
        ) : null}
      </Card>
    </div>
  );
}
