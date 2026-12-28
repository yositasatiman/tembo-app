'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Bookmark, ChevronRight, Compass, Search, UsersRound } from 'lucide-react';
import { EXPLORE_SORTS, type ExploreSort, type FeedItem, type SocietyPerson } from '@tembo/shared';
import { api } from '@/lib/api';
import { AppShell, FeedSubTabs, FeedTabs, PageHeading } from '@/components/shell';
import { useAds, withFeatured } from '@/components/ads';
import { HomeLayout, VerifyNotice } from '@/components/home-layout';
import { FeedList, itemText } from '@/components/feed-list';
import { cx, EmptyState, Spinner, Toast, VerifiedBadge } from '@/components/ui';
import { ChatAvatar } from '@/components/chat/ui';
import { personLine } from '@/components/society/ui';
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
  const [people, setPeople] = useState<SocietyPerson[]>([]);
  useEffect(() => {
    setPeople([]);
    if (q.length < 2) return;
    api<SocietyPerson[]>(`/society/people?q=${encodeURIComponent(q)}`).then(setPeople).catch(() => setPeople([]));
  }, [q]);
  const ads = useAds();
  const list = useMemo(() => (items && q ? items.filter((i) => itemText(i).toLowerCase().includes(q.toLowerCase())) : sort === 'newest' ? withFeatured(items, ads) : items), [items, q, sort, ads]);

  return (
    <HomeLayout ads={ads}>
      <VerifyNotice />
      <PageHeading title={q ? t(`Search “${q}”`, `ค้นหา “${q}”`) : t('Feed', 'ฟีด')} subtitle={q ? undefined : t(...SUBTITLE[sort])} create={{ label: t('Post', 'โพสต์') }} />
      <FeedTabs active="feed" />
      {!q && <FeedSubTabs active="all" />}
      {/* ตัวเรียงของแท็บ "ทั้งหมด" (เดิม) — ย่อเป็นแถบเล็กใต้แท็บ */}
      {!q && (
        <div role="tablist" aria-label={t('Sort', 'เรียง')} className="-mx-5 flex items-center gap-1.5 overflow-x-auto px-5">
          <span className="shrink-0 text-[11px] font-bold text-muted-foreground">{t('Sort:', 'เรียงตาม:')}</span>
          {SUBMENU.map((x) => (
            <button key={x.key} type="button" role="tab" aria-selected={sort === x.key} onClick={() => router.replace(x.key === 'newest' ? '/explore' : `/explore?sort=${x.key}`, { scroll: false })}
              className={cx('shrink-0 rounded-full px-3 py-1 text-[11px] font-bold whitespace-nowrap', sort === x.key ? 'bg-lavender text-primary' : 'text-indigo/70 hover:bg-lavender-soft')}>{t(x.en, x.th)}</button>
          ))}
        </div>
      )}
      {q && people.length > 0 && <PeopleResults q={q} people={people} />}
      {list === null ? <Spinner /> : !list.length ? (
        q ? (people.length ? null : <EmptyState icon={<Search />} title={t('No results', 'ไม่พบผลลัพธ์')} text={t('Try another keyword', 'ลองค้นด้วยคำอื่น')} />)
          : sort === 'saved' ? <EmptyState icon={<Bookmark />} title={t('Nothing saved yet', 'ยังไม่มีรายการที่บันทึก')} text={t('Tap the bookmark on a survey, event or tutor to keep it here.', 'กดรูปบุ๊กมาร์กบนแบบสอบถาม กิจกรรม หรือติวเตอร์ เพื่อเก็บไว้ที่นี่')} />
            : <EmptyState icon={<Compass />} title={t('Nothing here yet', 'ยังไม่มีรายการ')} text={t('Be the first to post something!', 'ลองเป็นคนแรกที่โพสต์')} action={<Link href="/create" className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white">{t('Create', 'สร้าง')}</Link>} />
      ) : <FeedList items={list} showReason={sort === 'closing'} onToast={setToast} />}
      {toast && <Toast onClose={() => setToast('')}>{toast}</Toast>}
    </HomeLayout>
  );
}

/** ผลค้นหา "คน" จากช่องค้นหาด้านบน (ชื่อ สาขา ทักษะ ความสนใจ หรืออีเมลเต็ม) */
function PeopleResults({ q, people }: { q: string; people: SocietyPerson[] }) {
  const { t, p, lang } = useT();
  return (
    <section className="space-y-2 rounded-[20px] bg-card p-3 shadow-card">
      <div className="flex items-center justify-between px-1">
        <h2 className="flex items-center gap-1.5 text-[15px] font-extrabold"><UsersRound className="size-4 text-primary" />{t('People', 'ผู้คน')}</h2>
        <Link href={`/society?q=${encodeURIComponent(q)}`} className="flex items-center text-xs font-bold text-primary hover:underline">{t('See all', 'ดูทั้งหมด')}<ChevronRight className="size-4" /></Link>
      </div>
      <ul className="divide-y divide-border">
        {people.slice(0, 5).map((u) => (
          <li key={u.id}>
            <Link href={`/society/u/${u.id}`} className="flex items-center gap-3 rounded-xl px-1 py-2 hover:bg-lavender-soft/60">
              <ChatAvatar user={u} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-sm font-extrabold"><span className="truncate">{u.name}</span>{u.verified && <VerifiedBadge size={14} />}</span>
                <span className="block truncate text-xs text-muted-foreground">{personLine(u, t, p, lang) || t('TEMBO member', 'สมาชิก TEMBO')}</span>
              </span>
              {u.relation === 'FRIENDS' && <span className="shrink-0 rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold text-success">{t('Friend', 'เพื่อน')}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
