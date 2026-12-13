'use client';
import { ReactNode } from 'react';
import { Clock3, Coins, ImageIcon, Link2, Lock, MapPin, Shapes, UserRound, Users } from 'lucide-react';
import {
  EVENT_CATEGORIES, EVENT_CATEGORY_LABEL, EVENT_RULES, FACULTIES, facultyLabel, INTERESTS, interestLabel, quoteEvent, STUDY_YEARS,
  type EventCategory, type EventDetail, type EventSummary, type UpdateEventInput,
} from '@tembo/shared';
import { CoinWord, useT, type TFn } from '@/lib/i18n';
import { bareInput, DateField, FieldError, fieldBox, Req, Select } from '@/components/form';
import { cx } from '@/components/ui';
import { EventCover } from './cover';
import { useMe } from '@/components/shell';
import { usePolicy } from '@/lib/policy';

/** ค่าในฟอร์มกิจกรรม (ใช้ทั้งหน้าสร้าง หน้าแก้ไข และฉบับร่าง) — วันที่ YYYY-MM-DD, เวลา HH:MM ตามเวลาเครื่อง */
export interface EventForm {
  title: string; hostName: string; category: EventCategory | ''; description: string; tags: string[]; coverUrl: string;
  location: string; startDay: string; startTime: string; endDay: string; endTime: string;
  limitClose: boolean; closeDay: string; closeTime: string;
  limited: boolean; capacity: number; registrationUrl: string;
  faculties: string[]; years: number[];
  withReward: boolean; reward: number; slots: number;
  /** Request Support: เหรียญที่ขอให้แอดมินสนับสนุนรางวัล (0 = ไม่ขอ) */
  support: number; supportReason: string;
}
export type EventField = 'title' | 'hostName' | 'category' | 'description' | 'coverUrl' | 'location' | 'start' | 'end' | 'close'
  | 'capacity' | 'registrationUrl' | 'reward' | 'slots';
export interface EventIssue { field: EventField; message: string; missing?: string }

const pad = (n: number) => String(n).padStart(2, '0');
const dayOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeOf = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
/** รวมวันที่ + เวลา (เวลาเครื่องผู้ใช้) → Date; ไม่ครบ = null */
export const joinDT = (day: string, time: string) => {
  if (!day || !/^\d{2}:\d{2}$/.test(time)) return null;
  const d = new Date(`${day}T${time}:00`);
  return Number.isNaN(d.getTime()) ? null : d;
};
const isUrl = (u: string) => /^https:\/\/\S+\.\S+/.test(u.trim());

export function blankEventForm(): EventForm {
  const start = new Date(Date.now() + 7 * 86_400_000);
  return {
    title: '', hostName: '', category: '', description: '', tags: [], coverUrl: '',
    location: '', startDay: dayOf(start), startTime: '17:00', endDay: dayOf(start), endTime: '20:00',
    limitClose: false, closeDay: '', closeTime: '12:00',
    limited: true, capacity: 50, registrationUrl: '', faculties: [], years: [],
    withReward: false, reward: 5, slots: 20, support: 0, supportReason: '',
  };
}

export function eventFormOf(e: EventDetail): EventForm {
  const s = new Date(e.startsAt); const en = new Date(e.endsAt); const c = e.registrationClosesAt ? new Date(e.registrationClosesAt) : null;
  return {
    title: e.title, hostName: e.hostName, category: e.category, description: e.description, tags: e.tags, coverUrl: e.coverUrl ?? '',
    location: e.location, startDay: dayOf(s), startTime: timeOf(s), endDay: dayOf(en), endTime: timeOf(en),
    limitClose: !!c, closeDay: c ? dayOf(c) : '', closeTime: c ? timeOf(c) : '12:00',
    limited: e.capacity !== null, capacity: e.capacity ?? Math.max(50, e.registeredCount), registrationUrl: e.registrationUrl ?? '',
    faculties: e.eligibleFaculties, years: e.eligibleYears,
    withReward: e.rewardPerCheckIn > 0, reward: e.rewardPerCheckIn || 5, slots: e.rewardSlots || 20, support: 0, supportReason: '',
  };
}

/** ข้อมูลที่ส่งตอนสร้าง */
export function createBody(f: EventForm) {
  return {
    title: f.title.trim(), hostName: f.hostName.trim(), category: f.category, description: f.description.trim(), tags: f.tags,
    coverUrl: f.coverUrl.trim(), location: f.location.trim(),
    startsAt: joinDT(f.startDay, f.startTime)?.toISOString(), endsAt: joinDT(f.endDay, f.endTime)?.toISOString(),
    registrationClosesAt: f.limitClose ? joinDT(f.closeDay, f.closeTime)?.toISOString() ?? null : null,
    capacity: f.limited ? f.capacity : null, registrationUrl: f.registrationUrl.trim(),
    eligibleFaculties: f.faculties, eligibleYears: f.years,
    rewardPerCheckIn: f.withReward ? f.reward : 0, rewardSlots: f.withReward ? f.slots : 0,
    supportAmount: f.withReward ? f.support || 0 : 0, supportReason: f.withReward && f.support ? f.supportReason.trim() : '',
  };
}

/** ส่งเฉพาะช่องที่เปลี่ยน (หน้าแก้ไข) */
export function updateBody(f: EventForm, o: EventForm): UpdateEventInput {
  const out: UpdateEventInput = {};
  const same = (a: unknown[], b: unknown[]) => [...a].sort().join() === [...b].sort().join();
  if (f.title.trim() !== o.title) out.title = f.title.trim();
  if (f.hostName.trim() !== o.hostName) out.hostName = f.hostName.trim();
  if (f.category !== o.category && f.category) out.category = f.category;
  if (f.description.trim() !== o.description) out.description = f.description.trim();
  if (!same(f.tags, o.tags)) out.tags = f.tags as UpdateEventInput['tags'];
  if (f.coverUrl.trim() !== o.coverUrl) out.coverUrl = f.coverUrl.trim();
  if (f.location.trim() !== o.location) out.location = f.location.trim();
  const s = joinDT(f.startDay, f.startTime); const e = joinDT(f.endDay, f.endTime);
  if (s && s.getTime() !== joinDT(o.startDay, o.startTime)?.getTime()) out.startsAt = s;
  if (e && e.getTime() !== joinDT(o.endDay, o.endTime)?.getTime()) out.endsAt = e;
  const c = f.limitClose ? joinDT(f.closeDay, f.closeTime) : null;
  const oc = o.limitClose ? joinDT(o.closeDay, o.closeTime) : null;
  if ((c?.getTime() ?? null) !== (oc?.getTime() ?? null)) out.registrationClosesAt = c;
  const cap = f.limited ? f.capacity : null; const ocap = o.limited ? o.capacity : null;
  if (cap !== ocap) out.capacity = cap;
  if (f.registrationUrl.trim() !== o.registrationUrl) out.registrationUrl = f.registrationUrl.trim();
  if (!same(f.faculties, o.faculties)) out.eligibleFaculties = f.faculties as UpdateEventInput['eligibleFaculties'];
  if (!same(f.years, o.years)) out.eligibleYears = f.years;
  return out;
}

/** ตรวจฟอร์ม — missing = ชื่อช่องที่ยังไม่กรอก (รวมเป็นข้อความเดียวในสรุปด้านล่าง) */
export function eventIssues(f: EventForm, t: TFn, ctx: { mode: 'create' | 'edit'; balance: number; postFee?: number; registeredCount?: number; rewardSlots?: number; startChanged?: boolean }): EventIssue[] {
  const out: EventIssue[] = [];
  const need = (field: EventField, ok: boolean, name: string, message: string) => { if (!ok) out.push({ field, message, missing: name }); };
  need('title', !!f.title.trim(), t('Event name', 'ชื่อกิจกรรม'), t('Event name is required.', 'กรุณากรอกชื่อกิจกรรม'));
  if (f.title.trim() && f.title.trim().length < 3) out.push({ field: 'title', message: t('Use at least 3 characters.', 'ชื่อต้องมีอย่างน้อย 3 ตัวอักษร') });
  need('hostName', !!f.hostName.trim(), t('Organizer', 'ผู้จัด'), t('Enter the organizer name.', 'กรุณากรอกชื่อผู้จัด'));
  need('category', !!f.category, t('Category', 'ประเภท'), t('Select a category.', 'กรุณาเลือกประเภท'));
  need('description', !!f.description.trim(), t('Description', 'รายละเอียด'), t('Add a short description.', 'กรุณากรอกรายละเอียด'));
  if (f.description.trim() && f.description.trim().length < 10) out.push({ field: 'description', message: t('Use at least 10 characters.', 'รายละเอียดอย่างน้อย 10 ตัวอักษร') });
  if (f.coverUrl.trim() && !isUrl(f.coverUrl)) out.push({ field: 'coverUrl', message: t('The image link must start with https://', 'ลิงก์รูปต้องขึ้นต้นด้วย https://') });
  need('location', !!f.location.trim(), t('Location', 'สถานที่'), t('Enter the location.', 'กรุณากรอกสถานที่'));
  const s = joinDT(f.startDay, f.startTime); const e = joinDT(f.endDay, f.endTime);
  need('start', !!s, t('Start', 'เวลาเริ่ม'), t('Enter the start date and time.', 'กรุณากรอกวันและเวลาเริ่ม'));
  need('end', !!e, t('End', 'เวลาจบ'), t('Enter the end date and time.', 'กรุณากรอกวันและเวลาจบ'));
  const now = Date.now();
  if (s && (ctx.mode === 'create' || ctx.startChanged)) {
    if (s.getTime() < now + 3_600_000) out.push({ field: 'start', message: t('Start at least 1 hour from now.', 'เวลาเริ่มต้องอยู่ในอนาคตอย่างน้อย 1 ชั่วโมง') });
    else if (s.getTime() > now + EVENT_RULES.MAX_DAYS_AHEAD * 86_400_000) out.push({ field: 'start', message: t(`Up to ${EVENT_RULES.MAX_DAYS_AHEAD} days ahead.`, `ล่วงหน้าได้ไม่เกิน ${EVENT_RULES.MAX_DAYS_AHEAD} วัน`) });
  }
  if (s && e) {
    if (e <= s) out.push({ field: 'end', message: t('End after the start time.', 'เวลาจบต้องหลังเวลาเริ่ม') });
    else if (e.getTime() - s.getTime() > EVENT_RULES.MAX_DURATION_HOURS * 3_600_000) out.push({ field: 'end', message: t(`Up to ${EVENT_RULES.MAX_DURATION_HOURS} hours long.`, `ยาวได้ไม่เกิน ${EVENT_RULES.MAX_DURATION_HOURS} ชั่วโมง`) });
  }
  if (f.limitClose) {
    const c = joinDT(f.closeDay, f.closeTime);
    if (!c) out.push({ field: 'close', message: t('Enter the registration deadline.', 'กรุณากรอกวันปิดรับสมัคร'), missing: t('Registration deadline', 'วันปิดรับสมัคร') });
    else if (c.getTime() <= now) out.push({ field: 'close', message: t('The deadline must be in the future.', 'วันปิดรับสมัครต้องอยู่ในอนาคต') });
    else if (s && c > s) out.push({ field: 'close', message: t('Close registration before the event starts.', 'ต้องปิดรับสมัครก่อนกิจกรรมเริ่ม') });
  }
  if (f.limited) {
    if (!Number.isFinite(f.capacity) || f.capacity < 1) out.push({ field: 'capacity', message: t('Enter how many people can join.', 'กรุณากรอกจำนวนที่รับ'), missing: t('Spots', 'จำนวนที่รับ') });
    else if (f.capacity > EVENT_RULES.MAX_CAPACITY) out.push({ field: 'capacity', message: t(`Up to ${EVENT_RULES.MAX_CAPACITY}.`, `ไม่เกิน ${EVENT_RULES.MAX_CAPACITY} คน`) });
    else if (ctx.registeredCount && f.capacity < ctx.registeredCount) out.push({ field: 'capacity', message: t(`${ctx.registeredCount} people already registered.`, `มีผู้ลงทะเบียนแล้ว ${ctx.registeredCount} คน`) });
    else if (ctx.rewardSlots && f.capacity < ctx.rewardSlots) out.push({ field: 'capacity', message: t(`At least the ${ctx.rewardSlots} reward slots.`, `ต้องไม่น้อยกว่าจำนวนคนที่ได้รางวัล (${ctx.rewardSlots})`) });
  }
  if (f.registrationUrl.trim() && !isUrl(f.registrationUrl)) out.push({ field: 'registrationUrl', message: t('The form link must start with https://', 'ลิงก์ฟอร์มต้องขึ้นต้นด้วย https://') });
  if (ctx.mode === 'create' && f.withReward) {
    if (!Number.isFinite(f.reward) || f.reward < 1 || f.reward > EVENT_RULES.MAX_REWARD) out.push({ field: 'reward', message: t(`Between 1 and ${EVENT_RULES.MAX_REWARD} Coin.`, `ระหว่าง 1–${EVENT_RULES.MAX_REWARD} เหรียญ`) });
    if (!Number.isFinite(f.slots) || f.slots < 1) out.push({ field: 'slots', message: t('Enter how many people get the reward.', 'ระบุจำนวนคนที่ได้รางวัล') });
    else if (f.limited && Number.isFinite(f.capacity) && f.slots > f.capacity) out.push({ field: 'slots', message: t('Cannot be more than the spots.', 'ต้องไม่เกินจำนวนที่รับ') });
    else if (Number.isFinite(f.reward) && quoteEvent({ rewardPerCheckIn: f.reward, rewardSlots: f.slots, postFee: ctx.postFee }).total - (f.support || 0) > ctx.balance) out.push({ field: 'slots', message: t('Not enough Coin for this reward.', 'เหรียญไม่พอสำหรับรางวัลนี้') });
  } else if (ctx.mode === 'create' && (ctx.postFee ?? 0) > ctx.balance) {
    out.push({ field: 'title', message: t(`You need ${ctx.postFee} Coin for the posting fee.`, `ต้องมี ${ctx.postFee} เหรียญสำหรับค่าโพสต์`) });
  }
  return out;
}

/** รวมข้อผิดพลาดเป็นข้อความเดียว: "กรุณากรอก: A, B" + ข้อความอื่น */
export function issueSummary(issues: EventIssue[], t: TFn) {
  const missing = issues.filter((i) => i.missing).map((i) => i.missing!);
  return [...(missing.length ? [t(`Please fill in: ${missing.join(', ')}`, `กรุณากรอก: ${missing.join(', ')}`)] : []), ...issues.filter((i) => !i.missing).map((i) => i.message)];
}

/** การ์ดตัวอย่างจากค่าในฟอร์ม (ก่อนโพสต์) */
export function previewSummary(f: EventForm): EventSummary {
  const s = joinDT(f.startDay, f.startTime) ?? new Date(); const e = joinDT(f.endDay, f.endTime) ?? s;
  return {
    id: 'preview', title: f.title.trim() || '—', hostName: f.hostName.trim() || '—', category: (f.category || 'CLUB') as EventCategory, tags: f.tags,
    coverUrl: isUrl(f.coverUrl) ? f.coverUrl.trim() : null, location: f.location.trim() || '—', startsAt: s.toISOString(), endsAt: e.toISOString(),
    capacity: f.limited ? f.capacity : null, registeredCount: 0, isFull: false, rewardPerCheckIn: f.withReward ? f.reward : 0, rewardsLeft: f.withReward ? f.slots : 0,
    status: 'PUBLISHED', isOrganizer: false, myStatus: null, myCheckedIn: false, myCancelled: false, saved: false, createdAt: new Date().toISOString(),
    registrationClosesAt: null, registrationClosed: false, eligibleFaculties: f.faculties, eligibleYears: f.years,
  };
}

type SetFn = <K extends keyof EventForm>(k: K, v: EventForm[K]) => void;

/** ช่องกรอกทั้งหมด (Figma: FEED / Create Post — การ์ด, * แดง, ข้อความเตือนใต้ช่อง) */
export function EventFields({ f, set, errOf, mode, locked }: { f: EventForm; set: SetFn; errOf: (k: EventField) => string | undefined; mode: 'create' | 'edit'; locked?: ReactNode }) {
  const { t, p } = useT();
  const { me } = useMe();
  const policy = usePolicy();
  const a = policy?.allowance;
  const q = quoteEvent({ rewardPerCheckIn: f.withReward ? f.reward || 0 : 0, rewardSlots: f.withReward ? f.slots || 0 : 0, postFee: a?.nextFee ?? 0 });
  const supportCap = policy && a?.verified ? Math.max(0, Math.min(policy.support.maxPerPost, policy.support.maxPerParticipant * (f.slots || 0), policy.support.remaining, q.rewardPool)) : 0;
  const support = Math.min(f.support || 0, supportCap);
  return (
    <>
      <section className="space-y-3.5 rounded-[20px] bg-card p-4 shadow-card">
        <F label={t('Event name', 'ชื่อกิจกรรม')} required error={errOf('title')}>
          <div className={fieldBox(!!errOf('title'))}>
            <input aria-label={t('Event name', 'ชื่อกิจกรรม')} aria-invalid={!!errOf('title') || undefined} className={bareInput} maxLength={120} value={f.title}
              onChange={(e) => set('title', e.target.value)} placeholder={t('Add a clear title', 'ตั้งชื่อให้ชัดเจน')} />
          </div>
        </F>
        <F label={t('Organizer', 'ผู้จัด')} required error={errOf('hostName')}>
          <div className={fieldBox(!!errOf('hostName'))}>
            <UserRound className="size-[17px] shrink-0 text-muted-foreground" />
            <input aria-label={t('Organizer', 'ผู้จัด')} aria-invalid={!!errOf('hostName') || undefined} className={bareInput} maxLength={80} value={f.hostName}
              onChange={(e) => set('hostName', e.target.value)} placeholder={t('Club, faculty or unit, e.g. CMU Student Union', 'ชมรม คณะ หรือหน่วยงาน เช่น สโมสรนักศึกษา มช.')} />
          </div>
        </F>
        <F label={t('Description', 'รายละเอียด')} required error={errOf('description')}>
          <textarea aria-label={t('Description', 'รายละเอียด')} aria-invalid={!!errOf('description') || undefined} maxLength={3000} value={f.description}
            onChange={(e) => set('description', e.target.value)} placeholder={t('What happens, who can join, what to bring', 'ทำอะไรในงาน ใครเข้าร่วมได้ ต้องเตรียมอะไรมา')}
            className={cx(fieldBox(!!errOf('description')), 'h-24 resize-none items-start py-[11px] leading-[1.35] outline-none')} />
        </F>
        <F label={t('Category', 'ประเภท')} required error={errOf('category')}>
          <Select label={t('Category', 'ประเภท')} icon={<Shapes />} placeholder={t('Select a category', 'เลือกประเภท')} invalid={!!errOf('category')} value={f.category || null}
            options={EVENT_CATEGORIES.filter((c) => c === 'CLUB' || c === f.category || (c === 'UNIVERSITY' ? me.canPostUniversity : me.canPostFaculty)).map((c) => ({ value: c, label: p(EVENT_CATEGORY_LABEL[c]) }))} onChange={(v) => set('category', v)} />
          {!(me.canPostUniversity && me.canPostFaculty) && <p className="text-[11px] text-muted-foreground">{t('University and Faculty events are posted by approved accounts only. Ask an admin if you represent one.', 'กิจกรรมระดับมหาวิทยาลัย/คณะโพสต์ได้เฉพาะบัญชีที่ได้รับอนุญาต ถ้าเป็นตัวแทนหน่วยงาน ติดต่อแอดมินเพื่อขอสิทธิ์')}</p>}
        </F>
        <div className="flex flex-col gap-[5px]">
          <span className="text-xs font-bold text-indigo">{t('Tags', 'แท็ก')} <span className="font-normal text-muted-foreground">{t(`(up to ${EVENT_RULES.MAX_TAGS}, used to match people’s interests)`, `(ไม่เกิน ${EVENT_RULES.MAX_TAGS} ใช้จับคู่กับความสนใจ)`)}</span></span>
          <div className="flex flex-wrap gap-1.5">
            {INTERESTS.map((x) => (
              <button key={x} type="button" aria-pressed={f.tags.includes(x)}
                onClick={() => set('tags', f.tags.includes(x) ? f.tags.filter((y) => y !== x) : f.tags.length >= EVENT_RULES.MAX_TAGS ? f.tags : [...f.tags, x])}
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
          {isUrl(f.coverUrl) && <EventCover e={{ coverUrl: f.coverUrl.trim(), category: (f.category || 'CLUB') as EventCategory, title: f.title }} className="mt-1 h-[82px] rounded-xl" />}
        </F>
      </section>

      <section className="space-y-3.5 rounded-[20px] bg-card p-4 shadow-card">
        <h2 className="text-sm font-extrabold">{t('Date and place', 'วันเวลาและสถานที่')}</h2>
        <F label={t('Location', 'สถานที่')} required error={errOf('location')}>
          <div className={fieldBox(!!errOf('location'))}>
            <MapPin className="size-[17px] shrink-0 text-muted-foreground" />
            <input aria-label={t('Location', 'สถานที่')} aria-invalid={!!errOf('location') || undefined} className={bareInput} maxLength={200} value={f.location}
              onChange={(e) => set('location', e.target.value)} placeholder={t('e.g. Ang Kaew Reservoir, Chiang Mai University', 'เช่น ลานอ่างแก้ว มหาวิทยาลัยเชียงใหม่')} />
          </div>
        </F>
        <DateTime label={t('Starts', 'เริ่ม')} day={f.startDay} time={f.startTime} onDay={(v) => set('startDay', v)} onTime={(v) => set('startTime', v)} error={errOf('start')} required />
        <DateTime label={t('Ends', 'จบ')} day={f.endDay} time={f.endTime} onDay={(v) => set('endDay', v)} onTime={(v) => set('endTime', v)} error={errOf('end')} required />
        <Toggle checked={f.limitClose} onChange={(v) => { set('limitClose', v); if (v && !f.closeDay) set('closeDay', f.startDay); }}
          label={t('Set a registration deadline', 'กำหนดวันปิดรับสมัคร')} hint={t('Otherwise people can register until the event starts', 'ถ้าไม่กำหนด ลงทะเบียนได้จนกิจกรรมเริ่ม')} />
        {f.limitClose && <DateTime label={t('Registration closes', 'ปิดรับสมัคร')} day={f.closeDay} time={f.closeTime} onDay={(v) => set('closeDay', v)} onTime={(v) => set('closeTime', v)} error={errOf('close')} required />}
      </section>

      <section className="space-y-3.5 rounded-[20px] bg-card p-4 shadow-card">
        <h2 className="text-sm font-extrabold">{t('Participants', 'ผู้เข้าร่วม')}</h2>
        <Toggle checked={f.limited} onChange={(v) => set('limited', v)} label={t('Limit participants', 'จำกัดจำนวนผู้เข้าร่วม')}
          hint={t('When full, people join a waitlist and move up automatically', 'เต็มแล้วเข้าคิวรอได้ ถ้ามีคนยกเลิกระบบเลื่อนคิวให้อัตโนมัติ')} />
        {f.limited && (
          <F label={t('Spots', 'จำนวนที่รับ')} required error={errOf('capacity')}>
            <NumberBox label={t('Spots', 'จำนวนที่รับ')} icon={<Users />} value={f.capacity} max={EVENT_RULES.MAX_CAPACITY} invalid={!!errOf('capacity')} onChange={(n) => set('capacity', n)} suffix={t('people', 'คน')} />
          </F>
        )}
        <F label={t('Registration form link (optional)', 'ลิงก์ฟอร์มลงทะเบียนของผู้จัด (ไม่บังคับ)')} error={errOf('registrationUrl')}>
          <div className={fieldBox(!!errOf('registrationUrl'))}>
            <Link2 className="size-[17px] shrink-0 text-muted-foreground" />
            <input type="url" inputMode="url" aria-label={t('Registration form link', 'ลิงก์ฟอร์มลงทะเบียน')} aria-invalid={!!errOf('registrationUrl') || undefined} className={bareInput} maxLength={500}
              value={f.registrationUrl} onChange={(e) => set('registrationUrl', e.target.value)} placeholder="https://forms.gle/…" />
          </div>
          <p className="text-[11px] text-muted-foreground">{t('e.g. a Google Form. People register in TEMBO, then fill in this form.', 'เช่น Google Form ผู้ใช้ลงทะเบียนใน TEMBO แล้วกรอกฟอร์มนี้ต่อ')}</p>
        </F>
        <div className="space-y-1.5">
          <span className="text-xs font-bold text-indigo">{t('Who can join', 'ใครเข้าร่วมได้')} <span className="font-normal text-muted-foreground">{t('(none selected = everyone)', '(ไม่เลือก = ทุกคน)')}</span></span>
          <div className="flex flex-wrap gap-1.5">
            {FACULTIES.map((x) => (
              <button key={x} type="button" aria-pressed={f.faculties.includes(x)} onClick={() => set('faculties', f.faculties.includes(x) ? f.faculties.filter((y) => y !== x) : [...f.faculties, x])}
                className={cx('rounded-full px-2.5 py-1 text-[11px] font-bold', f.faculties.includes(x) ? 'bg-primary text-white' : 'bg-lavender-soft text-primary')}>{p(facultyLabel(x))}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {STUDY_YEARS.map((y) => (
              <button key={y} type="button" aria-pressed={f.years.includes(y)} onClick={() => set('years', f.years.includes(y) ? f.years.filter((x) => x !== y) : [...f.years, y])}
                className={cx('min-w-12 rounded-full px-3 py-1 text-xs font-bold', f.years.includes(y) ? 'bg-primary text-white' : 'bg-lavender-soft text-primary')}>{t(`Year ${y}`, `ปี ${y}`)}{y === 6 ? '+' : ''}</button>
            ))}
          </div>
        </div>
      </section>

      {mode === 'create' ? (
        <section className="space-y-3.5 rounded-[20px] bg-card p-4 shadow-card">
          <h2 className="text-sm font-extrabold">{t('Check-in reward', 'รางวัลเมื่อเช็กอิน')}</h2>
          <Toggle checked={f.withReward} onChange={(v) => set('withReward', v)} label={t('Give Coin to people who check in', 'ให้เหรียญกับคนที่เช็กอินที่งาน')}
            hint={t('Unpaid rewards come back to you after the event', 'รางวัลที่ไม่ได้จ่ายจะคืนให้เมื่อจบงาน')} />
          {f.withReward && (
            <div className="flex gap-2">
              <F label={t('Coin per person', 'เหรียญต่อคน')} required error={errOf('reward')}>
                <NumberBox label={t('Coin per person', 'เหรียญต่อคน')} icon={<Coins />} value={f.reward} max={EVENT_RULES.MAX_REWARD} invalid={!!errOf('reward')} onChange={(n) => set('reward', n)} />
              </F>
              <F label={t('People rewarded', 'จำนวนคนที่ได้รางวัล')} required error={errOf('slots')}>
                <NumberBox label={t('People rewarded', 'จำนวนคนที่ได้รางวัล')} icon={<Users />} value={f.slots} max={EVENT_RULES.MAX_REWARD_SLOTS} invalid={!!errOf('slots')} onChange={(n) => set('slots', n)} suffix={t('people', 'คน')} />
              </F>
            </div>
          )}
          {f.withReward && q.rewardPool > 0 && (
            <div className={cx('space-y-2 rounded-xl border p-3', supportCap > 0 ? 'border-primary/30 bg-lavender-soft/50' : 'border-border opacity-60')}>
              <label className="flex gap-3">
                <input type="checkbox" className="mt-0.5 accent-primary" disabled={supportCap <= 0} checked={support > 0}
                  onChange={(e) => set('support', e.target.checked ? Math.min(supportCap, Math.ceil(q.rewardPool / 2)) : 0)} />
                <span className="text-xs">
                  <b>{t('Request support from TEMBO', 'ขอการสนับสนุนจาก TEMBO')}</b> — {t(`up to ${supportCap} Coin`, `ขอได้สูงสุด ${supportCap} เหรียญ`)}
                  <span className="mt-0.5 block text-muted-foreground">{a && !a.verified ? t('Verify your @cmu.ac.th email to request support.', 'ยืนยันอีเมล @cmu.ac.th ก่อนจึงจะขอสนับสนุนได้') : t('An admin may approve, reject or adjust the amount. If less is approved, fewer people get the reward.', 'แอดมินอาจอนุมัติ ปฏิเสธ หรือปรับจำนวน · ถ้าได้น้อยกว่าที่ขอ จำนวนคนที่ได้รางวัลจะลดลงตามเหรียญที่มี')}</span>
                </span>
              </label>
              {support > 0 && (
                <div className="space-y-2 pl-7">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="flex-1">{t('Coin requested', 'จำนวนที่ขอ')}</span>
                    <input type="number" aria-label={t('Coin requested', 'จำนวนเหรียญที่ขอ')} min={1} max={supportCap} value={support}
                      onChange={(e) => set('support', Math.max(0, Math.min(supportCap, Number(e.target.value) || 0)))} className="h-9 w-24 rounded-xl border border-[#ddd4f7] px-2 text-right font-bold outline-none focus:border-primary" />
                  </div>
                  <textarea aria-label={t('Why should TEMBO support this?', 'เหตุผลที่ขอการสนับสนุน')} maxLength={500} rows={2} value={f.supportReason} onChange={(e) => set('supportReason', e.target.value)}
                    placeholder={t('Why should TEMBO support this event?', 'เหตุผลที่ขอ เช่น ประโยชน์ต่อนักศึกษา/มหาวิทยาลัย')}
                    className="w-full rounded-xl border border-[#ddd4f7] bg-card p-2 text-xs outline-none focus:border-primary" />
                </div>
              )}
            </div>
          )}
          <div className="space-y-1 rounded-[14px] bg-lavender-soft p-3 text-[13px]">
            <Row label={!a ? t('Posting fee', 'ค่าโพสต์') : a.nextFee === 0 ? t(`Posting fee — free post (${a.freeLeft} of ${a.freePerMonth} left this month)`, `ค่าโพสต์ — ใช้สิทธิ์โพสต์ฟรี (เหลือ ${a.freeLeft} จาก ${a.freePerMonth} เดือนนี้)`)
              : a.verified ? t('Posting fee (monthly free posts used up)', 'ค่าโพสต์ (ใช้สิทธิ์โพสต์ฟรีเดือนนี้ครบแล้ว)') : t('Service fee (not CMU-verified)', 'ค่าบริการโพสต์ (ยังไม่ยืนยันอีเมล มช.)')} value={q.postFee} />
            {q.rewardPool > 0 && <Row label={t(`Reward Coin (${f.reward} × ${f.slots}), held until paid out`, `เหรียญรางวัล (${f.reward} × ${f.slots} คน) พักไว้จนกว่าจะจ่าย`)} value={q.rewardPool} />}
            {support > 0 && <Row label={t('TEMBO support (if approved)', 'TEMBO สนับสนุน (เมื่ออนุมัติ)')} value={-support} />}
            <div className="flex justify-between border-t border-primary/15 pt-1 font-extrabold"><span>{t('Total', 'รวมที่ต้องใช้')}</span><span>{(q.total - support).toLocaleString()} <CoinWord /></span></div>
            <p className="text-[11px] text-muted-foreground">{t('The posting fee is a service charge (not reward money) and is refunded if an admin does not approve the event.', 'ค่าโพสต์เป็นค่าบริการ (ไม่ใช่เงินรางวัล) และคืนให้ถ้าแอดมินไม่อนุมัติ')}</p>
          </div>
        </section>
      ) : locked}
    </>
  );
}

function Row({ label, value }: { label: string; value: number }) {
  return <div className="flex justify-between gap-3"><span className="text-muted-foreground">{label}</span><span className="font-bold">{value.toLocaleString()} <CoinWord /></span></div>;
}

/** การ์ดข้อมูลที่แก้ไม่ได้ (หน้าแก้ไข) */
export function LockedReward({ e }: { e: EventDetail }) {
  const { t } = useT();
  return (
    <section className="space-y-1.5 rounded-[20px] bg-lavender-soft/60 p-4">
      <h2 className="flex items-center gap-1.5 text-sm font-extrabold"><Lock className="size-4" />{t('Can’t be changed', 'แก้ไขไม่ได้')}</h2>
      <p className="text-[13px]">{e.rewardPerCheckIn > 0
        ? t(`Check-in reward: ${e.rewardPerCheckIn} Coin × ${e.rewardSlots} people (already set aside)`, `รางวัลเช็กอิน: ${e.rewardPerCheckIn} เหรียญ × ${e.rewardSlots} คน (พักเหรียญไว้แล้ว)`)
        : t('No check-in reward', 'ไม่มีรางวัลเช็กอิน')}</p>
    </section>
  );
}

export function F({ label, required, error, children }: { label: string; required?: boolean; error?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-[5px]">
      <span className="text-xs font-bold text-indigo">{label}{required && <Req />}</span>
      {children}
      <FieldError>{error}</FieldError>
    </div>
  );
}

function DateTime({ label, day, time, onDay, onTime, error, required }: { label: string; day: string; time: string; onDay: (v: string) => void; onTime: (v: string) => void; error?: string; required?: boolean }) {
  const { t } = useT();
  return (
    <F label={label} required={required} error={error}>
      <div className="flex gap-2">
        <div className="min-w-0 flex-1"><DateField label={t(`${label} date`, `วันที่${label}`)} value={day} invalid={!!error} onChange={onDay} /></div>
        <div className={cx(fieldBox(!!error), 'min-w-0 flex-1')}>
          <Clock3 className="size-[17px] shrink-0 text-muted-foreground" />
          <input type="time" aria-label={t(`${label} time`, `เวลา${label}`)} aria-invalid={!!error || undefined} value={time} onChange={(e) => onTime(e.target.value)} className={bareInput} />
        </div>
      </div>
    </F>
  );
}

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3">
      <span className="min-w-0">
        <span className="block text-[13px] font-bold text-indigo">{label}</span>
        {hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className={cx('relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40', checked ? 'bg-primary' : 'bg-muted')}>
        <span className={cx('absolute top-0.5 size-5 rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
      </span>
    </label>
  );
}

function NumberBox({ icon, value, onChange, suffix, label, max, invalid }: { icon: ReactNode; value: number; onChange: (n: number) => void; suffix?: string; label: string; max?: number; invalid?: boolean }) {
  return (
    <div className={fieldBox(invalid)}>
      <span className="text-muted-foreground [&_svg]:size-[17px]">{icon}</span>
      <input aria-label={label} aria-invalid={invalid || undefined} type="number" inputMode="numeric" min={1} max={max} value={Number.isFinite(value) ? value : ''}
        onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))} className={bareInput} />
      {suffix && <span className="text-muted-foreground">{suffix}</span>}
    </div>
  );
}
