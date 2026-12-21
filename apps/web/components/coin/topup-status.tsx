'use client';
import { CheckCircle2, Clock3, XCircle } from 'lucide-react';
import type { TopupItem } from '@tembo/shared';
import { useT } from '@/lib/i18n';
import { cx } from '../ui';

export function TopupStatusBadge({ s }: { s: TopupItem['status'] }) {
  const { t } = useT();
  const [label, cls, icon] = s === 'PENDING' ? [t('Waiting for review', 'รอตรวจ'), 'bg-coin-soft text-warning-foreground', <Clock3 key="i" />]
    : s === 'APPROVED' ? [t('Added', 'เติมแล้ว'), 'bg-success-soft text-success', <CheckCircle2 key="i" />]
      : [t('Not approved', 'ไม่ผ่าน'), 'bg-destructive-soft text-destructive', <XCircle key="i" />];
  return <span className={cx('inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold [&_svg]:size-3.5', cls)}>{icon}{label}</span>;
}

