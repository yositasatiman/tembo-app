'use client';
import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FACULTIES, facultyLabel, INTERESTS, interestLabel, type MeResponse } from '@tembo/shared';
import { getMe, patch } from '@/lib/api';
import { Button, Card, cx, ErrorText, Input, Logo } from '@/components/ui';
import { Req, Select } from '@/components/form';
import { LanguageSwitch } from '@/components/shell';
import { useT } from '@/lib/i18n';

export default function OnboardingPage() {
  const router = useRouter();
  const { t, p } = useT();
  const [displayName, setDisplayName] = useState('');
  const [faculty, setFaculty] = useState('');
  const [studyYear, setStudyYear] = useState(1);
  const [interests, setInterests] = useState<string[]>([]);
  const [bio, setBio] = useState('');
  const [major, setMajor] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [skill, setSkill] = useState('');
  const [discoverable, setDiscoverable] = useState(true);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getMe().then((me) => {
      setDisplayName(me.displayName ?? '');
      setFaculty(me.faculty ?? '');
      setStudyYear(me.studyYear ?? 1);
      setInterests(me.interests);
      setBio(me.bio ?? ''); setMajor(me.major ?? ''); setSkills(me.skills); setDiscoverable(me.discoverable);
    }).catch(() => router.replace('/login'));
  }, [router]);

  const toggle = (i: string) => setInterests((s) => (s.includes(i) ? s.filter((x) => x !== i) : [...s, i]));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      const extra = skill.trim() && !skills.includes(skill.trim()) ? [...skills, skill.trim().slice(0, 24)].slice(0, 8) : skills;
      await patch<MeResponse>('/me/profile', { displayName, faculty, studyYear, interests, bio, major, skills: extra, discoverable });
      router.replace('/explore');
    } catch (err) { setError((err as Error).message); } finally { setLoading(false); }
  }

  return (
    <div className="mx-auto max-w-xl space-y-6 px-4 py-10">
      <div className="flex items-center justify-between gap-3"><Logo size="lg" /><div className="w-56"><LanguageSwitch compact /></div></div>
    <Card className="p-6">
      <form onSubmit={submit} className="space-y-5">
        <div>
          <h2 className="text-xl font-extrabold">{t('Set up your profile', 'ตั้งค่าโปรไฟล์')}</h2>
          <p className="text-sm text-muted-foreground">{t('We use this to match you with surveys and events. We only keep what we need.', 'ใช้จับคู่แบบสอบถามและกิจกรรมที่ตรงกับคุณ — เราเก็บเฉพาะข้อมูลที่จำเป็น')}</p>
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
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t('Interests (choose any)', 'ความสนใจ (เลือกได้หลายข้อ)')}<Req /></legend>
          <div className="flex flex-wrap gap-2">
            {INTERESTS.map((i) => {
              const on = interests.includes(i);
              return (
                <button type="button" key={i} onClick={() => toggle(i)} aria-pressed={on}
                  className={cx('rounded-full border px-3 py-1.5 text-sm transition', on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-muted-foreground hover:border-primary hover:text-primary')}>
                  {on ? '✓ ' : ''}{p(interestLabel(i))}
                </button>
              );
            })}
          </div>
        </fieldset>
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
        <Button className="w-full" disabled={loading || !faculty || interests.length === 0}>{loading ? t('Saving…', 'กำลังบันทึก…') : t('Save and get started', 'บันทึกและเริ่มใช้งาน')}</Button>
      </form>
    </Card>
    </div>
  );
}
