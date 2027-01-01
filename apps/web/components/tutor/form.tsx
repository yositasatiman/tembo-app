'use client';
import { ReactNode, useState } from 'react';
import { BookOpen, Clock3, Coins, ImageIcon, MapPin, Plus, X } from 'lucide-react';
import {
  TUTOR_MODE_LABEL, TUTOR_MODES, TUTOR_RULES, TUTOR_SUBJECT_LABEL, TUTOR_SUBJECTS, WEEKDAY_LABEL, tutorFee,
  type Availability, type TutorMode, type TutorPostDetail, type TutorSubject, isCoverUrl } from '@tembo/shared';
import { CoverField } from '@/components/image/cover-field';
import { bareInput, FieldError, fieldBox, Req, Select } from '@/components/form';
import { cx } from '@/components/ui';
import { useT, type TFn } from '@/lib/i18n';
import { feeOf, usePolicy } from '@/lib/policy';

export interface TutorForm {
  subject: TutorSubject | ''; topic: string; description: string; experience: string; price: number;
  mode: TutorMode; place: string; tags: string[]; coverUrl: string; durations: number[]; availability: Availability;
}
export type TutorField = 'subject' | 'topic' | 'description' | 'experience' | 'price' | 'place' | 'coverUrl' | 'durations' | 'availability';
export interface TutorIssue { field: TutorField; message: string; missing?: string }

export const blankTutorForm = (): TutorForm => ({
  subject: '', topic: '', description: '', experience: '', price: 200, mode: 'ONLINE', place: '', tags: [], coverUrl: '', durations: [60],
  availability: [1, 3, 5].map((day) => ({ day, start: '16:00', end: '19:00' })),
});
export const tutorFormOf = (p: TutorPostDetail): TutorForm => ({
  subject: p.subject, topic: p.topic, description: p.description, experience: p.experience, price: p.pricePerHour, mode: p.mode,
  place: p.place ?? '', tags: p.tags, coverUrl: p.coverUrl ?? '', durations: p.durations, availability: p.availability,
});
export const tutorBody = (f: TutorForm) => ({
  subject: f.subject, topic: f.topic.trim(), description: f.description.trim(), experience: f.experience.trim(), pricePerHour: f.price,
  mode: f.mode, place: f.mode === 'ONLINE' ? '' : f.place.trim(), tags: f.tags, coverUrl: f.coverUrl.trim(), durations: f.durations, availability: f.availability,
});

export function tutorIssues(f: TutorForm, t: TFn): TutorIssue[] {
  const out: TutorIssue[] = [];
  const need = (field: TutorField, ok: boolean, name: string, message: string) => { if (!ok) out.push({ field, message, missing: name }); };
  need('subject', !!f.subject, t('Subject', 'วิชา'), t('Select a subject.', 'กรุณาเลือกวิชา'));
  need('topic', f.topic.trim().length >= 3, t('Topic', 'หัวข้อ'), t('Add a topic (at least 3 characters).', 'กรอกหัวข้อที่สอน (อย่างน้อย 3 ตัวอักษร)'));
  need('description', f.description.trim().length >= 20, t('Description', 'รายละเอียด'), t('Tell students a bit more (at least 20 characters).', 'เล่ารายละเอียดอย่างน้อย 20 ตัวอักษร'));
  need('experience', f.experience.trim().length >= 2, t('Experience', 'ประสบการณ์'), t('Add your experience.', 'กรอกประสบการณ์'));
  if (!Number.isFinite(f.price) || f.price < 0 || f.price > TUTOR_RULES.MAX_PRICE) out.push({ field: 'price', message: t(`Between 0 and ${TUTOR_RULES.MAX_PRICE} Coin.`, `ระหว่าง 0–${TUTOR_RULES.MAX_PRICE} เหรียญ`), missing: t('Price', 'ราคา') });
  if (f.mode !== 'ONLINE' && f.place.trim().length < 2) out.push({ field: 'place', message: t('Where do you meet students?', 'กรอกสถานที่สอน'), missing: t('Place', 'สถานที่') });
  if (f.coverUrl.trim() && !isCoverUrl(f.coverUrl)) out.push({ field: 'coverUrl', message: t('Upload an image or paste a link that starts with https://', 'อัปโหลดรูป หรือวางลิงก์ที่ขึ้นต้นด้วย https://') });
  if (!f.durations.length) out.push({ field: 'durations', message: t('Pick at least one lesson length.', 'เลือกความยาวคาบอย่างน้อย 1 แบบ') });
  if (!f.availability.length) out.push({ field: 'availability', message: t('Add at least one available time.', 'เพิ่มเวลาว่างอย่างน้อย 1 ช่วง'), missing: t('Availability', 'เวลาว่าง') });
  else if (f.availability.some((w) => w.start >= w.end)) out.push({ field: 'availability', message: t('Each end time must be after its start time.', 'เวลาจบต้องหลังเวลาเริ่ม') });
  else if (f.availability.some((w) => !f.durations.some((d) => toMin(w.end) - toMin(w.start) >= d))) out.push({ field: 'availability', message: t('Each time range must fit at least one lesson.', 'แต่ละช่วงเวลาต้องยาวพอสำหรับ 1 คาบ') });
  return out;
}
const toMin = (hm: string) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };

type SetFn = <K extends keyof TutorForm>(k: K, v: TutorForm[K]) => void;

/** Figma: TUTOR / Create Post */
export function TutorFields({ f, set, errOf }: { f: TutorForm; set: SetFn; errOf: (k: TutorField) => string | undefined }) {
  const { t, p } = useT();
  const fee = feeOf(usePolicy());
  const [tag, setTag] = useState('');
  const addTag = () => {
    const v = tag.trim().slice(0, 24);
    if (v && !f.tags.includes(v) && f.tags.length < TUTOR_RULES.MAX_TAGS) set('tags', [...f.tags, v]);
    setTag('');
  };
  return (
    <>
      <section className="space-y-3.5 rounded-[20px] bg-card p-4 shadow-card">
        <div className="flex gap-2">
          <F label={t('Subject', 'วิชา')} required error={errOf('subject')}>
            <Select label={t('Subject', 'วิชา')} placeholder={t('Add a subject', 'เลือกวิชา')} invalid={!!errOf('subject')} value={f.subject || null}
              options={TUTOR_SUBJECTS.map((s) => ({ value: s, label: p(TUTOR_SUBJECT_LABEL[s]) }))} onChange={(v) => set('subject', v)} />
          </F>
          <F label={t('Topic', 'หัวข้อ')} required error={errOf('topic')}>
            <div className={fieldBox(!!errOf('topic'))}>
              <input aria-label={t('Topic', 'หัวข้อ')} className={bareInput} maxLength={80} value={f.topic} onChange={(e) => set('topic', e.target.value)} placeholder={t('e.g. Calculus 1', 'เช่น แคลคูลัส 1')} />
            </div>
          </F>
        </div>
        <F label={t('Description', 'รายละเอียด')} required error={errOf('description')}>
          <textarea aria-label={t('Description', 'รายละเอียด')} maxLength={1500} value={f.description} onChange={(e) => set('description', e.target.value)}
            placeholder={t('What you teach, how you teach, what students get', 'สอนอะไร สอนแบบไหน ผู้เรียนจะได้อะไร')}
            className={cx(fieldBox(!!errOf('description')), 'h-24 resize-none items-start py-[11px] leading-[1.35] outline-none')} />
        </F>
        <div className="flex gap-2">
          <F label={t('Experience', 'ประสบการณ์')} required error={errOf('experience')}>
            <div className={fieldBox(!!errOf('experience'))}>
              <input aria-label={t('Experience', 'ประสบการณ์')} className={bareInput} maxLength={300} value={f.experience} onChange={(e) => set('experience', e.target.value)} placeholder={t('e.g. 2 years tutoring', 'เช่น ติวมา 2 ปี')} />
            </div>
          </F>
          <F label={t('Price / hour', 'ราคา / ชั่วโมง')} required error={errOf('price')}>
            <div className={fieldBox(!!errOf('price'))}>
              <Coins className="size-[17px] shrink-0 text-muted-foreground" />
              <input aria-label={t('Price per hour (Coin)', 'ราคาต่อชั่วโมง (เหรียญ)')} type="number" inputMode="numeric" min={0} max={TUTOR_RULES.MAX_PRICE} className={bareInput}
                value={Number.isFinite(f.price) ? f.price : ''} onChange={(e) => set('price', e.target.value === '' ? NaN : Number(e.target.value))} />
            </div>
          </F>
        </div>
        <p className="-mt-1.5 text-[11px] text-muted-foreground">{t(`Students pay a ${TUTOR_RULES.DEPOSIT_PERCENT}% deposit when they book and the rest after the lesson, all through TEMBO. You receive it minus the ${fee}% platform fee.`, `ผู้เรียนชำระมัดจำ ${TUTOR_RULES.DEPOSIT_PERCENT}% ตอนจอง และชำระส่วนที่เหลือหลังเรียน ผ่าน TEMBO ทั้งหมด คุณได้รับเงินหลังหักค่าธรรมเนียมแพลตฟอร์ม ${fee}%`)}{Number.isFinite(f.price) && f.price > 0 && <b className="block text-indigo">{t(`e.g. 1 hour: ${f.price} − ${tutorFee(f.price, fee).fee} fee = you get ${tutorFee(f.price, fee).net} Coin`, `ตัวอย่าง 1 ชม.: ${f.price} − ค่าธรรมเนียม ${tutorFee(f.price, fee).fee} = คุณได้รับ ${tutorFee(f.price, fee).net} เหรียญ`)}</b>}</p>
      </section>

      <section className="space-y-3.5 rounded-[20px] bg-card p-4 shadow-card">
        <h2 className="text-sm font-extrabold">{t('How you teach', 'รูปแบบการสอน')}</h2>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t('Format', 'รูปแบบ')}>
          {TUTOR_MODES.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={f.mode === m} onClick={() => set('mode', m)}
              className={cx('rounded-full px-3 py-1.5 text-xs font-bold', f.mode === m ? 'bg-primary text-white' : 'bg-lavender-soft text-primary')}>{p(TUTOR_MODE_LABEL[m])}</button>
          ))}
        </div>
        {f.mode !== 'ONLINE' && (
          <F label={t('Where you meet', 'สถานที่สอน')} required error={errOf('place')}>
            <div className={fieldBox(!!errOf('place'))}>
              <MapPin className="size-[17px] shrink-0 text-muted-foreground" />
              <input aria-label={t('Where you meet', 'สถานที่สอน')} className={bareInput} maxLength={150} value={f.place} onChange={(e) => set('place', e.target.value)} placeholder={t('e.g. Engineering library, CMU', 'เช่น ห้องสมุดคณะวิศวะ มช.')} />
            </div>
          </F>
        )}
        <F label={t('Lesson length', 'ความยาวคาบ')} required error={errOf('durations')}>
          <div className="flex flex-wrap gap-1.5">
            {TUTOR_RULES.DURATIONS.map((d) => (
              <button key={d} type="button" aria-pressed={f.durations.includes(d)}
                onClick={() => set('durations', f.durations.includes(d) ? f.durations.filter((x) => x !== d) : [...f.durations, d].sort((a, b) => a - b))}
                className={cx('rounded-full px-3 py-1.5 text-xs font-bold', f.durations.includes(d) ? 'bg-primary text-white' : 'bg-lavender-soft text-primary')}>
                {t(`${d} min`, `${d} นาที`)}
              </button>
            ))}
          </div>
        </F>
      </section>

      <section className="space-y-3 rounded-[20px] bg-card p-4 shadow-card">
        <h2 className="text-sm font-extrabold">{t('Availability', 'เวลาว่าง')}<Req /> <span className="text-[11px] font-normal text-muted-foreground">{t('every week · Bangkok time', 'ทุกสัปดาห์ · เวลาไทย')}</span></h2>
        <AvailabilityEditor value={f.availability} onChange={(v) => set('availability', v)} invalid={!!errOf('availability')} />
        <FieldError>{errOf('availability')}</FieldError>
      </section>

      <section className="space-y-3.5 rounded-[20px] bg-card p-4 shadow-card">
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

/** เวลาว่างประจำสัปดาห์ — แต่ละวันเพิ่มได้หลายช่วง */
function AvailabilityEditor({ value, onChange, invalid }: { value: Availability; onChange: (v: Availability) => void; invalid: boolean }) {
  const { t, p } = useT();
  const order = [1, 2, 3, 4, 5, 6, 0];
  const update = (i: number, k: 'start' | 'end', v: string) => onChange(value.map((w, j) => (j === i ? { ...w, [k]: v } : w)));
  return (
    <div className={cx('divide-y divide-border/60 rounded-2xl border', invalid ? 'border-destructive' : 'border-border/60')}>
      {order.map((day) => {
        const rows = value.map((w, i) => ({ w, i })).filter((x) => x.w.day === day);
        return (
          <div key={day} className="flex items-start gap-2 px-3 py-2">
            <button type="button" aria-pressed={rows.length > 0}
              onClick={() => onChange(rows.length ? value.filter((w) => w.day !== day) : [...value, { day, start: '16:00', end: '19:00' }])}
              className={cx('mt-1 w-11 shrink-0 rounded-full py-1 text-xs font-bold', rows.length ? 'bg-primary text-white' : 'bg-muted text-muted-foreground')}>{p(WEEKDAY_LABEL[day])}</button>
            <div className="min-w-0 flex-1 space-y-1.5">
              {!rows.length && <p className="pt-1.5 text-xs text-muted-foreground">{t('Not available', 'ไม่ว่าง')}</p>}
              {rows.map(({ w, i }) => (
                <div key={i} className="flex items-center gap-1.5">
                  <Clock3 className="size-3.5 shrink-0 text-muted-foreground" />
                  <input type="time" step={1800} aria-label={t('From', 'ตั้งแต่')} value={w.start} onChange={(e) => update(i, 'start', e.target.value)} className="min-w-0 flex-1 rounded-lg border border-border bg-card px-2 py-1 text-sm" />
                  <span className="text-xs text-muted-foreground">–</span>
                  <input type="time" step={1800} aria-label={t('To', 'ถึง')} value={w.end} onChange={(e) => update(i, 'end', e.target.value)} className="min-w-0 flex-1 rounded-lg border border-border bg-card px-2 py-1 text-sm" />
                  <button type="button" aria-label={t('Remove', 'ลบ')} onClick={() => onChange(value.filter((_, j) => j !== i))} className="rounded-full p-1 text-muted-foreground hover:bg-lavender-soft"><X className="size-4" /></button>
                </div>
              ))}
              {rows.length > 0 && rows.length < 3 && (
                <button type="button" onClick={() => onChange([...value, { day, start: '19:00', end: '21:00' }])} className="flex items-center gap-1 text-[11px] font-bold text-primary"><Plus className="size-3" />{t('Add time', 'เพิ่มช่วงเวลา')}</button>
              )}
            </div>
          </div>
        );
      })}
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
