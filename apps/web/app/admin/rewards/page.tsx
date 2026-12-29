'use client';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { AdminRedemptionItem, RewardItem } from '@tembo/shared';
import { api, patch, post } from '@/lib/api';
import { CoverField } from '@/components/image/cover-field';
import { Button, cx, ErrorText, fmtDate, Modal, VerifiedBadge } from '@/components/ui';
import { CoinWord, useT } from '@/lib/i18n';
import { field, FieldLabel, LinkBtn, PageHead, Panel, StatusPill, Table, td, useAdminCounts } from '../ui';

type AdminReward = RewardItem & { pending: number; fulfilled: number };
const blank = { title: '', description: '', imageUrl: '', cost: '50', stock: '10', perUserLimit: '1', verifiedOnly: true };

/** ร้านรางวัล: ผู้ใช้แลกแล้วเหรียญถูกหักทันที — กดส่งมอบเมื่อให้ของแล้ว หรือยกเลิกเพื่อคืนเหรียญและคืนสต็อก */
export default function RewardsPage() {
  const { t } = useT();
  const { refresh } = useAdminCounts();
  const [rewards, setRewards] = useState<AdminReward[] | null>(null);
  const [queue, setQueue] = useState<AdminRedemptionItem[] | null>(null);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<{ r: AdminRedemptionItem; action: 'FULFILL' | 'CANCEL' } | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const load = useCallback(() => {
    api<AdminReward[]>('/admin/rewards').then(setRewards).catch((e) => setError((e as Error).message));
    api<AdminRedemptionItem[]>('/admin/rewards/redemptions').then(setQueue).catch(() => setQueue([]));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function save(e: FormEvent) {
    e.preventDefault(); setError(''); setMsg('');
    const body = { ...form, cost: Number(form.cost), stock: Number(form.stock), perUserLimit: Number(form.perUserLimit) };
    try {
      if (editing) await patch(`/admin/rewards/${editing}`, body); else await post('/admin/rewards', body);
      setMsg(editing ? t('Saved', 'บันทึกแล้ว') : t('Reward added', 'เพิ่มของรางวัลแล้ว'));
      setForm(blank); setEditing(null); load();
    } catch (err) { setError((err as Error).message); }
  }
  function edit(r: AdminReward) {
    setEditing(r.id); setMsg('');
    setForm({ title: r.title, description: r.description, imageUrl: r.imageUrl ?? '', cost: String(r.cost), stock: String(r.stock), perUserLimit: String(r.perUserLimit), verifiedOnly: r.verifiedOnly });
    if (window.matchMedia('(max-width: 1023px)').matches) document.getElementById('reward-form')?.scrollIntoView({ behavior: 'smooth' });
  }
  async function stock(r: AdminReward, d: number) {
    const n = Math.max(0, r.stock + d);
    setRewards((xs) => xs?.map((x) => (x.id === r.id ? { ...x, stock: n } : x)) ?? null);
    try { await patch(`/admin/rewards/${r.id}`, { stock: n }); } catch (e) { setError((e as Error).message); load(); }
  }
  async function toggle(r: AdminReward) {
    try { await patch(`/admin/rewards/${r.id}`, { active: !r.active }); load(); } catch (e) { setError((e as Error).message); }
  }
  async function decide() {
    if (!deciding) return;
    try { await post(`/admin/rewards/redemptions/${deciding.r.id}`, { action: deciding.action, note: note.trim() || undefined }); setDeciding(null); setNote(''); load(); refresh(); }
    catch (e) { setError((e as Error).message); }
  }
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <>
      <PageHead title={t('Reward shop', 'ร้านรางวัล')} subtitle={t('Coin is deducted as soon as someone redeems — mark it handed over when you give the item, or cancel to refund the Coin and restock', 'ผู้ใช้แลกแล้วเหรียญจะถูกหักทันที — กดส่งมอบเมื่อให้ของแล้ว หรือยกเลิกเพื่อคืนเหรียญและคืนสต็อก')} />
      <ErrorText>{error}</ErrorText>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <h2 className="text-base font-extrabold text-indigo">{t('Waiting for handover', 'รอส่งมอบ')}</h2>
          <Panel>
            <Table head={[t('Redeemed by', 'ผู้แลก'), t('Reward', 'รางวัล'), t('Action', 'จัดการ')]} empty={queue?.length === 0 && t('Nothing waiting for handover', 'ไม่มีรายการรอส่งมอบ')}>
              {queue?.map((q) => (
                <tr key={q.id}>
                  <td className={td}><b>{q.user.displayName ?? '—'}</b><span className="block text-[11px] text-muted-foreground">{q.user.faculty} · {q.user.cmuEmail ?? q.user.email} · {fmtDate(q.createdAt)}</span></td>
                  <td className={td}>{q.reward.title}<span className="block text-[11px] text-muted-foreground">{q.cost} <CoinWord /></span></td>
                  <td className={td}><span className="flex gap-3"><LinkBtn onClick={() => setDeciding({ r: q, action: 'FULFILL' })}>{t('Hand over', 'ส่งมอบ')}</LinkBtn><LinkBtn onClick={() => setDeciding({ r: q, action: 'CANCEL' })}>{t('Cancel', 'ยกเลิก')}</LinkBtn></span></td>
                </tr>
              ))}
            </Table>
          </Panel>
          <h2 className="text-base font-extrabold text-indigo">{t('All rewards', 'ของรางวัลทั้งหมด')}</h2>
          <Panel>
            <Table head={[t('Reward', 'รางวัล'), t('Coin', 'เหรียญที่ใช้'), t('Stock', 'สต็อก'), t('Action', 'จัดการ')]} empty={rewards?.length === 0 && t('No rewards yet', 'ยังไม่มีของรางวัล')}>
              {rewards?.map((r) => (
                <tr key={r.id} className={cx(!r.active && 'opacity-60')}>
                  <td className={td}><span className="flex items-center gap-1 font-bold">{r.title}{r.verifiedOnly && <VerifiedBadge size={13} />}</span><span className="text-[11px] text-muted-foreground">{t(`pending ${r.pending} · handed over ${r.fulfilled}`, `รอส่ง ${r.pending} · ส่งแล้ว ${r.fulfilled}`)}{!r.active && ` · ${t('off', 'ปิดอยู่')}`}</span></td>
                  <td className={td}>{r.cost}</td>
                  <td className={td}>
                    <span className="inline-flex items-center gap-2">
                      <button type="button" aria-label={t('Less stock', 'ลดสต็อก')} onClick={() => stock(r, -1)} disabled={r.stock <= 0} className="rounded-full p-1 text-primary hover:bg-lavender-soft disabled:opacity-40"><Minus className="size-3.5" /></button>
                      <b className="min-w-6 text-center tabular-nums">{r.stock}</b>
                      <button type="button" aria-label={t('More stock', 'เพิ่มสต็อก')} onClick={() => stock(r, 1)} className="rounded-full p-1 text-primary hover:bg-lavender-soft"><Plus className="size-3.5" /></button>
                    </span>
                  </td>
                  <td className={td}><span className="flex gap-3"><LinkBtn onClick={() => edit(r)}>{t('Edit', 'แก้ไข')}</LinkBtn><LinkBtn onClick={() => toggle(r)}>{r.active ? t('Turn off', 'ปิด') : t('Turn on', 'เปิด')}</LinkBtn></span></td>
                </tr>
              ))}
            </Table>
          </Panel>
          <p className="text-[11px] text-muted-foreground">{t('Tap + / − to change stock · cancelling a redemption refunds the Coin and restocks', 'กด + / − เพื่อปรับจำนวน · ยกเลิกรายการแล้วคืนเหรียญและสต็อก')}</p>
        </div>
        <div id="reward-form" className="scroll-mt-24 lg:sticky lg:top-[96px]">
          <Panel title={editing ? t('Edit reward', 'แก้ไขของรางวัล') : t('Add reward', 'เพิ่มของรางวัล')}>
            <form onSubmit={save} className="space-y-3">
              <CoverField value={form.imageUrl} onChange={(u) => setForm((f) => ({ ...f, imageUrl: u }))} label={t('Reward image', 'รูปรางวัล')} />
              <FieldLabel label={t('Reward name', 'ชื่อรางวัล')}><input required maxLength={80} value={form.title} onChange={set('title')} className={field} /></FieldLabel>
              <FieldLabel label={t('Details and how to collect it', 'รายละเอียด')}><textarea required maxLength={1000} rows={3} value={form.description} onChange={set('description')} placeholder={t('e.g. Pick up at the CPE office within 7 days', 'เช่น รับที่ห้อง CPE ภายใน 7 วันหลังแลก')} className={`${field} h-auto py-2`} /></FieldLabel>
              <FieldLabel label={t('Coin to redeem', 'เหรียญที่ใช้แลก')}><input type="number" min={1} required value={form.cost} onChange={set('cost')} className={field} /></FieldLabel>
              <div className="grid grid-cols-2 gap-2">
                <FieldLabel label={t('In stock', 'จำนวนในสต็อก')}><input type="number" min={0} required value={form.stock} onChange={set('stock')} className={field} /></FieldLabel>
                <FieldLabel label={t('Per person', 'สิทธิ์ต่อคน')}><input type="number" min={1} required value={form.perUserLimit} onChange={set('perUserLimit')} className={field} /></FieldLabel>
              </div>
              <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={form.verifiedOnly} onChange={(e) => setForm((f) => ({ ...f, verifiedOnly: e.target.checked }))} className="mt-0.5 size-4 accent-primary" />
                <span><b className="text-indigo">{t('Verified CMU students only', 'เฉพาะผู้ยืนยันตัวตน มช.')}</b><span className="block text-muted-foreground">{t('For valuable rewards, so fake accounts can’t farm Coin', 'สำหรับของที่มีมูลค่า กันบัญชีปลอมมาฟาร์มเหรียญ')}</span></span></label>
              {msg && <p className="text-xs font-bold text-success">{msg}</p>}
              <div className="flex gap-2">
                <Button size="sm">{editing ? t('Save', 'บันทึก') : t('Add reward', 'เพิ่มของรางวัล')}</Button>
                {editing && <Button size="sm" type="button" variant="outline" onClick={() => { setEditing(null); setForm(blank); }}>{t('Cancel', 'ยกเลิก')}</Button>}
              </div>
            </form>
          </Panel>
        </div>
      </div>
      {deciding && (
        <Modal label={deciding.action === 'FULFILL' ? t('Hand over', 'ส่งมอบ') : t('Cancel redemption', 'ยกเลิกการแลก')} onClose={() => setDeciding(null)}>
          <h3 className="text-lg font-extrabold">{deciding.action === 'FULFILL' ? t('Mark as handed over', 'ยืนยันส่งมอบ') : t('Cancel and refund', 'ยกเลิกและคืนเหรียญ')}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{deciding.r.reward.title} · {deciding.r.user.displayName}</p>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={3}
            placeholder={deciding.action === 'FULFILL' ? t('Message to the member (optional), e.g. where to pick it up', 'ข้อความถึงผู้ใช้ (ไม่บังคับ) เช่น จุดรับของ') : t('Reason (the member will see it and get their Coin back)', 'เหตุผล (ผู้ใช้จะเห็น และได้เหรียญคืน)')}
            className="mt-3 w-full resize-none rounded-xl border border-input p-3 text-sm outline-none focus:border-primary" />
          <div className="mt-3 flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setDeciding(null)}>{t('Back', 'กลับ')}</Button>
            <Button className="flex-1" disabled={deciding.action === 'CANCEL' && !note.trim()} onClick={decide}>{deciding.action === 'FULFILL' ? t('Handed over', 'ส่งมอบแล้ว') : t('Cancel + refund', 'ยกเลิก + คืนเหรียญ')}</Button>
          </div>
        </Modal>
      )}
      <span className="hidden"><StatusPill tone="info">.</StatusPill></span>
    </>
  );
}
