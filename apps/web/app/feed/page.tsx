'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Building2, GraduationCap, Sparkles } from 'lucide-react';
import { facultyLabel, FEED_TABS, interestLabel, topicLabel, type FeedItem, type FeedTab } from '@tembo/shared';
import { useT } from '@/lib/i18n';
import { api } from '@/lib/api';
import { AppShell, FeedTabs, PageHeading, SubTabs, useMe } from '@/components/shell';
import { useAds, withFeatured } from '@/components/ads';
import { HomeLayout, InFeedAd, VerifyNotice } from '@/components/home-layout';
import { FeedList } from '@/components/feed-list';
import { EmptyState, Spinner, Toast } from '@/components/ui';

const SUBMENU: { key: FeedTab; en: string; th: string }[] = [
  { key: 'foryou', en: 'For You', th: 'สำหรับคุณ' },
  { key: 'faculty', en: 'Faculty', th: 'คณะของฉัน' },
  { key: 'university', en: 'University', th: 'มหาวิทยาลัย' },
];

export default function FeedPage() {
  return <AppShell wide><Suspense fallback={<Spinner />}><Feed /></Suspense></AppShell>;
}

/** เมนู Feed — Discover Relevant Content */
function Feed() {
  const { me } = useMe();
  const { t, p } = useT();
  const router = useRouter();
  const params = useSearchParams();
  const tab: FeedTab = (FEED_TABS as readonly string[]).includes(params.get('tab') ?? '') ? (params.get('tab') as FeedTab) : 'foryou';
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [toast, setToast] = useState('');
  useEffect(() => { setItems(null); api<FeedItem[]>(`/feed?tab=${tab}`).then(setItems).catch(() => setItems([])); }, [tab]);
  const ads = useAds();
  const shown = tab === 'foryou' ? withFeatured(items, ads) : items;

  const subtitle = tab === 'foryou'
    ? `${t('Picked from your interests', 'เลือกจากความสนใจของคุณ')}: ${(me.interestTopics.length ? me.interestTopics.slice(0, 5).map((i) => p(topicLabel(i))) : me.interests.map((i) => p(interestLabel(i)))).join(', ')}${me.interestTopics.length > 5 ? ` +${me.interestTopics.length - 5}` : ''}`
    : tab === 'faculty'
      ? (me.faculty ? t(`News and activities from ${p(facultyLabel(me.faculty))}`, `ข่าวสารและกิจกรรมของ${p(facultyLabel(me.faculty))}`) : t('Set your faculty to see this', 'ตั้งค่าคณะก่อนจึงจะเห็นส่วนนี้'))
      : t('Official announcements and activities from the university', 'ประกาศและกิจกรรมทางการจากมหาวิทยาลัย');

  return (
    <HomeLayout ads={ads}>
      <VerifyNotice />
      <PageHeading title={t('Feed', 'ฟีด')} subtitle={subtitle} create={{ label: t('Post', 'โพสต์') }} />
      <FeedTabs active="feed" />
      <SubTabs label={t('Feed', 'ฟีด')} items={SUBMENU} active={tab} onSelect={(k) => router.replace(k === 'foryou' ? '/feed' : `/feed?tab=${k}`, { scroll: false })} />
      {tab === 'foryou' && (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground"><Sparkles className="size-4 shrink-0 text-primary" />
          <span>{t('Sorted by how well posts match your interests. Higher rewards help a little.', 'เรียงจากความตรงกับความสนใจก่อน รางวัลสูงช่วยดันได้บ้าง')} <Link href="/preferences" className="font-bold whitespace-nowrap text-primary">{t('Edit interests', 'ปรับความสนใจ')}</Link></span>
        </p>
      )}
      {tab !== 'foryou' && (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground"><Building2 className="size-4 shrink-0 text-primary" />
          {t('Only approved organizers can post here.', 'โพสต์ในหมวดนี้มาจากผู้จัดที่ได้รับอนุญาตเท่านั้น')}</p>
      )}
      {shown === null ? <Spinner /> : !shown.length ? (
        tab === 'foryou'
          ? <EmptyState icon={<Sparkles />} title={t('Nothing new yet', 'ยังไม่มีโพสต์ใหม่')} text={t('You are all caught up. Explore everything or pick more interests.', 'ดูครบแล้ว ลองไปที่หน้าทั้งหมด หรือเลือกความสนใจเพิ่ม')} action={<Link href="/explore" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Explore everything', 'ดูทั้งหมด')}</Link>} />
          : <EmptyState icon={tab === 'faculty' ? <GraduationCap /> : <Building2 />} title={tab === 'faculty' ? t('No faculty posts yet', 'ยังไม่มีโพสต์ของคณะ') : t('No university posts yet', 'ยังไม่มีโพสต์จากมหาวิทยาลัย')} text={t('Check back soon.', 'แวะมาดูใหม่เร็ว ๆ นี้')} />
      ) : <FeedList items={shown} showReason={tab === 'foryou'} onToast={setToast} insert={{ after: 1, node: <InFeedAd /> }} />}
      {toast && <Toast onClose={() => setToast('')}>{toast}</Toast>}
    </HomeLayout>
  );
}
