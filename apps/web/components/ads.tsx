'use client';
import { useEffect, useState } from 'react';
import { ExternalLink, Megaphone } from 'lucide-react';
import type { ActiveAds, FeedItem } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { useT } from '@/lib/i18n';

/** โฆษณาที่กำลังแสดง (แบนเนอร์ + โพสต์แนะนำ) */
export function useAds() {
  const [ads, setAds] = useState<ActiveAds | null>(null);
  useEffect(() => { api<ActiveAds>('/ads/active').then(setAds).catch(() => setAds({ banners: [], featured: [], side: null })); }, []);
  return ads;
}

/** ปักหมุดโพสต์แนะนำไว้บนสุด (ไม่ซ้ำกับรายการเดิม) */
export function withFeatured(items: FeedItem[] | null, ads: ActiveAds | null): FeedItem[] | null {
  if (!items || !ads?.featured.length) return items;
  const ids = new Set(ads.featured.map((f) => `${f.kind}:${f.id}`));
  return [...ads.featured, ...items.filter((i) => !ids.has(`${i.kind}:${i.id}`))];
}

export function AdBanners({ ads }: { ads: ActiveAds | null }) {
  const { t } = useT();
  if (!ads?.banners.length) return null;
  return (
    <div className="flex snap-x gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none]">
      {ads.banners.map((b) => {
        const inner = (
          <>
            {b.imageUrl
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={b.imageUrl} alt="" className="h-full w-24 shrink-0 rounded-xl object-cover" />
              : <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white/20"><Megaphone className="size-6" /></span>}
            <span className="min-w-0 flex-1">
              <span className="mb-0.5 inline-block rounded-full bg-white/25 px-2 py-0.5 text-[10px] font-bold">{t('Sponsored', 'ได้รับการสนับสนุน')} · {b.advertiser}</span>
              <span className="block truncate text-[15px] font-extrabold">{b.title}</span>
              {b.body && <span className="line-clamp-2 block text-xs opacity-90">{b.body}</span>}
            </span>
            {b.linkUrl && <ExternalLink className="size-4 shrink-0 opacity-80" />}
          </>
        );
        const cls = 'flex h-24 w-[min(100%,420px)] shrink-0 snap-start items-center gap-3 rounded-2xl bg-gradient-to-r from-primary to-indigo p-3 text-left text-white shadow-card';
        return b.linkUrl
          ? <a key={b.id} href={b.linkUrl} target="_blank" rel="noopener noreferrer sponsored" onClick={() => { post(`/ads/${b.id}/click`, {}).catch(() => undefined); }} className={cls}>{inner}</a>
          : <div key={b.id} className={cls}>{inner}</div>;
      })}
    </div>
  );
}
