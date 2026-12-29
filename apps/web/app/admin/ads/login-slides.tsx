'use client';
import { FormEvent, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { LOGIN_SLIDE_RULES, type PlatformSettings } from '@tembo/shared';
import { api } from '@/lib/api';
import { CoverField } from '@/components/image/cover-field';
import { DEFAULT_LOGIN_SLIDES } from '@/components/login-slides';
import { Button, ErrorText } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { field, FieldLabel, Panel } from '../ui';

/** สไลด์โปสเตอร์หน้าเข้าสู่ระบบ: เพิ่ม / เรียงลำดับ / ลบ และตั้งเวลาเปลี่ยนสไลด์ */
export function LoginSlidesAdmin() {
  const { t } = useT();
  const [s, setS] = useState<PlatformSettings | null>(null);
  const [img, setImg] = useState('');
  const [alt, setAlt] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => { api<PlatformSettings>('/admin/policy/settings').then(setS).catch((e) => setError((e as Error).message)); }, []);
  if (!s) return <ErrorText>{error}</ErrorText>;

  async function persist(next: PlatformSettings, done: string) {
    setError(''); setMsg('');
    try { setS(await api<PlatformSettings>('/admin/policy/settings', { method: 'PUT', body: JSON.stringify(next) })); setMsg(done); return true; }
    catch (e) { setError((e as Error).message); return false; }
  }
  const slides = s.loginSlides;
  const move = (k: number, d: number) => {
    const a = [...slides]; [a[k], a[k + d]] = [a[k + d], a[k]];
    persist({ ...s, loginSlides: a }, t('Order saved', 'บันทึกลำดับแล้ว'));
  };
  async function add(e: FormEvent) {
    e.preventDefault();
    if (!s || !img) return;
    const ok = await persist({ ...s, loginSlides: [...slides, { id: `s-${Math.random().toString(36).slice(2, 8)}`, imageUrl: img, alt: alt.trim() }] }, t('Slide added', 'เพิ่มสไลด์แล้ว'));
    if (ok) { setImg(''); setAlt(''); }
  }
  const shown = slides.length ? slides : DEFAULT_LOGIN_SLIDES;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <Panel title={t('Slides on the sign-in page', 'สไลด์หน้าเข้าสู่ระบบ')}>
        {!slides.length && <p className="mb-3 rounded-xl bg-lavender-soft p-2.5 text-xs text-indigo">{t('Showing the default TEMBO poster. Add your own slides to replace it.', 'ตอนนี้แสดงโปสเตอร์ตั้งต้นของ TEMBO · เพิ่มสไลด์ของคุณเพื่อแทนที่')}</p>}
        <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {shown.map((x, k) => (
            <li key={x.id} className="space-y-1.5">
              <div className="relative overflow-hidden rounded-2xl bg-lavender-soft">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={x.imageUrl} alt={x.alt} className="aspect-[4/5] w-full object-cover" />
                <span className="absolute top-2 left-2 rounded-full bg-black/40 px-2 py-0.5 text-[10px] font-bold text-white">{k + 1}</span>
              </div>
              <p className="line-clamp-2 text-[11px] text-muted-foreground" title={x.alt}>{x.alt}</p>
              {!!slides.length && (
                <div className="flex gap-1">
                  <button type="button" aria-label={t('Move earlier', 'เลื่อนขึ้น')} disabled={k === 0} onClick={() => move(k, -1)} className="rounded-lg p-1.5 text-primary hover:bg-lavender-soft disabled:opacity-30"><ArrowUp className="size-3.5" /></button>
                  <button type="button" aria-label={t('Move later', 'เลื่อนลง')} disabled={k === slides.length - 1} onClick={() => move(k, 1)} className="rounded-lg p-1.5 text-primary hover:bg-lavender-soft disabled:opacity-30"><ArrowDown className="size-3.5" /></button>
                  <button type="button" aria-label={t('Delete slide', 'ลบสไลด์')} onClick={() => persist({ ...s, loginSlides: slides.filter((y) => y.id !== x.id) }, t('Slide deleted', 'ลบสไลด์แล้ว'))} className="ml-auto rounded-lg p-1.5 text-muted-foreground hover:bg-[#FDE3E3] hover:text-destructive"><Trash2 className="size-3.5" /></button>
                </div>
              )}
            </li>
          ))}
        </ol>
        <form onSubmit={(e) => { e.preventDefault(); persist(s, t('Saved', 'บันทึกแล้ว')); }} className="mt-4 flex flex-wrap items-end gap-3 border-t border-border pt-4">
          <FieldLabel label={t('Change slide every (seconds)', 'เปลี่ยนสไลด์ทุก (วินาที)')}>
            <input type="number" min={LOGIN_SLIDE_RULES.MIN_SECONDS} max={LOGIN_SLIDE_RULES.MAX_SECONDS} value={s.loginSlideSeconds} onChange={(e) => setS({ ...s, loginSlideSeconds: Number(e.target.value) })} className={`${field.replace('w-full', '')} w-28`} />
          </FieldLabel>
          <Button size="sm" variant="outline">{t('Save', 'บันทึก')}</Button>
        </form>
        {msg && <p className="mt-2 text-xs font-bold text-success">{msg}</p>}
        <ErrorText>{error}</ErrorText>
      </Panel>
      <Panel title={t('Add slide', 'เพิ่มสไลด์')}>
        <form onSubmit={add} className="space-y-3">
          <CoverField value={img} onChange={setImg} label={t('Poster image', 'รูปโปสเตอร์')} hint={t('Portrait 4:5, e.g. 1080 × 1350', 'แนวตั้ง 4:5 เช่น 1080 × 1350')} />
          <FieldLabel label={t('Image description', 'คำบรรยายรูป')}>
            <textarea required maxLength={300} rows={3} value={alt} onChange={(e) => setAlt(e.target.value)} placeholder={t('Write the text that appears in the poster, for screen readers', 'พิมพ์ข้อความที่อยู่ในโปสเตอร์ สำหรับผู้ใช้โปรแกรมอ่านหน้าจอ')} className={`${field} h-auto py-2`} />
          </FieldLabel>
          <Button size="sm" disabled={!img || !alt.trim() || slides.length >= LOGIN_SLIDE_RULES.MAX}>{t('Add slide', 'เพิ่มสไลด์')}</Button>
          {slides.length >= LOGIN_SLIDE_RULES.MAX && <p className="text-[11px] text-muted-foreground">{t(`Up to ${LOGIN_SLIDE_RULES.MAX} slides`, `ได้สูงสุด ${LOGIN_SLIDE_RULES.MAX} สไลด์`)}</p>}
        </form>
      </Panel>
    </div>
  );
}
