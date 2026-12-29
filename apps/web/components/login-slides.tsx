'use client';
import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import type { LoginSlide, LoginSlidesResponse } from '@tembo/shared';
import { api } from '@/lib/api';
import { cx } from '@/components/ui';
import { useT } from '@/lib/i18n';

/** โปสเตอร์ตั้งต้น — ใช้เมื่อแอดมินยังไม่ได้ตั้งสไลด์เอง */
export const DEFAULT_LOGIN_SLIDES: LoginSlide[] = [{
  id: 'default-1',
  imageUrl: '/login/poster-1.webp',
  alt: 'ทุกโอกาสของชาว มช. อยู่ในที่เดียว — ค้นพบแบบสอบถาม งานวิจัย กิจกรรม และโอกาสใหม่ ๆ ได้ง่าย ๆ ใน TEMBO · เหรียญใช้ภายในแพลตฟอร์มเท่านั้น และไม่สามารถแลกเป็นเงินจริงได้',
}];

/**
 * สไลด์โปสเตอร์ของหน้าเข้าสู่ระบบ: เปลี่ยนเองทุก N วินาที (แอดมินตั้งได้ ค่าเริ่ม 5)
 * หยุดเมื่อเอาเมาส์วาง/โฟกัส/สลับแท็บ หรือกดปุ่มหยุด
 * รูปเต็มพื้นที่โดยรักษาสัดส่วน (จอที่สัดส่วนใกล้โปสเตอร์ตัดขอบเล็กน้อย · จอที่ต่างมากแสดงทั้งรูป เติมขอบด้วยรูปเดียวกันแบบเบลอ เพื่อไม่ให้ข้อความในโปสเตอร์ถูกตัด)
 */
export function LoginSlides({ variant }: { variant: 'panel' | 'card' }) {
  const { t } = useT();
  const [slides, setSlides] = useState<LoginSlide[]>(DEFAULT_LOGIN_SLIDES);
  const [seconds, setSeconds] = useState(5);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const [hidden, setHidden] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api<LoginSlidesResponse>('/public/login-slides').then((r) => {
      if (r.slides.length) { setSlides(r.slides); setI(0); }
      setSeconds(r.seconds);
    }).catch(() => undefined);
    const vis = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', vis);
    return () => document.removeEventListener('visibilitychange', vis);
  }, []);

  const running = slides.length > 1 && !paused && !hover && !hidden;
  useEffect(() => {
    if (!running) return;
    const h = setTimeout(() => setI((x) => (x + 1) % slides.length), seconds * 1000);
    return () => clearTimeout(h);
  }, [running, i, seconds, slides.length]);

  const cur = slides[Math.min(i, slides.length - 1)];
  const many = slides.length > 1;

  return (
    <div ref={root} role="region" aria-roledescription={t('carousel', 'สไลด์')} aria-label={t('About TEMBO', 'เกี่ยวกับ TEMBO')}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      onFocus={() => setHover(true)} onBlur={(e) => { if (!root.current?.contains(e.relatedTarget as Node)) setHover(false); }}
      className={cx('relative isolate overflow-hidden bg-primary', variant === 'panel' ? 'h-full min-h-screen' : 'mx-auto aspect-[4/5] w-full max-w-sm rounded-3xl shadow-float')}>
      {/* พื้นหลังเบลอ: เติมขอบให้เต็มเมื่อสัดส่วนจอไม่ตรงกับโปสเตอร์ */}
      {variant === 'panel' && (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={`bg-${cur.id}`} src={cur.imageUrl} alt="" aria-hidden className="absolute inset-0 -z-10 size-full scale-110 object-cover opacity-70 blur-2xl" />
      )}
      {slides.map((s, k) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={s.id} src={s.imageUrl} alt={s.alt} aria-hidden={k !== i} fetchPriority={k === 0 ? 'high' : 'low'} loading={k === 0 ? 'eager' : 'lazy'}
          className={cx('absolute inset-0 size-full transition-opacity duration-700 motion-reduce:transition-none', variant === 'panel' ? 'object-contain [@media(min-aspect-ratio:3/2)_and_(max-aspect-ratio:5/3)]:object-cover' : 'object-cover', k === i ? 'opacity-100' : 'opacity-0')} />
      ))}
      <p className="sr-only" aria-live={running ? 'off' : 'polite'}>{many ? t(`Slide ${i + 1} of ${slides.length}`, `สไลด์ ${i + 1} จาก ${slides.length}`) : ''}</p>
      {many && (
        <div className={cx('absolute inset-x-0 flex items-center justify-center gap-2', variant === 'panel' ? 'bottom-6' : 'bottom-3')}>
          <span className="flex items-center gap-1.5 rounded-full bg-black/25 px-2.5 py-1.5 backdrop-blur-sm">
            {slides.map((s, k) => (
              <button key={s.id} type="button" onClick={() => setI(k)} aria-label={t(`Show slide ${k + 1}`, `ดูสไลด์ที่ ${k + 1}`)} aria-current={k === i}
                className={cx('h-2 rounded-full transition-all', k === i ? 'w-6 bg-white' : 'w-2 bg-white/55 hover:bg-white/80')} />
            ))}
          </span>
          <button type="button" onClick={() => setPaused((p) => !p)} aria-label={paused ? t('Play slides', 'เล่นสไลด์') : t('Pause slides', 'หยุดสไลด์')}
            className="flex size-8 items-center justify-center rounded-full bg-black/25 text-white backdrop-blur-sm hover:bg-black/40">
            {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
          </button>
        </div>
      )}
    </div>
  );
}
