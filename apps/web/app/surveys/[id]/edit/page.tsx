'use client';
import { ReactNode, use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Clock3, Coins, ImageIcon, Link2, Lock, Shapes, Users } from 'lucide-react';
import {
  EST_MINUTES, FACULTIES, facultyLabel, INTERESTS, interestLabel, STUDY_YEARS, SURVEY_CATEGORIES, SURVEY_EDIT_RULES, SURVEY_RULES,
  type SurveyCategory, type SurveyDetail, type UpdateSurveyInput,
} from '@tembo/shared';
import { api, ApiError } from '@/lib/api';
import { CoinWord, useT } from '@/lib/i18n';
import { AppShell, useMe } from '@/components/shell';
import { bareInput, DateField, ErrorSummary, FieldError, fieldBox, Req, Select } from '@/components/form';
import { Button, Card, cx, ErrorText, Notice, Spinner } from '@/components/ui';

export default function EditSurveyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AppShell><EditSurvey id={id} /></AppShell>;
}

interface Form {
  title: string; description: string; category: SurveyCategory | ''; tags: string[]; estMinutes: number;
  closesOn: string; coverUrl: string; quota: number; faculties: string[]; years: number[]; verifiedOnly: boolean;
}
type Field = 'title' | 'description' | 'category' | 'estMinutes' | 'closesOn' | 'coverUrl' | 'quota';

/** วันที่ตามเวลาเครื่อง (YYYY-MM-DD) */
const dateInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
/** ปิดรับสิ้นวันที่เลือก (เวลาเครื่องผู้ใช้) — เหมือนตอนสร้าง */
const endOfDay = (day: string) => new Date(`${day}T23:59:00`);

function formOf(s: SurveyDetail): Form {
  return {
    title: s.title, description: s.description ?? '', category: s.category ?? '', tags: s.tags, estMinutes: s.estMinutes ?? 0,
    closesOn: dateInput(new Date(s.closesAt)), coverUrl: s.coverUrl ?? '', quota: s.quota,
    faculties: s.eligibleFaculties, years: s.eligibleYears, verifiedOnly: s.verifiedOnly,
  };
}

/** แก้ไขแบบสอบถามหลังเผยแพร่ — เจ้าของเท่านั้น ก่อนปิดรับ */
function EditSurvey({ id }: { id: string }) {
  const router = useRouter();
  const { me, reload } = useMe();
  const { t, p } = useT();
  const [s, setS] = useState<SurveyDetail | null>(null);
  const [f, setF] = useState<Form | null>(null);
  const [failed, setFailed] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api<SurveyDetail>(`/surveys/${id}`).then((x) => { setS(x); setF(formOf(x)); })
      .catch((e) => setFailed(e instanceof ApiError && e.status === 404 ? t('Survey not found', 'ไม่พบแบบสอบถาม') : (e as Error).message));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (failed) return <Card className="py-10 text-center">{failed}</Card>;
  if (!s || !f) return <Spinner />;
  if (!s.isOwner || s.status === 'CLOSED') {
    return (
      <Card className="space-y-3 py-10 text-center">
        <p>{!s.isOwner ? t('Only the owner can edit this survey.', 'แก้ไขได้เฉพาะเจ้าของแบบสอบถาม') : t('This survey is closed and can no longer be edited.', 'แบบสอบถามนี้ปิดรับแล้ว แก้ไขไม่ได้')}</p>
        <Link href={`/surveys/${id}`} className="font-bold text-primary underline">{t('Back to the survey', 'กลับไปหน้าแบบสอบถาม')}</Link>
      </Card>
    );
  }

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => (x ? { ...x, [k]: v } : x));
  const original = formOf(s);
  const draw = s.rewardMode === 'DRAW';
  const added = Number.isFinite(f.quota) ? Math.max(0, f.quota - s.quota) : 0;
  const extraCost = draw ? 0 : added * s.rewardPerResponse;
  const maxClose = new Date(new Date(s.createdAt).getTime() + SURVEY_EDIT_RULES.MAX_DURATION_DAYS * 86_400_000);

  const issues: { field: Field; message: string; missing?: string }[] = [];
  const need = (field: Field, ok: boolean, name: string, message: string) => { if (!ok) issues.push({ field, message, missing: name }); };
  need('title', f.title.trim().length > 0, t('Survey title', 'ชื่อแบบสอบถาม'), t('Title is required.', 'กรุณากรอกชื่อแบบสอบถาม'));
  if (f.title.trim() && f.title.trim().length < 3) issues.push({ field: 'title', message: t('Use at least 3 characters.', 'ชื่อต้องมีอย่างน้อย 3 ตัวอักษร') });
  need('description', f.description.trim().length > 0, t('Description', 'รายละเอียด'), t('Add a short description.', 'กรุณากรอกรายละเอียด'));
  need('category', !!f.category, t('Category', 'หมวดหมู่'), t('Select a category.', 'กรุณาเลือกหมวดหมู่'));
  need('estMinutes', f.estMinutes > 0, t('Est. completion', 'เวลาทำโดยประมาณ'), t('Select the completion time.', 'กรุณาเลือกเวลาทำโดยประมาณ'));
  if (!f.closesOn) issues.push({ field: 'closesOn', message: t('Enter a valid date (dd/mm/yyyy).', 'กรอกวันที่ให้ถูกต้อง (dd/mm/yyyy)'), missing: t('Expiration', 'วันปิดรับ') });
  else if (f.closesOn !== original.closesOn) {
    const c = endOfDay(f.closesOn).getTime();
    if (c < Date.now() + 3_600_000) issues.push({ field: 'closesOn', message: t('Choose today or a later date.', 'วันปิดรับต้องเป็นวันนี้หรือหลังจากนี้') });
    else if (c > maxClose.getTime()) issues.push({ field: 'closesOn', message: t(`Up to ${SURVEY_EDIT_RULES.MAX_DURATION_DAYS} days after posting.`, `เปิดรับได้ไม่เกิน ${SURVEY_EDIT_RULES.MAX_DURATION_DAYS} วันนับจากวันโพสต์`) });
  }
  if (f.coverUrl.trim() && !/^https:\/\/\S+\.\S+/.test(f.coverUrl.trim())) issues.push({ field: 'coverUrl', message: t('The image link must start with https://', 'ลิงก์รูปต้องขึ้นต้นด้วย https://') });
  if (!Number.isFinite(f.quota)) issues.push({ field: 'quota', message: t('Enter the number of participants.', 'กรุณากรอกจำนวนผู้ตอบ'), missing: t('Participant count', 'จำนวนผู้ตอบ') });
  else if (f.quota < s.quota) issues.push({ field: 'quota', message: t(`You can only increase it (currently ${s.quota}).`, `เพิ่มได้อย่างเดียว (ตอนนี้ ${s.quota} คน)`) });
  else if (f.quota > SURVEY_RULES.MAX_QUOTA) issues.push({ field: 'quota', message: t(`Up to ${SURVEY_RULES.MAX_QUOTA}.`, `ไม่เกิน ${SURVEY_RULES.MAX_QUOTA} คน`) });
  else if (me && extraCost > me.balance) issues.push({ field: 'quota', message: t(`Needs ${extraCost} Coin, you have ${me.balance}.`, `ต้องใช้ ${extraCost} เหรียญ แต่คุณมี ${me.balance}`) });
  const errOf = (k: Field) => (tried ? issues.find((i) => i.field === k)?.message : undefined);
  const missing = issues.filter((i) => i.missing).map((i) => i.missing!);
  const summary = [...(missing.length ? [t(`Please fill in: ${missing.join(', ')}`, `กรุณากรอก: ${missing.join(', ')}`)] : []), ...issues.filter((i) => !i.missing).map((i) => i.message)];

  /** ส่งเฉพาะช่องที่เปลี่ยน */
  function changes(): UpdateSurveyInput {
    const out: UpdateSurveyInput = {};
    if (f!.title.trim() !== original.title) out.title = f!.title.trim();
    if (f!.description.trim() !== original.description) out.description = f!.description.trim();
    if (f!.category !== original.category && f!.category) out.category = f!.category;
    if (f!.estMinutes !== original.estMinutes) out.estMinutes = f!.estMinutes;
    if (f!.tags.join() !== original.tags.join()) out.tags = f!.tags as UpdateSurveyInput['tags'];
    if (f!.closesOn !== original.closesOn) out.closesAt = endOfDay(f!.closesOn);
    if (f!.coverUrl.trim() !== original.coverUrl) out.coverUrl = f!.coverUrl.trim();
    if (f!.quota !== original.quota) out.quota = f!.quota;
    if ([...f!.faculties].sort().join() !== [...original.faculties].sort().join()) out.eligibleFaculties = f!.faculties as UpdateSurveyInput['eligibleFaculties'];
    if ([...f!.years].sort().join() !== [...original.years].sort().join()) out.eligibleYears = f!.years;
    if (f!.verifiedOnly !== original.verifiedOnly) out.verifiedOnly = f!.verifiedOnly;
    return out;
  }
  const changed = Object.keys(changes()).length > 0;

  async function save() {
    setTried(true); setError('');
    if (issues.length) { window.scrollTo({ top: 0 }); return; }
    const body = changes();
    if (!Object.keys(body).length) { router.push(`/surveys/${id}`); return; }
    if (extraCost > 0 && !window.confirm(t(`Adding ${added} participants uses ${extraCost} Coin from your balance. Continue?`, `เพิ่มผู้ตอบ ${added} คน ใช้ ${extraCost} เหรียญจากยอดของคุณ ทำต่อไหม?`))) return;
    setBusy(true);
    try {
      await api(`/surveys/${id}`, { method: 'PATCH', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
      if (extraCost > 0) reload();
      router.push(`/surveys/${id}`);
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }

  return (
    <div className="max-w-2xl space-y-4">
      <Link href={`/surveys/${id}`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{t('Back to the survey', 'กลับไปหน้าแบบสอบถาม')}</Link>
      <div>
        <p className="text-[11px] font-bold tracking-wide text-primary">{t('SURVEY', 'แบบสอบถาม')}</p>
        <h1 className="text-[22px] font-extrabold tracking-tight">{t('Edit survey', 'แก้ไขแบบสอบถาม')}</h1>
        <p className="text-xs text-muted-foreground">{t('Changes show up right away for everyone.', 'การแก้ไขจะแสดงให้ทุกคนเห็นทันที')}</p>
      </div>

      <Card className="space-y-3.5 p-5">
        <h2 className="font-extrabold">{t('Info', 'ข้อมูล')}</h2>
        <F label={t('Survey title', 'ชื่อแบบสอบถาม')} required error={errOf('title')}>
          <div className={fieldBox(!!errOf('title'))}>
            <input aria-label={t('Survey title', 'ชื่อแบบสอบถาม')} aria-invalid={!!errOf('title') || undefined} className={bareInput} maxLength={150} value={f.title} onChange={(e) => set('title', e.target.value)} />
          </div>
        </F>
        <F label={t('Description', 'รายละเอียด')} required error={errOf('description')}>
          <textarea aria-label={t('Description', 'รายละเอียด')} aria-invalid={!!errOf('description') || undefined} maxLength={2000} value={f.description} onChange={(e) => set('description', e.target.value)}
            className={cx(fieldBox(!!errOf('description')), 'h-24 resize-none items-start py-[11px] leading-[1.35] outline-none')} />
        </F>
        <div className="flex flex-col gap-3.5 sm:flex-row sm:gap-2">
          <F label={t('Category', 'หมวดหมู่')} required error={errOf('category')}>
            <Select label={t('Category', 'หมวดหมู่')} icon={<Shapes />} placeholder={t('Select', 'เลือก')} invalid={!!errOf('category')} value={f.category || null}
              options={(Object.keys(SURVEY_CATEGORIES) as SurveyCategory[]).map((k) => ({ value: k, label: p(SURVEY_CATEGORIES[k]) }))} onChange={(v) => set('category', v)} />
          </F>
          <F label={t('Est. completion', 'เวลาทำโดยประมาณ')} required error={errOf('estMinutes')}>
            <Select label={t('Est. completion', 'เวลาทำโดยประมาณ')} icon={<Clock3 />} placeholder={t('Select', 'เลือก')} invalid={!!errOf('estMinutes')} value={f.estMinutes || null}
              options={EST_MINUTES.map((e) => ({ value: e.value as number, label: p(e.label) }))} onChange={(v) => set('estMinutes', v)} />
          </F>
        </div>
        <div className="flex flex-col gap-[5px]">
          <span className="text-xs font-bold text-indigo">{t('Tags', 'แท็ก')} <span className="font-normal text-muted-foreground">{t('(up to 5)', '(ไม่เกิน 5)')}</span></span>
          <div className="flex flex-wrap gap-1.5">
            {INTERESTS.map((x) => (
              <button key={x} type="button" aria-pressed={f.tags.includes(x)}
                onClick={() => set('tags', f.tags.includes(x) ? f.tags.filter((y) => y !== x) : f.tags.length >= 5 ? f.tags : [...f.tags, x])}
                className={cx('rounded-full px-3 py-1.5 text-xs font-bold', f.tags.includes(x) ? 'bg-primary text-white' : 'bg-lavender-soft text-primary')}>{p(interestLabel(x))}</button>
            ))}
          </div>
        </div>
        <F label={t('Cover image link (optional)', 'ลิงก์รูปปก (ไม่บังคับ)')} error={errOf('coverUrl')}>
          <div className={fieldBox(!!errOf('coverUrl'))}>
            <ImageIcon className="size-[17px] shrink-0 text-muted-foreground" />
            <input type="url" inputMode="url" aria-label={t('Cover image link', 'ลิงก์รูปปก')} aria-invalid={!!errOf('coverUrl') || undefined} className={bareInput} maxLength={500}
              value={f.coverUrl} onChange={(e) => set('coverUrl', e.target.value)} placeholder="https://…" />
          </div>
        </F>
      </Card>

      <Card className="space-y-3.5 p-5">
        <h2 className="font-extrabold">{t('Participants and dates', 'ผู้ตอบและวันปิดรับ')}</h2>
        <div className="flex flex-col gap-3.5 sm:flex-row sm:gap-2">
          <F label={t('Expiration', 'วันปิดรับ')} required error={errOf('closesOn')}>
            <DateField label={t('Expiration date', 'วันปิดรับ')} value={f.closesOn} min={dateInput(new Date())} invalid={!!errOf('closesOn')} onChange={(v) => set('closesOn', v)} />
          </F>
          <F label={t('Participant count', 'จำนวนผู้ตอบ')} required error={errOf('quota')}>
            <div className={fieldBox(!!errOf('quota'))}>
              <Users className="size-[17px] shrink-0 text-muted-foreground" />
              <input aria-label={t('Participant count', 'จำนวนผู้ตอบ')} aria-invalid={!!errOf('quota') || undefined} type="number" inputMode="numeric" min={s.quota} max={SURVEY_RULES.MAX_QUOTA}
                value={Number.isFinite(f.quota) ? f.quota : ''} onChange={(e) => set('quota', e.target.value === '' ? NaN : Number(e.target.value))} className={bareInput} />
              <span className="text-muted-foreground">{t('people', 'คน')}</span>
            </div>
          </F>
        </div>
        <p className="text-[11px] text-muted-foreground">
          {t(`Open for up to ${SURVEY_EDIT_RULES.MAX_DURATION_DAYS} days after posting. The participant count can only go up`, `เปิดรับได้ไม่เกิน ${SURVEY_EDIT_RULES.MAX_DURATION_DAYS} วันนับจากวันโพสต์ จำนวนผู้ตอบเพิ่มได้อย่างเดียว`)}
          {draw ? t(' and costs nothing extra in a lucky draw.', ' และแบบสุ่มจับรางวัลไม่ต้องลงเหรียญเพิ่ม') : t(`; each new participant costs ${s.rewardPerResponse} Coin.`, ` คนละ ${s.rewardPerResponse} เหรียญ`)}
        </p>
        {extraCost > 0 && (
          <Notice>
            <span className="flex items-center gap-1.5"><Coins className="size-4" />{t(`Adding ${added} participants uses ${extraCost.toLocaleString()} Coin`, `เพิ่มผู้ตอบ ${added} คน ใช้ ${extraCost.toLocaleString()} เหรียญ`)}{me && t(` (you have ${me.balance.toLocaleString()})`, ` (คุณมี ${me.balance.toLocaleString()})`)}</span>
          </Notice>
        )}
      </Card>

      <Card className="space-y-3 p-5">
        <h2 className="font-extrabold">{t('Who can answer', 'ใครตอบได้')}</h2>
        <p className="text-[11px] text-muted-foreground">{t('Leave empty to allow everyone. Only verified CMU students earn Coin.', 'ไม่เลือก = ทุกคนตอบได้ · ได้เหรียญเฉพาะคนที่ยืนยันตัวตน มช.')}</p>
        <label className="flex cursor-pointer items-center gap-2.5 rounded-xl bg-lavender-soft/60 px-3 py-2.5">
          <input type="checkbox" checked={f.verifiedOnly} onChange={(e) => set('verifiedOnly', e.target.checked)} className="size-4 accent-primary" />
          <span><span className="block text-[13px] font-bold text-indigo">{t('CMU students only', 'เฉพาะนักศึกษา มช.')}</span><span className="block text-[11px] text-muted-foreground">{t('Only people with a verified @cmu.ac.th email can answer', 'ตอบได้เฉพาะคนที่ยืนยันอีเมล @cmu.ac.th แล้ว')}</span></span>
        </label>
        <div className="space-y-1.5">
          <span className="text-xs font-bold text-indigo">{t('Faculties', 'คณะ')}</span>
          <div className="flex flex-wrap gap-1.5">
            {FACULTIES.map((x) => (
              <button key={x} type="button" aria-pressed={f.faculties.includes(x)} onClick={() => set('faculties', f.faculties.includes(x) ? f.faculties.filter((y) => y !== x) : [...f.faculties, x])}
                className={cx('rounded-full px-2.5 py-1 text-[11px] font-bold', f.faculties.includes(x) ? 'bg-primary text-white' : 'bg-lavender-soft text-primary')}>{p(facultyLabel(x))}</button>
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          <span className="text-xs font-bold text-indigo">{t('Year of study', 'ชั้นปี')}</span>
          <div className="flex flex-wrap gap-1.5">
            {STUDY_YEARS.map((y) => (
              <button key={y} type="button" aria-pressed={f.years.includes(y)} onClick={() => set('years', f.years.includes(y) ? f.years.filter((x) => x !== y) : [...f.years, y])}
                className={cx('min-w-12 rounded-full px-3 py-1 text-xs font-bold', f.years.includes(y) ? 'bg-primary text-white' : 'bg-lavender-soft text-primary')}>{t(`Year ${y}`, `ปี ${y}`)}{y === 6 ? '+' : ''}</button>
            ))}
          </div>
        </div>
      </Card>

      <Card className="space-y-2 bg-lavender-soft/60 p-5">
        <h2 className="flex items-center gap-1.5 font-extrabold"><Lock className="size-4" />{t('Can’t be changed', 'แก้ไขไม่ได้')}</h2>
        <p className="text-[11px] text-muted-foreground">{t('People already answered based on these, so they stay fixed.', 'มีคนตอบไปแล้วตามเงื่อนไขนี้ จึงแก้ไม่ได้')}</p>
        <p className="flex items-center gap-1.5 text-sm"><Coins className="size-4 text-muted-foreground" />
          {draw ? t(`Prizes: ${s.prizes.join(' / ')} Coin`, `รางวัล: ${s.prizes.join(' / ')} เหรียญ`) : <>{t('Reward', 'รางวัล')}: {s.rewardPerResponse} <CoinWord /> / {t('person', 'คน')}</>}</p>
        {s.externalUrl && <p className="flex min-w-0 items-center gap-1.5 text-sm"><Link2 className="size-4 shrink-0 text-muted-foreground" /><span className="truncate">{s.externalUrl}</span></p>}
      </Card>

      {tried && summary.length > 0 && <ErrorSummary title={t('Please fix the following', 'กรุณาแก้ไขก่อนบันทึก')} items={summary} />}
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <Link href={`/surveys/${id}`} className="flex h-11 flex-1 items-center justify-center rounded-xl bg-lavender-soft text-sm font-bold text-indigo">{t('Cancel', 'ยกเลิก')}</Link>
        <Button className="flex-1" disabled={busy || !changed} onClick={save}>{busy ? t('Saving…', 'กำลังบันทึก…') : t('Save changes', 'บันทึกการแก้ไข')}</Button>
      </div>
    </div>
  );
}

function F({ label, required, error, children }: { label: string; required?: boolean; error?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-[5px]">
      <span className="text-xs font-bold text-indigo">{label}{required && <Req />}</span>
      {children}
      <FieldError>{error}</FieldError>
    </div>
  );
}
