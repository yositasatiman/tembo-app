'use client';
import { AuthProgress } from '@/components/auth-progress';
import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { FACULTIES, facultyLabel, MEMBER_TYPE_LABEL, MEMBER_TYPES, type MemberType, type MeResponse } from '@tembo/shared';
import { getMe, patch } from '@/lib/api';
import { setupPath } from '@/lib/setup';
import { Button, Card, cx, ErrorText, Input, Logo } from '@/components/ui';
import { Req, Select } from '@/components/form';
import { LanguageSwitch } from '@/components/shell';
import { useT } from '@/lib/i18n';

/**
 * ตั้งค่าโปรไฟล์ (ชื่อ คณะ ชั้นปี ภาษา เกี่ยวกับฉัน) — ความสนใจย้ายไปหน้า "ปรับแต่งความชอบ" (/preferences)
 * mode=setup: ผู้ใช้ใหม่ บันทึกแล้วไปเลือกความชอบต่อ · mode=edit: แก้จากหน้าโปรไฟล์
 */
export function ProfileForm({ mode }: { mode: 'setup' | 'edit' }) {
  const router = useRouter();
  const { t, p } = useT();
  const [displayName, setDisplayName] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const [faculty, setFaculty] = useState('');
  const [studyYear, setStudyYear] = useState(1);
  const [bio, setBio] = useState('');
  const [major, setMajor] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [skill, setSkill] = useState('');
  const [discoverable, setDiscoverable] = useState(true);
  const [memberType, setMemberType] = useState<MemberType>('STUDENT');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getMe().then((me) => {
      // ขั้นตั้งค่า: ยังไม่ยอมรับข้อกำหนด → ไปหน้าข้อกำหนดก่อน
      if (mode === 'setup' && !me.termsAccepted) { router.replace('/terms'); return; }
      setNeedsPassword(!me.hasPassword);
      setDisplayName(me.displayName ?? '');
      setFaculty(me.faculty ?? '');
      setStudyYear(me.studyYear ?? 1);
      setBio(me.bio ?? ''); setMajor(me.major ?? ''); setSkills(me.skills); setDiscoverable(me.discoverable); setMemberType(me.memberType);
    }).catch(() => router.replace('/login'));
  }, [router, mode]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      const extra = skill.trim() && !skills.includes(skill.trim()) ? [...skills, skill.trim().slice(0, 24)].slice(0, 8) : skills;
      const me = await patch<MeResponse>('/me/profile', { displayName, faculty, studyYear, bio, major, skills: extra, discoverable, memberType });
      router.replace(mode === 'setup' ? setupPath(me) ?? '/explore' : '/me');
    } catch (err) { setError((err as Error).message); } finally { setLoading(false); }
  }

  return (
    <div className={cx('mx-auto max-w-xl space-y-6', mode === 'setup' && 'px-4 py-10')}>
      {mode === 'setup' && <div className="flex items-center justify-between gap-3"><Logo size="lg" /><div className="w-56"><LanguageSwitch compact /></div></div>}
    <Card className="p-6">
      {mode === 'setup' && needsPassword && <div className="mb-4"><AuthProgress step={4} mode="signup" /></div>}
      <form onSubmit={submit} className="space-y-5">
        <div>
          <h2 className="text-xl font-extrabold">{mode === 'setup' ? t('Set up your profile', 'ตั้งค่าโปรไฟล์') : t('Profile settings', 'ตั้งค่าโปรไฟล์')}</h2>
          <p className="text-sm text-muted-foreground">{mode === 'setup' ? t('Your account details · next you’ll create a password and pick what you like.', 'ข้อมูลบัญชี · ถัดไปตั้งรหัสผ่าน และเลือกสิ่งที่คุณชอบ') : t('Your name, faculty, year and language. Interests are in Preferences.', 'ชื่อ คณะ ชั้นปี และภาษา · ความสนใจตั้งได้ที่หน้าปรับแต่งความชอบ')}</p>
        </div>
        {mode === 'edit' && <div><span className="mb-1.5 block text-sm font-medium">{t('Language', 'ภาษา')}</span><LanguageSwitch compact /></div>}
        <div>
          <span className="mb-1.5 block text-sm font-medium">{t('I am a', 'สถานะ')}<Req /></span>
          <div role="radiogroup" aria-label={t('I am a', 'สถานะ')} className="grid grid-cols-2 gap-1 rounded-[14px] bg-lavender-soft p-1">
            {MEMBER_TYPES.map((m) => (
              <button key={m} type="button" role="radio" aria-checked={memberType === m} onClick={() => setMemberType(m)}
                className={cx('h-10 rounded-[11px] text-sm font-bold', memberType === m ? 'bg-card text-primary shadow-card' : 'text-indigo/60')}>{p(MEMBER_TYPE_LABEL[m])}</button>
            ))}
          </div>
        </div>
        <Input label={t('Display name *', 'ชื่อที่แสดง *')} required maxLength={50} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        <div>
          <span className="mb-1.5 block text-sm font-medium">{t('Faculty', 'คณะ')}<Req /></span>
          <Select label={t('Faculty', 'คณะ')} placeholder={t('Choose your faculty', 'เลือกคณะ')} value={faculty || null}
            options={FACULTIES.map((f) => ({ value: f, label: p(facultyLabel(f)) }))} onChange={setFaculty} />
        </div>
        <div>
          <span className="mb-1.5 block text-sm font-medium">{t('Year of study', 'ชั้นปี')}<Req /></span>
          <Select label={t('Year of study', 'ชั้นปี')} placeholder={t('Choose', 'เลือก')} value={studyYear} onChange={setStudyYear}
            options={[...[1, 2, 3, 4, 5, 6].map((y) => ({ value: y, label: t(`Year ${y}`, `ปี ${y}`) })), { value: 7, label: t('Graduate', 'บัณฑิตศึกษา') }]} />
        </div>
        <details className="rounded-2xl border border-border/70 p-4" open={!!(bio || major || skills.length)}>
          <summary className="cursor-pointer text-sm font-bold">{t('About you (optional) · shown on your Society profile', 'เกี่ยวกับคุณ (ไม่บังคับ) · แสดงในโปรไฟล์ Society')}</summary>
          <div className="mt-3 space-y-3">
            <Input label={t('Major', 'สาขาวิชา')} maxLength={80} value={major} onChange={(e) => setMajor(e.target.value)} placeholder={t('e.g. Computer Engineering', 'เช่น วิศวกรรมคอมพิวเตอร์')} />
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">{t('Bio', 'แนะนำตัว')} <span className="text-xs text-muted-foreground">{bio.length}/300</span></span>
              <textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={300} rows={3} placeholder={t('A line or two about you', 'เล่าเกี่ยวกับตัวคุณสั้น ๆ')} className="w-full resize-none rounded-xl border border-border bg-card p-3 text-sm outline-none focus:border-primary" />
            </label>
            <div>
              <span className="mb-1.5 block text-sm font-medium">{t('Skills (up to 8)', 'ทักษะ (ไม่เกิน 8)')}</span>
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border p-2">
                {skills.map((x) => <span key={x} className="flex items-center gap-1 rounded-full bg-lavender-soft px-2.5 py-0.5 text-xs font-bold text-primary">{x}<button type="button" aria-label={t(`Remove ${x}`, `ลบ ${x}`)} onClick={() => setSkills((v) => v.filter((y) => y !== x))}>×</button></span>)}
                {skills.length < 8 && <input value={skill} onChange={(e) => setSkill(e.target.value)} aria-label={t('Add a skill', 'เพิ่มทักษะ')} placeholder={t('+ Add, e.g. Figma', '+ เพิ่ม เช่น Figma')}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); const v = skill.trim().slice(0, 24); if (v && !skills.includes(v)) setSkills((s) => [...s, v]); setSkill(''); } }}
                  className="min-w-28 flex-1 bg-transparent px-1 text-sm outline-none" />}
              </div>
            </div>
            <label className="flex items-start justify-between gap-3">
              <span><span className="block text-sm font-medium">{t('Show me in Society', 'แสดงฉันใน Society')}</span><span className="block text-xs text-muted-foreground">{t('Let other students find you by your interests', 'ให้นักศึกษาคนอื่นหาคุณเจอจากความสนใจ')}</span></span>
              <input type="checkbox" checked={discoverable} onChange={(e) => setDiscoverable(e.target.checked)} className="mt-1 size-5 accent-[var(--color-primary)]" />
            </label>
          </div>
        </details>
        <ErrorText>{error}</ErrorText>
        <Button className="w-full" disabled={loading || !faculty || !displayName.trim()}>{loading ? t('Saving…', 'กำลังบันทึก…') : mode === 'setup' ? (needsPassword ? t('Next: create a password', 'ถัดไป: ตั้งรหัสผ่าน') : t('Next: pick your interests', 'ถัดไป: เลือกความชอบ')) : t('Save', 'บันทึก')}</Button>
        {mode === 'edit' && <Link href="/preferences" className="block text-center text-sm font-bold text-primary">{t('Edit interests & preferences →', 'ปรับแต่งความชอบ →')}</Link>}
      </form>
    </Card>
    </div>
  );
}
