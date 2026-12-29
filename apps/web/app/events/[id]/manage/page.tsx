'use client';
import { use, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import {
  ArrowLeft, BadgeCheck, Ban, Check, CheckCircle2, Coins, Download, Hourglass, ListChecks, LayoutDashboard, Pencil, QrCode, RefreshCw, Search, UserCheck, UserX, Users, X,
} from 'lucide-react';
import {
  EVENT_PHASE_LABEL, EVENT_REWARD_MODE_LABEL, facultyLabel, type CheckInCodeResponse, type CheckInQrMode, type EventAttendee, type EventDetail, type RegistrationStatus,
} from '@tembo/shared';
import { CoinWord, useT } from '@/lib/i18n';
import { api, patch, post } from '@/lib/api';
import { AppShell } from '@/components/shell';
import { Badge, Button, cx, ErrorText, fmtDate, Spinner } from '@/components/ui';
import { eventTimeShort, timeOnly } from '@/components/event/util';

export default function ManagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AppShell><Manage id={id} /></AppShell>;
}

type Tab = 'overview' | 'registrations' | 'attendance' | 'rewards';
const card = 'rounded-[20px] bg-card p-4 shadow-card';

/**
 * Manage Event (ผู้จัด): ภาพรวม · ผู้สมัคร (อนุมัติ/ปฏิเสธ/คิวรอ) · เช็กอิน (QR, เปิด/ปิด, ช่วงเวลา, รายชื่อ) · รางวัล
 */
function Manage({ id }: { id: string }) {
  const { t, lang } = useT();
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [people, setPeople] = useState<EventAttendee[]>([]);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('overview');

  const load = useCallback(async () => {
    try {
      const [e, list] = await Promise.all([api<EventDetail>(`/events/${id}`), api<EventAttendee[]>(`/events/${id}/attendees`)]);
      setEvent(e); setPeople(list); setError('');
    } catch (e) { setError((e as Error).message); }
  }, [id]);
  useEffect(() => { load(); const h = setInterval(load, 15_000); return () => clearInterval(h); }, [load]);
  useEffect(() => {
    const sync = () => {
      const h = window.location.hash.slice(1) as Tab;
      if (['overview', 'registrations', 'attendance', 'rewards'].includes(h)) setTab(h);
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  if (!event) return error ? <div className="mx-auto max-w-3xl"><ErrorText>{error}</ErrorText></div> : <Spinner />;
  const pending = people.filter((x) => x.status === 'PENDING').length;
  const tabs: { key: Tab; en: string; th: string; icon: typeof Users; badge?: number }[] = [
    { key: 'overview', en: 'Overview', th: 'ภาพรวม', icon: LayoutDashboard },
    { key: 'registrations', en: 'Registrations', th: 'ผู้สมัคร', icon: Users, badge: pending },
    { key: 'attendance', en: 'Attendance', th: 'เช็กอิน', icon: QrCode },
    { key: 'rewards', en: 'Rewards', th: 'รางวัล', icon: Coins },
  ];
  const select = (k: Tab) => { setTab(k); history.replaceState(null, '', `#${k}`); };

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <Link href={`/events/${id}`} className="flex items-center gap-1 text-sm font-bold text-muted-foreground hover:text-indigo"><ArrowLeft className="size-4" />{t('Back to event', 'กลับไปที่กิจกรรม')}</Link>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-extrabold">{event.title}</h1>
            <PhaseBadge phase={event.phase} />
          </div>
          <p className="text-xs text-muted-foreground">{eventTimeShort(event.startsAt, event.endsAt, lang)} · {event.location}</p>
        </div>
        {(event.status === 'PUBLISHED' || event.status === 'PENDING_REVIEW') && new Date(event.startsAt) > new Date() && (
          <Link href={`/events/${id}/edit`} className="flex h-9 items-center gap-1.5 rounded-full bg-lavender-soft px-4 text-xs font-bold text-primary hover:bg-lavender"><Pencil className="size-3.5" />{t('Edit event', 'แก้ไขกิจกรรม')}</Link>
        )}
      </div>

      <nav role="tablist" aria-label={t('Manage event', 'จัดการกิจกรรม')} className="-mx-5 flex gap-2 overflow-x-auto px-5 md:mx-0 md:px-0">
        {tabs.map((x) => (
          <button key={x.key} type="button" role="tab" aria-selected={tab === x.key} onClick={() => select(x.key)}
            className={cx('flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-bold whitespace-nowrap [&_svg]:size-4', tab === x.key ? 'bg-indigo text-white' : 'bg-card text-indigo shadow-sm hover:bg-lavender-soft')}>
            <x.icon />{t(x.en, x.th)}
            {!!x.badge && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] text-white">{x.badge}</span>}
          </button>
        ))}
      </nav>
      <ErrorText>{error}</ErrorText>

      {tab === 'overview' && <Overview event={event} people={people} go={select} />}
      {tab === 'registrations' && <Registrations event={event} people={people} onChange={(list) => { setPeople(list); load(); }} />}
      {tab === 'attendance' && <Attendance event={event} people={people} onChange={load} />}
      {tab === 'rewards' && <Rewards event={event} people={people} onDrawn={(list) => { setPeople(list); load(); }} />}
    </div>
  );
}

function PhaseBadge({ phase }: { phase: EventDetail['phase'] }) {
  const { p } = useT();
  const tone = phase === 'PUBLISHED' || phase === 'ONGOING' ? 'success' : phase === 'CANCELLED' || phase === 'REJECTED' ? 'muted' : phase === 'COMPLETED' ? 'outline' : 'warning';
  return <Badge tone={tone}>{p(EVENT_PHASE_LABEL[phase])}</Badge>;
}

// ───────── ภาพรวม ─────────

function Overview({ event: e, people, go }: { event: EventDetail; people: EventAttendee[]; go: (t: Tab) => void }) {
  const { t, p } = useT();
  const n = (s: RegistrationStatus) => people.filter((x) => x.status === s).length;
  const approved = n('REGISTERED');
  const checked = people.filter((x) => x.checkedInAt).length;
  const tiles: { label: string; value: string; tone: string; tab: Tab }[] = [
    { label: t('Approved', 'อนุมัติแล้ว'), value: `${approved}${e.capacity ? ` / ${e.capacity}` : ''}`, tone: 'text-success', tab: 'registrations' },
    { label: t('Pending', 'รออนุมัติ'), value: String(n('PENDING')), tone: 'text-warning-foreground', tab: 'registrations' },
    { label: t('Waitlist', 'คิวรอ'), value: String(n('WAITLISTED')), tone: 'text-primary', tab: 'registrations' },
    { label: t('Rejected', 'ปฏิเสธ'), value: String(n('REJECTED')), tone: 'text-muted-foreground', tab: 'registrations' },
    { label: t('Checked in', 'เช็กอินแล้ว'), value: String(checked), tone: 'text-success', tab: 'attendance' },
    { label: t('Not checked in', 'ยังไม่เช็กอิน'), value: String(Math.max(0, approved - checked)), tone: 'text-indigo', tab: 'attendance' },
  ];
  if (e.rewardPerCheckIn > 0) tiles.push({ label: t('Rewards paid', 'จ่ายรางวัลแล้ว'), value: `${e.rewardedCount} / ${e.rewardSlots}`, tone: 'text-warning-foreground', tab: 'rewards' });
  const elig = [
    e.verifiedOnly ? t('Verified CMU email', 'ยืนยันอีเมล มช.') : null,
    e.eligibleMemberTypes.length === 1 ? (e.eligibleMemberTypes[0] === 'STAFF' ? t('Staff only', 'เฉพาะบุคลากร') : t('Students only', 'เฉพาะนักศึกษา')) : null,
    e.restrictedToList ? t(`${e.allowedEmails.length} listed emails`, `เฉพาะรายชื่อ ${e.allowedEmails.length} อีเมล`) : null,
    e.eligibleFaculties.length ? e.eligibleFaculties.map((f) => p(facultyLabel(f))).join(', ') : null,
    e.eligibleYears.length ? t(`Year ${e.eligibleYears.join(', ')}`, `ปี ${e.eligibleYears.join(', ')}`) : null,
  ].filter(Boolean);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map((x) => (
          <button key={x.label} type="button" onClick={() => go(x.tab)} className={cx(card, 'p-3 text-left hover:ring-2 hover:ring-primary/20')}>
            <span className="block text-[11px] font-bold text-muted-foreground">{x.label}</span>
            <b className={cx('text-2xl font-extrabold', x.tone)}>{x.value}</b>
          </button>
        ))}
      </div>
      <section className={cx(card, 'space-y-2 text-[13px]')}>
        <h2 className="text-sm font-extrabold">{t('Settings', 'การตั้งค่า')}</h2>
        <Setting label={t('Registration', 'ช่องทางลงทะเบียน')} value={e.registrationMode === 'TEMBO' ? t('TEMBO only', 'TEMBO เท่านั้น') : e.registrationMode === 'FORM' ? t('Form only', 'ฟอร์มเท่านั้น') : t(`TEMBO + form${e.formRequired ? ' (required)' : ''}`, `TEMBO + ฟอร์ม${e.formRequired ? ' (บังคับ)' : ''}`)} />
        <Setting label={t('Approval', 'การอนุมัติ')} value={e.approvalMode === 'AUTO' ? t('Automatic', 'อัตโนมัติ') : t('Organizer approves', 'ผู้จัดอนุมัติเอง')} />
        <Setting label={t('Capacity', 'จำนวนที่รับ')} value={e.capacity ? t(`${e.capacity} people · waitlist ${e.waitlistEnabled ? 'on' : 'off'}`, `${e.capacity} คน · คิวรอ${e.waitlistEnabled ? 'เปิด' : 'ปิด'}`) : t('Unlimited', 'ไม่จำกัด')} />
        <Setting label={t('Who can join', 'คุณสมบัติ')} value={elig.length ? elig.join(' · ') : t('All participants', 'ทุกคน')} />
        <Setting label={t('Check-in', 'เช็กอิน')} value={`${e.checkInEnabled ? t('On', 'เปิด') : t('Off', 'ปิด')} · ${timeOnly(e.checkInOpensAt)}–${timeOnly(e.checkInClosesAt)} · ${e.checkInQrMode === 'STATIC' ? t('fixed QR', 'QR คงที่') : t('QR changes every minute', 'QR เปลี่ยนทุกนาที')}`} />
        <Setting label={t('Reward', 'รางวัล')} value={e.rewardPerCheckIn > 0 ? t(`${e.rewardPerCheckIn} Coin${e.completionReward ? ` + ${e.completionReward} at the end` : ''} × ${e.rewardSlots} people`, `${e.rewardPerCheckIn} เหรียญ${e.completionReward ? ` + อยู่จนจบ ${e.completionReward}` : ''} × ${e.rewardSlots} คน`) : t('No reward', 'ไม่มีรางวัล')} />
      </section>
    </div>
  );
}
function Setting({ label, value }: { label: string; value: string }) {
  return <div className="flex gap-3"><span className="w-32 shrink-0 text-muted-foreground">{label}</span><b className="min-w-0 flex-1">{value}</b></div>;
}

// ───────── ผู้สมัคร ─────────

type Filter = 'all' | RegistrationStatus | 'checked' | 'unchecked';
const STATUS_LABEL: Record<RegistrationStatus, [string, string, 'success' | 'warning' | 'muted' | 'soft' | 'outline']> = {
  REGISTERED: ['Approved', 'อนุมัติแล้ว', 'success'],
  PENDING: ['Pending', 'รออนุมัติ', 'warning'],
  WAITLISTED: ['Waitlisted', 'คิวรอ', 'soft'],
  REJECTED: ['Rejected', 'ปฏิเสธ', 'muted'],
  CANCELLED: ['Cancelled', 'ยกเลิก', 'outline'],
};

function usePeopleFilter(people: EventAttendee[], initial: Filter) {
  const [filter, setFilter] = useState<Filter>(initial);
  const [q, setQ] = useState('');
  const shown = useMemo(() => people.filter((x) =>
    (filter === 'all' || (filter === 'checked' ? !!x.checkedInAt : filter === 'unchecked' ? x.status === 'REGISTERED' && !x.checkedInAt : x.status === filter))
    && (!q.trim() || `${x.name ?? ''} ${x.email}`.toLowerCase().includes(q.trim().toLowerCase()))), [people, filter, q]);
  return { filter, setFilter, q, setQ, shown };
}

function FilterBar({ items, filter, setFilter, q, setQ, people }: { items: Filter[]; filter: Filter; setFilter: (f: Filter) => void; q: string; setQ: (v: string) => void; people: EventAttendee[] }) {
  const { t } = useT();
  const label = (f: Filter) => f === 'all' ? t('All', 'ทั้งหมด') : f === 'checked' ? t('Checked in', 'เช็กอินแล้ว') : f === 'unchecked' ? t('Not checked in', 'ยังไม่เช็กอิน') : t(STATUS_LABEL[f][0], STATUS_LABEL[f][1]);
  const count = (f: Filter) => f === 'all' ? people.length : f === 'checked' ? people.filter((x) => x.checkedInAt).length : f === 'unchecked' ? people.filter((x) => x.status === 'REGISTERED' && !x.checkedInAt).length : people.filter((x) => x.status === f).length;
  return (
    <div className="space-y-2">
      <div className="flex h-10 items-center gap-2 rounded-full border border-border bg-card px-3">
        <Search className="size-4 text-muted-foreground" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search name or email', 'ค้นหาชื่อหรืออีเมล')} aria-label={t('Search', 'ค้นหา')} className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
      </div>
      <div role="tablist" className="-mx-5 flex gap-1.5 overflow-x-auto px-5 md:mx-0 md:px-0">
        {items.map((f) => (
          <button key={f} type="button" role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
            className={cx('shrink-0 rounded-full px-3 py-1.5 text-xs font-bold whitespace-nowrap', filter === f ? 'bg-primary text-white' : 'bg-lavender-soft text-primary')}>{label(f)} <span className="opacity-70">{count(f)}</span></button>
        ))}
      </div>
    </div>
  );
}

function PersonLine({ x }: { x: EventAttendee }) {
  const { t, p } = useT();
  return (
    <span className="min-w-0 flex-1 leading-tight">
      <b className="flex items-center gap-1 text-sm">{x.name ?? t('No name', 'ไม่ระบุชื่อ')}{x.verified && <BadgeCheck className="size-3.5 text-primary" />}</b>
      <span className="block truncate text-xs text-muted-foreground">{x.email}</span>
      <span className="block truncate text-[11px] text-muted-foreground">{[x.faculty ? p(facultyLabel(x.faculty)) : null, x.studyYear ? t(`Year ${x.studyYear}`, `ปี ${x.studyYear}`) : null, `${t('applied', 'สมัคร')} ${fmtDate(x.registeredAt)}`].filter(Boolean).join(' · ')}</span>
    </span>
  );
}

function Registrations({ event, people, onChange }: { event: EventDetail; people: EventAttendee[]; onChange: (list: EventAttendee[]) => void }) {
  const { t } = useT();
  const f = usePeopleFilter(people, people.some((x) => x.status === 'PENDING') ? 'PENDING' : 'all');
  const [busy, setBusy] = useState('');
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const open = event.status === 'PUBLISHED' && new Date(event.endsAt) > new Date();
  async function decide(x: EventAttendee, action: 'approve' | 'reject' | 'waitlist', why?: string) {
    setBusy(x.id + action); setError('');
    try {
      onChange(await post<EventAttendee[]>(`/events/${event.id}/registrations/${x.id}/decision`, { action, reason: why || undefined }));
      setRejecting(null); setReason('');
    } catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  }
  return (
    <section className={cx(card, 'space-y-3')}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-extrabold">{t('Registrations', 'ผู้สมัคร')}</h2>
        <span className="text-xs text-muted-foreground">{event.approvalMode === 'MANUAL' ? t('You approve each person', 'คุณอนุมัติทีละคน') : t('Approved automatically', 'อนุมัติอัตโนมัติ')}</span>
      </div>
      <FilterBar items={['all', 'PENDING', 'REGISTERED', 'WAITLISTED', 'REJECTED']} {...f} people={people} />
      <ErrorText>{error}</ErrorText>
      {!f.shown.length ? <p className="py-6 text-center text-sm text-muted-foreground">{t('No one here', 'ไม่มีรายชื่อ')}</p> : (
        <ul className="divide-y divide-border">
          {f.shown.map((x) => {
            const [en, th, tone] = STATUS_LABEL[x.status];
            return (
              <li key={x.id} className="space-y-2 py-3">
                <div className="flex items-start gap-3">
                  <PersonLine x={x} />
                  <span className="flex flex-col items-end gap-1">
                    <Badge tone={tone}>{t(en, th)}</Badge>
                    {x.checkedInAt && <Badge tone="success"><CheckCircle2 />{timeOnly(x.checkedInAt)}</Badge>}
                  </span>
                </div>
                {x.status === 'REJECTED' && x.rejectReason && <p className="rounded-lg bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">{t('Reason:', 'เหตุผล:')} {x.rejectReason}</p>}
                {open && !x.checkedInAt && (
                  rejecting === x.id ? (
                    <form onSubmit={(ev) => { ev.preventDefault(); decide(x, 'reject', reason); }} className="flex gap-2">
                      <input autoFocus value={reason} onChange={(ev) => setReason(ev.target.value)} maxLength={300} placeholder={t('Reason (optional, the applicant will see it)', 'เหตุผล (ไม่บังคับ ผู้สมัครจะเห็น)')}
                        className="h-9 min-w-0 flex-1 rounded-full border border-border px-3 text-xs outline-none focus:border-primary" />
                      <button disabled={!!busy} className="h-9 rounded-full bg-destructive px-3 text-xs font-bold text-white disabled:opacity-60">{t('Decline', 'ปฏิเสธ')}</button>
                      <button type="button" onClick={() => setRejecting(null)} aria-label={t('Cancel', 'ยกเลิก')} className="rounded-full p-2 text-muted-foreground hover:bg-lavender-soft"><X className="size-4" /></button>
                    </form>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {x.status !== 'REGISTERED' && <Act onClick={() => decide(x, 'approve')} busy={busy === x.id + 'approve'} icon={<UserCheck />} tone="bg-success text-white">{t('Approve', 'อนุมัติ')}</Act>}
                      {x.status !== 'WAITLISTED' && event.capacity !== null && <Act onClick={() => decide(x, 'waitlist')} busy={busy === x.id + 'waitlist'} icon={<Hourglass />} tone="bg-lavender-soft text-primary">{t('Waitlist', 'ย้ายเข้าคิวรอ')}</Act>}
                      {x.status !== 'REJECTED' && <Act onClick={() => { setRejecting(x.id); setReason(''); }} icon={<UserX />} tone="bg-[#fde3e3] text-destructive">{t('Decline', 'ปฏิเสธ')}</Act>}
                    </div>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
function Act({ children, onClick, busy, icon, tone }: { children: React.ReactNode; onClick: () => void; busy?: boolean; icon: React.ReactNode; tone: string }) {
  return <button type="button" onClick={onClick} disabled={busy} className={cx('flex h-8 items-center gap-1 rounded-full px-3 text-xs font-bold disabled:opacity-60 [&_svg]:size-3.5', tone)}>{icon}{children}</button>;
}

// ───────── เช็กอิน ─────────

const pad = (n: number) => String(n).padStart(2, '0');
const toLocal = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

function Attendance({ event, people, onChange }: { event: EventDetail; people: EventAttendee[]; onChange: () => void }) {
  const { t } = useT();
  const approved = people.filter((x) => x.status === 'REGISTERED' || x.checkedInAt);
  const f = usePeopleFilter(approved, 'all');
  const [busy, setBusy] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const now = Date.now();
  const canManual = event.status === 'PUBLISHED' && now >= Date.parse(event.checkInOpensAt) && now <= Date.parse(event.checkInClosesAt);
  async function checkInFor(x: EventAttendee) {
    setBusy(x.id); setError('');
    try { await post(`/events/${event.id}/registrations/${x.id}/checkin`); setConfirmId(null); onChange(); } catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  }
  return (
    <div className="space-y-3">
      {event.status === 'PUBLISHED' ? <CheckInPanel event={event} onChange={onChange} /> : <section className={cx(card, 'text-center text-sm text-muted-foreground')}>{t('Check-in opens after the event is approved.', 'เปิดเช็กอินได้หลังกิจกรรมผ่านการอนุมัติ')}</section>}
      <section className={cx(card, 'space-y-3')}>
        <h2 className="flex items-center gap-1.5 font-extrabold"><ListChecks className="size-5" />{t('Attendance', 'รายชื่อเช็กอิน')} <span className="text-sm font-bold text-muted-foreground">{approved.filter((x) => x.checkedInAt).length}/{approved.length}</span></h2>
        <FilterBar items={['all', 'checked', 'unchecked']} {...f} people={approved} />
        <p className="text-[11px] text-muted-foreground">{canManual
          ? t('Someone can’t scan (e.g. phone battery died)? Tap “Check in for them”. They get the reward as usual.', 'ผู้เข้าร่วมสแกนไม่ได้ (เช่น แบตหมด)? กด "เช็กอินให้" ได้ ผู้เข้าร่วมได้รับรางวัลตามปกติ')
          : t('You can check people in yourself during check-in time.', 'กดเช็กอินให้ผู้เข้าร่วมแทนได้ในช่วงเวลาเช็กอิน')}</p>
        <ErrorText>{error}</ErrorText>
        {!f.shown.length ? <p className="py-6 text-center text-sm text-muted-foreground">{t('No one here', 'ไม่มีรายชื่อ')}</p> : (
          <ul className="divide-y divide-border">
            {f.shown.map((x) => (
              <li key={x.id} className="flex items-center gap-3 py-2.5">
                <PersonLine x={x} />
                {x.checkedInAt ? (
                  <span className="flex flex-col items-end gap-1">
                    <Badge tone="success"><CheckCircle2 />{t('In', 'เช็กอิน')} {timeOnly(x.checkedInAt)}</Badge>
                    {x.checkedInByOrganizer && <span className="text-[10px] text-muted-foreground">{t('by you', 'ผู้จัดเช็กอินให้')}</span>}
                    {x.completedAt && <span className="text-[10px] font-bold text-success">{t('Stayed to the end', 'อยู่จนจบงาน')} {timeOnly(x.completedAt)}</span>}
                  </span>
                ) : canManual ? (
                  confirmId === x.id ? (
                    <span className="flex items-center gap-1">
                      <button type="button" disabled={!!busy} onClick={() => checkInFor(x)} className="h-8 rounded-full bg-success px-3 text-xs font-bold text-white disabled:opacity-60">{t('Confirm', 'ยืนยัน')}</button>
                      <button type="button" onClick={() => setConfirmId(null)} aria-label={t('Cancel', 'ยกเลิก')} className="rounded-full p-1.5 text-muted-foreground hover:bg-lavender-soft"><X className="size-4" /></button>
                    </span>
                  ) : <button type="button" onClick={() => setConfirmId(x.id)} className="flex h-8 items-center gap-1 rounded-full bg-lavender-soft px-3 text-xs font-bold text-primary hover:bg-lavender"><UserCheck className="size-3.5" />{t('Check in for them', 'เช็กอินให้')}</button>
                ) : <Badge tone="muted">{t('Not here yet', 'ยังไม่มา')}</Badge>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function CheckInPanel({ event, onChange }: { event: EventDetail; onChange: () => void }) {
  const { t } = useT();
  const [data, setData] = useState<CheckInCodeResponse | null>(null);
  const [qr, setQr] = useState('');
  const [error, setError] = useState('');
  const [left, setLeft] = useState(0);
  const [saving, setSaving] = useState(false);
  const [win, setWin] = useState({ open: toLocal(event.checkInOpensAt), close: toLocal(event.checkInClosesAt) });

  const show = useCallback(async (d: CheckInCodeResponse) => {
    setData(d); setLeft(d.expiresInSec ?? 0); setError('');
    setWin({ open: toLocal(d.opensAt), close: toLocal(d.closesAt) });
    // ใช้ origin ของหน้าเว็บที่เปิดอยู่ เผื่อเซิร์ฟเวอร์ตั้ง WEB_ORIGIN ไม่ตรง
    setQr(d.code ? await QRCode.toDataURL(`${window.location.origin}/events/${event.id}/checkin?code=${d.code}`, { width: 720, margin: 2, color: { dark: '#20105c', light: '#ffffff' } }) : '');
  }, [event.id]);
  const refresh = useCallback(async () => {
    try { await show(await api<CheckInCodeResponse>(`/events/${event.id}/checkin-code`)); } catch (e) { setError((e as Error).message); }
  }, [event.id, show]);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    if (!data || data.qrMode !== 'DYNAMIC' || !data.windowOpen) return;
    const h = setInterval(() => setLeft((s) => { if (s <= 1) { refresh(); return 0; } return s - 1; }), 1000);
    return () => clearInterval(h);
  }, [data, refresh]);

  async function save(body: { enabled?: boolean; qrMode?: CheckInQrMode; opensAt?: string | null; closesAt?: string | null }) {
    setSaving(true); setError('');
    try { await show(await patch<CheckInCodeResponse>(`/events/${event.id}/checkin-settings`, body)); onChange(); } catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  }
  const download = () => {
    const a = document.createElement('a');
    a.href = qr; a.download = `tembo-checkin-${event.title.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40)}.png`; a.click();
  };

  if (!data) return <section className={cx(card, 'text-center')}><p className="text-sm text-muted-foreground">{error || t('Loading…', 'กำลังโหลด…')}</p><button type="button" onClick={refresh} className="mt-2 inline-flex items-center gap-1 text-sm font-bold text-primary"><RefreshCw className="size-4" />{t('Try again', 'ลองอีกครั้ง')}</button></section>;
  return (
    <section className={cx(card, 'space-y-4')}>
      <div className="flex items-center gap-3">
        <h2 className="flex-1 font-extrabold">{t('Check-in QR', 'QR เช็กอิน')}</h2>
        <label className="flex cursor-pointer items-center gap-2 text-xs font-bold">
          {data.enabled ? t('Check-in on', 'เปิดเช็กอิน') : t('Check-in off', 'ปิดเช็กอิน')}
          <input type="checkbox" role="switch" checked={data.enabled} disabled={saving} onChange={(ev) => save({ enabled: ev.target.checked })} className="peer sr-only" />
          <span aria-hidden className={cx('relative h-6 w-11 rounded-full transition-colors', data.enabled ? 'bg-success' : 'bg-muted')}><span className={cx('absolute top-0.5 size-5 rounded-full bg-white shadow transition-all', data.enabled ? 'left-[22px]' : 'left-0.5')} /></span>
        </label>
      </div>
      <div role="radiogroup" aria-label={t('QR type', 'แบบ QR')} className="grid grid-cols-2 gap-1 rounded-[14px] bg-lavender-soft p-1">
        {(['DYNAMIC', 'STATIC'] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={data.qrMode === m} disabled={saving} onClick={() => data.qrMode !== m && save({ qrMode: m })}
            className={cx('rounded-[11px] px-2 py-2 text-xs font-bold leading-tight', data.qrMode === m ? 'bg-card text-primary shadow-card' : 'text-indigo/60')}>
            {m === 'DYNAMIC' ? t('Changes every minute', 'เปลี่ยนทุกนาที') : t('Fixed (printable)', 'คงที่ (พิมพ์/ดาวน์โหลดได้)')}
            <span className="block text-[10px] font-medium text-muted-foreground">{m === 'DYNAMIC' ? t('Show on a screen; hard to share', 'เปิดบนจอที่หน้างาน แชร์ต่อยาก') : t('Simple, but can be shared', 'ใช้ง่าย แต่อาจถูกส่งต่อได้')}</span>
          </button>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="space-y-1 text-xs font-bold text-indigo">{t('Opens', 'เปิดเช็กอิน')}
          <input type="datetime-local" value={win.open} onChange={(ev) => setWin({ ...win, open: ev.target.value })} className="h-10 w-full rounded-xl border border-border px-2 text-sm font-normal outline-none focus:border-primary" />
        </label>
        <label className="space-y-1 text-xs font-bold text-indigo">{t('Closes', 'ปิดเช็กอิน')}
          <input type="datetime-local" value={win.close} onChange={(ev) => setWin({ ...win, close: ev.target.value })} className="h-10 w-full rounded-xl border border-border px-2 text-sm font-normal outline-none focus:border-primary" />
        </label>
        <div className="flex gap-1.5">
          <button type="button" disabled={saving} onClick={() => save({ opensAt: new Date(win.open).toISOString(), closesAt: new Date(win.close).toISOString() })} className="h-10 rounded-full bg-primary px-4 text-xs font-bold text-white disabled:opacity-60">{t('Save time', 'บันทึกเวลา')}</button>
          {event.checkInCustomWindow && <button type="button" disabled={saving} onClick={() => save({ opensAt: null, closesAt: null })} className="h-10 rounded-full bg-lavender-soft px-3 text-xs font-bold text-primary">{t('Default', 'ค่าเริ่มต้น')}</button>}
        </div>
      </div>
      <ErrorText>{error}</ErrorText>
      <div className="rounded-2xl bg-lavender-soft/60 p-4 text-center">
        {!data.enabled ? (
          <p className="flex items-center justify-center gap-1.5 py-6 text-sm font-bold text-muted-foreground"><Ban className="size-4" />{t('Check-in is off. Attendees can’t check in.', 'ปิดเช็กอินอยู่ ผู้เข้าร่วมเช็กอินไม่ได้')}</p>
        ) : qr ? (
          <>
            <p className="text-sm font-extrabold">{t('Ask attendees to scan this QR with their phone camera', 'ให้ผู้เข้าร่วมสแกน QR นี้ด้วยกล้องมือถือ')}</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt={t(`Check-in QR, code ${data.code}`, `QR เช็กอิน รหัส ${data.code}`)} className="mx-auto my-3 size-60 rounded-xl bg-white" />
            <p className="font-mono text-2xl font-extrabold tracking-[0.3em]">{data.code}</p>
            <p className="mt-1 text-xs text-muted-foreground">{data.qrMode === 'DYNAMIC'
              ? t(`Code changes in ${left}s · or type it on the event’s check-in page`, `รหัสเปลี่ยนใน ${left} วินาที · หรือพิมพ์รหัสที่หน้าเช็กอินของกิจกรรม`)
              : data.windowOpen ? t('Works only for this event, during check-in time', 'ใช้ได้เฉพาะกิจกรรมนี้ ในช่วงเวลาเช็กอิน') : t(`Check-in opens ${timeOnly(data.opensAt)}. You can print this QR now.`, `เปิดเช็กอิน ${timeOnly(data.opensAt)} น. · ดาวน์โหลดไปพิมพ์ไว้ก่อนได้`)}</p>
            {data.qrMode === 'STATIC' && <button type="button" onClick={download} className="mt-3 inline-flex h-10 items-center gap-1.5 rounded-full bg-indigo px-5 text-xs font-bold text-white"><Download className="size-4" />{t('Download QR (PNG)', 'ดาวน์โหลด QR (PNG)')}</button>}
          </>
        ) : (
          <p className="py-6 text-sm text-muted-foreground">{t(`The QR appears when check-in opens (${timeOnly(data.opensAt)}–${timeOnly(data.closesAt)}). Choose “Fixed” to print it in advance.`, `QR จะขึ้นเมื่อถึงเวลาเช็กอิน (${timeOnly(data.opensAt)}–${timeOnly(data.closesAt)} น.) · เลือกแบบ "คงที่" ถ้าต้องการพิมพ์ไว้ก่อน`)}</p>
        )}
      </div>
    </section>
  );
}

// ───────── รางวัล ─────────

function Rewards({ event: e, people, onDrawn }: { event: EventDetail; people: EventAttendee[]; onDrawn: (list: EventAttendee[]) => void }) {
  const { t, p } = useT();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const random = e.rewardMode === 'RANDOM';
  const checkedIn = people.filter((x) => x.checkedInAt && x.status === 'REGISTERED').length;
  const canDraw = random && !e.rewardDrawnAt && new Date(e.endsAt) <= new Date();
  async function draw() {
    setBusy(true); setErr('');
    try { onDrawn(await post<EventAttendee[]>(`/events/${e.id}/draw`)); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  }
  const paid = people.filter((x) => x.reward > 0).sort((a, b) => (a.checkedInAt ?? '').localeCompare(b.checkedInAt ?? ''));
  if (e.rewardPerCheckIn <= 0) return <section className={cx(card, 'py-8 text-center text-sm text-muted-foreground')}>{t('This event has no check-in reward.', 'กิจกรรมนี้ไม่มีรางวัลเช็กอิน')}</section>;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile label={t('Per person', 'ต่อคน')} value={<>{e.rewardPerCheckIn}{e.completionReward ? ` + ${e.completionReward}` : ''} <CoinWord /></>} />
        <Tile label={t('Paid', 'จ่ายแล้ว')} value={`${e.rewardedCount} / ${e.rewardSlots} ${t('people', 'คน')}`} />
        <Tile label={t('Coin paid', 'เหรียญที่จ่าย')} value={<>{paid.reduce((a, x) => a + x.reward, 0)} <CoinWord /></>} />
        <Tile label={t('Left in escrow', 'คงเหลือ (พักไว้)')} value={<>{e.escrowBalance ?? 0} <CoinWord /></>} />
      </div>
      <p className="px-1 text-xs font-bold text-indigo">{p(EVENT_REWARD_MODE_LABEL[e.rewardMode].title)} · <span className="font-normal text-muted-foreground">{p(EVENT_REWARD_MODE_LABEL[e.rewardMode].hint)}</span></p>
      {random ? (
        <section className={cx(card, 'space-y-2')}>
          <h2 className="font-extrabold">{t('Lucky draw', 'สุ่มผู้โชคดี')}</h2>
          {e.rewardDrawnAt ? (
            <p className="text-sm text-success">{t(`Drawn on ${fmtDate(e.rewardDrawnAt)} ${timeOnly(e.rewardDrawnAt)}: ${e.rewardedCount} winners from ${checkedIn} people who checked in. Everyone who joined has been notified.`, `สุ่มแล้วเมื่อ ${fmtDate(e.rewardDrawnAt)} ${timeOnly(e.rewardDrawnAt)} · ได้รางวัล ${e.rewardedCount} คน จากผู้เช็กอิน ${checkedIn} คน · แจ้งผลผู้เข้าร่วมทุกคนแล้ว`)}</p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">{t(`${checkedIn} people have checked in. ${e.rewardSlots} will be drawn from them only. TEMBO draws automatically when check-in closes if you don’t.`, `เช็กอินแล้ว ${checkedIn} คน · จะสุ่ม ${e.rewardSlots} คนจากผู้ที่เช็กอินเท่านั้น · ถ้าไม่กด ระบบสุ่มให้อัตโนมัติเมื่อปิดช่วงเช็กอิน`)}</p>
              <Button disabled={!canDraw || busy || !checkedIn} onClick={draw}>{busy ? t('Drawing…', 'กำลังสุ่ม…') : t('Draw winners', 'สุ่มผู้โชคดี')}</Button>
              {!canDraw && <p className="text-[11px] text-muted-foreground">{t(`Available after the event ends (${fmtDate(e.endsAt)} ${timeOnly(e.endsAt)})`, `กดได้หลังงานจบ (${fmtDate(e.endsAt)} ${timeOnly(e.endsAt)})`)}</p>}
              <ErrorText>{err}</ErrorText>
            </>
          )}
        </section>
      ) : <p className="px-1 text-xs text-muted-foreground">{t('Coin is paid automatically, once per person, only after a successful check-in. What’s left comes back to you after the event.', 'ระบบจ่ายเหรียญให้อัตโนมัติ ครั้งเดียวต่อคน เฉพาะเมื่อเช็กอินสำเร็จ · เหรียญที่เหลือคืนให้คุณเมื่อจบงาน')}</p>}
      <section className={cx(card, 'space-y-2')}>
        <h2 className="font-extrabold">{random ? t('Winners', 'ผู้โชคดี') : t('Recipients', 'ผู้ได้รับรางวัล')} ({paid.length})</h2>
        {!paid.length ? <p className="py-6 text-center text-sm text-muted-foreground">{t('No one has received a reward yet', 'ยังไม่มีผู้ได้รับรางวัล')}</p> : (
          <ul className="divide-y divide-border">
            {paid.map((x) => (
              <li key={x.id} className="flex items-center gap-3 py-2.5">
                <PersonLine x={x} />
                <span className="text-right text-xs leading-tight"><b className="block text-sm text-warning-foreground">+{x.reward} <CoinWord /></b>{x.completionPaid > 0 && <span className="block text-[10px] text-success">{t(`incl. ${x.completionPaid} for staying`, `รวมอยู่จนจบ ${x.completionPaid}`)}</span>}{x.checkedInAt && <span className="text-muted-foreground">{fmtDate(x.checkedInAt)} {timeOnly(x.checkedInAt)}</span>}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="flex items-center gap-1 px-1 text-[11px] text-muted-foreground"><Check className="size-3.5" />{t('Every payout is recorded in the Coin ledger and can’t be paid twice.', 'ทุกการจ่ายบันทึกในบัญชีเหรียญ และจ่ายซ้ำไม่ได้')}</p>
    </div>
  );
}
function Tile({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className={cx(card, 'p-3')}><span className="block text-[11px] font-bold text-muted-foreground">{label}</span><b className="text-lg font-extrabold">{value}</b></div>;
}
