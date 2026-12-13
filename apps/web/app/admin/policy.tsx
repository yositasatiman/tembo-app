'use client';
import { FormEvent, ReactNode, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  QUESTS, type AdItem, type AdKind, type AdminOverview, type PlatformSettings, type SupportRequestItem,
} from '@tembo/shared';
import { api, post } from '@/lib/api';
import { Button, Card, cx, ErrorText, fmtDate, Input, SectionHeader } from '@/components/ui';
import { CoinWord, useT } from '@/lib/i18n';

const numBase = 'rounded-xl border border-[#ddd4f7] bg-card px-2 text-right text-sm font-bold outline-none focus:border-primary';
const numIn = 'h-9 w-24 rounded-xl border border-[#ddd4f7] bg-card px-2 text-right text-sm font-bold outline-none focus:border-primary';

function NumRow({ label, hint, value, onChange, step = 1, suffix }: { label: string; hint?: string; value: number; onChange: (n: number) => void; step?: number; suffix?: ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="min-w-0">{label}{hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}</span>
      <span className="flex shrink-0 items-center gap-1.5">
        <input type="number" min={0} step={step} value={Number.isFinite(value) ? value : ''} onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))} className={numIn} />
        {suffix && <span className="w-12 text-xs text-muted-foreground">{suffix}</span>}
      </span>
    </label>
  );
}

/** ตั้งค่าแพลตฟอร์ม (Admin Configuration) — โควตาโพสต์ฟรี / ค่าโพสต์ / รางวัลต่ำสุด-สูงสุด / ค่าธรรมเนียมติวเตอร์ / งบสนับสนุน / สิทธิ์สร้างเนื้อหา / ภารกิจ */
export function AdminSettings() {
  const { t, p } = useT();
  const [s, setS] = useState<PlatformSettings | null>(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => { api<PlatformSettings>('/admin/policy/settings').then(setS).catch((e) => setError((e as Error).message)); }, []);
  if (!s) return <ErrorText>{error}</ErrorText>;
  const set = <K extends keyof PlatformSettings>(k: K, v: PlatformSettings[K]) => setS({ ...s, [k]: v });
  const setQ = (id: string, k: 'reward' | 'target' | 'enabled', v: number | boolean) => set('quests', { ...s.quests, [id]: { ...s.quests[id], [k]: v } });
  async function save(e: FormEvent) {
    e.preventDefault(); setError(''); setMsg('');
    try { setS(await api<PlatformSettings>('/admin/policy/settings', { method: 'PUT', body: JSON.stringify(s) })); setMsg(t('Settings saved', 'บันทึกการตั้งค่าแล้ว')); }
    catch (err) { setError((err as Error).message); }
  }
  const coin = <CoinWord />;
  return (
    <div className="space-y-4">
      <SectionHeader title={t('Platform settings', 'ตั้งค่าแพลตฟอร์ม')} subtitle={t('Posting rights, fees, rewards and support budget. Changes apply to new posts right away.', 'สิทธิ์โพสต์ ค่าธรรมเนียม รางวัล และงบสนับสนุน — มีผลกับโพสต์ใหม่ทันที')} />
      <form onSubmit={save} className="grid gap-3 md:grid-cols-2">
        <Card className="divide-y divide-border p-4">
          <h3 className="pb-2 text-sm font-extrabold">{t('Posting', 'การโพสต์')}</h3>
          <NumRow label={t('Free posts per month (verified)', 'โพสต์ฟรีต่อเดือน (ผู้ยืนยัน มช.)')} hint={t('Surveys + events counted together', 'นับแบบสอบถาม + กิจกรรมรวมกัน')} value={s.freePostsPerMonth} onChange={(n) => set('freePostsPerMonth', n)} suffix={t('posts', 'โพสต์')} />
          <NumRow label={t('Posting fee', 'ค่าโพสต์')} hint={t('Unverified users, or after the free quota', 'ผู้ยังไม่ยืนยัน หรือหลังใช้โควตาฟรีครบ')} value={s.postFee} onChange={(n) => set('postFee', n)} suffix={coin} />
          <NumRow label={t('Minimum reward per person', 'รางวัลต่อคนต่ำสุด')} hint={t('0 = posts without a reward are allowed', '0 = โพสต์แบบไม่มีรางวัลได้')} value={s.minReward} onChange={(n) => set('minReward', n)} suffix={coin} />
          <NumRow label={t('Maximum reward per person', 'รางวัลต่อคนสูงสุด')} value={s.maxReward} onChange={(n) => set('maxReward', n)} suffix={coin} />
          <div className="space-y-1.5 pt-2 text-sm">
            <p className="font-bold">{t('Unverified users can create', 'ผู้ยังไม่ยืนยันอีเมล มช. สร้างได้')}</p>
            {(['survey', 'event', 'tutor'] as const).map((k) => (
              <label key={k} className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-[var(--color-primary)]" checked={s.unverifiedCanPost[k]} onChange={(e) => set('unverifiedCanPost', { ...s.unverifiedCanPost, [k]: e.target.checked })} />
                {{ survey: t('Surveys', 'แบบสอบถาม'), event: t('Events', 'กิจกรรม'), tutor: t('Tutor posts', 'โพสต์ติวเตอร์') }[k]}</label>
            ))}
          </div>
        </Card>
        <Card className="divide-y divide-border p-4">
          <h3 className="pb-2 text-sm font-extrabold">{t('Support budget & tutor fee', 'งบสนับสนุนและค่าธรรมเนียมติวเตอร์')}</h3>
          <NumRow label={t('Total support budget', 'งบสนับสนุนทั้งหมด')} value={s.supportTotalBudget} onChange={(n) => set('supportTotalBudget', n)} suffix={coin} />
          <NumRow label={t('Max support per post', 'สนับสนุนสูงสุดต่อโพสต์')} value={s.supportMaxPerPost} onChange={(n) => set('supportMaxPerPost', n)} suffix={coin} />
          <NumRow label={t('Max support per participant', 'สนับสนุนสูงสุดต่อผู้เข้าร่วม 1 คน')} value={s.supportMaxPerParticipant} onChange={(n) => set('supportMaxPerParticipant', n)} suffix={coin} />
          <NumRow label={t('Tutor platform fee', 'ค่าธรรมเนียมติวเตอร์')} hint={t('% of the lesson price, deducted when the lesson completes', '% ของค่าเรียน หักตอนเรียนเสร็จ')} value={s.tutorFeePercent} step={0.5} onChange={(n) => set('tutorFeePercent', n)} suffix="%" />
        </Card>
        <Card className="p-4 md:col-span-2">
          <h3 className="pb-2 text-sm font-extrabold">{t('Quests', 'ภารกิจ')}</h3>
          <div className="grid gap-x-8 md:grid-cols-2">
            {QUESTS.map((q) => {
              const o = s.quests[q.id] ?? {};
              return (
                <div key={q.id} className="flex items-center gap-2 border-b border-border py-1.5 text-xs">
                  <input type="checkbox" aria-label={t('Enabled', 'เปิดใช้')} className="size-4 accent-[var(--color-primary)]" checked={o.enabled !== false} onChange={(e) => setQ(q.id, 'enabled', e.target.checked)} />
                  <span title={p(q.title)} className={cx('min-w-0 flex-1 truncate', o.enabled === false && 'text-muted-foreground line-through')}>{p(q.title)}</span>
                  <input type="number" aria-label={t('Target', 'เป้าหมาย')} title={t('Target', 'เป้าหมาย')} min={1} value={o.target ?? q.target} onChange={(e) => setQ(q.id, 'target', Number(e.target.value))} style={{ width: 56, flex: '0 0 56px' }} className={cx(numBase, 'h-8')} />
                  <span className="text-muted-foreground">×</span>
                  <input type="number" aria-label={t('Reward', 'รางวัล')} title={t('Reward', 'รางวัล')} min={0} value={o.reward ?? q.reward} onChange={(e) => setQ(q.id, 'reward', Number(e.target.value))} style={{ width: 56, flex: '0 0 56px' }} className={cx(numBase, 'h-8')} />
                  <span className="shrink-0 text-muted-foreground"><CoinWord /></span>
                </div>
              );
            })}
          </div>
        </Card>
        <div className="flex items-center gap-3 md:col-span-2">
          <Button size="sm">{t('Save settings', 'บันทึกการตั้งค่า')}</Button>
          {msg && <p className="text-xs font-bold text-success">{msg}</p>}
          <ErrorText>{error}</ErrorText>
        </div>
      </form>
    </div>
  );
}

/** คำขอสนับสนุน (Request Support) + งบที่ใช้ไป/คงเหลือ + ผลต่อแคมเปญ + รายได้แพลตฟอร์ม */
export function AdminSupport() {
  const { t } = useT();
  const [rows, setRows] = useState<SupportRequestItem[] | null>(null);
  const [ov, setOv] = useState<AdminOverview | null>(null);
  const [amount, setAmount] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  const load = useCallback(() => Promise.all([
    api<SupportRequestItem[]>('/admin/policy/support').then(setRows),
    api<AdminOverview>('/admin/policy/overview').then(setOv),
  ]).catch((e) => setError((e as Error).message)), []);
  useEffect(() => { load(); }, [load]);

  async function review(r: SupportRequestItem, approve: boolean) {
    const note = approve ? undefined : window.prompt(t('Reason for rejecting (the creator will see this)', 'เหตุผลที่ไม่อนุมัติ (ผู้สร้างจะเห็น)')) ?? undefined;
    if (!approve && note === undefined) return;
    setError('');
    try { await post(`/admin/policy/support/${r.kind.toLowerCase()}/${r.id}`, { approve, note, amount: approve ? amount[r.id] ?? r.requested : undefined }); load(); }
    catch (e) { setError((e as Error).message); }
  }
  const b = ov?.budget;
  const pct = b && b.total ? Math.min(100, Math.round((b.used / b.total) * 100)) : 0;
  return (
    <div className="space-y-4">
      <SectionHeader title={t('Support requests', 'คำขอสนับสนุน')} subtitle={t('Approve, reject or adjust the Coin. A free posting quota does not mean automatic support.', 'อนุมัติ ปฏิเสธ หรือปรับจำนวนเหรียญ — สิทธิ์โพสต์ฟรีไม่ได้แปลว่าได้รับการสนับสนุนอัตโนมัติ')} />
      {b && ov && (
        <div className="grid gap-3 md:grid-cols-3">
          <Card className="space-y-2 p-4 md:col-span-2">
            <div className="flex items-baseline justify-between text-sm"><b>{t('Support budget', 'งบสนับสนุน')}</b><span className="text-xs text-muted-foreground">{t(`${pct}% used`, `ใช้ไป ${pct}%`)}</span></div>
            <div className="h-2.5 overflow-hidden rounded-full bg-lavender-soft"><div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
            <div className="grid grid-cols-4 gap-2 text-center text-xs">
              {[[t('Total', 'ทั้งหมด'), b.total], [t('Used', 'ใช้ไป'), b.used], [t('Pending', 'รอพิจารณา'), b.pending], [t('Remaining', 'คงเหลือ'), b.remaining]].map(([k, v]) => (
                <div key={String(k)} className="rounded-xl bg-lavender-soft/60 p-2"><p className="text-muted-foreground">{k}</p><p className="text-base font-extrabold">{Number(v).toLocaleString()}</p></div>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">{t(`Max ${b.maxPerPost} per post · ${b.maxPerParticipant} per participant`, `สูงสุด ${b.maxPerPost} ต่อโพสต์ · ${b.maxPerParticipant} ต่อผู้เข้าร่วม 1 คน`)}</p>
          </Card>
          <Card className="space-y-1.5 p-4 text-sm">
            <b>{t('Platform revenue (Coin)', 'รายได้แพลตฟอร์ม (เหรียญ)')}</b>
            <div className="flex justify-between text-xs"><span>{t('Posting fees', 'ค่าโพสต์')}</span><b>{ov.revenue.postFees.toLocaleString()}</b></div>
            <div className="flex justify-between text-xs"><span>{t('Tutor fees', 'ค่าธรรมเนียมติวเตอร์')}</span><b>{ov.revenue.tutorFees.toLocaleString()}</b></div>
            <div className="flex justify-between border-t border-border pt-1.5"><span>{t('Total', 'รวม')}</span><b>{ov.revenue.total.toLocaleString()} <CoinWord /></b></div>
          </Card>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
      {rows?.length === 0 && <Card className="py-8 text-center text-sm text-muted-foreground">{t('No support requests waiting', 'ไม่มีคำขอรอพิจารณา')}</Card>}
      {rows?.map((r) => (
        <Card key={`${r.kind}-${r.id}`} className="space-y-2.5 p-5">
          <div className="flex items-start justify-between gap-2">
            <Link href={r.kind === 'SURVEY' ? `/surveys/${r.id}` : `/events/${r.id}`} className="font-extrabold hover:text-primary">{r.title}</Link>
            <span className="shrink-0 rounded-full bg-lavender px-2 py-0.5 text-[11px] font-bold text-primary">{r.kind === 'SURVEY' ? t('Survey', 'แบบสอบถาม') : t('Event', 'กิจกรรม')}</span>
          </div>
          {r.reason && <p className="rounded-xl bg-lavender-soft/60 p-2.5 text-sm"><b>{t('Why', 'เหตุผล')}:</b> {r.reason}</p>}
          <p className="text-xs text-muted-foreground">
            {r.owner.name ?? r.owner.email} · {r.owner.faculty ?? '—'} · {r.owner.email} {r.owner.verified ? '✓ CMU' : ''}<br />
            {r.rewardPerParticipant} × {r.participants} {t('people', 'คน')} = {(r.rewardPerParticipant * r.participants).toLocaleString()} <CoinWord /> · {t('requested', 'ขอ')} <b>{r.requested}</b> · {fmtDate(r.createdAt)}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs">{t('Approve', 'อนุมัติ')}
              <input type="number" min={1} max={r.requested} value={amount[r.id] ?? r.requested} onChange={(e) => setAmount({ ...amount, [r.id]: Number(e.target.value) })} className={numIn} /> <CoinWord />
            </label>
            <Button size="sm" onClick={() => review(r, true)}>{t('Approve', 'อนุมัติ')}</Button>
            <Button size="sm" variant="outline" onClick={() => review(r, false)}>{t('Reject', 'ไม่อนุมัติ')}</Button>
          </div>
        </Card>
      ))}
      {!!ov?.history.length && (
        <Card className="overflow-x-auto p-4">
          <p className="pb-2 text-sm font-extrabold">{t('Campaign results', 'ผลของแต่ละแคมเปญ')}</p>
          <table className="w-full text-xs">
            <thead className="text-left text-muted-foreground"><tr><th className="py-1">{t('Post', 'โพสต์')}</th><th>{t('Status', 'สถานะ')}</th><th className="text-right">{t('Requested', 'ขอ')}</th><th className="text-right">{t('Approved', 'อนุมัติ')}</th><th className="text-right">{t('Reached', 'เข้าร่วม')}</th></tr></thead>
            <tbody>{ov.history.map((h) => (
              <tr key={`${h.kind}-${h.id}`} className="border-t border-border">
                <td className="max-w-[220px] truncate py-1.5">{h.title}</td>
                <td>{{ APPROVED: t('Approved', 'อนุมัติ'), REJECTED: t('Rejected', 'ไม่อนุมัติ'), PENDING: t('Pending', 'รอ') }[h.status] ?? h.status}</td>
                <td className="text-right">{h.requested}</td><td className="text-right">{h.approved}</td><td className="text-right">{h.reached}/{h.participants}</td>
              </tr>
            ))}</tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

const dtLocal = (iso: string) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
const blankAd = () => ({ kind: 'BANNER' as AdKind, title: '', body: '', advertiser: '', imageUrl: '', linkUrl: '', targetType: 'SURVEY' as 'SURVEY' | 'EVENT' | 'TUTOR', targetId: '', startsAt: dtLocal(new Date().toISOString()), endsAt: dtLocal(new Date(Date.now() + 7 * 86_400_000).toISOString()), active: true, priceNote: '' });

/** โฆษณาและประชาสัมพันธ์ — แอดมินกำหนดรูปแบบ ราคา ช่วงเวลา และอนุมัติก่อนแสดง (ไม่มีระบบชำระเงินในแอป) */
export function AdminAds() {
  const { t } = useT();
  const [rows, setRows] = useState<AdItem[] | null>(null);
  const [f, setF] = useState(blankAd());
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api<AdItem[]>('/admin/ads').then(setRows).catch((e) => setError((e as Error).message)), []);
  useEffect(() => { load(); }, [load]);
  const set = <K extends keyof ReturnType<typeof blankAd>>(k: K, v: ReturnType<typeof blankAd>[K]) => setF({ ...f, [k]: v });
  const body = (x: ReturnType<typeof blankAd>) => ({ ...x, startsAt: new Date(x.startsAt).toISOString(), endsAt: new Date(x.endsAt).toISOString(), targetType: x.kind === 'FEATURED' ? x.targetType : undefined, targetId: x.kind === 'FEATURED' ? x.targetId.trim() : undefined });
  async function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    try {
      if (editing) await api(`/admin/ads/${editing}`, { method: 'PUT', body: JSON.stringify(body(f)) });
      else await post('/admin/ads', body(f));
      setF(blankAd()); setEditing(null); load();
    } catch (err) { setError((err as Error).message); }
  }
  function edit(a: AdItem) {
    setEditing(a.id);
    setF({ kind: a.kind, title: a.title, body: a.body ?? '', advertiser: a.advertiser, imageUrl: a.imageUrl ?? '', linkUrl: a.linkUrl ?? '', targetType: a.targetType ?? 'SURVEY', targetId: a.targetId ?? '', startsAt: dtLocal(a.startsAt), endsAt: dtLocal(a.endsAt), active: a.active, priceNote: a.priceNote ?? '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  async function toggle(a: AdItem) {
    await api(`/admin/ads/${a.id}`, { method: 'PUT', body: JSON.stringify({ ...a, body: a.body ?? '', imageUrl: a.imageUrl ?? '', linkUrl: a.linkUrl ?? '', priceNote: a.priceNote ?? '', targetType: a.targetType ?? undefined, targetId: a.targetId ?? undefined, active: !a.active }) }).catch((e) => setError((e as Error).message));
    load();
  }
  async function remove(a: AdItem) {
    if (!window.confirm(t(`Delete "${a.title}"?`, `ลบ "${a.title}"?`))) return;
    await api(`/admin/ads/${a.id}`, { method: 'DELETE' }).catch((e) => setError((e as Error).message));
    load();
  }
  const now = Date.now();
  return (
    <div className="space-y-4">
      <SectionHeader title={t('Ads & promotion', 'โฆษณาและประชาสัมพันธ์')} subtitle={t('Banners on All / Feed and featured posts pinned on top. Advertisers contact the admin; every ad shows a "Sponsored" label.', 'แบนเนอร์บนหน้า All / Feed และโพสต์แนะนำที่ปักหมุดบนสุด — ผู้ลงโฆษณาติดต่อแอดมิน ทุกชิ้นมีป้าย "ได้รับการสนับสนุน"')} />
      <Card className="p-5">
        <form onSubmit={submit} className="grid gap-3 md:grid-cols-2">
          <div className="flex gap-1 rounded-[14px] bg-lavender-soft p-1 md:col-span-2" role="radiogroup">
            {(['BANNER', 'FEATURED'] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={f.kind === k} onClick={() => set('kind', k)} className={cx('flex-1 rounded-[11px] py-2 text-sm font-bold', f.kind === k ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground')}>
                {k === 'BANNER' ? t('Banner', 'แบนเนอร์') : t('Featured post', 'โพสต์แนะนำ (ปักหมุด)')}
              </button>
            ))}
          </div>
          <Input label={t('Title', 'หัวข้อ')} value={f.title} onChange={(e) => set('title', e.target.value)} maxLength={100} />
          <Input label={t('Advertiser', 'ผู้ลงโฆษณา')} value={f.advertiser} onChange={(e) => set('advertiser', e.target.value)} maxLength={100} />
          {f.kind === 'BANNER' ? (
            <>
              <Input label={t('Text (optional)', 'ข้อความ (ไม่บังคับ)')} value={f.body} onChange={(e) => set('body', e.target.value)} maxLength={200} />
              <Input label={t('Link (https, optional)', 'ลิงก์ (https ไม่บังคับ)')} value={f.linkUrl} onChange={(e) => set('linkUrl', e.target.value)} placeholder="https://…" />
              <Input label={t('Image link (https, optional)', 'ลิงก์รูป (https ไม่บังคับ)')} value={f.imageUrl} onChange={(e) => set('imageUrl', e.target.value)} placeholder="https://…" />
            </>
          ) : (
            <>
              <label className="space-y-1 text-sm"><span className="font-bold">{t('Post type', 'ประเภทโพสต์')}</span>
                <select value={f.targetType} onChange={(e) => set('targetType', e.target.value as 'SURVEY')} className="h-10 w-full rounded-xl border border-border bg-card px-2">
                  <option value="SURVEY">{t('Survey', 'แบบสอบถาม')}</option><option value="EVENT">{t('Event', 'กิจกรรม')}</option><option value="TUTOR">{t('Tutor', 'ติวเตอร์')}</option>
                </select>
              </label>
              <Input label={t('Post ID (from its link)', 'รหัสโพสต์ (จากลิงก์ของโพสต์)')} value={f.targetId} onChange={(e) => set('targetId', e.target.value.split('/').filter(Boolean).pop() ?? '')} placeholder="cm…" />
            </>
          )}
          <Input label={t('Starts', 'เริ่มแสดง')} type="datetime-local" value={f.startsAt} onChange={(e) => set('startsAt', e.target.value)} />
          <Input label={t('Ends', 'สิ้นสุด')} type="datetime-local" value={f.endsAt} onChange={(e) => set('endsAt', e.target.value)} />
          <Input label={t('Agreed price (note)', 'ราคาที่ตกลง (บันทึก)')} value={f.priceNote} onChange={(e) => set('priceNote', e.target.value)} placeholder={t('e.g. 500 baht / week, top position', 'เช่น 500 บาท/สัปดาห์ ตำแหน่งบนสุด')} maxLength={100} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--color-primary)]" checked={f.active} onChange={(e) => set('active', e.target.checked)} />{t('Approved — show during these dates', 'อนุมัติแล้ว — แสดงในช่วงเวลานี้')}</label>
          <div className="flex gap-2 md:col-span-2">
            <Button size="sm" disabled={!f.title.trim() || !f.advertiser.trim()}>{editing ? t('Save changes', 'บันทึกการแก้ไข') : t('Add ad', 'เพิ่มโฆษณา')}</Button>
            {editing && <Button size="sm" type="button" variant="outline" onClick={() => { setEditing(null); setF(blankAd()); }}>{t('Cancel', 'ยกเลิก')}</Button>}
          </div>
        </form>
        <ErrorText>{error}</ErrorText>
      </Card>
      {rows?.map((a) => {
        const live = a.active && new Date(a.startsAt).getTime() <= now && new Date(a.endsAt).getTime() > now;
        return (
          <Card key={a.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-sm font-bold">
                <span className={cx('rounded-full px-2 py-0.5 text-[10px] font-bold', live ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground')}>{live ? t('Live', 'กำลังแสดง') : a.active ? t('Scheduled / ended', 'รอแสดง / หมดเวลา') : t('Off', 'ปิดอยู่')}</span>
                <span className="truncate">{a.title}</span>
              </p>
              <p className="text-xs text-muted-foreground">{a.kind === 'BANNER' ? t('Banner', 'แบนเนอร์') : t(`Featured ${a.targetType?.toLowerCase()}`, `ปักหมุด ${a.targetType}`)} · {a.advertiser} · {fmtDate(a.startsAt)} – {fmtDate(a.endsAt)}{a.priceNote ? ` · ${a.priceNote}` : ''}</p>
              <p className="text-[11px] text-muted-foreground">{t(`${a.impressions} views · ${a.clicks} clicks`, `เห็น ${a.impressions} ครั้ง · คลิก ${a.clicks} ครั้ง`)}</p>
            </div>
            <div className="flex gap-1.5">
              <Button size="sm" variant="outline" onClick={() => edit(a)}>{t('Edit', 'แก้ไข')}</Button>
              <Button size="sm" variant="outline" onClick={() => toggle(a)}>{a.active ? t('Turn off', 'ปิด') : t('Turn on', 'เปิด')}</Button>
              <Button size="sm" variant="outline" onClick={() => remove(a)}>{t('Delete', 'ลบ')}</Button>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
