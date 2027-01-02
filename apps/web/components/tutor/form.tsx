'use client';
import { Fragment, ReactNode, useEffect, useRef, useState } from 'react';
import { BookOpen, X } from 'lucide-react';
import {
  bi, TUTOR_MODE_LABEL, TUTOR_MODES, TUTOR_RULES, tutorFee,
  type Availability, type TutorMode, type TutorPostDetail, isCoverUrl } from '@tembo/shared';
import { CoverField } from '@/components/image/cover-field';
import { bareInput, FieldError, fieldBox, Req } from '@/components/form';
import { cx } from '@/components/ui';
import { useT, type TFn } from '@/lib/i18n';
import { feeOf, usePolicy } from '@/lib/policy';

export interface TutorForm {
  subjectName: string; topic: string; description: string; experience: string; price: number;
  mode: TutorMode; place: string; tags: string[]; coverUrl: string; durations: number[]; flexible: boolean; availability: Availability;
}
export type TutorField = 'subjectName' | 'topic' | 'description' | 'experience' | 'price' | 'place' | 'coverUrl' | 'durations' | 'availability';
export interface TutorIssue { field: TutorField; message: string; missing?: string }

export const blankTutorForm = (): TutorForm => ({
  subjectName: '', topic: '', description: '', experience: '', price: 200, mode: 'ONLINE', place: '', tags: [], coverUrl: '', durations: [60], flexible: false,
  availability: [1, 3, 5].map((day) => ({ day, start: '16:00', end: '19:00' })),
});
/** ร่างเก่า (ก่อน Figma) มี subject/topic — ใช้ topic เป็นชื่อวิชา */
export const tutorFormFromDraft = (d: Partial<TutorForm> & { subject?: string }): TutorForm => {
  const f = { ...blankTutorForm(), ...d };
  if (!d.subjectName && d.topic) { f.subjectName = d.topic; f.topic = ''; }
  return f;
};
export const tutorFormOf = (p: TutorPostDetail): TutorForm => ({
  subjectName: p.subjectName || p.topic, topic: p.topic === (p.subjectName || p.topic) ? '' : p.topic, description: p.description, experience: p.experience,
  price: p.pricePerHour, mode: p.mode, place: p.place ?? '', tags: p.tags, coverUrl: p.coverUrl ?? '', durations: p.durations, flexible: p.flexibleDuration,
  availability: p.availability,
});
export const tutorBody = (f: TutorForm) => ({
  subjectName: f.subjectName.trim(), topic: f.topic.trim(), description: f.description.trim(), experience: f.experience.trim(), pricePerHour: f.price,
  mode: f.mode, place: f.place.trim(), tags: f.tags, coverUrl: f.coverUrl.trim(), flexibleDuration: f.flexible,
  durations: f.flexible ? [...TUTOR_RULES.DURATIONS] : f.durations, availability: f.availability,
});

export function tutorIssues(f: TutorForm, t: TFn): TutorIssue[] {
  const out: TutorIssue[] = [];
  const need = (field: TutorField, ok: boolean, name: string, message: string) => { if (!ok) out.push({ field, message, missing: name }); };
  need('subjectName', f.subjectName.trim().length >= 2, t('Subject', 'วิชา'), t('Add the subject you teach.', 'กรุณากรอกชื่อวิชา'));
  need('description', f.description.trim().length >= 20, t('Description', 'รายละเอียด'), t('Please add a description (at least 20 characters).', 'กรุณากรอกรายละเอียด (อย่างน้อย 20 ตัวอักษร)'));
  if (!Number.isFinite(f.price) || f.price < 0 || f.price > TUTOR_RULES.MAX_PRICE) out.push({ field: 'price', message: t(`Between 0 and ${TUTOR_RULES.MAX_PRICE} Coin.`, `ระหว่าง 0–${TUTOR_RULES.MAX_PRICE} เหรียญ`), missing: t('Price', 'ราคา') });
  if (f.coverUrl.trim() && !isCoverUrl(f.coverUrl)) out.push({ field: 'coverUrl', message: t('Upload an image or paste a link that starts with https://', 'อัปโหลดรูป หรือวางลิงก์ที่ขึ้นต้นด้วย https://') });
  const lens = f.flexible ? [...TUTOR_RULES.DURATIONS] : f.durations;
  if (!lens.length) out.push({ field: 'durations', message: t('Pick at least one lesson length.', 'เลือกความยาวคาบอย่างน้อย 1 แบบ') });
  if (!f.availability.length) out.push({ field: 'availability', message: t('Select at least one available time.', 'เลือกเวลาว่างอย่างน้อย 1 ช่วง'), missing: t('Availability', 'เวลาว่าง') });
  else if (lens.length && f.availability.some((w) => !lens.some((d) => toMin(w.end) - toMin(w.start) >= d))) out.push({ field: 'availability', message: t('Each block of time must fit at least one lesson.', 'แต่ละช่วงเวลาว่างต้องยาวพอสำหรับ 1 คาบ') });
  else if (f.availability.length > 21) out.push({ field: 'availability', message: t('Too many separate blocks — join some together.', 'ช่วงเวลาแยกกันมากเกินไป (สูงสุด 21 ช่วง)') });
  return out;
}
const toMin = (hm: string) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
const toHm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

type SetFn = <K extends keyof TutorForm>(k: K, v: TutorForm[K]) => void;
const chip = (on: boolean) => cx('rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors', on ? 'bg-primary text-white' : 'bg-lavender-soft text-primary hover:bg-lavender');

/** Figma: 02 Create Post /tutors/new */
export function TutorFields({ f, set, errOf }: { f: TutorForm; set: SetFn; errOf: (k: TutorField) => string | undefined }) {
  const { t, p } = useT();
  const fee = feeOf(usePolicy());
  const [tag, setTag] = useState('');
  const addTag = () => {
    const v = tag.trim().slice(0, 24);
    if (v && !f.tags.includes(v) && f.tags.length < TUTOR_RULES.MAX_TAGS) set('tags', [...f.tags, v]);
    setTag('');
  };
  const ex = Number.isFinite(f.price) && f.price > 0 ? tutorFee(f.price, fee) : null;
  return (
    <>
      <section className="space-y-3.5 rounded-[20px] bg-card p-5 shadow-card">
        <h2 className="text-sm font-extrabold">{t('Basic info', 'ข้อมูลพื้นฐาน')}</h2>
        <div className="flex flex-col gap-3 sm:flex-row">
          <F label={t('Subject', 'วิชา')} required error={errOf('subjectName')}>
            <div className={fieldBox(!!errOf('subjectName'))}>
              <input aria-label={t('Subject', 'วิชา')} className={bareInput} maxLength={80} value={f.subjectName} onChange={(e) => set('subjectName', e.target.value)} placeholder={t('Type the subject, e.g. Java', 'พิมพ์ชื่อวิชา เช่น ภาษา JAVA')} />
            </div>
          </F>
          <F label={t('Title (optional)', 'หัวข้อ (ไม่บังคับ)')} error={errOf('topic')}>
            <div className={fieldBox(false)}>
              <input aria-label={t('Title (optional)', 'หัวข้อ (ไม่บังคับ)')} className={bareInput} maxLength={80} value={f.topic} onChange={(e) => set('topic', e.target.value)} placeholder={t('Leave blank to use the subject name', 'หากเว้นว่าง จะใช้ชื่อวิชา')} />
            </div>
          </F>
        </div>
        <F label={t('Description', 'รายละเอียด')} required error={errOf('description')}>
          <textarea aria-label={t('Description', 'รายละเอียด')} maxLength={1500} value={f.description} onChange={(e) => set('description', e.target.value)}
            placeholder={t('What you teach, how you teach, what students get', 'สอนอะไร สอนแบบไหน ผู้เรียนจะได้อะไร')}
            className={cx(fieldBox(!!errOf('description')), 'h-24 resize-none items-start py-[11px] leading-[1.35] outline-none')} />
        </F>
        <div className="flex flex-col gap-3 sm:flex-row">
          <F label={t('Price / hour', 'ราคา / ชั่วโมง')} required error={errOf('price')}>
            <div className={fieldBox(!!errOf('price'))}>
              <input aria-label={t('Price per hour (Coin)', 'ราคาต่อชั่วโมง (เหรียญ)')} type="number" inputMode="numeric" min={0} max={TUTOR_RULES.MAX_PRICE} className={bareInput}
                value={Number.isFinite(f.price) ? f.price : ''} onChange={(e) => set('price', e.target.value === '' ? NaN : Number(e.target.value))} placeholder="200" />
              <span className="shrink-0 text-xs text-muted-foreground">{t('Coin / hr', 'เหรียญ / ชม.')}</span>
            </div>
          </F>
          <F label={t('Experience (optional)', 'ประสบการณ์ (ไม่บังคับ)')} error={errOf('experience')}>
            <div className={fieldBox(false)}>
              <input aria-label={t('Experience (optional)', 'ประสบการณ์ (ไม่บังคับ)')} className={bareInput} maxLength={300} value={f.experience} onChange={(e) => set('experience', e.target.value)} placeholder={t('e.g. 2 years tutoring', 'เช่น ติวมา 2 ปี')} />
            </div>
          </F>
        </div>
        {ex && <p className="text-xs font-bold text-indigo">{t(`e.g. 1 hr: ${f.price} − ${fee}% fee (${ex.fee}) = you get ${ex.net} Coin`, `ตัวอย่าง 1 ชม. : ${f.price} − ค่าธรรมเนียม ${fee}% (${ex.fee}) = คุณได้รับ ${ex.net} เหรียญ`)}</p>}
      </section>

      <section className="space-y-3 rounded-[20px] bg-card p-5 shadow-card">
        <h2 className="text-sm font-extrabold">{t('How you teach', 'รูปแบบการสอน')}</h2>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('How you teach', 'รูปแบบการสอน')}>
          {TUTOR_MODES.map((m) => <button key={m} type="button" role="radio" aria-checked={f.mode === m} onClick={() => set('mode', m)} className={chip(f.mode === m)}>{p(TUTOR_MODE_LABEL[m])}</button>)}
        </div>
        <p className="text-xs font-bold text-indigo">{t('Lesson length', 'ความยาวคาบ')}</p>
        <div className="flex flex-wrap gap-1.5">
          {TUTOR_RULES.DURATIONS.map((d) => {
            const on = !f.flexible && f.durations.includes(d);
            return (
              <button key={d} type="button" aria-pressed={on} className={chip(on)}
                onClick={() => { set('flexible', false); set('durations', f.flexible ? [d] : on ? f.durations.filter((x) => x !== d) : [...f.durations, d].sort((a, b) => a - b)); }}>
                {t(`${d} min`, `${d} นาที`)}
              </button>
            );
          })}
          <button type="button" aria-pressed={f.flexible} className={chip(f.flexible)} onClick={() => set('flexible', !f.flexible)}>{t('Student chooses', 'ตามผู้เรียนต้องการ')}</button>
        </div>
        <FieldError>{errOf('durations')}</FieldError>
        <F label={t('More info (optional)', 'ข้อมูลเพิ่มเติม (ไม่บังคับ)')} error={errOf('place')}>
          <div className={fieldBox(false)}>
            <input aria-label={t('More info (optional)', 'ข้อมูลเพิ่มเติม (ไม่บังคับ)')} className={bareInput} maxLength={150} value={f.place} onChange={(e) => set('place', e.target.value)} placeholder={t('Language, place or teaching conditions', 'ภาษา สถานที่ หรือเงื่อนไขการสอน')} />
          </div>
        </F>
      </section>

      <section className="space-y-3 rounded-[20px] bg-card p-5 shadow-card">
        <div>
          <h2 className="text-sm font-extrabold">{t('Available times', 'เวลาว่าง')}<Req /> · {t('every week, Bangkok time', 'ทุกสัปดาห์ เวลาไทย')}</h2>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{t('Click or drag to select · click again to clear', 'คลิกหรือลากเพื่อเลือก · คลิกซ้ำเพื่อยกเลิก')}</p>
        </div>
        <AvailabilityGrid value={f.availability} onChange={(v) => set('availability', v)} invalid={!!errOf('availability')} />
        <FieldError>{errOf('availability')}</FieldError>
      </section>

      <section className="space-y-3.5 rounded-[20px] bg-card p-5 shadow-card">
        <F label={t('Tags', 'แท็ก')}>
          <div className={cx(fieldBox(false), 'flex-wrap gap-1.5 py-2')}>
            {f.tags.map((x) => (
              <span key={x} className="flex items-center gap-1 rounded-full bg-lavender-soft px-2.5 py-0.5 text-[11px] font-bold text-primary">
                {x}<button type="button" aria-label={t(`Remove ${x}`, `ลบ ${x}`)} onClick={() => set('tags', f.tags.filter((y) => y !== x))}><X className="size-3" /></button>
              </span>
            ))}
            {f.tags.length < TUTOR_RULES.MAX_TAGS && (
              <input aria-label={t('Add a tag', 'เพิ่มแท็ก')} value={tag} onChange={(e) => setTag(e.target.value)} onBlur={addTag}
                onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ',') && !e.nativeEvent.isComposing) { e.preventDefault(); addTag(); } }}
                placeholder={t('+ Add, e.g. Python', '+ เพิ่ม เช่น Python')} className="min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
            )}
          </div>
        </F>
        <CoverField value={f.coverUrl} onChange={(u) => set('coverUrl', u)} error={errOf('coverUrl')} label={t('Image (optional)', 'รูปภาพ (ไม่บังคับ)')} />
      </section>
    </>
  );
}

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_FULL = [bi('Sun', 'อาทิตย์'), bi('Mon', 'จันทร์'), bi('Tue', 'อังคาร'), bi('Wed', 'พุธ'), bi('Thu', 'พฤหัสบดี'), bi('Fri', 'ศุกร์'), bi('Sat', 'เสาร์')];
const STEP = 30;

/** ช่วงเวลา → ช่อง 30 นาที */
function cellsOf(value: Availability): Set<string> {
  const out = new Set<string>();
  for (const w of value) for (let m = toMin(w.start); m < toMin(w.end); m += STEP) out.add(`${w.day}:${m}`);
  return out;
}
/** ช่อง 30 นาทีที่ติดกัน → ช่วงเวลา */
function rangesOf(cells: Set<string>): Availability {
  const out: Availability = [];
  for (const day of DAY_ORDER) {
    const mins = [...cells].filter((c) => c.startsWith(`${day}:`)).map((c) => Number(c.split(':')[1])).sort((a, b) => a - b);
    let start: number | null = null;
    mins.forEach((m, i) => {
      if (start === null) start = m;
      if (mins[i + 1] !== m + STEP) { out.push({ day, start: toHm(start), end: toHm(Math.min(m + STEP, 23 * 60 + 59)) }); start = null; }
    });
  }
  return out;
}

/** Figma: ตารางเวลาว่างรายสัปดาห์ (จันทร์–อาทิตย์ × ช่องละ 30 นาที) */
function AvailabilityGrid({ value, onChange, invalid }: { value: Availability; onChange: (v: Availability) => void; invalid: boolean }) {
  const { t, p } = useT();
  const cells = cellsOf(value);
  // ช่วงที่แสดง: 08:00–21:30 ตาม Figma · ขยายให้ครอบเวลาที่ตั้งไว้เดิม
  const first = Math.min(8 * 60, ...value.map((w) => toMin(w.start)));
  const last = Math.max(21 * 60 + STEP, ...value.map((w) => toMin(w.end)));
  const rows: number[] = [];
  for (let m = first - (first % STEP); m < last; m += STEP) rows.push(m);
  const drag = useRef<{ add: boolean } | null>(null);
  useEffect(() => { const up = () => { drag.current = null; }; window.addEventListener('pointerup', up); return () => window.removeEventListener('pointerup', up); }, []);
  const apply = (next: Set<string>) => onChange(rangesOf(next));
  const paint = (key: string, add: boolean) => { const n = new Set(cells); if (add) n.add(key); else n.delete(key); apply(n); };
  const wholeDay = (day: number) => {
    const n = new Set(cells); const all = rows.every((m) => n.has(`${day}:${m}`));
    rows.forEach((m) => (all ? n.delete(`${day}:${m}`) : n.add(`${day}:${m}`))); apply(n);
  };
  const copyMonday = () => {
    const mon = [...cells].filter((c) => c.startsWith('1:')).map((c) => Number(c.split(':')[1]));
    const n = new Set([...cells].filter((c) => c.startsWith('1:')));
    DAY_ORDER.filter((d) => d !== 1).forEach((d) => mon.forEach((m) => n.add(`${d}:${m}`))); apply(n);
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={copyMonday} className="rounded-full bg-lavender-soft px-3.5 py-1.5 text-xs font-bold text-primary hover:bg-lavender">{t('Copy Monday to every day', 'คัดลอกวันจันทร์ไปทุกวัน')}</button>
        <button type="button" onClick={() => onChange([])} className="rounded-full bg-lavender-soft px-3.5 py-1.5 text-xs font-bold text-primary hover:bg-lavender">{t('Clear all', 'ล้างทั้งหมด')}</button>
      </div>
      <div className={cx('overflow-x-auto rounded-xl', invalid && 'ring-1 ring-destructive')}>
        <div role="grid" aria-label={t('Weekly available times', 'ตารางเวลาว่างรายสัปดาห์')} className="grid min-w-[360px] select-none grid-cols-[38px_repeat(7,minmax(0,1fr))] gap-x-[3px] gap-y-[3px]">
          <span />
          {DAY_ORDER.map((d) => (
            <div key={d} className="space-y-1 text-center">
              <p className="text-[11px] font-bold">{p(DAY_FULL[d])}</p>
              <button type="button" onClick={() => wholeDay(d)} className="w-full rounded-md bg-lavender-soft py-0.5 text-[10px] font-bold text-primary hover:bg-lavender">{t('All day', 'เลือกทั้งวัน')}</button>
            </div>
          ))}
          {rows.map((m) => (
            <Fragment key={m}>
              <span className="pr-1 text-right text-[10px] leading-[18px] text-muted-foreground">{toHm(m)}</span>
              {DAY_ORDER.map((d) => {
                const key = `${d}:${m}`; const on = cells.has(key);
                return (
                  <button key={key} type="button" role="gridcell" aria-selected={on} aria-label={`${p(DAY_FULL[d])} ${toHm(m)}–${toHm(m + STEP)}`}
                    onPointerDown={(e) => { e.preventDefault(); drag.current = { add: !on }; paint(key, !on); }}
                    onPointerEnter={() => { if (drag.current && cells.has(key) !== drag.current.add) paint(key, drag.current.add); }}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); paint(key, !on); } }}
                    className={cx('h-[18px] rounded-[4px] outline-offset-1', on ? 'bg-primary' : 'bg-[#ecebf3] hover:bg-lavender')} />
                );
              })}
            </Fragment>
          ))}
        </div>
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

export function DepositNote() {
  const { t } = useT();
  return (
    <p className="flex items-start gap-2 rounded-[14px] bg-lavender-soft p-3 text-xs text-indigo">
      <BookOpen className="mt-0.5 size-4 shrink-0 text-primary" />
      <span>{t(`Students pay a ${TUTOR_RULES.DEPOSIT_PERCENT}% deposit through TEMBO when they book, and the rest through TEMBO after the lesson. TEMBO pays you minus the platform fee. Your post goes public after an admin approves it.`, `ผู้เรียนชำระมัดจำ ${TUTOR_RULES.DEPOSIT_PERCENT}% ผ่าน TEMBO ตอนจอง และชำระยอดคงเหลือผ่าน TEMBO หลังเรียนเสร็จ (TEMBO จ่ายให้คุณหลังหักค่าธรรมเนียมแพลตฟอร์ม) · โพสต์จะแสดงต่อสาธารณะหลังแอดมินตรวจสอบและอนุมัติ`)}</span>
    </p>
  );
}
