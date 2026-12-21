'use client';
import { useRef, useState, type DragEvent } from 'react';
import { ImageIcon, ImagePlus, Link2, LoaderCircle, Trash2, Upload } from 'lucide-react';
import { IMAGE_RULES, type UploadedImage } from '@tembo/shared';
import { useT } from '@/lib/i18n';
import { cx } from '../ui';
import { ImageCropper } from './cropper';

/** อัปโหลดรูปที่ครอปแล้วขึ้น TEMBO (เก็บในฐานข้อมูล) */
async function uploadImage(blob: Blob, retry = true): Promise<UploadedImage> {
  const res = await fetch('/api/images', { method: 'POST', credentials: 'include', headers: { 'Content-Type': blob.type || 'image/jpeg' }, body: blob });
  if (res.status === 401 && retry) {
    const ok = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' }).then((r) => r.ok).catch(() => false);
    if (ok) return uploadImage(blob, false);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(Array.isArray(body.message) ? body.message[0] : body.message || 'Upload failed');
  return body as UploadedImage;
}

/**
 * ช่องรูปปก: อัปโหลดจากเครื่อง (ลากวางได้) → ปรับรูป (ครอป/ซูม/หมุน) → เว็บย่อเป็นมาตรฐาน 1600×900
 * ยังวางลิงก์ https:// ได้เหมือนเดิม
 */
export function CoverField({ value, onChange, error, label, hint }: {
  value: string; onChange: (url: string) => void; error?: string; label?: string; hint?: string;
}) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [linkMode, setLinkMode] = useState(() => /^https:\/\//.test(value));
  const [drag, setDrag] = useState(false);
  const [msg, setMsg] = useState('');
  const [broken, setBroken] = useState(false);
  const busy = !!file;

  function pick(f: File | undefined | null) {
    setMsg('');
    if (!f) return;
    if (!f.type.startsWith('image/') && !/\.(heic|heif)$/i.test(f.name)) { setMsg(t('Please choose an image file', 'กรุณาเลือกไฟล์รูปภาพ')); return; }
    if (f.size > IMAGE_RULES.MAX_SOURCE_MB * 1024 * 1024) { setMsg(t(`The file is larger than ${IMAGE_RULES.MAX_SOURCE_MB} MB`, `ไฟล์ใหญ่เกิน ${IMAGE_RULES.MAX_SOURCE_MB} MB`)); return; }
    setFile(f);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault(); setDrag(false);
    pick(e.dataTransfer.files?.[0]);
  }

  const shown = value.trim();
  return (
    <div className="flex flex-col gap-[5px]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-bold text-indigo">{label ?? t('Cover image (optional)', 'รูปปก (ไม่บังคับ)')}</span>
        <button type="button" onClick={() => setLinkMode((x) => !x)} className="flex items-center gap-1 text-[11px] font-bold text-primary hover:underline">
          {linkMode ? <><Upload className="size-3.5" />{t('Upload instead', 'อัปโหลดรูปแทน')}</> : <><Link2 className="size-3.5" />{t('Paste a link instead', 'ใช้ลิงก์รูปแทน')}</>}
        </button>
      </div>

      <input ref={input} type="file" accept="image/*,.heic,.heif" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />

      {shown && !broken ? (
        <div className="group relative overflow-hidden rounded-[14px] border-[1.2px] border-[#ddd4f7] bg-lavender-soft">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shown} alt={t('Cover preview', 'ตัวอย่างรูปปก')} className="aspect-video w-full object-cover" onError={() => setBroken(true)} />
          <div className="absolute right-2 bottom-2 flex gap-1.5">
            <button type="button" onClick={() => input.current?.click()} disabled={busy}
              className="flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-indigo shadow-card hover:bg-white"><ImagePlus className="size-4" />{t('Change', 'เปลี่ยนรูป')}</button>
            <button type="button" onClick={() => { onChange(''); setBroken(false); }} disabled={busy} aria-label={t('Remove image', 'ลบรูป')}
              className="flex items-center rounded-full bg-white/95 p-1.5 text-destructive shadow-card hover:bg-white"><Trash2 className="size-4" /></button>
          </div>
        </div>
      ) : linkMode ? null : (
        <button type="button" onClick={() => input.current?.click()} disabled={busy}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}
          className={cx('flex aspect-[16/6] w-full flex-col items-center justify-center gap-1.5 rounded-[14px] border-[1.5px] border-dashed px-4 text-center transition-colors',
            drag ? 'border-primary bg-lavender' : error || msg ? 'border-destructive bg-[#fff5f5]' : 'border-[#cbbcf5] bg-lavender-soft/50 hover:bg-lavender-soft')}>
          {busy ? <LoaderCircle className="size-7 animate-spin text-primary" /> : <ImagePlus className="size-7 text-primary" />}
          <span className="text-sm font-extrabold text-indigo">{t('Upload a cover image', 'อัปโหลดรูปปก')}</span>
          <span className="text-[11px] text-muted-foreground">{t('Click or drag a photo here · JPG, PNG, WebP, HEIC up to 20 MB · you can crop and zoom next', 'กดเลือก หรือลากรูปมาวาง · JPG, PNG, WebP, HEIC ไม่เกิน 20 MB · ครอปและซูมได้ในขั้นถัดไป')}</span>
        </button>
      )}

      {linkMode && (
        <div className={cx('flex h-[50px] items-center gap-2.5 rounded-[14px] border-[1.2px] bg-card px-[13px]', error ? 'border-destructive' : 'border-[#ddd4f7] focus-within:border-primary')}>
          <ImageIcon className="size-[18px] shrink-0 text-muted-foreground" />
          <input type="url" inputMode="url" aria-label={t('Cover image link', 'ลิงก์รูปปก')} aria-invalid={!!error} maxLength={500}
            className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none"
            value={/^\/api\/images\//.test(value) ? '' : value} onChange={(e) => { setBroken(false); onChange(e.target.value); }} placeholder="https://…" />
        </div>
      )}
      {broken && shown && <p className="text-[11px] font-bold text-destructive">{t('This image can’t be loaded. Check the link or upload a file instead.', 'โหลดรูปนี้ไม่ได้ ตรวจลิงก์อีกครั้ง หรืออัปโหลดไฟล์แทน')}</p>}
      {(msg || error) && <p role="alert" className="text-[11px] font-bold text-destructive">{msg || error}</p>}
      {hint && !msg && !error && <p className="text-[11px] text-muted-foreground">{hint}</p>}

      {file && (
        <ImageCropper file={file} onCancel={() => setFile(null)}
          onDone={async (blob) => {
            const up = await uploadImage(blob);
            onChange(up.url); setBroken(false); setLinkMode(false); setFile(null);
          }} />
      )}
    </div>
  );
}
