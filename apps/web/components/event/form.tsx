'use client';
import { ReactNode, useState } from 'react';
import { BadgeCheck, Clock3, Coins, Globe, Link2, Lock, MapPin, Phone, Shapes, UserRound, Users } from 'lucide-react';
import {
  EVENT_CATEGORIES, EVENT_CATEGORY_LABEL, EVENT_REWARD_MODE_LABEL, EVENT_REWARD_MODES, EVENT_RULES, EVENT_TAG_GROUPS, EVENT_TAG_MAX_LEN, EVENT_TAGS, FACULTIES, facultyLabel, normalizeTags, quoteEvent, STUDY_YEARS, tagLabel,
  MEMBER_TYPES, type MemberType, type EventApproval, type EventCategory, type EventDetail, type EventRegMode, type EventRewardMode, type EventSummary, type UpdateEventInput, isCoverUrl } from '@tembo/shared';
import { CoverField } from '@/components/image/cover-field';
import { CoinWord, useT, type TFn } from '@/lib/i18n';
import { bareInput, DateField, FieldError, fieldBox, Req, Select } from '@/components/form';
import { cx } from '@/components/ui';
import { EventCover } from './cover';
import { useMe } from '@/components/shell';
import { usePolicy } from '@/lib/policy';

/** ค่าในฟอร์มกิจกรรม (ใช้ทั้งหน้าสร้าง หน้าแก้ไข และฉบับร่าง) — วันที่ YYYY-MM-DD, เวลา HH:MM ตามเวลาเครื่อง */
export interface EventForm {
  title: string; hostName: string; category: EventCategory | ''; categoryOther: string; description: string; tags: string[]; coverUrl: string;
  location: string; startDay: string; startTime: string; endDay: string; endTime: string;
  limitClose: boolean; closeDay: string; closeTime: string;
  limited: boolean; capacity: number; registrationUrl: string;
  faculties: string[]; years: number[];
  /** เฉพาะผู้ยืนยันอีเมล มช. */
  verifiedOnly: boolean;
  memberTypes: MemberType[];
  /** กลุ่มกำหนดเอง: อีเมลทีละบรรทัด (ว่าง = ไม่จำกัด) */
  emailList: string;
  /** รางวัลอยู่จนจบงาน (ต่อคน) */
  withCompletion: boolean; completion: number;
  approvalMode: EventApproval; waitlist: boolean;
  limitOpen: boolean; openDay: string; openTime: string;
  regMode: EventRegMode; formRequired: boolean;
  isOnline: boolean; contactInfo: string;
  withReward: boolean; reward: number; slots: number; rewardMode: EventRewardMode;
  /** Request Support: เหรียญที่ขอให้แอดมินสนับสนุนรางวัล (0 = ไม่ขอ) */
  support: number; supportReason: string;
}
export type EventField = 'title' | 'hostName' | 'category' | 'categoryOther' | 'tags' | 'description' | 'coverUrl' | 'location' | 'start' | 'end' | 'close' | 'open' | 'emails' | 'completion'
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
/** แยกอีเมลจากข้อความ (ขึ้นบรรทัดใหม่ / จุลภาค / เว้นวรรค) */
export const parseEmails = (text: string) => [...new Set(text.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean))];
const isEmail = (x: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x);
const isUrl = (u: string) => /^https:\/\/\S+\.\S+/.test(u.trim());
/** จำนวนคนที่ได้รางวัลจริง: แจกทุกคน = จำนวนที่รับ */
export const rewardSlotsOf = (f: Pick<EventForm, 'rewardMode' | 'limited' | 'capacity' | 'slots'>) => (f.rewardMode === 'FIXED' ? (f.limited ? f.capacity : 0) : f.slots);

export function blankEventForm(): EventForm {
  const start = new Date(Date.now() + 7 * 86_400_000);
  return {
    title: '', hostName: '', category: '', categoryOther: '', description: '', tags: [], coverUrl: '',
    location: '', startDay: dayOf(start), startTime: '17:00', endDay: dayOf(start), endTime: '20:00',
    limitClose: false, closeDay: '', closeTime: '12:00',
    limited: true, capacity: 50, registrationUrl: '', faculties: [], years: [],
    verifiedOnly: false, memberTypes: [], emailList: '', withCompletion: false, completion: 5, approvalMode: 'AUTO', waitlist: true, limitOpen: false, openDay: '', openTime: '09:00',
    regMode: 'TEMBO', formRequired: true, isOnline: false, contactInfo: '',
    withReward: false, reward: 5, slots: 20, rewardMode: 'LIMITED', support: 0, supportReason: '',
  };
}

export function eventFormOf(e: EventDetail): EventForm {
  const s = new Date(e.startsAt); const en = new Date(e.endsAt); const c = e.registrationClosesAt ? new Date(e.registrationClosesAt) : null;
  const op = e.registrationOpensAt ? new Date(e.registrationOpensAt) : null;
  return {
    title: e.title, hostName: e.hostName, category: e.category, categoryOther: e.categoryOther ?? '', description: e.description, tags: e.tags, coverUrl: e.coverUrl ?? '',
    location: e.location, startDay: dayOf(s), startTime: timeOf(s), endDay: dayOf(en), endTime: timeOf(en),
    limitClose: !!c, closeDay: c ? dayOf(c) : '', closeTime: c ? timeOf(c) : '12:00',
    limited: e.capacity !== null, capacity: e.capacity ?? Math.max(50, e.registeredCount), registrationUrl: e.registrationUrl ?? '',
    faculties: e.eligibleFaculties, years: e.eligibleYears,
    verifiedOnly: e.verifiedOnly, memberTypes: e.eligibleMemberTypes, emailList: e.allowedEmails.join('\n'),
    withCompletion: e.completionReward > 0, completion: e.completionReward || 5,
    approvalMode: e.approvalMode, waitlist: e.waitlistEnabled,
    limitOpen: !!op, openDay: op ? dayOf(op) : '', openTime: op ? timeOf(op) : '09:00',
    regMode: e.registrationMode, formRequired: e.formRequired, isOnline: e.isOnline, contactInfo: e.contactInfo ?? '',
    withReward: e.rewardPerCheckIn > 0, reward: e.rewardPerCheckIn || 5, slots: e.rewardSlots || 20, rewardMode: e.rewardMode, support: 0, supportReason: '',
  };
}

/** ข้อมูลที่ส่งตอนสร้าง */
export function createBody(f: EventForm) {
  return {
    title: f.title.trim(), hostName: f.hostName.trim(), category: f.category, categoryOther: f.category === 'OTHER' ? f.categoryOther.trim() : '', description: f.description.trim(), tags: f.tags,
    coverUrl: f.coverUrl.trim(), location: f.location.trim(),
    startsAt: joinDT(f.startDay, f.startTime)?.toISOString(), endsAt: joinDT(f.endDay, f.endTime)?.toISOString(),
    registrationClosesAt: f.limitClose ? joinDT(f.closeDay, f.closeTime)?.toISOString() ?? null : null,
    capacity: f.limited ? f.capacity : null, registrationUrl: f.regMode === 'TEMBO' ? '' : f.registrationUrl.trim(),
    eligibleFaculties: f.faculties, eligibleYears: f.years,
    verifiedOnly: f.verifiedOnly, approvalMode: f.approvalMode, waitlistEnabled: f.waitlist,
    eligibleMemberTypes: f.memberTypes, allowedEmails: parseEmails(f.emailList),
    completionReward: f.withReward && f.regMode !== 'FORM' && f.withCompletion && f.rewardMode !== 'RANDOM' ? f.completion : 0,
    registrationOpensAt: f.limitOpen ? joinDT(f.openDay, f.openTime)?.toISOString() ?? null : null,
    registrationMode: f.regMode, formRequired: f.formRequired, isOnline: f.isOnline, contactInfo: f.contactInfo.trim(),
    rewardPerCheckIn: f.withReward && f.regMode !== 'FORM' ? f.reward : 0, rewardSlots: f.withReward && f.regMode !== 'FORM' ? rewardSlotsOf(f) : 0,
    rewardMode: f.rewardMode,
    supportAmount: f.withReward && f.regMode !== 'FORM' ? f.support || 0 : 0, supportReason: f.withReward && f.regMode !== 'FORM' && f.support ? f.supportReason.trim() : '',
  };
}

/** ส่งเฉพาะช่องที่เปลี่ยน (หน้าแก้ไข) */
export function updateBody(f: EventForm, o: EventForm): UpdateEventInput {
  const out: UpdateEventInput = {};
  const same = (a: unknown[], b: unknown[]) => [...a].sort().join() === [...b].sort().join();
  if (f.title.trim() !== o.title) out.title = f.title.trim();
  if (f.hostName.trim() !== o.hostName) out.hostName = f.hostName.trim();
  if (f.category !== o.category && f.category) out.category = f.category;
  if (f.category === 'OTHER' && (f.categoryOther.trim() !== o.categoryOther || f.category !== o.category)) out.categoryOther = f.categoryOther.trim();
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
  const url = f.regMode === 'TEMBO' ? '' : f.registrationUrl.trim();
  if (url !== (o.regMode === 'TEMBO' ? '' : o.registrationUrl)) out.registrationUrl = url;
  if (!same(f.faculties, o.faculties)) out.eligibleFaculties = f.faculties as UpdateEventInput['eligibleFaculties'];
  if (!same(f.years, o.years)) out.eligibleYears = f.years;
  if (f.verifiedOnly !== o.verifiedOnly) out.verifiedOnly = f.verifiedOnly;
  if (!same(f.memberTypes, o.memberTypes)) out.eligibleMemberTypes = f.memberTypes;
  if (!same(parseEmails(f.emailList), parseEmails(o.emailList))) out.allowedEmails = parseEmails(f.emailList);
  if (f.approvalMode !== o.approvalMode) out.approvalMode = f.approvalMode;
  if (f.waitlist !== o.waitlist) out.waitlistEnabled = f.waitlist;
  const op = f.limitOpen ? joinDT(f.openDay, f.openTime) : null;
  const oop = o.limitOpen ? joinDT(o.openDay, o.openTime) : null;
  if ((op?.getTime() ?? null) !== (oop?.getTime() ?? null)) out.registrationOpensAt = op;
  if (f.regMode !== o.regMode) out.registrationMode = f.regMode;
  if (f.formRequired !== o.formRequired) out.formRequired = f.formRequired;
  if (f.isOnline !== o.isOnline) out.isOnline = f.isOnline;
  if (f.contactInfo.trim() !== o.contactInfo) out.contactInfo = f.contactInfo.trim();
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
  if (f.category === 'OTHER') need('categoryOther', f.categoryOther.trim().length >= 2, t('Event type name', 'ชื่อประเภทกิจกรรม'), t('Name the event type.', 'กรุณากรอกชื่อประเภทกิจกรรม'));
  need('description', !!f.description.trim(), t('Description', 'รายละเอียด'), t('Add a short description.', 'กรุณากรอกรายละเอียด'));
  if (f.description.trim() && f.description.trim().length < 10) out.push({ field: 'description', message: t('Use at least 10 characters.', 'รายละเอียดอย่างน้อย 10 ตัวอักษร') });
  if (f.coverUrl.trim() && !isCoverUrl(f.coverUrl)) out.push({ field: 'coverUrl', message: t('Upload an image or paste a link that starts with https://', 'อัปโหลดรูป หรือวางลิงก์ที่ขึ้นต้นด้วย https://') });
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
  if (f.regMode !== 'TEMBO') {
    if (!f.registrationUrl.trim()) out.push({ field: 'registrationUrl', message: t('Add the registration form link.', 'ใส่ลิงก์ฟอร์มลงทะเบียน'), missing: t('Form link', 'ลิงก์ฟอร์ม') });
    else if (!isUrl(f.registrationUrl)) out.push({ field: 'registrationUrl', message: t('The form link must start with https://', 'ลิงก์ฟอร์มต้องขึ้นต้นด้วย https://') });
  }
  const emails = parseEmails(f.emailList);
  const bad = emails.filter((x) => !isEmail(x));
  if (bad.length) out.push({ field: 'emails', message: t(`Check these emails: ${bad.slice(0, 3).join(', ')}`, `อีเมลไม่ถูกต้อง: ${bad.slice(0, 3).join(', ')}`) });
  else if (emails.length > 500) out.push({ field: 'emails', message: t('Up to 500 emails.', 'ไม่เกิน 500 อีเมล') });
  if (ctx.mode === 'create' && f.withReward && f.withCompletion && (!Number.isFinite(f.completion) || f.completion < 1 || f.completion > EVENT_RULES.MAX_REWARD)) {
    out.push({ field: 'completion', message: t(`Between 1 and ${EVENT_RULES.MAX_REWARD} Coin.`, `ระหว่าง 1–${EVENT_RULES.MAX_REWARD} เหรียญ`) });
  }
  if (f.limitOpen) {
    const o = joinDT(f.openDay, f.openTime);
    const c = f.limitClose ? joinDT(f.closeDay, f.closeTime) : null;
    if (!o) out.push({ field: 'open', message: t('Enter when registration opens.', 'กรุณากรอกวันเปิดรับสมัคร'), missing: t('Registration opens', 'วันเปิดรับสมัคร') });
    else if (s && o >= s) out.push({ field: 'open', message: t('Open registration before the event starts.', 'ต้องเปิดรับสมัครก่อนกิจกรรมเริ่ม') });
    else if (c && o >= c) out.push({ field: 'open', message: t('Open registration before it closes.', 'วันเปิดรับสมัครต้องก่อนวันปิดรับ') });
  }
  if (ctx.mode === 'create' && f.withReward && f.regMode !== 'FORM') {
    if (!Number.isFinite(f.reward) || f.reward < 1 || f.reward > EVENT_RULES.MAX_REWARD) out.push({ field: 'reward', message: t(`Between 1 and ${EVENT_RULES.MAX_REWARD} Coin.`, `ระหว่าง 1–${EVENT_RULES.MAX_REWARD} เหรียญ`) });
    const slots = rewardSlotsOf(f);
    if (f.rewardMode === 'FIXED' && !f.limited) out.push({ field: 'slots', message: t('To give Coin to everyone who checks in, turn on “Limit participants” so the Coin can be set aside.', 'แจกทุกคนที่เช็กอิน ต้องเปิด "จำกัดจำนวนผู้เข้าร่วม" เพื่อพักเหรียญให้ครบ') });
    else if (!Number.isFinite(slots) || slots < 1) out.push({ field: 'slots', message: t('Enter how many people get the reward.', 'ระบุจำนวนคนที่ได้รางวัล') });
    else if (f.limited && Number.isFinite(f.capacity) && slots > f.capacity) out.push({ field: 'slots', message: t('Cannot be more than the spots.', 'ต้องไม่เกินจำนวนที่รับ') });
    else if (Number.isFinite(f.reward) && quoteEvent({ rewardPerCheckIn: f.reward, rewardSlots: slots, postFee: ctx.postFee, completionReward: f.withCompletion && f.rewardMode !== 'RANDOM' ? f.completion || 0 : 0 }).total - (f.support || 0) > ctx.balance) out.push({ field: 'slots', message: t('Not enough Coin for this reward.', 'เหรียญไม่พอสำหรับรางวัลนี้') });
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
    id: 'preview', title: f.title.trim() || '—', hostName: f.hostName.trim() || '—', category: (f.category || 'CLUB') as EventCategory, categoryOther: f.categoryOther.trim() || null, rewardMode: f.rewardMode, tags: f.tags,
    coverUrl: isCoverUrl(f.coverUrl) ? f.coverUrl.trim() : null, location: f.location.trim() || '—', startsAt: s.toISOString(), endsAt: e.toISOString(),
    capacity: f.limited ? f.capacity : null, registeredCount: 0, isFull: false, rewardPerCheckIn: f.withReward ? f.reward : 0, rewardsLeft: f.withReward ? rewardSlotsOf(f) : 0,
    status: 'PUBLISHED', isOrganizer: false, myStatus: null, myCheckedIn: false, myCancelled: false, saved: false, createdAt: new Date().toISOString(),
    registrationClosesAt: null, registrationClosed: false, eligibleFaculties: f.faculties, eligibleYears: f.years,
    phase: 'PUBLISHED', verifiedOnly: f.verifiedOnly, eligibleMemberTypes: f.memberTypes, restrictedToList: parseEmails(f.emailList).length > 0,
    completionReward: f.withReward && f.withCompletion ? f.completion : 0, approvalMode: f.approvalMode, registrationMode: f.regMode, formRequired: f.formRequired,
    waitlistEnabled: f.waitlist, registrationOpensAt: null, isOnline: f.isOnline,
  };
}

type SetFn = <K extends keyof EventForm>(k: K, v: EventForm[K]) => void;

/** ช่องกรอกทั้งหมด (Figma: FEED / Create Post — การ์ด, * แดง, ข้อความเตือนใต้ช่อง) */
export function EventFields({ f, set, errOf, mode, locked }: { f: EventForm; set: SetFn; errOf: (k: EventField) => string | undefined; mode: 'create' | 'edit'; locked?: ReactNode }) {
  const { t, p } = useT();
  const { me } = useMe();
  const policy = usePolicy();
  const a = policy?.allowance;
  const rewarded = f.withReward && f.regMode !== 'FORM';
  const slots = rewardSlotsOf(f) || 0;
  const withCompletion = f.withCompletion && f.rewardMode !== 'RANDOM';
  const q = quoteEvent({ rewardPerCheckIn: rewarded ? f.reward || 0 : 0, rewardSlots: rewarded ? slots : 0, postFee: a?.nextFee ?? 0, completionReward: rewarded && withCompletion ? f.completion || 0 : 0 });
  const supportCap = policy && a?.verified ? Math.max(0, Math.min(policy.support.maxPerPost, policy.support.maxPerParticipant * slots, policy.support.remaining, q.rewardPool)) : 0;
  const support = Math.min(f.support || 0, supportCap);
  const allOpen = !f.faculties.length && !f.years.length && !f.verifiedOnly && !f.memberTypes.length && !parseEmails(f.emailList).length;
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
            options={EVENT_CATEGORIES.filter((c) => (c !== 'UNIVERSITY' && c !== 'FACULTY') || c === f.category || (c === 'UNIVERSITY' ? me.canPostUniversity : me.canPostFaculty)).map((c) => ({ value: c, label: p(EVENT_CATEGORY_LABEL[c]) }))} onChange={(v) => set('category', v)} />
          {f.category === 'OTHER' && (
            <div className="mt-1.5">
              <div className={fieldBox(!!errOf('categoryOther'))}>
                <input aria-label={t('Event type name', 'ชื่อประเภทกิจกรรม')} aria-invalid={!!errOf('categoryOther') || undefined} className={bareInput} maxLength={40} value={f.categoryOther}
                  onChange={(e) => set('categoryOther', e.target.value)} placeholder={t('Type the event type, e.g. Alumni network', 'พิมพ์ชื่อประเภท เช่น เครือข่ายศิษย์เก่า')} />
              </div>
              <FieldError>{errOf('categoryOther')}</FieldError>
            </div>
          )}
          {!(me.canPostUniversity && me.canPostFaculty) && <p className="text-[11px] text-muted-foreground">{t('University and Faculty events are posted by approved accounts only. Ask an admin if you represent one.', 'กิจกรรมระดับมหาวิทยาลัย/คณะโพสต์ได้เฉพาะบัญชีที่ได้รับอนุญาต ถ้าเป็นตัวแทนหน่วยงาน ติดต่อแอดมินเพื่อขอสิทธิ์')}</p>}
        </F>
        <TagPicker tags={f.tags} onChange={(v) => set('tags', v)} error={errOf('tags')} />
        <CoverField value={f.coverUrl} onChange={(u) => set('coverUrl', u)} error={errOf('coverUrl')} label={t('Cover image (optional)', 'รูปปก (ไม่บังคับ)')} />
      </section>

      <section className="space-y-3.5 rounded-[20px] bg-card p-4 shadow-card">
        <h2 className="text-sm font-extrabold">{t('Date and place', 'วันเวลาและสถานที่')}</h2>
        <Segmented label={t('Where', 'จัดที่ไหน')} value={f.isOnline ? 'on' : 'off'} onChange={(v) => set('isOnline', v === 'on')}
          options={[{ value: 'off', label: t('On site', 'ออนไซต์'), icon: <MapPin /> }, { value: 'on', label: t('Online', 'ออนไลน์'), icon: <Globe /> }]} />
        <F label={f.isOnline ? t('Platform or link', 'แพลตฟอร์มหรือลิงก์') : t('Location', 'สถานที่')} required error={errOf('location')}>
          <div className={fieldBox(!!errOf('location'))}>
            {f.isOnline ? <Globe className="size-[17px] shrink-0 text-muted-foreground" /> : <MapPin className="size-[17px] shrink-0 text-muted-foreground" />}
            <input aria-label={t('Location', 'สถานที่')} aria-invalid={!!errOf('location') || undefined} className={bareInput} maxLength={200} value={f.location}
              onChange={(e) => set('location', e.target.value)} placeholder={f.isOnline ? t('e.g. Zoom (link sent to registered people)', 'เช่น Zoom (ส่งลิงก์ให้ผู้ลงทะเบียน)') : t('e.g. Ang Kaew Reservoir, Chiang Mai University', 'เช่น ลานอ่างแก้ว มหาวิทยาลัยเชียงใหม่')} />
          </div>
        </F>
        <F label={t('Contact (optional)', 'ช่องทางติดต่อผู้จัด (ไม่บังคับ)')}>
          <div className={fieldBox(false)}>
            <Phone className="size-[17px] shrink-0 text-muted-foreground" />
            <input aria-label={t('Contact', 'ช่องทางติดต่อ')} className={bareInput} maxLength={200} value={f.contactInfo}
              onChange={(e) => set('contactInfo', e.target.value)} placeholder={t('e.g. LINE @cmuclub · 081-234-5678', 'เช่น LINE @cmuclub · 081-234-5678')} />
          </div>
        </F>
        <DateTime label={t('Starts', 'เริ่ม')} day={f.startDay} time={f.startTime} onDay={(v) => set('startDay', v)} onTime={(v) => set('startTime', v)} error={errOf('start')} required />
        <DateTime label={t('Ends', 'จบ')} day={f.endDay} time={f.endTime} onDay={(v) => set('endDay', v)} onTime={(v) => set('endTime', v)} error={errOf('end')} required />
        <Toggle checked={f.limitOpen} onChange={(v) => { set('limitOpen', v); if (v && !f.openDay) set('openDay', dayOf(new Date())); }}
          label={t('Set when registration opens', 'กำหนดวันเปิดรับสมัคร')} hint={t('Otherwise registration opens as soon as the event is published', 'ถ้าไม่กำหนด เปิดรับทันทีที่กิจกรรมเผยแพร่')} />
        {f.limitOpen && <DateTime label={t('Registration opens', 'เปิดรับสมัคร')} day={f.openDay} time={f.openTime} onDay={(v) => set('openDay', v)} onTime={(v) => set('openTime', v)} error={errOf('open')} required />}
        <Toggle checked={f.limitClose} onChange={(v) => { set('limitClose', v); if (v && !f.closeDay) set('closeDay', f.startDay); }}
          label={t('Set a registration deadline', 'กำหนดวันปิดรับสมัคร')} hint={t('Otherwise people can register until the event starts', 'ถ้าไม่กำหนด ลงทะเบียนได้จนกิจกรรมเริ่ม')} />
        {f.limitClose && <DateTime label={t('Registration closes', 'ปิดรับสมัคร')} day={f.closeDay} time={f.closeTime} onDay={(v) => set('closeDay', v)} onTime={(v) => set('closeTime', v)} error={errOf('close')} required />}
      </section>

      <section className="space-y-3.5 rounded-[20px] bg-card p-4 shadow-card">
        <h2 className="text-sm font-extrabold">{t('Registration', 'การลงทะเบียน')}</h2>
        <Segmented label={t('How people register', 'ช่องทางลงทะเบียน')} value={f.regMode} onChange={(v) => set('regMode', v)}
          options={[{ value: 'TEMBO', label: t('TEMBO only', 'TEMBO เท่านั้น') }, { value: 'FORM', label: t('Form only', 'ฟอร์มเท่านั้น') }, { value: 'BOTH', label: t('Both', 'ทั้งสองแบบ') }]} />
        {f.regMode !== 'TEMBO' && (
          <F label={t('Registration form link', 'ลิงก์ฟอร์มลงทะเบียน (เช่น Google Forms)')} required error={errOf('registrationUrl')}>
            <div className={fieldBox(!!errOf('registrationUrl'))}>
              <Link2 className="size-[17px] shrink-0 text-muted-foreground" />
              <input type="url" inputMode="url" aria-label={t('Registration form link', 'ลิงก์ฟอร์มลงทะเบียน')} aria-invalid={!!errOf('registrationUrl') || undefined} className={bareInput} maxLength={500}
                value={f.registrationUrl} onChange={(e) => set('registrationUrl', e.target.value)} placeholder="https://forms.gle/…" />
            </div>
            <p className="text-[11px] text-muted-foreground">{f.regMode === 'FORM'
              ? t('People see a “Fill in Registration Form” button. They can’t register, check in or get Coin in TEMBO.', 'ผู้ใช้จะเห็นปุ่ม "กรอกแบบฟอร์มลงทะเบียน" · ไม่มีการลงทะเบียน เช็กอิน หรือรับเหรียญใน TEMBO')
              : t('People register in TEMBO, then open your form.', 'ผู้ใช้ลงทะเบียนใน TEMBO แล้วกรอกฟอร์มของคุณต่อ')}</p>
          </F>
        )}
        {f.regMode === 'BOTH' && (
          <Toggle checked={f.formRequired} onChange={(v) => set('formRequired', v)} label={t('The form is required', 'บังคับกรอกฟอร์ม')}
            hint={t('TEMBO can’t check whether someone filled in an outside form, so this is a reminder only.', 'ระบบตรวจไม่ได้ว่ากรอกฟอร์มภายนอกแล้วหรือยัง จึงเป็นการแจ้งเตือนผู้สมัครเท่านั้น')} />
        )}
        {f.regMode !== 'FORM' && <>
          <Segmented label={t('Approval', 'การอนุมัติผู้สมัคร')} value={f.approvalMode} onChange={(v) => set('approvalMode', v)}
            options={[{ value: 'AUTO', label: t('Automatic', 'อัตโนมัติ') }, { value: 'MANUAL', label: t('I approve each person', 'ผู้จัดอนุมัติเอง') }]} />
          <p className="-mt-2 text-[11px] text-muted-foreground">{f.approvalMode === 'AUTO'
            ? t('Eligible people get in right away while there are spots.', 'ผู้มีคุณสมบัติได้รับอนุมัติทันทีเมื่อยังมีที่ว่าง')
            : t('You see each applicant’s name, email, faculty and year, then approve or decline (with a reason).', 'คุณเห็นชื่อ อีเมล คณะ ชั้นปี ของผู้สมัคร แล้วอนุมัติหรือปฏิเสธทีละคน (ใส่เหตุผลได้)')}</p>
          <Toggle checked={f.limited} onChange={(v) => set('limited', v)} label={t('Limit participants', 'จำกัดจำนวนผู้เข้าร่วม')} hint={f.limited ? undefined : t('Unlimited', 'ไม่จำกัดจำนวน')} />
          {f.limited && (
            <F label={t('Spots', 'จำนวนที่รับ')} required error={errOf('capacity')}>
              <NumberBox label={t('Spots', 'จำนวนที่รับ')} icon={<Users />} value={f.capacity} max={EVENT_RULES.MAX_CAPACITY} invalid={!!errOf('capacity')} onChange={(n) => set('capacity', n)} suffix={t('people', 'คน')} />
            </F>
          )}
          {f.limited && (
            <Toggle checked={f.waitlist} onChange={(v) => set('waitlist', v)} label={t('Waitlist when full', 'เปิดคิวรอเมื่อเต็ม')}
              hint={f.waitlist ? t('When someone cancels, the first person in line moves up automatically and gets notified.', 'มีคนยกเลิก → คนแรกในคิวเลื่อนขึ้นอัตโนมัติ และได้รับแจ้งเตือน') : t('Registration stops when full.', 'เต็มแล้วปิดรับสมัคร')} />
          )}
        </>}
        <div className="space-y-1.5 border-t border-border pt-3">
          <span className="text-xs font-bold text-indigo">{t('Who can join', 'คุณสมบัติผู้สมัคร')} <span className="font-normal text-muted-foreground">{t('(nothing selected = all participants)', '(ไม่เลือก = ทุกคน · เลือกหลายเงื่อนไขร่วมกันได้)')}</span></span>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" aria-pressed={allOpen} onClick={() => { set('faculties', []); set('years', []); set('verifiedOnly', false); set('memberTypes', []); set('emailList', ''); }}
              className={cx('rounded-full px-3 py-1 text-[11px] font-bold', allOpen ? 'bg-indigo text-white' : 'bg-lavender-soft text-primary')}>{t('All participants', 'ทุกคน')}</button>
            {MEMBER_TYPES.map((m) => (
              <button key={m} type="button" aria-pressed={f.memberTypes.length === 1 && f.memberTypes[0] === m} onClick={() => set('memberTypes', f.memberTypes.length === 1 && f.memberTypes[0] === m ? [] : [m])}
                className={cx('rounded-full px-3 py-1 text-[11px] font-bold', f.memberTypes.length === 1 && f.memberTypes[0] === m ? 'bg-primary text-white' : 'bg-lavender-soft text-primary')}>{t(m === 'STUDENT' ? 'Students only' : 'Staff only', m === 'STUDENT' ? 'เฉพาะนักศึกษา' : 'เฉพาะบุคลากร/อาจารย์')}</button>
            ))}
            <button type="button" aria-pressed={f.verifiedOnly} onClick={() => set('verifiedOnly', !f.verifiedOnly)}
              className={cx('flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold', f.verifiedOnly ? 'bg-primary text-white' : 'bg-lavender-soft text-primary')}><BadgeCheck className="size-3.5" />{t('Verified CMU email only', 'เฉพาะยืนยันอีเมล มช.')}</button>
            {me.faculty && (
              <button type="button" aria-pressed={f.faculties.length === 1 && f.faculties[0] === me.faculty} onClick={() => set('faculties', [me.faculty!])}
                className={cx('rounded-full px-3 py-1 text-[11px] font-bold', f.faculties.length === 1 && f.faculties[0] === me.faculty ? 'bg-primary text-white' : 'bg-lavender-soft text-primary')}>{t('My faculty only', 'เฉพาะคณะของฉัน')}</button>
            )}
          </div>
          <p className="pt-1 text-[11px] font-bold text-muted-foreground">{t('Faculties', 'คณะ')}</p>
          <div className="flex flex-wrap gap-1.5">
            {FACULTIES.map((x) => (
              <button key={x} type="button" aria-pressed={f.faculties.includes(x)} onClick={() => set('faculties', f.faculties.includes(x) ? f.faculties.filter((y) => y !== x) : [...f.faculties, x])}
                className={cx('rounded-full px-2.5 py-1 text-[11px] font-bold', f.faculties.includes(x) ? 'bg-primary text-white' : 'bg-lavender-soft text-primary')}>{p(facultyLabel(x))}</button>
            ))}
          </div>
          <p className="pt-1 text-[11px] font-bold text-muted-foreground">{t('Years', 'ชั้นปี')}</p>
          <div className="flex flex-wrap gap-1.5">
            {STUDY_YEARS.map((y) => (
              <button key={y} type="button" aria-pressed={f.years.includes(y)} onClick={() => set('years', f.years.includes(y) ? f.years.filter((x) => x !== y) : [...f.years, y])}
                className={cx('min-w-12 rounded-full px-3 py-1 text-xs font-bold', f.years.includes(y) ? 'bg-primary text-white' : 'bg-lavender-soft text-primary')}>{t(`Year ${y}`, `ปี ${y}`)}{y === 6 ? '+' : ''}</button>
            ))}
          </div>
          <details className="pt-1" open={!!f.emailList.trim()}>
            <summary className="cursor-pointer text-[11px] font-bold text-muted-foreground">{t('Custom group: only these emails (optional)', 'กลุ่มกำหนดเอง: เฉพาะอีเมลเหล่านี้ (ไม่บังคับ)')}{parseEmails(f.emailList).length > 0 && ` · ${parseEmails(f.emailList).length}`}</summary>
            <textarea aria-label={t('Allowed emails', 'อีเมลที่สมัครได้')} value={f.emailList} onChange={(e) => set('emailList', e.target.value)} rows={4}
              placeholder={t('One email per line, e.g. club members', 'อีเมลบรรทัดละ 1 รายการ เช่น สมาชิกชมรม')}
              className={cx(fieldBox(!!errOf('emails')), 'mt-1.5 h-24 resize-y items-start py-2 text-xs outline-none')} />
            <p className="text-[11px] text-muted-foreground">{t('Matches the account email or the verified @cmu.ac.th email. Up to 500.', 'ตรงกับอีเมลบัญชีหรืออีเมล @cmu.ac.th ที่ยืนยันแล้ว · ไม่เกิน 500 รายการ')}</p>
            <FieldError>{errOf('emails')}</FieldError>
          </details>
        </div>
      </section>

      {mode === 'create' ? (
        <section className="space-y-3.5 rounded-[20px] bg-card p-4 shadow-card">
          <h2 className="text-sm font-extrabold">{t('Check-in reward', 'รางวัลเมื่อเช็กอิน')}</h2>
          {f.regMode === 'FORM' && <p className="rounded-xl bg-coin-soft p-2.5 text-[11px] text-warning-foreground">{t('Form-only events have no TEMBO check-in, so Coin rewards can’t be paid.', 'กิจกรรมที่ลงทะเบียนผ่านฟอร์มอย่างเดียวไม่มีเช็กอินใน TEMBO จึงให้เหรียญรางวัลไม่ได้')}</p>}
          <Segmented label={t('Reward', 'รางวัล')} value={f.withReward && f.regMode !== 'FORM' ? 'coin' : 'none'} onChange={(v) => set('withReward', v === 'coin')} disabled={f.regMode === 'FORM'}
            options={[{ value: 'none', label: t('No reward', 'ไม่มีรางวัล') }, { value: 'coin', label: t('Coin', 'ให้เหรียญ'), icon: <Coins /> }]} />
          {f.withReward && f.regMode !== 'FORM' && <p className="-mt-1 text-[11px] text-muted-foreground">{t('Paid once per person, only to approved attendees who check in. Unpaid rewards come back to you after the event.', 'จ่ายครั้งเดียวต่อคน เฉพาะผู้ที่ผ่านการลงทะเบียนและเช็กอินสำเร็จ · รางวัลที่ไม่ได้จ่ายคืนให้เมื่อจบงาน')}</p>}
          {f.withReward && f.regMode !== 'FORM' && (
            <fieldset className="space-y-1.5">
              <legend className="mb-1.5 text-xs font-bold text-indigo">{t('How Coin is given', 'รูปแบบการแจกเหรียญ')}</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {EVENT_REWARD_MODES.map((m) => (
                  <label key={m} className={cx('flex cursor-pointer gap-2 rounded-2xl border p-3 text-left', f.rewardMode === m ? 'border-primary bg-lavender-soft' : 'border-border hover:bg-lavender-soft/50')}>
                    <input type="radio" name="rewardMode" className="mt-0.5 accent-primary" checked={f.rewardMode === m} onChange={() => set('rewardMode', m)} />
                    <span><b className="block text-xs">{p(EVENT_REWARD_MODE_LABEL[m].title)}</b><span className="block text-[11px] text-muted-foreground">{p(EVENT_REWARD_MODE_LABEL[m].hint)}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {f.withReward && f.regMode !== 'FORM' && (
            <div className="flex gap-2">
              <F label={t('Coin per person', 'เหรียญต่อคน')} required error={errOf('reward')}>
                <NumberBox label={t('Coin per person', 'เหรียญต่อคน')} icon={<Coins />} value={f.reward} max={EVENT_RULES.MAX_REWARD} invalid={!!errOf('reward')} onChange={(n) => set('reward', n)} />
              </F>
              {f.rewardMode === 'FIXED' ? (
                <F label={t('People rewarded', 'จำนวนคนที่ได้รางวัล')} error={errOf('slots')}>
                  <p className="flex h-[46px] items-center rounded-[14px] bg-lavender-soft px-3 text-xs font-bold text-indigo">{f.limited ? t(`Everyone who checks in (up to ${f.capacity})`, `ทุกคนที่เช็กอิน (สูงสุด ${f.capacity} คน)`) : t('Limit participants first', 'เปิดจำกัดจำนวนผู้เข้าร่วมก่อน')}</p>
                </F>
              ) : (
                <F label={f.rewardMode === 'RANDOM' ? t('Lucky winners', 'จำนวนผู้โชคดี') : t('First people to check in', 'จำนวนคนแรกที่ได้รางวัล')} required error={errOf('slots')}>
                  <NumberBox label={t('People rewarded', 'จำนวนคนที่ได้รางวัล')} icon={<Users />} value={f.slots} max={EVENT_RULES.MAX_REWARD_SLOTS} invalid={!!errOf('slots')} onChange={(n) => set('slots', n)} suffix={t('people', 'คน')} />
                </F>
              )}
            </div>
          )}
          {f.withReward && f.regMode !== 'FORM' && f.rewardMode === 'RANDOM' && (
            <p className="rounded-xl bg-lavender-soft/50 p-3 text-[11px] text-muted-foreground">{t('After the event ends you can press “Draw winners” on the manage page, or TEMBO draws automatically when check-in closes. Only people who checked in are drawn, and the results are saved and shown to everyone who joined.', 'หลังงานจบ กด "สุ่มผู้โชคดี" ในหน้าจัดการกิจกรรมได้ หรือระบบสุ่มให้อัตโนมัติเมื่อปิดช่วงเช็กอิน · สุ่มจากผู้ที่เช็กอินสำเร็จเท่านั้น ผลการสุ่มถูกบันทึกและแจ้งผู้เข้าร่วมทุกคน')}</p>
          )}
          {f.withReward && f.regMode !== 'FORM' && f.rewardMode !== 'RANDOM' && (
            <div className="space-y-2 rounded-xl bg-lavender-soft/50 p-3">
              <Toggle checked={f.withCompletion} onChange={(v) => set('withCompletion', v)} label={t('Extra Coin for staying to the end', 'ให้เหรียญเพิ่มเมื่ออยู่จนจบงาน')}
                hint={t(`People scan the QR again in the last ${EVENT_RULES.COMPLETION_OPENS_BEFORE_END_MIN} minutes to get it.`, `ผู้เข้าร่วมสแกน QR อีกครั้งช่วง ${EVENT_RULES.COMPLETION_OPENS_BEFORE_END_MIN} นาทีสุดท้ายของงานเพื่อรับ`)} />
              {f.withCompletion && (
                <F label={t('Extra Coin per person', 'เหรียญเพิ่มต่อคน')} required error={errOf('completion')}>
                  <NumberBox label={t('Extra Coin per person', 'เหรียญเพิ่มต่อคน')} icon={<Coins />} value={f.completion} max={EVENT_RULES.MAX_REWARD} invalid={!!errOf('completion')} onChange={(n) => set('completion', n)} />
                </F>
              )}
            </div>
          )}
          {f.withReward && f.regMode !== 'FORM' && q.rewardPool > 0 && (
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
            {q.rewardPool > 0 && <Row label={withCompletion
              ? t(`Reward Coin ((${f.reward} + ${f.completion}) × ${slots}), held until paid out`, `เหรียญรางวัล ((${f.reward} + ${f.completion}) × ${slots} คน) พักไว้จนกว่าจะจ่าย`)
              : t(`Reward Coin (${f.reward} × ${slots}), held until paid out`, `เหรียญรางวัล (${f.reward} × ${slots} คน) พักไว้จนกว่าจะจ่าย`)} value={q.rewardPool} />}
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
  const { t, p } = useT();
  return (
    <section className="space-y-1.5 rounded-[20px] bg-lavender-soft/60 p-4">
      <h2 className="flex items-center gap-1.5 text-sm font-extrabold"><Lock className="size-4" />{t('Can’t be changed', 'แก้ไขไม่ได้')}</h2>
      {e.rewardPerCheckIn > 0 && <p className="text-[13px] font-bold">{p(EVENT_REWARD_MODE_LABEL[e.rewardMode].title)}</p>}
      <p className="text-[13px]">{e.rewardPerCheckIn > 0
        ? t(`Check-in reward: ${e.rewardPerCheckIn} Coin${e.completionReward ? ` + ${e.completionReward} for staying to the end` : ''} × ${e.rewardSlots} people (already set aside)`, `รางวัลเช็กอิน: ${e.rewardPerCheckIn} เหรียญ${e.completionReward ? ` + อยู่จนจบงาน ${e.completionReward} เหรียญ` : ''} × ${e.rewardSlots} คน (พักเหรียญไว้แล้ว)`)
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
        <div className="min-w-0 flex-1"><TimeField label={t(`${label} time`, `เวลา${label}`)} value={time} invalid={!!error} onChange={onTime} /></div>
      </div>
    </F>
  );
}

/** ตัวเลือกแบบปุ่มติดกัน */
function Segmented<V extends string>({ label, value, onChange, options, disabled }: { label: string; value: V; onChange: (v: V) => void; options: { value: V; label: string; icon?: ReactNode }[]; disabled?: boolean }) {
  return (
    <div className="space-y-1.5">
      <span className="text-xs font-bold text-indigo">{label}</span>
      <div role="radiogroup" aria-label={label} className={cx('grid gap-1 rounded-[14px] bg-lavender-soft p-1', disabled && 'opacity-50')} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={value === o.value} disabled={disabled} onClick={() => onChange(o.value)}
            className={cx('flex h-9 items-center justify-center gap-1.5 rounded-[11px] px-2 text-xs font-bold [&_svg]:size-3.5', value === o.value ? 'bg-card text-primary shadow-card' : 'text-indigo/60 hover:text-indigo')}>
            {o.icon}{o.label}
          </button>
        ))}
      </div>
    </div>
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

/** ช่องเวลา: ไอคอนนาฬิกาเดียว คลิกได้ทั้งช่อง เปิดตัวเลือกเวลาแบบเดียวกับช่องวันที่ (ซ่อนไอคอนของเบราว์เซอร์) */
export function TimeField({ value, onChange, invalid, label }: { value: string; onChange: (v: string) => void; invalid?: boolean; label: string }) {
  const { t } = useT();
  const open = (el: HTMLInputElement | null) => { try { el?.showPicker(); } catch { el?.focus(); } };
  return (
    <div className={cx(fieldBox(invalid), 'relative cursor-pointer')} onClick={(e) => { const input = e.currentTarget.querySelector('input'); if (e.target !== input) open(input); }}>
      <button type="button" tabIndex={-1} aria-label={t('Open time picker', 'เปิดตัวเลือกเวลา')} className="shrink-0 text-muted-foreground hover:text-primary"><Clock3 className="size-[17px]" /></button>
      <input type="time" aria-label={label} aria-invalid={invalid || undefined} value={value} onChange={(e) => onChange(e.target.value)}
        onClick={(e) => open(e.currentTarget)} className={cx(bareInput, 'tembo-time cursor-pointer')} />
    </div>
  );
}

/** แท็ก: เลือกจากกลุ่ม (วิชาการ อาชีพ เทคโนโลยี ศิลปะ สังคม กีฬา/การแข่งขัน พัฒนาตนเอง) หรือสร้างเอง · ไม่ซ้ำ · สูงสุด MAX_TAGS */
function TagPicker({ tags, onChange, error }: { tags: string[]; onChange: (v: string[]) => void; error?: string }) {
  const { t, p } = useT();
  const [draft, setDraft] = useState('');
  const [msg, setMsg] = useState('');
  const full = tags.length >= EVENT_RULES.MAX_TAGS;
  const toggle = (x: string) => onChange(tags.includes(x) ? tags.filter((y) => y !== x) : full ? tags : [...tags, x]);
  function add() {
    const v = draft.trim();
    if (!v) return;
    if (v.length > EVENT_TAG_MAX_LEN) { setMsg(t(`Up to ${EVENT_TAG_MAX_LEN} characters.`, `ไม่เกิน ${EVENT_TAG_MAX_LEN} ตัวอักษร`)); return; }
    const next = normalizeTags([...tags, v]);
    if (next.length === tags.length) { setMsg(t('That tag is already added.', 'มีแท็กนี้แล้ว')); return; }
    if (full) { setMsg(t(`Up to ${EVENT_RULES.MAX_TAGS} tags.`, `ได้สูงสุด ${EVENT_RULES.MAX_TAGS} แท็ก`)); return; }
    onChange(next); setDraft(''); setMsg('');
  }
  const custom = tags.filter((x) => !EVENT_TAGS.includes(x));
  return (
    <div className="flex flex-col gap-[5px]">
      <span className="text-xs font-bold text-indigo">{t('Tags', 'แท็ก')} <span className="font-normal text-muted-foreground">{t(`(choose several, up to ${EVENT_RULES.MAX_TAGS} · used for search and matching interests)`, `(เลือกได้หลายแท็ก ไม่เกิน ${EVENT_RULES.MAX_TAGS} · ใช้ค้นหาและจับคู่ความสนใจ)`)} · {tags.length}/{EVENT_RULES.MAX_TAGS}</span></span>
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {tags.map((x) => (
            <button key={x} type="button" onClick={() => toggle(x)} aria-label={t(`Remove tag ${x}`, `เอาแท็ก ${x} ออก`)} className="flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-white">
              {p(tagLabel(x))}<span aria-hidden>×</span>
            </button>
          ))}
        </div>
      )}
      <div className="space-y-2 rounded-2xl bg-lavender-soft/40 p-2.5">
        {EVENT_TAG_GROUPS.map((g) => (
          <div key={g.en}>
            <p className="mb-1 text-[11px] font-bold text-muted-foreground">{t(g.en, g.th)}</p>
            <div className="flex flex-wrap gap-1.5">
              {g.tags.filter((x) => !tags.includes(x.key)).map((x) => (
                <button key={x.key} type="button" disabled={full} onClick={() => toggle(x.key)}
                  className="rounded-full bg-card px-3 py-1.5 text-xs font-bold text-primary hover:bg-lavender disabled:opacity-40">{p(tagLabel(x.key))}</button>
              ))}
            </div>
          </div>
        ))}
        <div>
          <p className="mb-1 text-[11px] font-bold text-muted-foreground">{t('Create your own tag', 'สร้างแท็กเอง')}{custom.length > 0 && ` · ${custom.length}`}</p>
          <div className="flex gap-2">
            <div className={cx(fieldBox(!!msg), 'flex-1 bg-card')}>
              <input aria-label={t('New tag', 'แท็กใหม่')} className={bareInput} maxLength={EVENT_TAG_MAX_LEN + 5} value={draft} disabled={full}
                onChange={(e) => { setDraft(e.target.value); setMsg(''); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } }}
                placeholder={full ? t('Tag limit reached', 'แท็กครบแล้ว') : t('e.g. Robotics', 'เช่น หุ่นยนต์')} />
            </div>
            <button type="button" onClick={add} disabled={full || !draft.trim()} className="h-[46px] shrink-0 rounded-[14px] bg-primary px-4 text-xs font-bold text-white disabled:opacity-40">{t('Add', 'เพิ่ม')}</button>
          </div>
          <FieldError>{msg || error}</FieldError>
        </div>
      </div>
    </div>
  );
}
