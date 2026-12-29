'use client';
/* eslint-disable @next/next/no-img-element */
import { CalendarDays } from 'lucide-react';
import { eventCategoryLabel, type EventSummary } from '@tembo/shared';
import { useT } from '@/lib/i18n';
import { cx } from '../ui';
import { CATEGORY_GRADIENT } from './util';

/** รูปปกของ Event (ลิงก์รูปจากผู้จัด) — ถ้าไม่มีใช้พื้นไล่สีตามประเภท */
export function EventCover({ e, className = '', children }: { e: Pick<EventSummary, 'coverUrl' | 'category' | 'title'> & { categoryOther?: string | null }; className?: string; children?: React.ReactNode }) {
  const { p } = useT();
  return (
    <div className={cx('relative w-full overflow-hidden bg-gradient-to-br', CATEGORY_GRADIENT[e.category], className)}>
      {e.coverUrl
        ? <img src={e.coverUrl} alt="" className="absolute inset-0 size-full object-cover" referrerPolicy="no-referrer" />
        : (
          <div aria-hidden className="absolute inset-0 flex items-center justify-end gap-2 pr-4 text-white/25">
            <span className="text-xs font-extrabold tracking-widest uppercase">{p(eventCategoryLabel(e.category, e.categoryOther))}</span>
            <CalendarDays className="size-10" />
          </div>
        )}
      {children && <div className="relative flex h-full flex-col justify-between p-3">{children}</div>}
    </div>
  );
}
