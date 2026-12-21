'use client';
import Link from 'next/link';
import { Coins } from 'lucide-react';
import { useMe } from '@/components/shell';
import { useT } from '@/lib/i18n';

/** ยอดเหรียญคงเหลือ (กดไปหน้าเหรียญ/เติมเหรียญ) — ใช้ข้างปุ่มบันทึกร่างในหน้าสร้างโพสต์ */
export function CoinBalance() {
  const { me } = useMe();
  const { t } = useT();
  return (
    <Link href="/coin" title={t('Your Coin · tap to top up', 'เหรียญของคุณ · กดเพื่อเติมเหรียญ')}
      aria-label={t(`You have ${me.balance.toLocaleString()} Coin`, `คุณมี ${me.balance.toLocaleString()} เหรียญ`)}
      className="flex shrink-0 items-center gap-1.5 rounded-full bg-coin-soft px-3 py-2 text-[13px] font-extrabold text-indigo hover:bg-coin/40">
      <Coins className="size-4 text-warning" />{me.balance.toLocaleString()}
    </Link>
  );
}
