'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Bookmark, Compass, Search } from 'lucide-react';
import { EXPLORE_SORTS, type ExploreSort, type FeedItem } from '@tembo/shared';
import { api } from '@/lib/api';
import { AppShell, FeedTabs, PageHeading, SubTabs } from '@/components/shell';
import { useAds, withFeatured } from '@/components/ads';
import { HomeLayout, InFeedAd, VerifyNotice } from '@/components/home-layout';
import { FeedList, itemText } from '@/components/feed-list';
import { EmptyState, Spinner, Toast } from '@/components/ui';
import { useT } from '@/lib/i18n';

const SUBMENU: { key: ExploreSort; en: string; th: string }[] = [
  { key: 'newest', en: 'Newest', th: 'ล่าสุด' },
  { key: 'closing', en: 'Closing Soon', th: 'ใกล้หมดเขต' },
  { key: 'rewards', en: 'Top Rewards', th: 'รางวัลสูงสุด' },
  { key: 'saved', en: 'Saved', th: 'บันทึกไว้' },
];
const SUBTITLE: Record<ExploreSort, [string, string]> = {
  newest: ['What’s happening on campus', 'มีอะไรเกิดขึ้นในมหาวิทยาลัยบ้าง'],
  closing: ['Surveys and events closing soon, so you don’t miss out', 'แบบสอบถามและกิจกรรมที่ใกล้ปิดรับ จะได้ไม่พลาด'],
  rewards: ['Highest Coin rewards first', 'เรียงจากเหรียญรางวัลสูงสุด'],
  saved: ['Everything you saved: surveys, events and tutors', 'ทุกอย่างที่คุณบันทึกไว้ ทั้งแบบสอบถาม กิจกรรม และติวเตอร์'],
};

export default function ExplorePage() {
  return <AppShell wide><Suspense fallback={<Spinner />}><Explore /></Suspense></AppShell>;
}

/** เมนู All — Explore Everything */
function Explore() {
  const { t } = useT();
  const router = useRouter();
  const params = useSearchParams();
  const sort: ExploreSort = (EXPLORE_SORTS as readonly string[]).includes(params.get('sort') ?? '') ? (params.get('sort') as ExploreSort) : 'newest';
  const q = (params.get('q') ?? '').trim();
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [toast, setToast] = useState('');
  useEffect(() => {
    setItems(null);
    api<FeedItem[]>(`/explore?sort=${q ? 'newest' : sort}`).then(setItems).catch(() => setItems([]));
  }, [sort, q]);
  const ads = useAds();
  const list = useMemo(() => (items && q ? items.filter((i) => itemText(i).toLowerCase().includes(q.toLowerCase())) : sort === 'newest' ? withFeatured(items, ads) : items), [items, q, sort, ads]);

  return (
    <HomeLayout ads={ads}>
      <VerifyNotice />
      <PageHeading title={q ? t(`Search “${q}”`, `ค้นหา “${q}”`) : t('All', 'ทั้งหมด')} subtitle={q ? undefined : t(...SUBTITLE[sort])} create={{ label: t('Post', 'โพสต์') }} />
      <FeedTabs active="all" />
      {!q && <SubTabs label={t('Sort', 'เรียง')} items={SUBMENU} active={sort} onSelect={(k) => router.replace(k === 'newest' ? '/explore' : `/explore?sort=${k}`, { scroll: false })} />}
      {list === null ? <Spinner /> : !list.length ? (
        q ? <EmptyState icon={<Search />} title={t('No results', 'ไม่พบผลลัพธ์')} text={t('Try another keyword', 'ลองค้นด้วยคำอื่น')} />
          : sort === 'saved' ? <EmptyState icon={<Bookmark />} title={t('Nothing saved yet', 'ยังไม่มีรายการที่บันทึก')} text={t('Tap the bookmark on a survey, event or tutor to keep it here.', 'กดรูปบุ๊กมาร์กบนแบบสอบถาม กิจกรรม หรือติวเตอร์ เพื่อเก็บไว้ที่นี่')} />
            : <EmptyState icon={<Compass />} title={t('Nothing here yet', 'ยังไม่มีรายการ')} text={t('Be the first to post something!', 'ลองเป็นคนแรกที่โพสต์')} action={<Link href="/create" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Create', 'สร้าง')}</Link>} />
      ) : <FeedList items={list} showReason={sort === 'closing'} onToast={setToast} insert={{ after: 1, node: <InFeedAd /> }} />}
      {toast && <Toast onClose={() => setToast('')}>{toast}</Toast>}
    </HomeLayout>
  );
}
