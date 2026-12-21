'use client';
import { useEffect, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { BadgeCheck, X } from 'lucide-react';
import { fmtDMY, fmtDMYTime, type Lang } from '@tembo/shared';
import { useT } from '@/lib/i18n';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export function Card({ children, className = '', id }: { children: ReactNode; className?: string; id?: string }) {
  return <div id={id} className={cx('tembo-card p-5', className)}>{children}</div>;
}

type Variant = 'primary' | 'outline' | 'ghost' | 'danger';
const variants: Record<Variant, string> = {
  primary: 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90',
  outline: 'border border-input bg-card shadow-sm hover:bg-accent hover:text-accent-foreground',
  ghost: 'hover:bg-accent hover:text-accent-foreground',
  danger: 'border border-destructive/30 text-destructive hover:bg-destructive/5',
};
export const buttonCls = (variant: Variant = 'primary', size: 'md' | 'sm' = 'md') => cx(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  size === 'md' ? 'h-11 px-5 text-sm' : 'h-9 px-4 text-sm',
  variants[variant],
);

export function Button({ className = '', variant = 'primary', size = 'md', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'md' | 'sm' }) {
  return <button {...p} className={cx(buttonCls(variant, size), className)} />;
}

export const inputCls = 'w-full min-w-0 rounded-xl border border-input bg-card px-4 py-2.5 text-sm outline-none transition placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/15';

export function Input({ label, hint, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode }) {
  return <Field label={label} hint={hint}><input {...p} className={inputCls} /></Field>;
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

export function ErrorText({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return <p role="alert" className="rounded-xl bg-destructive/8 px-3 py-2 text-sm text-destructive">{children}</p>;
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'success' | 'warning'; children: ReactNode }) {
  const cls = { info: 'bg-primary-soft text-primary-deep', success: 'bg-success-soft text-success', warning: 'bg-warning-soft text-warning-foreground' }[tone];
  return <p className={cx('rounded-xl px-3 py-2 text-sm', cls)}>{children}</p>;
}

/** โลโก้ TEMBO (ตัว E สามแถบ + O เป้าธนู) — ไฟล์ public/tembo-logo.png */
export function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const h = { sm: 'h-6', md: 'h-8', lg: 'h-11' }[size];
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/tembo-logo.png" alt="TEMBO" width={728} height={178} className={cx(h, 'w-auto select-none')} draggable={false} />;
}

export function Badge({ children, tone = 'soft', className = '' }: { children: ReactNode; tone?: 'soft' | 'solid' | 'success' | 'warning' | 'muted' | 'outline'; className?: string }) {
  const cls = {
    soft: 'bg-primary-soft text-primary-deep',
    solid: 'bg-primary text-primary-foreground',
    success: 'bg-success-soft text-success',
    warning: 'bg-warning-soft text-warning-foreground',
    muted: 'bg-muted text-muted-foreground',
    outline: 'border border-border text-muted-foreground',
  }[tone];
  return <span className={cx('inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold [&_svg]:size-3.5', cls, className)}>{children}</span>;
}

const STATUS: Record<string, [string, string, 'success' | 'warning' | 'muted']> = {
  OPEN: ['Open', 'เปิดรับ', 'success'],
  PENDING_REVIEW: ['Awaiting review', 'รอแอดมินตรวจ', 'warning'],
  CLOSED: ['Closed', 'ปิดแล้ว', 'muted'],
};
export function StatusBadge({ status }: { status: string }) {
  const { t } = useT();
  const [en, th, tone] = STATUS[status] ?? [status, status, 'muted'];
  return <Badge tone={tone}>{t(en, th)}</Badge>;
}

export function Progress({ value, className = '' }: { value: number; className?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} className={cx('h-2 w-full overflow-hidden rounded-full bg-primary/20', className)}>
      <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${v}%` }} />
    </div>
  );
}

export function Avatar({ name, size = 'md' }: { name?: string | null; size?: 'sm' | 'md' }) {
  const initials = (name ?? '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <span className={cx('flex shrink-0 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground', size === 'sm' ? 'size-9 text-sm' : 'size-12')}>
      {initials || '?'}
    </span>
  );
}

export function SectionHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-lg font-extrabold tracking-tight">{title}</h2>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  const { t } = useT();
  return <p className="py-16 text-center text-sm text-muted-foreground">{label ?? t('Loading…', 'กำลังโหลด…')}</p>;
}

/** วันที่ทั้งแอปแสดงแบบ dd/mm/yyyy (เวลาไทย) */
export const fmtDate = (iso: string) => fmtDMYTime(iso);
export const fmtDay = (iso: string) => fmtDMY(iso);
export const yearLabel = (y: number | null, lang: Lang) => (y === 7 ? (lang === 'th' ? 'บัณฑิตศึกษา' : 'Graduate') : y ? (lang === 'th' ? `ปี ${y}` : `Year ${y}`) : '');

/** ชิปตัวกรองแบบเม็ดยา (Figma: Filter chip) */
export function Chip({ active, children, onClick, onCard }: { active?: boolean; children: ReactNode; onClick?: () => void; /** วางบนพื้นขาว → ใช้พื้นม่วงอ่อน */ onCard?: boolean }) {
  return (
    <button type="button" role="tab" aria-selected={!!active} onClick={onClick}
      className={cx('shrink-0 rounded-full px-3 py-2 text-xs font-bold whitespace-nowrap transition-colors',
        active ? 'bg-primary text-white' : onCard ? 'bg-lavender-soft text-muted-foreground hover:text-foreground' : 'bg-card text-muted-foreground hover:text-foreground')}>
      {children}
    </button>
  );
}

/** หน้าว่าง (Figma: STATES / Empty) */
export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl bg-card px-6 py-10 text-center shadow-card">
      <span className="mb-1 flex size-14 items-center justify-center rounded-2xl bg-lavender text-primary [&_svg]:size-7">{icon}</span>
      <p className="font-extrabold">{title}</p>
      {text && <p className="max-w-xs text-sm text-muted-foreground">{text}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** แถบแจ้งเตือนสั้น ๆ ด้านล่าง หายเองใน 5 วินาที */
export function Toast({ children, onClose, action }: { children: ReactNode; onClose: () => void; action?: { label: string; onClick: () => void } }) {
  const { t } = useT();
  useEffect(() => { const t = setTimeout(onClose, 5000); return () => clearTimeout(t); }, [onClose, children]);
  return (
    <div role="status" className="fixed inset-x-4 bottom-6 z-50 mx-auto flex max-w-sm items-center gap-3 rounded-2xl bg-indigo px-4 py-3 text-sm text-white shadow-float">
      <span className="flex-1">{children}</span>
      {action && <button type="button" onClick={action.onClick} className="font-bold text-coin">{action.label}</button>}
      <button type="button" aria-label={t('Close', 'ปิด')} onClick={onClose} className="opacity-70 hover:opacity-100"><X className="size-4" /></button>
    </div>
  );
}

/** แถบสถานะด้านบน (Figma: "You're registered" / "Registration Full") */
export function Banner({ tone, icon, title, children }: { tone: 'success' | 'danger' | 'warning' | 'info'; icon: ReactNode; title: string; children?: ReactNode }) {
  const cls = {
    success: ['bg-success-soft', 'text-success', 'border-success/30'],
    danger: ['bg-destructive-soft', 'text-destructive', 'border-destructive/30'],
    warning: ['bg-coin-soft', 'text-warning-foreground', 'border-warning/30'],
    info: ['bg-lavender-soft', 'text-primary', 'border-primary/20'],
  }[tone];
  return (
    <div role="status" className={cx('flex items-start gap-3 rounded-2xl p-3', cls[0])}>
      <span className={cx('flex size-9 shrink-0 items-center justify-center rounded-xl border bg-card [&_svg]:size-[18px]', cls[1], cls[2])}>{icon}</span>
      <div className="min-w-0 text-xs leading-relaxed text-indigo">
        <p className={cx('text-sm font-extrabold', cls[1])}>{title}</p>
        {children}
      </div>
    </div>
  );
}

/** หน้าต่างกลางจอ (Figma: Checking / Unable to Verify / Reward received) */
export function Modal({ children, onClose, label }: { children: ReactNode; onClose?: () => void; label: string }) {
  useEffect(() => {
    if (!onClose) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-indigo/30 p-5 backdrop-blur-[2px]" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-sm rounded-3xl bg-card p-6 text-center shadow-float">{children}</div>
    </div>
  );
}

/** ป้ายติ๊กฟ้าแบบ IG/X — แสดงเฉพาะผู้ที่ยืนยันอีเมล @cmu.ac.th แล้ว (คนที่ยังไม่ยืนยันแค่ไม่มีป้าย แต่ใช้งานได้ปกติ) */
export function VerifiedBadge({ size = 16, className = '' }: { size?: number; className?: string }) {
  const { t } = useT();
  const label = t('Verified CMU student', 'ยืนยันตัวตน มช. แล้ว');
  return (
    <span title={label} className={`inline-flex shrink-0 ${className}`}>
      <BadgeCheck aria-label={label} role="img" width={size} height={size} className="fill-[#1d9bf0] text-white" strokeWidth={2.4} />
    </span>
  );
}
