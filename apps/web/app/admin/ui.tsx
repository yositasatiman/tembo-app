'use client';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  CalendarCheck, CirclePlus, GraduationCap, CircleDollarSign, Flag, Gift, LayoutGrid, Megaphone, MessageSquareText, Scale, ShieldCheck, SlidersHorizontal,
} from 'lucide-react';
import type { AdminStats, AdminSummary } from '@tembo/shared';
import { api } from '@/lib/api';
import { cx } from '@/components/ui';

/**
 * ชิ้นส่วนร่วมของหน้าแอดมิน (Figma: TEMBO – Admin Dashboard Redesign)
 * เมนูซ้าย 3 กลุ่ม · พื้นหลังม่วงอ่อน · การ์ดขาวมุมโค้ง · แท็บแบบเม็ดยา · ตาราง
 */

export type AdminKey = keyof AdminSummary;
export interface AdminNavItem { href: string; en: string; th: string; icon: typeof LayoutGrid; count?: AdminKey }
export const ADMIN_NAV: { en: string; th: string; items: AdminNavItem[] }[] = [
  { en: 'Overview', th: 'ภาพรวม', items: [{ href: '/admin', en: 'Overview', th: 'ภาพรวม', icon: LayoutGrid }] },
  {
    en: 'To review', th: 'งานรอตรวจ', items: [
      { href: '/admin/topups', en: 'Coin top-ups', th: 'คำขอเติมเหรียญ', icon: CircleDollarSign, count: 'topups' },
      { href: '/admin/events', en: 'Events to review', th: 'กิจกรรมรอตรวจ', icon: CalendarCheck, count: 'events' },
      { href: '/admin/tutor-posts', en: 'Tutor posts to review', th: 'โพสต์ติวเตอร์รอตรวจ', icon: GraduationCap, count: 'tutorPosts' },
      { href: '/admin/support', en: 'Support requests', th: 'คำขอสนับสนุน', icon: MessageSquareText, count: 'support' },
      { href: '/admin/rewards', en: 'Reward shop', th: 'ร้านรางวัล', icon: Gift, count: 'redemptions' },
      { href: '/admin/disputes', en: 'Tutor disputes', th: 'ข้อพิพาทติวเตอร์', icon: Scale, count: 'disputes' },
      { href: '/admin/reports', en: 'User reports', th: 'รายงานผู้ใช้', icon: Flag, count: 'reports' },
    ],
  },
  {
    en: 'Settings', th: 'ตั้งค่า', items: [
      { href: '/admin/settings', en: 'Platform settings', th: 'ตั้งค่าแพลตฟอร์ม', icon: SlidersHorizontal },
      { href: '/admin/ads', en: 'Ads', th: 'โฆษณา', icon: Megaphone },
      { href: '/admin/official', en: 'Official posting', th: 'สิทธิ์โพสต์ทางการ', icon: ShieldCheck },
      { href: '/admin/grant', en: 'Add test Coin', th: 'เพิ่มเหรียญทดสอบ', icon: CirclePlus },
    ],
  },
];

// ───────── ตัวเลขงานค้าง (ใช้ร่วมกันทั้งเมนูและหน้า) ─────────

interface Counts { summary: AdminSummary | null; stats: AdminStats | null; refresh: () => void }
const CountsCtx = createContext<Counts>({ summary: null, stats: null, refresh: () => undefined });
export const useAdminCounts = () => useContext(CountsCtx);

export function AdminCountsProvider({ children }: { children: ReactNode }) {
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const refresh = useCallback(() => {
    api<AdminSummary>('/admin/summary').then(setSummary).catch(() => undefined);
    api<AdminStats>('/admin/summary/stats').then(setStats).catch(() => undefined);
  }, []);
  // โหลดตอนเปิด ทุก 30 วินาที และเมื่อกลับมาที่แท็บนี้
  useEffect(() => {
    refresh();
    const h = setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(h); window.removeEventListener('focus', refresh); };
  }, [refresh]);
  return <CountsCtx.Provider value={{ summary, stats, refresh }}>{children}</CountsCtx.Provider>;
}

// ───────── ส่วนประกอบหน้า ─────────

export function PageHead({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-extrabold tracking-tight text-indigo md:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 text-xs text-muted-foreground md:text-[13px]">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/** การ์ดขาว */
export function Panel({ title, action, className, children }: { title?: ReactNode; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={cx('rounded-2xl bg-card p-5 shadow-[0_2px_10px_rgba(60,40,140,0.05)]', className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="text-base font-extrabold text-indigo">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** การ์ดตัวเลขสรุป */
export function Stat({ label, value, hint, href }: { label: string; value: number | string | null | undefined; hint?: string; href?: string }) {
  const body = (
    <>
      <p className="text-[13px] font-bold text-indigo">{label}</p>
      <p className="mt-1 text-[28px] leading-none font-extrabold text-primary tabular-nums">{value === null || value === undefined ? '—' : typeof value === 'number' ? value.toLocaleString() : value}</p>
      {hint && <p className="mt-2 text-[11px] text-muted-foreground">{hint}{href && ' →'}</p>}
    </>
  );
  const cls = 'block rounded-2xl bg-card p-5 shadow-[0_2px_10px_rgba(60,40,140,0.05)]';
  return href ? <Link href={href} className={cx(cls, 'transition hover:ring-2 hover:ring-primary/20')}>{body}</Link> : <div className={cls}>{body}</div>;
}

export function StatGrid({ children, cols = 3 }: { children: ReactNode; cols?: 3 | 4 }) {
  return <div className={cx('grid grid-cols-2 gap-3 md:gap-4', cols === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>{children}</div>;
}

/** แท็บแบบเม็ดยา */
export function Pills<K extends string>({ value, onChange, items, label }: { value: K; onChange: (k: K) => void; items: [K, string, number?][]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5">
      {items.map(([k, l, n]) => (
        <button key={k} type="button" role="tab" aria-selected={value === k} onClick={() => onChange(k)}
          className={cx('shrink-0 rounded-full px-4 py-2 text-xs font-bold whitespace-nowrap transition', value === k ? 'bg-primary text-white shadow-[0_4px_12px_rgba(108,62,224,0.3)]' : 'bg-card text-primary hover:bg-lavender-soft')}>
          {l}{n ? <span className="ml-1.5 opacity-80">{n}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** ตาราง: หัวสีเทา เส้นคั่นบาง · จอเล็กเลื่อนแนวนอนได้ */
export function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty?: string | false | null }) {
  return (
    <div className="-mx-5 overflow-x-auto px-5">
      <table className="w-full min-w-[560px] text-left text-[13px]">
        <thead><tr className="border-b border-border text-xs text-muted-foreground">{head.map((h, i) => <th key={i} className="py-2.5 pr-3 font-medium">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-border/70">{children}</tbody>
      </table>
      {empty && <p className="py-10 text-center text-sm text-muted-foreground">{empty}</p>}
    </div>
  );
}
export const td = 'py-3 pr-3 align-middle';

/** ป้ายสถานะ */
export function StatusPill({ tone, children }: { tone: 'warning' | 'success' | 'muted' | 'danger' | 'info'; children: ReactNode }) {
  const c = { warning: 'bg-[#FFF1D6] text-[#B7791F]', success: 'bg-success-soft text-success', muted: 'bg-muted text-muted-foreground', danger: 'bg-[#FDE3E3] text-destructive', info: 'bg-lavender text-primary' }[tone];
  return <span className={cx('inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold whitespace-nowrap', c)}>{children}</span>;
}

/** ปุ่มข้อความสีม่วง (ในตาราง) */
export function LinkBtn({ onClick, children, danger, disabled }: { onClick: () => void; children: ReactNode; danger?: boolean; disabled?: boolean }) {
  return <button type="button" disabled={disabled} onClick={onClick} className={cx('text-[13px] font-bold hover:underline disabled:opacity-50', danger ? 'text-destructive' : 'text-primary')}>{children}</button>;
}

/** ช่องกรอกแบบในดีไซน์ */
export const field = 'h-10 w-full rounded-xl border border-[#E4DEF7] bg-card px-3 text-sm outline-none placeholder:text-muted-foreground/70 focus:border-primary';
export function FieldLabel({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <label className={cx('block space-y-1.5', className)}><span className="block text-xs font-bold text-indigo">{label}</span>{children}</label>;
}
