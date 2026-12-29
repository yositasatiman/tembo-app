'use client';
import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, ShieldAlert, X } from 'lucide-react';
import { AppShell, useMe } from '@/components/shell';
import { cx } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { ADMIN_NAV, AdminCountsProvider, useAdminCounts, type AdminNavItem } from './ui';

/**
 * เลย์เอาต์หน้าแอดมิน: แถบหัวเว็บเดิม + เมนูซ้าย + พื้นที่เนื้อหาสีม่วงอ่อน
 * จอใหญ่ = เมนูเต็ม · แท็บเล็ต = เมนูไอคอน · มือถือ = ปุ่มเปิดเมนู (ลิ้นชัก)
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AppShell bare><AdminCountsProvider><Frame>{children}</Frame></AdminCountsProvider></AppShell>;
}

function Frame({ children }: { children: ReactNode }) {
  const { me } = useMe();
  const { t } = useT();
  const path = usePathname();
  const [drawer, setDrawer] = useState(false);
  useEffect(() => setDrawer(false), [path]);
  if (me.role !== 'ADMIN') {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-2 px-5 py-20 text-center">
        <ShieldAlert className="size-10 text-muted-foreground" />
        <p className="font-extrabold">{t('This page is for admins only', 'หน้านี้สำหรับแอดมินเท่านั้น')}</p>
        <Link href="/explore" className="text-sm font-bold text-primary underline">{t('Back to the feed', 'กลับไปหน้าฟีด')}</Link>
      </div>
    );
  }
  return (
    <div className="flex min-h-[calc(100dvh-60px)] bg-[#F4F1FD] md:min-h-[calc(100dvh-68px)] xl:min-h-[calc(100dvh-72px)]">
      {/* แท็บเล็ต: ไอคอน · จอใหญ่: เมนูเต็ม */}
      <aside className="sticky top-[68px] hidden h-[calc(100dvh-68px)] w-[68px] shrink-0 overflow-y-auto border-r border-[#EEE9FB] bg-card py-4 md:block lg:w-60 lg:px-3 xl:top-[72px] xl:h-[calc(100dvh-72px)]">
        <AdminMenu path={path} compactUntilLg />
      </aside>
      {/* มือถือ: ลิ้นชัก */}
      {drawer && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label={t('Admin menu', 'เมนูแอดมิน')}>
          <button type="button" aria-label={t('Close menu', 'ปิดเมนู')} className="absolute inset-0 bg-indigo/30" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 w-[280px] overflow-y-auto bg-card px-3 py-4 shadow-xl">
            <div className="mb-2 flex items-center justify-between px-2">
              <b className="text-sm font-extrabold">{t('Admin menu', 'เมนูแอดมิน')}</b>
              <button type="button" onClick={() => setDrawer(false)} aria-label={t('Close menu', 'ปิดเมนู')} className="rounded-full p-1.5 hover:bg-lavender-soft"><X className="size-5" /></button>
            </div>
            <AdminMenu path={path} />
          </div>
        </div>
      )}
      <div className="min-w-0 flex-1 px-4 pt-4 pb-20 md:px-6 md:pt-7 lg:px-8">
        <button type="button" onClick={() => setDrawer(true)} className="mb-4 flex items-center gap-2 rounded-full bg-card px-4 py-2 text-xs font-bold text-primary shadow-sm md:hidden">
          <Menu className="size-4" />{t('Admin menu', 'เมนูแอดมิน')}<MenuTotal />
        </button>
        <div className="mx-auto max-w-[1120px] space-y-5">{children}</div>
      </div>
    </div>
  );
}

function MenuTotal() {
  const { summary } = useAdminCounts();
  const n = summary ? Object.values(summary).reduce((a, b) => a + b, 0) : 0;
  return n ? <span className="rounded-full bg-destructive px-1.5 text-[10px] leading-[18px] text-white">{n > 99 ? '99+' : n}</span> : null;
}

function AdminMenu({ path, compactUntilLg = false }: { path: string; compactUntilLg?: boolean }) {
  const { t } = useT();
  const { summary } = useAdminCounts();
  const isActive = (i: AdminNavItem) => (i.href === '/admin' ? path === '/admin' : path.startsWith(i.href));
  return (
    <nav aria-label={t('Admin sections', 'เมนูหน้าแอดมิน')} className="space-y-4">
      {ADMIN_NAV.map((g) => (
        <div key={g.en} className="space-y-1">
          <p className={cx('px-3 text-[11px] font-bold text-muted-foreground', compactUntilLg && 'hidden lg:block')}>{t(g.en, g.th)}</p>
          {g.items.map((i) => {
            const n = i.count && summary ? summary[i.count] : 0;
            const active = isActive(i);
            return (
              <Link key={i.href} href={i.href} aria-current={active ? 'page' : undefined} title={t(i.en, i.th)}
                className={cx('relative flex items-center gap-3 rounded-xl text-[13px] font-bold transition-colors',
                  compactUntilLg ? 'mx-auto size-11 justify-center lg:size-auto lg:justify-start lg:px-3 lg:py-2.5' : 'px-3 py-2.5',
                  active ? 'bg-primary text-white shadow-[0_6px_16px_rgba(108,62,224,0.3)]' : 'text-indigo hover:bg-lavender-soft')}>
                <i.icon className="size-[18px] shrink-0" />
                <span className={cx('truncate', compactUntilLg && 'hidden lg:inline')}>{t(i.en, i.th)}</span>
                {n > 0 && (
                  <span className={cx('rounded-full bg-destructive px-1.5 text-center text-[10px] leading-[18px] font-extrabold text-white tabular-nums',
                    compactUntilLg ? 'absolute -top-0.5 -right-0.5 min-w-[18px] lg:static lg:ml-auto' : 'ml-auto min-w-[18px]')}>{n > 99 ? '99+' : n}</span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
