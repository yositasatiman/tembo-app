'use client';
import { use, useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Ban, Bookmark, CalendarClock, CalendarDays, CalendarPlus, CheckCircle2, Clock, Coins, ExternalLink, Hourglass, Lock, MapPin, Pencil, QrCode, Settings2, Share2, Ticket, UserCheck, XCircle, MessageCircle, Globe, Phone, ShieldCheck,
} from 'lucide-react';
import { EVENT_CATEGORY_LABEL, facultyLabel, fmtDMYTime, tagLabel, type EventDetail } from '@tembo/shared';
import { useT, CoinWord } from '@/lib/i18n';
import { api, post } from '@/lib/api';
import { AppShell, useMe } from '@/components/shell';
import { Banner, buttonCls, cx, ErrorText, Modal, Spinner, Toast, VerifiedBadge } from '@/components/ui';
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
  const formRequired = !!e.registrationUrl && e.registrationMode === 'BOTH' && e.formRequired;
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
    applied: [t('Awaiting approval', 'รอผู้จัดอนุมัติ'), 'bg-coin-soft text-warning-foreground'],
    declined: [t('Not approved', 'ไม่ได้รับอนุมัติ'), 'bg-destructive-soft text-destructive'],
    form: [t('Register via form', 'ลงทะเบียนผ่านฟอร์ม'), 'bg-success-soft text-success'],
    upcoming: [t('Registration opens soon', 'ยังไม่เปิดรับสมัคร'), 'bg-coin-soft text-warning-foreground'],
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
          {e.organizerVerified && <VerifiedBadge size={16} />}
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
          <div className="mt-2 flex flex-wrap gap-1.5">{e.tags.map((x) => <Link key={x} href={`/search?tab=events&tag=${encodeURIComponent(x)}`} className="rounded-full bg-lavender-soft px-2 py-1 text-[11px] font-bold text-primary hover:bg-lavender">{p(tagLabel(x))}</Link>)}</div>
        )}
      </section>

      <section className="space-y-2 rounded-2xl bg-card p-3">
        <InfoRow icon={<CalendarDays />} label={t('Date and time', 'วันและเวลา')} value={eventTimeLong(e.startsAt, e.endsAt, lang)} />
        <InfoRow icon={e.isOnline ? <Globe /> : <MapPin />} label={e.isOnline ? t('Online', 'ออนไลน์') : t('Location', 'สถานที่')} value={e.location} />
        {e.registrationOpensAt && (
          <InfoRow icon={<CalendarClock />} label={t('Registration opens', 'เปิดรับสมัคร')} value={fmtDMYTime(e.registrationOpensAt)} />
        )}
        {e.registrationClosesAt && (
          <InfoRow icon={<CalendarClock />} label={t('Registration closes', 'ปิดรับสมัคร')} value={fmtDMYTime(e.registrationClosesAt)} />
        )}
        {(e.eligibleFaculties.length > 0 || e.eligibleYears.length > 0 || e.verifiedOnly || e.eligibleMemberTypes.length > 0 || e.restrictedToList) && (
          <InfoRow icon={<UserCheck />} label={t('Who can join', 'ใครเข้าร่วมได้')} value={[
            e.verifiedOnly ? t('Verified @cmu.ac.th email', 'ยืนยันอีเมล @cmu.ac.th แล้ว') : null,
            e.eligibleMemberTypes.length === 1 ? (e.eligibleMemberTypes[0] === 'STAFF' ? t('Staff and faculty members', 'บุคลากร/อาจารย์') : t('Students', 'นักศึกษา')) : null,
            e.restrictedToList ? t('People on the organizer’s list', 'รายชื่อที่ผู้จัดกำหนด') : null,
            e.eligibleFaculties.length ? e.eligibleFaculties.map((f) => p(facultyLabel(f))).join(', ') : null,
            e.eligibleYears.length ? t(`Year ${e.eligibleYears.join(', ')}`, `ปี ${e.eligibleYears.join(', ')}`) : null,
          ].filter(Boolean).join(' · ')} />
        )}
        {e.rewardPerCheckIn > 0 && (
          <InfoRow icon={<Coins />} label={t('Reward for checking in', 'รางวัลเมื่อเช็กอินที่งาน')} value={e.rewardMode === 'RANDOM'
            ? t(`Lucky draw: ${e.rewardSlots} people who check in get +${e.rewardPerCheckIn} Coin`, `สุ่มผู้โชคดี ${e.rewardSlots} คนจากผู้ที่เช็กอิน รับคนละ ${e.rewardPerCheckIn} เหรียญ`)
            : e.rewardMode === 'FIXED' ? t(`+${e.rewardPerCheckIn} Coin for everyone who checks in${e.completionReward ? ` · +${e.completionReward} more if you stay to the end` : ''}`, `ทุกคนที่เช็กอินรับ +${e.rewardPerCheckIn} เหรียญ${e.completionReward ? ` · อยู่จนจบงานรับเพิ่ม ${e.completionReward}` : ''}`)
            : t(`+${e.rewardPerCheckIn} Coin${e.completionReward ? ` · +${e.completionReward} more if you stay to the end` : ''} · ${e.rewardsLeft.toLocaleString()} left`, `+${e.rewardPerCheckIn} เหรียญ${e.completionReward ? ` · อยู่จนจบงานรับเพิ่ม ${e.completionReward}` : ''} · เหลือ ${e.rewardsLeft.toLocaleString()} สิทธิ์`)} coin />
        )}
        {e.approvalMode === 'MANUAL' && e.registrationMode !== 'FORM' && (
          <InfoRow icon={<ShieldCheck />} label={t('Approval', 'การอนุมัติ')} value={t('The organizer reviews each registration', 'ผู้จัดพิจารณาผู้สมัครทีละคน')} />
        )}
        {e.contactInfo && <InfoRow icon={<Phone />} label={t('Contact', 'ติดต่อผู้จัด')} value={e.contactInfo} />}
        {e.registrationUrl && (
          <InfoRow icon={<ExternalLink />} label={e.registrationMode === 'FORM' ? t('Registration form', 'แบบฟอร์มลงทะเบียน') : formRequired ? t("Organizer's form (required)", 'ฟอร์มของผู้จัด (ต้องกรอก)') : t("Organizer's form (optional)", 'ฟอร์มของผู้จัด (ไม่บังคับ)')} value={<a href={e.registrationUrl} target="_blank" rel="noopener noreferrer" className="break-all text-primary underline">{new URL(e.registrationUrl).host}</a>} />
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
        {e.myReward > 0 ? (e.rewardMode === 'RANDOM' ? t(`You won the lucky draw: +${e.myReward} Coin`, `คุณได้รับรางวัลจากการสุ่ม +${e.myReward} เหรียญ`) : t(`You got ${e.myReward} Coin for joining this event`, `คุณได้รับ ${e.myReward} เหรียญจากการเข้าร่วมงานนี้`))
          : e.rewardMode === 'RANDOM' && e.rewardPerCheckIn > 0
            ? (e.rewardDrawnAt ? t('Lucky draw results are out. You didn’t win this time, thanks for coming!', 'ประกาศผลสุ่มแล้ว ครั้งนี้คุณยังไม่ได้รับรางวัล ขอบคุณที่มาร่วมงาน') : t(`You’re in the lucky draw. ${e.rewardSlots} people will be drawn after the event.`, `คุณมีสิทธิ์ลุ้นรางวัล · หลังงานจบจะสุ่ม ${e.rewardSlots} คน`))
            : t('Thanks for coming!', 'ขอบคุณที่มาร่วมงาน')}
      </Banner>
    );
  }
  switch (state) {
    case 'applied':
      return <Banner tone="warning" icon={<Clock />} title={t('Waiting for the organizer', 'รอผู้จัดอนุมัติ')}>{t('We’ll notify you when the organizer approves or declines your registration.', 'เราจะแจ้งเตือนเมื่อผู้จัดอนุมัติหรือปฏิเสธการสมัครของคุณ')}</Banner>;
    case 'declined':
      return <Banner tone="danger" icon={<XCircle />} title={t('Your registration wasn’t approved', 'การสมัครของคุณไม่ได้รับอนุมัติ')}>{e.myRejectReason ? t(`Reason: ${e.myRejectReason}`, `เหตุผล: ${e.myRejectReason}`) : t('The organizer declined this registration.', 'ผู้จัดปฏิเสธการสมัครครั้งนี้')}</Banner>;
    case 'upcoming':
      return <Banner tone="info" icon={<CalendarClock />} title={t('Registration hasn’t opened yet', 'ยังไม่เปิดรับสมัคร')}>{t(`Opens ${fmtDMYTime(e.registrationOpensAt!)}. Save it so you don’t miss it.`, `เปิดรับ ${fmtDMYTime(e.registrationOpensAt!)} · กดสนใจไว้จะได้ไม่พลาด`)}</Banner>;
    case 'registered':
      return (
        <Banner tone="success" icon={<Ticket />} title={t("You're registered", 'คุณลงทะเบียนแล้ว')}>
          {e.registrationUrl && e.formRequired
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
        {editable && <Link href={`/events/${e.id}/manage`} className={buttonCls('outline', 'sm')}><Settings2 />{t('Registrations & check-in', 'ผู้สมัครและเช็กอิน')}</Link>}
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <Stat label={t('Registered', 'ลงทะเบียน')} value={e.registeredCount} />
        <Stat label={t('Waitlist', 'คิวรอ')} value={e.waitlistCount} />
        <Stat label={t('Checked in', 'เช็กอิน')} value={e.checkedInCount} />
      </div>
      <p className="text-[11px] text-muted-foreground">
        {t('Posting fee', 'ค่าโพสต์')} {e.postFee} <CoinWord /> · {t('Reward Coin held', 'เหรียญรางวัลที่พักไว้')} {e.escrowBalance?.toLocaleString() ?? 0}
        {e.rewardPerCheckIn > 0 && (e.rewardMode === 'RANDOM'
          ? (e.rewardDrawnAt ? t(` · lucky draw done: ${e.rewardedCount} winners`, ` · สุ่มแล้ว ได้รางวัล ${e.rewardedCount} คน`) : t(` · lucky draw for ${e.rewardSlots} after the event`, ` · สุ่ม ${e.rewardSlots} คนหลังงานจบ`))
          : t(` · rewards paid ${e.rewardedCount}/${e.rewardSlots}`, ` · จ่ายรางวัลแล้ว ${e.rewardedCount}/${e.rewardSlots} คน`))}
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
    const canEdit = (e.status === 'PENDING_REVIEW' || e.status === 'PUBLISHED') && new Date(e.startsAt) > new Date();
    return (
      <div className="flex flex-wrap gap-2 [&>*]:min-w-[140px]">
        {canEdit && <Link href={`/events/${e.id}/edit`} className={primary}><Pencil />{t('Edit event', 'แก้ไขกิจกรรม')}</Link>}
        {(live || e.status === 'PENDING_REVIEW') && <button type="button" disabled={busy} onClick={onCancelEvent} className={outline}><Ban />{t('Cancel event', 'ยกเลิกกิจกรรม')}</button>}
        {(e.status === 'PUBLISHED' || e.status === 'ENDED') && <Link href={`/events/${e.id}/manage`} className={primary}><Settings2 />{t('Manage event', 'จัดการกิจกรรม')}{!!e.pendingCount && <span className="rounded-full bg-white/25 px-1.5 text-[11px]">{e.pendingCount}</span>}</Link>}
      </div>
    );
  }
  if (e.myCheckedIn && e.completionReward > 0 && e.myReward > 0 && !e.myCompleted && e.checkInOpen && Date.now() >= Date.parse(e.completionOpensAt)) {
    return <Link href={`/events/${e.id}/checkin`} className={cx(primary, 'w-full')}><QrCode />{t(`Scan again: +${e.completionReward} Coin for staying`, `สแกนอีกครั้ง รับเพิ่ม ${e.completionReward} เหรียญ`)}</Link>;
  }
  if (e.myCheckedIn) return <div className="flex gap-2"><Link href="/events" className={outline}>{t('Find other events', 'หากิจกรรมอื่น')}</Link><button type="button" onClick={onCalendar} className={primary}><CalendarPlus />{t('Add to calendar', 'เพิ่มลงปฏิทิน')}</button></div>;
  switch (state) {
    case 'open':
      return (
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={onNotInterested} className={outline}>{t('Not interested', 'ไม่สนใจ')}</button>
          <button type="button" disabled={busy} onClick={onRegister} className={primary}><Ticket />{e.approvalMode === 'MANUAL' ? t('Apply to join', 'สมัครเข้าร่วม') : t('Register', 'ลงทะเบียน')}</button>
        </div>
      );
    case 'form':
      return (
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={onNotInterested} className={outline}>{t('Not interested', 'ไม่สนใจ')}</button>
          <a href={e.registrationUrl!} target="_blank" rel="noopener noreferrer" className={primary}><ExternalLink />{t('Fill in Registration Form', 'กรอกแบบฟอร์มลงทะเบียน')}</a>
        </div>
      );
    case 'applied':
      return (
        <div className="space-y-2">
          {e.registrationUrl && <a href={e.registrationUrl} target="_blank" rel="noopener noreferrer" className={cx(outline, 'w-full')}><ExternalLink />{t("Organizer's form", 'ฟอร์มของผู้จัด')}</a>}
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={onUnregister} className={outline}>{t('Withdraw', 'ถอนการสมัคร')}</button>
            <button type="button" onClick={onCalendar} className={primary}><CalendarPlus />{t('Add to calendar', 'เพิ่มลงปฏิทิน')}</button>
          </div>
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
          {e.registrationUrl && <a href={e.registrationUrl} target="_blank" rel="noopener noreferrer" className={cx(primary, 'w-full')}><ExternalLink />{e.formRequired ? t('Fill in Registration Form', 'กรอกแบบฟอร์มลงทะเบียน') : t("Organizer's form (optional)", 'ฟอร์มของผู้จัด (ไม่บังคับ)')}</a>}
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
