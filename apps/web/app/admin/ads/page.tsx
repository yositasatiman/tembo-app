'use client';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import type { AdItem } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { CoverField } from '@/components/image/cover-field';
import { Button, ErrorText, fmtDate, Modal } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { LoginSlidesAdmin } from './login-slides';
import { field, FieldLabel, LinkBtn, PageHead, Panel, Pills, StatusPill, Table, td } from '../ui';

type Variant = 'TOP' | 'SIDE' | 'FEATURED';
type Tab = 'banner' | 'featured' | 'login';
const dtLocal = (iso: string) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
const blank = (v: Variant) => ({
  title: '', body: '', advertiser: v === 'TOP' ? 'TEMBO' : '', imageUrl: '', linkUrl: '', targetType: 'EVENT' as 'SURVEY' | 'EVENT' | 'TUTOR', targetId: '',
  startsAt: dtLocal(new Date().toISOString()), endsAt: dtLocal(new Date(Date.now() + 7 * 86_400_000).toISOString()), active: true,
  price: '', paymentStatus: (v === 'SIDE' ? 'UNPAID' : 'FREE') as AdItem['paymentStatus'],
});
type Form = ReturnType<typeof blank>;
const variantOf = (a: AdItem): Variant => (a.kind === 'FEATURED' ? 'FEATURED' : a.slot);
const toForm = (a: AdItem): Form => ({
  title: a.title, body: a.body ?? '', advertiser: a.advertiser, imageUrl: a.imageUrl ?? '', linkUrl: a.linkUrl ?? '', targetType: a.targetType ?? 'EVENT', targetId: a.targetId ?? '',
  startsAt: dtLocal(a.startsAt), endsAt: dtLocal(a.endsAt), active: a.active, price: a.priceNote ?? '', paymentStatus: a.paymentStatus,
});

/** โฆษณา: แบนเนอร์บนสุด (ของ TEMBO) · กล่องด้านข้าง (ผู้ลงโฆษณา มีค่าบริการ) · โพสต์แนะนำ (ปักหมุด) */
export default function AdsPage() {
  const { t } = useT();
  const [tab, setTab] = useState<Tab>('banner');
  const [rows, setRows] = useState<AdItem[] | null>(null);
  const [editing, setEditing] = useState<AdItem | null>(null);
  const [removing, setRemoving] = useState<AdItem | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api<AdItem[]>('/admin/ads').then(setRows).catch((e) => setError((e as Error).message)), []);
  useEffect(() => { load(); }, [load]);

  const payload = (a: AdItem, patch: Partial<AdItem> = {}) => {
    const x = { ...a, ...patch };
    return { ...x, body: x.body ?? '', imageUrl: x.imageUrl ?? '', linkUrl: x.linkUrl ?? '', priceNote: x.priceNote ?? '', targetType: x.targetType ?? undefined, targetId: x.targetId ?? undefined };
  };
  async function toggle(a: AdItem) {
    try { await api(`/admin/ads/${a.id}`, { method: 'PUT', body: JSON.stringify(payload(a, { active: !a.active })) }); load(); } catch (e) { setError((e as Error).message); }
  }
  async function remove() {
    if (!removing) return;
    try { await api(`/admin/ads/${removing.id}`, { method: 'DELETE' }); setRemoving(null); if (editing?.id === removing.id) setEditing(null); load(); } catch (e) { setError((e as Error).message); }
  }
  const now = Date.now();
  const list = (rows ?? []).filter((a) => (tab === 'featured') === (a.kind === 'FEATURED'));
  const edit = (a: AdItem) => { setEditing(a); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const editFor = (v: Variant) => (editing && variantOf(editing) === v ? editing : null);

  return (
    <>
      <PageHead title={t('Ads', 'โฆษณา')} subtitle={t('Every ad shows a “Sponsored” label. Payments are agreed outside the app and recorded here.', 'ทุกชิ้นมีป้าย "ได้รับการสนับสนุน" · การชำระเงินตกลงนอกระบบ และบันทึกไว้ที่นี่')} />
      <Pills label={t('Ad type', 'ประเภทโฆษณา')} value={tab} onChange={(k) => { setTab(k); setEditing(null); }} items={[['banner', t('Banners', 'แบนเนอร์')], ['featured', t('Featured posts (pinned)', 'โพสต์แนะนำ (ปักหมุด)')], ['login', t('Sign-in page slides', 'สไลด์หน้าเข้าสู่ระบบ')]]} />
      <ErrorText>{error}</ErrorText>
      {tab === 'login' ? <LoginSlidesAdmin /> : <>
      {tab === 'banner' ? (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <AdCard key={`TOP-${editFor('TOP')?.id ?? 'new'}`} variant="TOP" editing={editFor('TOP')} onDone={() => { setEditing(null); load(); }} />
          <AdCard key={`SIDE-${editFor('SIDE')?.id ?? 'new'}`} variant="SIDE" editing={editFor('SIDE')} onDone={() => { setEditing(null); load(); }} />
        </div>
      ) : (
        <div className="max-w-2xl"><AdCard key={`F-${editFor('FEATURED')?.id ?? 'new'}`} variant="FEATURED" editing={editFor('FEATURED')} onDone={() => { setEditing(null); load(); }} /></div>
      )}
      <Panel title={tab === 'banner' ? t('All banners', 'แบนเนอร์ทั้งหมด') : t('All featured posts', 'โพสต์แนะนำทั้งหมด')}>
        <Table head={[t('Ad', 'โฆษณา'), t('Position', 'ตำแหน่ง'), t('Dates', 'ช่วงเวลา'), t('Status', 'สถานะ'), t('Results', 'ผลลัพธ์'), t('Action', 'จัดการ')]} empty={rows && !list.length && t('No ads yet', 'ยังไม่มีโฆษณา')}>
          {list.map((a) => {
            const live = a.active && new Date(a.startsAt).getTime() <= now && new Date(a.endsAt).getTime() > now;
            return (
              <tr key={a.id}>
                <td className={td}><b>{a.title}</b><span className="block text-[11px] text-muted-foreground">{a.advertiser}{a.priceNote ? ` · ${a.priceNote}` : ''}</span></td>
                <td className={td}>{a.kind === 'FEATURED' ? t(`Pinned ${a.targetType?.toLowerCase()}`, `ปักหมุด ${{ SURVEY: 'แบบสอบถาม', EVENT: 'กิจกรรม', TUTOR: 'ติวเตอร์' }[a.targetType ?? 'EVENT']}`) : a.slot === 'SIDE' ? t('Side box', 'ด้านซ้าย') : t('Top', 'ด้านบน')}
                  {a.slot === 'SIDE' && a.kind === 'BANNER' && <span className="block">{a.paymentStatus === 'PAID' ? <StatusPill tone="success">{t('Paid', 'ชำระแล้ว')}</StatusPill> : <StatusPill tone="warning">{t('Unpaid', 'รอชำระ')}</StatusPill>}</span>}</td>
                <td className={td}><span className="text-xs">{fmtDate(a.startsAt)} – {fmtDate(a.endsAt)}</span></td>
                <td className={td}>{live ? <StatusPill tone="success">{t('Live', 'กำลังแสดง')}</StatusPill> : a.active ? <StatusPill tone="muted">{t('Scheduled / ended', 'รอแสดง / หมดเวลา')}</StatusPill> : <StatusPill tone="muted">{t('Off', 'ปิดอยู่')}</StatusPill>}</td>
                <td className={td}><span className="text-xs">{t(`${a.impressions} views · ${a.clicks} clicks`, `เห็น ${a.impressions} · คลิก ${a.clicks}`)}</span></td>
                <td className={td}><span className="flex gap-3"><LinkBtn onClick={() => edit(a)}>{t('Edit', 'แก้ไข')}</LinkBtn><LinkBtn onClick={() => toggle(a)}>{a.active ? t('Turn off', 'ปิด') : t('Turn on', 'เปิด')}</LinkBtn><LinkBtn danger onClick={() => setRemoving(a)}>{t('Delete', 'ลบ')}</LinkBtn></span></td>
              </tr>
            );
          })}
        </Table>
      </Panel>
      </>}
      {removing && (
        <Modal label={t('Delete ad', 'ลบโฆษณา')} onClose={() => setRemoving(null)}>
          <h3 className="text-lg font-extrabold">{t(`Delete "${removing.title}"?`, `ลบ "${removing.title}"?`)}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{t('Its view and click counts will be deleted too.', 'ยอดเห็นและยอดคลิกจะถูกลบไปด้วย')}</p>
          <div className="mt-4 flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setRemoving(null)}>{t('Cancel', 'ยกเลิก')}</Button>
            <Button variant="danger" className="flex-1" onClick={remove}>{t('Delete', 'ลบ')}</Button>
          </div>
        </Modal>
      )}
    </>
  );
}

function AdCard({ variant, editing, onDone }: { variant: Variant; editing: AdItem | null; onDone: () => void }) {
  const { t } = useT();
  const [f, setF] = useState<Form>(() => (editing ? toForm(editing) : blank(variant)));
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const title = { TOP: t('Top banner · TEMBO', 'แบนเนอร์ด้านบน · ของ TEMBO'), SIDE: t('Side banner · advertiser (paid)', 'แบนเนอร์ด้านซ้าย · ผู้ลงโฆษณา (มีค่าบริการ)'), FEATURED: t('Featured post (pinned on top of the feed)', 'โพสต์แนะนำ (ปักหมุดบนสุดของฟีด)') }[variant];

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(''); setMsg(''); setBusy(true);
    const body = {
      kind: variant === 'FEATURED' ? 'FEATURED' : 'BANNER', slot: variant === 'FEATURED' ? 'TOP' : variant,
      title: f.title, body: f.body, advertiser: f.advertiser, imageUrl: variant === 'FEATURED' ? '' : f.imageUrl, linkUrl: variant === 'FEATURED' ? '' : f.linkUrl,
      targetType: variant === 'FEATURED' ? f.targetType : undefined, targetId: variant === 'FEATURED' ? f.targetId.trim() : undefined,
      startsAt: new Date(f.startsAt).toISOString(), endsAt: new Date(f.endsAt).toISOString(), active: f.active,
      priceNote: variant === 'SIDE' && f.price.trim() ? (/^\d+(\.\d+)?$/.test(f.price.trim()) ? `${f.price.trim()} บาท` : f.price.trim()) : f.price.trim(),
      paymentStatus: variant === 'SIDE' ? f.paymentStatus : 'FREE',
    };
    try {
      if (editing) await api(`/admin/ads/${editing.id}`, { method: 'PUT', body: JSON.stringify(body) }); else await post('/admin/ads', body);
      setMsg(editing ? t('Saved', 'บันทึกแล้ว') : t('Ad added', 'เพิ่มโฆษณาแล้ว'));
      if (!editing) setF(blank(variant));
      onDone();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <Panel title={editing ? `${t('Edit', 'แก้ไข')} · ${title}` : title}>
      <form onSubmit={submit} className="space-y-3">
        {variant !== 'FEATURED' && <CoverField value={f.imageUrl} onChange={(u) => set('imageUrl', u)} label={t('Banner image', 'รูปแบนเนอร์')} hint={variant === 'SIDE' ? '300 × 250' : t('Wide image', 'รูปแนวนอน')} />}
        <FieldLabel label={t('Title', 'หัวข้อ')}><input required minLength={2} maxLength={100} value={f.title} onChange={(e) => set('title', e.target.value)} className={field} /></FieldLabel>
        {variant !== 'TOP' && <FieldLabel label={t('Advertiser', 'ผู้ลงโฆษณา')}><input required minLength={2} maxLength={100} value={f.advertiser} onChange={(e) => set('advertiser', e.target.value)} className={field} /></FieldLabel>}
        {variant === 'FEATURED' ? (
          <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3">
            <FieldLabel label={t('Post type', 'ประเภทโพสต์')}>
              <select value={f.targetType} onChange={(e) => set('targetType', e.target.value as 'EVENT')} className={field}>
                <option value="EVENT">{t('Event', 'กิจกรรม')}</option><option value="SURVEY">{t('Survey', 'แบบสอบถาม')}</option><option value="TUTOR">{t('Tutor', 'ติวเตอร์')}</option>
              </select>
            </FieldLabel>
            <FieldLabel label={t('Post link or ID', 'ลิงก์หรือรหัสโพสต์')}><input required value={f.targetId} onChange={(e) => set('targetId', e.target.value.split('?')[0].split('/').filter(Boolean).pop() ?? '')} placeholder="https://…/events/cm…" className={field} /></FieldLabel>
          </div>
        ) : (
          <>
            <FieldLabel label={t('Message (optional)', 'ข้อความ (ไม่บังคับ)')}><input maxLength={200} value={f.body} onChange={(e) => set('body', e.target.value)} className={field} /></FieldLabel>
            <FieldLabel label={t('Link (https, optional)', 'ลิงก์ (https ไม่บังคับ)')}><input value={f.linkUrl} onChange={(e) => set('linkUrl', e.target.value)} placeholder="https://…" className={field} /></FieldLabel>
          </>
        )}
        <div className="grid grid-cols-2 gap-3">
          <FieldLabel label={t('Starts', 'เริ่มแสดง')}><input type="datetime-local" required value={f.startsAt} onChange={(e) => set('startsAt', e.target.value)} className={field} /></FieldLabel>
          <FieldLabel label={t('Ends', 'สิ้นสุด')}><input type="datetime-local" required value={f.endsAt} onChange={(e) => set('endsAt', e.target.value)} className={field} /></FieldLabel>
        </div>
        {variant !== 'TOP' && (
          <div className="grid grid-cols-2 gap-3">
            <FieldLabel label={variant === 'SIDE' ? t('Agreed price (baht)', 'ราคาที่ตกลง (บาท)') : t('Agreed price (note)', 'ราคาที่ตกลง (บันทึก)')}><input maxLength={100} value={f.price} onChange={(e) => set('price', e.target.value)} placeholder={variant === 'SIDE' ? '500' : t('optional', 'ไม่บังคับ')} className={field} /></FieldLabel>
            {variant === 'SIDE' && (
              <FieldLabel label={t('Payment status', 'สถานะการชำระเงิน')}>
                <select value={f.paymentStatus} onChange={(e) => set('paymentStatus', e.target.value as 'PAID')} className={field}>
                  <option value="UNPAID">{t('Waiting for payment', 'รอชำระ')}</option><option value="PAID">{t('Paid', 'ชำระแล้ว')}</option>
                </select>
              </FieldLabel>
            )}
          </div>
        )}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-primary" checked={f.active} onChange={(e) => set('active', e.target.checked)} />
          {variant === 'TOP' ? t('Show', 'เปิดแสดง') : t('Approved — show during these dates', 'อนุมัติแล้ว — แสดงในช่วงเวลานี้')}</label>
        {variant === 'SIDE' && f.active && f.paymentStatus === 'UNPAID' && <p className="text-[11px] text-[#B7791F]">{t('Heads up: this will show even though payment is still pending.', 'หมายเหตุ: โฆษณาจะแสดงแม้ยังรอชำระเงิน')}</p>}
        <ErrorText>{error}</ErrorText>
        {msg && <p className="text-xs font-bold text-success">{msg}</p>}
        <div className="flex gap-2">
          <Button size="sm" disabled={busy}>{editing ? t('Save changes', 'บันทึกการแก้ไข') : variant === 'TOP' ? t('Save banner', 'บันทึกแบนเนอร์') : t('Add ad', 'เพิ่มโฆษณา')}</Button>
          {editing && <Button size="sm" type="button" variant="outline" onClick={onDone}>{t('Cancel', 'ยกเลิก')}</Button>}
        </div>
      </form>
    </Panel>
  );
}
