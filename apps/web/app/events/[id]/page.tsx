'use client';
import { use, useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BadgeCheck, Ban, Bookmark, CalendarClock, CalendarDays, CalendarPlus, CheckCircle2, Clock, Coins, ExternalLink, Hourglass,
  Lock, MapPin, Pencil, QrCode, Settings2, Share2, Ticket, UserCheck, XCircle, MessageCircle,
} from 'lucide-react';
import { EVENT_CATEGORY_LABEL, facultyLabel, fmtDMYTime, interestLabel, type EventDetail } from '@tembo/shared';
import { useT, CoinWord } from '@/lib/i18n';
import { api, post } from '@/lib/api';
import { AppShell, useMe } from '@/components/shell';
import { Banner, buttonCls, cx, ErrorText, Modal, Spinner, Toast } from '@/components/ui';
import { EventCover } from '@/components/event/cover';
import { downloadIcs, eventState, eventTimeLong, hostMark, shareLink, timeOnly } from '@/components/event/util';

export default function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AppShell><Detail id={id} /></AppShell>;
}

/** ตาม Figma "EVENT / Detail", "EVENT / Registered", "EVENT / Cancelled" */
function Detail({ id }: { id: string }) {
  const { reload: reloadMe } = useMe();
  const { t, p, lang } = useT();
  const router = useRouter();
  const [e, setE] = useState<EventDetail | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [confirm, setConfirm] = useState<null | 'unregister' | 'cancel'>(null);

  const load = useCallback(() => api<EventDetail>(`/events/${id}`).then(setE).catch((err) => setError((err as Error).message)), [id]);
  useEffect(() => { load(); }, [load]);

  async function act(fn: () => Promise<EventDetail | unknown>, after?: (d: EventDetail) => void) {
    setBusy(true); setError('');
    try {
      const d = await fn();
      if (d && typeof d === 'object' && 'id' in d) { setE(d as EventDetail); after?.(d as EventDetail); } else await load();
      reloadMe();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  if (!e) return error ? <div className="mx-auto max-w-2xl"><ErrorText>{error}</ErrorText></div> : <Spinner />;
  const state = eventState(e);
  const path = `/events/${e.id}`;
  const register = () => act(() => post<EventDetail>(`/events/${e.id}/register`));
  const unregister = () => setConfirm('unregister');
  const notInterested = () => act(() => post(`/events/${e.id}/hide`)).then(() => router.push('/events'));
  const cancelEvent = () => setConfirm('cancel');
  async function toggleSave() {
    const next = !e!.saved;
    setE({ ...e!, saved: next });
    try {
      if (next) await post(`/events/${e!.id}/save`); else await api(`/events/${e!.id}/save`, { method: 'DELETE' });
      setToast(next ? t('Saved to Interested', 'บันทึกไว้ในที่สนใจแล้ว') : t('Removed from Interested', 'เอาออกจากที่สนใจแล้ว'));
    } catch (err) { setE({ ...e!, saved: !next }); setToast((err as Error).message); }
  }
  // ลงทะเบียนไม่ได้เพราะไม่อยู่ในกลุ่มเป้าหมาย (คณะ/ชั้นปี) ทั้งที่ยังเปิดรับ
  const blocked = !e.isOrganizer && !e.myStatus && (state === 'open' || state === 'full') ? e.registerBlockedReason : null;
  const editable = e.isOrganizer && (e.status === 'PENDING_REVIEW' || e.status === 'PUBLISHED') && new Date(e.startsAt) > new Date();

  const registrationBadge = {
    open: [t('Open', 'เปิดลงทะเบียน'), 'bg-success-soft text-success'],
    registered: [t('Registered', 'ลงทะเบียนแล้ว'), 'bg-success-soft text-success'],
    waitlisted: [t('On waitlist', 'อยู่ในคิวรอ'), 'bg-coin-soft text-warning-foreground'],
    full: [t('Full', 'ที่นั่งเต็ม'), 'bg-destructive-soft text-destructive'],
    pending: [t('In review', 'รอแอดมินตรวจ'), 'bg-coin-soft text-warning-foreground'],
    rejected: [t('Not approved', 'ไม่ผ่านการตรวจ'), 'bg-destructive-soft text-destructive'],
    cancelled: [t('Cancelled', 'ยกเลิกแล้ว'), 'bg-destructive-soft text-destructive'],
    ended: [t('Ended', 'จบแล้ว'), 'bg-muted text-muted-foreground'],
    closed: [t('Registration closed', 'ปิดรับสมัครแล้ว'), 'bg-muted text-muted-foreground'],
  }[state];

  return (
    <div className="mx-auto max-w-2xl space-y-2.5 pb-8">
      {blocked ? <Banner tone="warning" icon={<Lock />} title={t('You can’t register for this event', 'คุณลงทะเบียนกิจกรรมนี้ไม่ได้')}>{blocked}</Banner> : <StatusBanner e={e} state={state} />}

      <EventCover e={e} className="h-[150px] rounded-none sm:h-[200px] sm:rounded-2xl">
        <div className="flex items-start justify-between">
          <span className="rounded-full bg-white px-2.5 py-1.5 text-[11px] font-extrabold text-primary">
            {e.capacity === null ? t('Unlimited spots', 'ไม่จำกัดจำนวน') : e.isFull ? p(EVENT_CATEGORY_LABEL[e.category]) : t(`${(e.capacity - e.registeredCount).toLocaleString()} spots left`, `ว่าง ${(e.capacity - e.registeredCount).toLocaleString()} ที่`)}
          </span>
          <div className="flex gap-1.5">
            {!e.isOrganizer && (
              <button type="button" aria-label={e.saved ? t('Remove from Interested', 'เลิกสนใจ') : t('Interested', 'สนใจ')} aria-pressed={e.saved} onClick={toggleSave}
                className="flex size-[34px] items-center justify-center rounded-full bg-white text-primary"><Bookmark className={cx('size-4', e.saved && 'fill-primary')} /></button>
            )}
            <button type="button" aria-label={t('Share', 'แชร์')} onClick={async () => { const m = await shareLink(e.title, path, t); if (m) setToast(m); }}
              className="flex size-[34px] items-center justify-center rounded-full bg-white text-primary"><Share2 className="size-4" /></button>
          </div>
        </div>
        <span className={cx('self-start rounded-full px-2.5 py-1.5 text-[11px] font-extrabold', registrationBadge[1])}>{registrationBadge[0]}</span>
      </EventCover>

      <div className="space-y-1.5">
        <h1 className="text-[28px] leading-[1.15] font-extrabold tracking-tight">{e.title}</h1>
        <div className="flex items-center gap-2">
          <span className="flex size-[30px] items-center justify-center rounded-full bg-lavender text-[9px] font-extrabold text-primary">{hostMark(e.hostName)}</span>
          <div className="leading-tight">
            <p className="text-xs font-bold">{e.hostName}</p>
            <p className="text-[10px] text-muted-foreground">{e.organizerVerified ? t('Organizer has a verified CMU email', 'ผู้จัดยืนยันอีเมล มช. แล้ว') : t('Organizer has not verified a CMU email', 'ผู้จัดยังไม่ยืนยันอีเมล มช.')}</p>
          </div>
          {e.organizerVerified && <BadgeCheck className="size-4 text-success" aria-label={t('Verified', 'ยืนยันแล้ว')} />}
          {!e.isOrganizer && (
            <Link href={`/chat/u/${e.organizerId}`} className="ml-auto flex shrink-0 items-center gap-1 rounded-full bg-lavender-soft px-3 py-1.5 text-xs font-bold text-primary hover:bg-lavender">
              <MessageCircle className="size-3.5" />{t('Message', 'ทักแชท')}
            </Link>
          )}
        </div>
      </div>

      <section className="rounded-2xl bg-card p-3">
        <h2 className="text-[15px] font-extrabold">{t('About this event', 'เกี่ยวกับกิจกรรม')}</h2>
        <p className="mt-1 text-[13px] leading-relaxed whitespace-pre-line text-muted-foreground">{e.description}</p>
        {e.tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">{e.tags.map((x) => <span key={x} className="rounded-full bg-lavender-soft px-2 py-1 text-[11px] font-bold text-primary">{p(interestLabel(x))}</span>)}</div>
        )}
      </section>

      <section className="space-y-2 rounded-2xl bg-card p-3">
        <InfoRow icon={<CalendarDays />} label={t('Date and time', 'วันและเวลา')} value={eventTimeLong(e.startsAt, e.endsAt, lang)} />
        <InfoRow icon={<MapPin />} label={t('Location', 'สถานที่')} value={e.location} />
        {e.registrationClosesAt && (
          <InfoRow icon={<CalendarClock />} label={t('Registration closes', 'ปิดรับสมัคร')} value={fmtDMYTime(e.registrationClosesAt)} />
        )}
        {(e.eligibleFaculties.length > 0 || e.eligibleYears.length > 0) && (
          <InfoRow icon={<UserCheck />} label={t('Who can join', 'ใครเข้าร่วมได้')} value={[
            e.eligibleFaculties.length ? e.eligibleFaculties.map((f) => p(facultyLabel(f))).join(', ') : null,
            e.eligibleYears.length ? t(`Year ${e.eligibleYears.join(', ')}`, `ปี ${e.eligibleYears.join(', ')}`) : null,
          ].filter(Boolean).join(' · ')} />
        )}
        {e.rewardPerCheckIn > 0 && (
          <InfoRow icon={<Coins />} label={t('Reward for checking in', 'รางวัลเมื่อเช็กอินที่งาน')} value={t(`+${e.rewardPerCheckIn} Coin · ${e.rewardsLeft.toLocaleString()} left`, `+${e.rewardPerCheckIn} เหรียญ · เหลือ ${e.rewardsLeft.toLocaleString()} สิทธิ์`)} coin />
        )}
        {e.registrationUrl && (
          <InfoRow icon={<ExternalLink />} label={t("Organizer's registration form", 'ฟอร์มลงทะเบียนของผู้จัด')} value={<a href={e.registrationUrl} target="_blank" rel="noopener noreferrer" className="break-all text-primary underline">{new URL(e.registrationUrl).host}</a>} />
        )}
      </section>

      <section className="flex items-center justify-between rounded-2xl bg-card p-3">
        <div className="leading-tight">
          <p className="text-xs font-extrabold">{e.capacity !== null ? t(`${e.registeredCount.toLocaleString()} of ${e.capacity.toLocaleString()} going`, `${e.registeredCount.toLocaleString()} คนเข้าร่วม จาก ${e.capacity.toLocaleString()} ที่`) : t(`${e.registeredCount.toLocaleString()} going`, `${e.registeredCount.toLocaleString()} คนเข้าร่วม`)}</p>
          <p className="text-[10px] text-muted-foreground">
            {e.waitlistCount > 0 ? t(`${e.waitlistCount.toLocaleString()} on the waitlist`, `รอคิวอีก ${e.waitlistCount.toLocaleString()} คน`) : e.registeredCount ? t('Join your CMU friends', 'มาร่วมงานกับเพื่อน ๆ ชาว มช.') : t('No one has registered yet. Be the first!', 'ยังไม่มีคนลงทะเบียน — เป็นคนแรกเลย')}
            {e.checkedInCount > 0 && t(` · ${e.checkedInCount.toLocaleString()} checked in`, ` · เช็กอินแล้ว ${e.checkedInCount.toLocaleString()} คน`)}
          </p>
        </div>
        <div className="flex">
          {e.participantInitials.map((ini, i) => (
            <span key={i} className={cx('-mr-1.5 flex size-7 items-center justify-center rounded-full border-2 border-white text-[8px] font-extrabold last:mr-0',
              ['bg-lavender', 'bg-coin-soft', 'bg-success-soft'][i % 3])}>{ini}</span>
          ))}
        </div>
      </section>

      {e.isOrganizer && <OrganizerPanel e={e} editable={editable} />}

      <ErrorText>{error}</ErrorText>
      <Actions e={e} state={blocked ? 'blocked' : state} busy={busy}
        onRegister={register} onUnregister={unregister} onNotInterested={notInterested} onCancelEvent={cancelEvent}
        onCalendar={() => downloadIcs(e, `${window.location.origin}${path}`)} />
      {toast && <Toast onClose={() => setToast('')}>{toast}</Toast>}
      {confirm && (
        <Modal label={confirm === 'cancel' ? t('Cancel event', 'ยกเลิกกิจกรรม') : t('Cancel registration', 'ยกเลิกการลงทะเบียน')} onClose={() => setConfirm(null)}>
          <span className="mx-auto mb-3 flex size-14 items-center justify-center rounded-full bg-destructive-soft text-destructive"><XCircle className="size-7" /></span>
          <h2 className="text-lg font-extrabold">
            {confirm === 'cancel' ? t('Cancel this event?', 'ยกเลิกกิจกรรมนี้?') : e.myStatus === 'WAITLISTED' ? t('Leave the waitlist?', 'ออกจากคิวรอ?') : t('Cancel your registration?', 'ยกเลิกการลงทะเบียน?')}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {confirm === 'cancel'
              ? (e.status === 'PENDING_REVIEW'
                ? t('All your Coin, including the posting fee, will be refunded.', 'ระบบจะคืนเหรียญทั้งหมดรวมค่าโพสต์')
                : t('Registered people will see that it was cancelled. The remaining reward Coin comes back to you; the posting fee does not.', 'ผู้ที่ลงทะเบียนจะเห็นว่างานถูกยกเลิก เหรียญรางวัลที่เหลือจะคืนให้คุณ แต่ค่าโพสต์ไม่คืน'))
              : e.myStatus === 'WAITLISTED'
                ? t('You will lose your place in the queue.', 'คุณจะเสียลำดับในคิว')
                : t('Your spot goes to the next person on the waitlist.', 'ที่นั่งของคุณจะส่งต่อให้คนถัดไปในคิวรอ')}
          </p>
          <div className="mt-5 flex gap-2">
            <button type="button" disabled={busy} className={cx(danger, 'h-11 text-sm')}
              onClick={() => { const c = confirm; setConfirm(null); act(() => c === 'cancel' ? post<EventDetail>(`/events/${e.id}/cancel`) : api<EventDetail>(`/events/${e.id}/register`, { method: 'DELETE' })); }}>
              {t('Cancel anyway', 'ยืนยันยกเลิก')}
            </button>
            <button type="button" className={cx(primary, 'h-11 text-sm')} onClick={() => setConfirm(null)}>{t('Close', 'ปิด')}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function InfoRow({ icon, label, value, coin }: { icon: ReactNode; label: string; value: ReactNode; coin?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className={cx('flex size-[34px] shrink-0 items-center justify-center rounded-[10px] [&_svg]:size-4', coin ? 'bg-coin-soft text-warning' : 'bg-lavender-soft text-primary')}>{icon}</span>
      <div className="min-w-0 leading-snug">
        <p className="text-[13px] text-muted-foreground">{label}</p>
        <p className="text-[15px] font-bold">{value}</p>
      </div>
    </div>
  );
}

function StatusBanner({ e, state }: { e: EventDetail; state: ReturnType<typeof eventState> }) {
  const { t } = useT();
  if (e.myCheckedIn) {
    return (
      <Banner tone="success" icon={<CheckCircle2 />} title={t('Checked in', 'เช็กอินแล้ว')}>
        {e.myReward > 0 ? t(`You got ${e.myReward} Coin for joining this event`, `คุณได้รับ ${e.myReward} เหรียญจากการเข้าร่วมงานนี้`) : t('Thanks for coming!', 'ขอบคุณที่มาร่วมงาน')}
      </Banner>
    );
  }
  switch (state) {
    case 'registered':
      return (
        <Banner tone="success" icon={<Ticket />} title={t("You're registered", 'คุณลงทะเบียนแล้ว')}>
          {e.registrationUrl
            ? <>{t('Saved in TEMBO. Fill in the ', 'บันทึกการลงทะเบียนใน TEMBO แล้ว กรอก ')}<a href={e.registrationUrl} target="_blank" rel="noopener noreferrer" className="font-bold text-primary underline">{t("organizer's form", 'ฟอร์มของผู้จัด')}</a>{t(' to confirm your spot.', ' ให้เรียบร้อยเพื่อยืนยันที่นั่ง')}</>
            : t("See you there! Open this page and scan the organizer's QR to check in.", 'เจอกันที่งาน! เปิดหน้านี้แล้วสแกน QR ของผู้จัดเพื่อเช็กอิน')}
        </Banner>
      );
    case 'waitlisted':
      return (
        <Banner tone="warning" icon={<Hourglass />} title={t(`On the waitlist, position ${e.myWaitlistPosition ?? '-'}`, `อยู่ในคิวรอ ลำดับที่ ${e.myWaitlistPosition ?? '-'}`)}>
          {t('If someone cancels, you will be moved up automatically.', 'ถ้ามีคนยกเลิก ระบบจะเลื่อนคุณขึ้นเป็นผู้ลงทะเบียนให้อัตโนมัติ')}
        </Banner>
      );
    case 'full':
      return <Banner tone="danger" icon={<XCircle />} title={t('This event is full', 'ที่นั่งเต็มแล้ว')}>{t('Join the waitlist and you will be moved up if a spot opens.', 'กิจกรรมนี้เต็มแล้ว เข้าคิวรอไว้ได้ ถ้ามีที่ว่างระบบจะเลื่อนคุณขึ้นให้')}</Banner>;
    case 'pending':
      return <Banner tone="warning" icon={<Clock />} title={t('Waiting for admin review', 'รอแอดมินตรวจ')}>{t('Your event goes live after an admin approves it. The posting fee and reward Coin are held until then.', 'กิจกรรมจะขึ้นฟีดหลังแอดมินอนุมัติ ค่าโพสต์และเหรียญรางวัลจะถูกพักไว้ก่อน')}</Banner>;
    case 'rejected':
      return <Banner tone="danger" icon={<XCircle />} title={t('Not approved by an admin', 'แอดมินไม่อนุมัติ')}>{e.reviewNote ? t(`Reason: ${e.reviewNote} · `, `เหตุผล: ${e.reviewNote} · `) : ''}{t('All your Coin has been refunded.', 'คืนเหรียญทั้งหมดให้คุณแล้ว')}</Banner>;
    case 'cancelled':
      return <Banner tone="danger" icon={<Ban />} title={t('This event was cancelled', 'กิจกรรมนี้ถูกยกเลิก')}>{t('The organizer cancelled this event.', 'ผู้จัดยกเลิกกิจกรรมนี้แล้ว')}</Banner>;
    case 'ended':
      return <Banner tone="info" icon={<CalendarDays />} title={t('This event has ended', 'กิจกรรมนี้จบแล้ว')}>{t('Thanks to everyone who came!', 'ขอบคุณทุกคนที่มาร่วมงาน')}</Banner>;
    default:
      return null;
  }
}

function OrganizerPanel({ e, editable }: { e: EventDetail; editable: boolean }) {
  const { t } = useT();
  return (
    <section className="space-y-2 rounded-2xl border border-primary/20 bg-lavender-soft p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-extrabold text-primary">{t('For organizers', 'สำหรับผู้จัด')}</p>
        {editable && <Link href={`/events/${e.id}/edit`} className={buttonCls('outline', 'sm')}><Pencil />{t('Edit event', 'แก้ไขกิจกรรม')}</Link>}
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <Stat label={t('Registered', 'ลงทะเบียน')} value={e.registeredCount} />
        <Stat label={t('Waitlist', 'คิวรอ')} value={e.waitlistCount} />
        <Stat label={t('Checked in', 'เช็กอิน')} value={e.checkedInCount} />
      </div>
      <p className="text-[11px] text-muted-foreground">
        {t('Posting fee', 'ค่าโพสต์')} {e.postFee} <CoinWord /> · {t('Reward Coin held', 'เหรียญรางวัลที่พักไว้')} {e.escrowBalance?.toLocaleString() ?? 0}
        {e.rewardPerCheckIn > 0 && t(` · rewards paid ${e.rewardedCount}/${e.rewardSlots}`, ` · จ่ายรางวัลแล้ว ${e.rewardedCount}/${e.rewardSlots} คน`)}
        {' '}· {t('check-in', 'เปิดเช็กอิน')} {timeOnly(e.checkInOpensAt)}–{timeOnly(e.checkInClosesAt)}{t('', ' น.')}
      </p>
      {e.subsidyStatus !== 'NONE' && (
        <p className={cx('rounded-xl p-2.5 text-xs', e.subsidyStatus === 'APPROVED' ? 'bg-success-soft text-success' : e.subsidyStatus === 'PENDING' ? 'bg-coin-soft text-warning-foreground' : 'bg-muted text-muted-foreground')}>
          {e.subsidyStatus === 'PENDING' ? t(`Support request: ${e.subsidyAmount} Coin — waiting for an admin`, `ขอสนับสนุน ${e.subsidyAmount} เหรียญ — รอแอดมินพิจารณา`)
            : e.subsidyStatus === 'APPROVED' ? t(`TEMBO supported ${e.subsidyAmount} Coin of the rewards`, `TEMBO สนับสนุนรางวัล ${e.subsidyAmount} เหรียญ`)
              : t(`Support not approved${e.subsidyNote ? ` — ${e.subsidyNote}` : ''}`, `ไม่ได้รับการสนับสนุน${e.subsidyNote ? ` — ${e.subsidyNote}` : ''}`)}
        </p>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-card py-2">
      <p className="text-lg font-extrabold">{value.toLocaleString()}</p>
      <p className="text-[10px] text-muted-foreground">{label}</p>
    </div>
  );
}

const btn = 'flex h-[50px] flex-1 items-center justify-center gap-2 rounded-[14px] px-4 text-[15px] font-bold transition-colors disabled:opacity-50 [&_svg]:size-[17px]';
const outline = `${btn} border border-input bg-card text-indigo hover:bg-lavender-soft`;
const primary = `${btn} border border-primary bg-primary text-white hover:bg-primary/90`;
const danger = `${btn} bg-destructive text-white hover:bg-destructive/90`;

function Actions({ e, state, busy, onRegister, onUnregister, onNotInterested, onCancelEvent, onCalendar }: {
  e: EventDetail; state: ReturnType<typeof eventState> | 'blocked'; busy: boolean;
  onRegister: () => void; onUnregister: () => void; onNotInterested: () => void; onCancelEvent: () => void; onCalendar: () => void;
}) {
  const { t } = useT();
  if (e.isOrganizer) {
    const live = e.status === 'PUBLISHED' && state !== 'ended';
    return (
      <div className="flex gap-2">
        {(live || e.status === 'PENDING_REVIEW') && <button type="button" disabled={busy} onClick={onCancelEvent} className={outline}><Ban />{t('Cancel event', 'ยกเลิกกิจกรรม')}</button>}
        {(e.status === 'PUBLISHED' || e.status === 'ENDED') && <Link href={`/events/${e.id}/manage`} className={primary}>{live ? <><QrCode />{t('Open check-in QR', 'เปิด QR เช็กอิน')}</> : <><Settings2 />{t('View attendees', 'ดูผู้เข้าร่วม')}</>}</Link>}
      </div>
    );
  }
  if (e.myCheckedIn) return <div className="flex gap-2"><Link href="/events" className={outline}>{t('Find other events', 'หากิจกรรมอื่น')}</Link><button type="button" onClick={onCalendar} className={primary}><CalendarPlus />{t('Add to calendar', 'เพิ่มลงปฏิทิน')}</button></div>;
  switch (state) {
    case 'open':
      return (
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={onNotInterested} className={outline}>{t('Not interested', 'ไม่สนใจ')}</button>
          <button type="button" disabled={busy} onClick={onRegister} className={primary}>{e.registrationUrl ? <ExternalLink /> : <Ticket />}{t('Register', 'ลงทะเบียน')}</button>
        </div>
      );
    case 'full':
      return (
        <div className="flex gap-2">
          <Link href="/events" className={outline}>{t('Find other events', 'หากิจกรรมอื่น')}</Link>
          <button type="button" disabled={busy} onClick={onRegister} className={primary}><Hourglass />{t('Join waitlist', 'เข้าคิวรอ')}</button>
        </div>
      );
    case 'registered':
      return (
        <div className="space-y-2">
          {e.registrationUrl && <a href={e.registrationUrl} target="_blank" rel="noopener noreferrer" className={cx(primary, 'w-full')}><ExternalLink />{t("Fill in the organizer's form", 'กรอกฟอร์มของผู้จัด')}</a>}
          {e.checkInOpen && <Link href={`/events/${e.id}/checkin`} className={cx(e.registrationUrl ? outline : primary, 'w-full')}><QrCode />{t('Check in', 'เช็กอินเข้างาน')}</Link>}
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={onUnregister} className={danger}>{t('Cancel registration', 'ยกเลิกการลงทะเบียน')}</button>
            <button type="button" onClick={onCalendar} className={e.registrationUrl || e.checkInOpen ? outline : primary}><CalendarPlus />{t('Add to calendar', 'เพิ่มลงปฏิทิน')}</button>
          </div>
        </div>
      );
    case 'waitlisted':
      return (
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={onUnregister} className={outline}>{t('Leave waitlist', 'ออกจากคิว')}</button>
          <button type="button" onClick={onCalendar} className={primary}><CalendarPlus />{t('Add to calendar', 'เพิ่มลงปฏิทิน')}</button>
        </div>
      );
    default:
      return <Link href="/events" className={cx(outline, 'w-full')}>{t('See other events', 'ดูกิจกรรมอื่น')}</Link>;
  }
}
