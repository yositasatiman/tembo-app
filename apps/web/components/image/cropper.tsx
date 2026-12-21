'use client';
import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { FlipHorizontal2, Minus, Plus, RotateCcw, RotateCw, X } from 'lucide-react';
import { IMAGE_RULES } from '@tembo/shared';
import { useT } from '@/lib/i18n';
import { Button, cx } from '../ui';

/**
 * หน้าปรับรูปแบบแอปแต่งรูป: ลากเลื่อน · ซูม (แถบเลื่อน / ล้อเมาส์ / สองนิ้ว) · หมุน · กลับด้าน
 * กรอบล็อกสัดส่วน 16:9 ให้ตรงกับการ์ดบนเว็บ แล้วส่งออกเป็นรูป 1600×900 (เซิร์ฟเวอร์แปลงเป็น WebP + ลบ EXIF อีกชั้น)
 */
const OUT_W = IMAGE_RULES.COVER_WIDTH;
const OUT_H = IMAGE_RULES.COVER_HEIGHT;
const ASPECT = OUT_W / OUT_H;
const MAX_ZOOM = 4;
const PAD = 28; // ขอบรอบกรอบ ที่เห็นรูปส่วนเกินแบบจาง ๆ

interface View { zoom: number; x: number; y: number; rot: number; flip: boolean }
const START: View = { zoom: 1, x: 0, y: 0, rot: 0, flip: false };

export function ImageCropper({ file, onCancel, onDone }: { file: File; onCancel: () => void; onDone: (blob: Blob) => void | Promise<void> }) {
  const { t } = useT();
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [size, setSize] = useState({ w: 640, h: 360 + PAD * 2 });
  const [v, setV] = useState<View>(START);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);

  // โหลดไฟล์ (เบราว์เซอร์หมุนตาม EXIF ให้อัตโนมัติ)
  useEffect(() => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => setImg(im);
    im.onerror = () => setError(t('This browser can’t open this file. Try saving it as JPG or PNG first.', 'เบราว์เซอร์เปิดไฟล์นี้ไม่ได้ ลองบันทึกเป็น JPG หรือ PNG ก่อน'));
    im.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file, t]);

  // ขนาดพื้นที่แก้ไขตามความกว้างจอ
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width);
      setSize({ w, h: Math.round((w - PAD * 2) / ASPECT) + PAD * 2 });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const frame = { w: size.w - PAD * 2, h: size.h - PAD * 2 };

  /** สเกลพื้นฐาน = รูปเต็มกรอบพอดี (zoom 1) */
  const geom = useCallback((view: View, fw: number, fh: number) => {
    if (!img) return null;
    const turned = view.rot % 180 !== 0;
    const iw = turned ? img.naturalHeight : img.naturalWidth;
    const ih = turned ? img.naturalWidth : img.naturalHeight;
    const base = Math.max(fw / iw, fh / ih);
    const s = base * view.zoom;
    return { s, dispW: iw * s, dispH: ih * s };
  }, [img]);

  /** กันไม่ให้เลื่อนจนเห็นพื้นที่ว่างในกรอบ */
  const clamp = useCallback((view: View): View => {
    const g = geom(view, frame.w, frame.h);
    if (!g) return view;
    const mx = Math.max(0, (g.dispW - frame.w) / 2);
    const my = Math.max(0, (g.dispH - frame.h) / 2);
    return { ...view, zoom: Math.min(MAX_ZOOM, Math.max(1, view.zoom)), x: Math.min(mx, Math.max(-mx, view.x)), y: Math.min(my, Math.max(-my, view.y)) };
  }, [geom, frame.w, frame.h]);

  const update = useCallback((f: (x: View) => View) => setV((x) => clamp(f(x))), [clamp]);

  /** วาดรูปตามมุมมอง ลงกรอบขนาด fw×fh ที่จุดศูนย์กลาง (cx, cy) — ใช้ทั้งพรีวิวและตอนส่งออก */
  const paint = useCallback((ctx: CanvasRenderingContext2D, view: View, cxp: number, cyp: number, fw: number, fh: number, k: number) => {
    if (!img) return;
    const g = geom(view, fw / k, fh / k);
    if (!g) return;
    ctx.save();
    ctx.translate(cxp + view.x * k, cyp + view.y * k);
    ctx.rotate((view.rot * Math.PI) / 180);
    if (view.flip) ctx.scale(-1, 1);
    const s = g.s * k;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (-img.naturalWidth * s) / 2, (-img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
    ctx.restore();
  }, [img, geom]);

  // วาดพรีวิว: รูปทั้งหมด → ทับนอกกรอบด้วยสีเข้ม → เส้นกรอบ + มุม + เส้นแบ่ง 3 ส่วน
  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !img) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = size.w * dpr; c.height = size.h * dpr;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#17132b'; ctx.fillRect(0, 0, size.w, size.h);
    paint(ctx, v, size.w / 2, size.h / 2, frame.w, frame.h, 1);
    ctx.fillStyle = 'rgba(23,19,43,0.62)';
    ctx.beginPath(); ctx.rect(0, 0, size.w, size.h); ctx.rect(PAD, PAD, frame.w, frame.h); ctx.fill('evenodd');
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1;
    for (const i of [1, 2]) {
      ctx.beginPath(); ctx.moveTo(PAD + (frame.w * i) / 3, PAD); ctx.lineTo(PAD + (frame.w * i) / 3, PAD + frame.h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(PAD, PAD + (frame.h * i) / 3); ctx.lineTo(PAD + frame.w, PAD + (frame.h * i) / 3); ctx.stroke();
    }
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.strokeRect(PAD, PAD, frame.w, frame.h);
    ctx.lineWidth = 4; ctx.lineCap = 'round';
    const L = 18;
    for (const [x, y, dx, dy] of [[PAD, PAD, 1, 1], [PAD + frame.w, PAD, -1, 1], [PAD, PAD + frame.h, 1, -1], [PAD + frame.w, PAD + frame.h, -1, -1]]) {
      ctx.beginPath(); ctx.moveTo(x, y + dy * L); ctx.lineTo(x, y); ctx.lineTo(x + dx * L, y); ctx.stroke();
    }
  }, [img, v, size, frame.w, frame.h, paint]);

  // ปรับใหม่เมื่อขนาดจอเปลี่ยน
  useEffect(() => { setV((x) => clamp(x)); }, [clamp]);

  function onPointerDown(e: RPointerEvent) {
    (e.target as Element).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: v.zoom };
    }
  }
  function onPointerMove(e: RPointerEvent) {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const z = pinch.current.zoom * (d / pinch.current.dist);
      update((x) => ({ ...x, zoom: z }));
      return;
    }
    update((x) => ({ ...x, x: x.x + e.clientX - prev.x, y: x.y + e.clientY - prev.y }));
  }
  function onPointerUp(e: RPointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  }

  // ล้อเมาส์ = ซูม (ต้องผูกแบบ passive: false เพื่อไม่ให้หน้าเลื่อน)
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const h = (e: WheelEvent) => { e.preventDefault(); update((x) => ({ ...x, zoom: x.zoom * Math.exp(-e.deltaY * 0.0015) })); };
    c.addEventListener('wheel', h, { passive: false });
    return () => c.removeEventListener('wheel', h);
  }, [update]);

  function onKey(e: React.KeyboardEvent) {
    const step = e.shiftKey ? 20 : 6;
    const map: Record<string, (x: View) => View> = {
      ArrowLeft: (x) => ({ ...x, x: x.x - step }), ArrowRight: (x) => ({ ...x, x: x.x + step }),
      ArrowUp: (x) => ({ ...x, y: x.y - step }), ArrowDown: (x) => ({ ...x, y: x.y + step }),
      '+': (x) => ({ ...x, zoom: x.zoom * 1.1 }), '=': (x) => ({ ...x, zoom: x.zoom * 1.1 }), '-': (x) => ({ ...x, zoom: x.zoom / 1.1 }),
    };
    if (map[e.key]) { e.preventDefault(); update(map[e.key]); }
    if (e.key === 'Escape') onCancel();
  }

  const rotate = (d: number) => update((x) => ({ ...x, rot: (x.rot + d + 360) % 360, x: 0, y: 0 }));

  async function done() {
    if (!img) return;
    setBusy(true); setError('');
    try {
      const out = document.createElement('canvas');
      // รูปเล็กกว่ามาตรฐาน: ส่งออกตามความละเอียดจริง ไม่ขยายให้แตก
      const g = geom(v, frame.w, frame.h)!;
      // จำนวนพิกเซลจริงของรูปต้นฉบับที่อยู่ในกรอบ (แนวนอน)
      const scale = Math.min(1, frame.w / g.s / OUT_W);
      const W = Math.max(320, Math.round(OUT_W * scale));
      const H = Math.round(W / ASPECT);
      out.width = W; out.height = H;
      const ctx = out.getContext('2d')!;
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
      paint(ctx, v, W / 2, H / 2, W, H, W / frame.w);
      const blob = await toBlob(out);
      await onDone(blob);
    } catch (e) {
      setError((e as Error).message || t('Could not save the image', 'บันทึกรูปไม่สำเร็จ'));
    } finally { setBusy(false); }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-indigo/50 p-3 backdrop-blur-[2px] sm:p-6" onClick={busy ? undefined : onCancel}>
      <div role="dialog" aria-modal="true" aria-label={t('Edit cover image', 'ปรับรูปปก')} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl overflow-hidden rounded-3xl bg-card shadow-float">
        <div className="flex items-center justify-between px-5 pt-4 pb-3">
          <div>
            <h2 className="text-base font-extrabold">{t('Adjust your cover', 'ปรับรูปปก')}</h2>
            <p className="text-xs text-muted-foreground">{t('Drag to move · scroll or pinch to zoom · the frame shows what people will see', 'ลากเพื่อเลื่อน · เลื่อนล้อเมาส์หรือใช้สองนิ้วเพื่อซูม · ในกรอบคือส่วนที่คนอื่นจะเห็น')}</p>
          </div>
          <button type="button" onClick={onCancel} disabled={busy} aria-label={t('Close', 'ปิด')} className="rounded-full p-2 text-muted-foreground hover:bg-muted"><X className="size-5" /></button>
        </div>

        <div ref={stageRef} className="relative w-full bg-[#17132b]" style={{ height: size.h }}>
          {!img && !error && <p className="absolute inset-0 flex items-center justify-center text-sm text-white/70">{t('Loading image…', 'กำลังโหลดรูป…')}</p>}
          <canvas ref={canvasRef} tabIndex={0} onKeyDown={onKey}
            aria-label={t('Image editor. Use arrow keys to move and + or − to zoom.', 'พื้นที่ปรับรูป ใช้ลูกศรเพื่อเลื่อน และ + หรือ − เพื่อซูม')}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
            className={cx('block touch-none outline-none select-none focus-visible:ring-2 focus-visible:ring-primary', img ? 'cursor-grab active:cursor-grabbing' : 'invisible')}
            style={{ width: size.w, height: size.h }} />
        </div>

        <div className="space-y-3 px-5 py-4">
          <div className="flex items-center gap-3">
            <button type="button" aria-label={t('Zoom out', 'ซูมออก')} onClick={() => update((x) => ({ ...x, zoom: x.zoom / 1.15 }))} className="rounded-full p-1.5 text-indigo hover:bg-lavender-soft"><Minus className="size-4" /></button>
            <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={v.zoom} aria-label={t('Zoom', 'ซูม')}
              onChange={(e) => update((x) => ({ ...x, zoom: Number(e.target.value) }))} className="h-1.5 flex-1 accent-primary" />
            <button type="button" aria-label={t('Zoom in', 'ซูมเข้า')} onClick={() => update((x) => ({ ...x, zoom: x.zoom * 1.15 }))} className="rounded-full p-1.5 text-indigo hover:bg-lavender-soft"><Plus className="size-4" /></button>
            <span className="w-11 text-right text-xs font-bold text-muted-foreground tabular-nums">{Math.round(v.zoom * 100)}%</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Tool onClick={() => rotate(-90)} icon={<RotateCcw />} label={t('Rotate left', 'หมุนซ้าย')} />
            <Tool onClick={() => rotate(90)} icon={<RotateCw />} label={t('Rotate right', 'หมุนขวา')} />
            <Tool onClick={() => update((x) => ({ ...x, flip: !x.flip, x: -x.x }))} icon={<FlipHorizontal2 />} label={t('Flip', 'กลับด้าน')} active={v.flip} />
            <button type="button" onClick={() => setV(START)} className="text-xs font-bold text-primary hover:underline">{t('Reset', 'รีเซ็ต')}</button>
            <span className="ml-auto text-[11px] text-muted-foreground">{t(`Saved as ${OUT_W}×${OUT_H} (16:9)`, `บันทึกเป็น ${OUT_W}×${OUT_H} (16:9)`)}</span>
          </div>
          {error && <p role="alert" className="text-sm font-bold text-destructive">{error}</p>}
          <div className="flex gap-2 pt-1">
            <Button type="button" variant="outline" className="flex-1" onClick={onCancel} disabled={busy}>{t('Cancel', 'ยกเลิก')}</Button>
            <Button type="button" className="flex-1" onClick={done} disabled={busy || !img}>{busy ? t('Uploading…', 'กำลังอัปโหลด…') : t('Use this image', 'ใช้รูปนี้')}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Tool({ onClick, icon, label, active }: { onClick: () => void; icon: React.ReactNode; label: string; active?: boolean }) {
  return (
    <button type="button" onClick={onClick}
      className={cx('flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold [&_svg]:size-4', active ? 'bg-primary text-white' : 'bg-lavender-soft text-primary hover:bg-lavender')}>
      {icon}{label}
    </button>
  );
}

/** ส่งออก WebP ถ้าเบราว์เซอร์รองรับ ไม่งั้นใช้ JPEG (เซิร์ฟเวอร์แปลงเป็น WebP ให้อีกที) */
function toBlob(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    c.toBlob((b) => {
      if (b && b.type === 'image/webp') return resolve(b);
      c.toBlob((j) => (j ? resolve(j) : reject(new Error('export failed'))), 'image/jpeg', 0.92);
    }, 'image/webp', 0.92);
  });
}
