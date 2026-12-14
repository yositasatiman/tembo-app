'use client';
import { Fragment, type ReactNode } from 'react';
import type { FeedItem } from '@tembo/shared';
import { SurveyCard } from '@/components/survey/card';
import { EventCard } from '@/components/event/card';
import { TutorCard } from '@/components/tutor/ui';

/** รายการผสม แบบสอบถาม / กิจกรรม / ติวเตอร์ (ใช้ในหน้า All และ Feed) */
export function FeedList({ items, showReason, onToast, insert }: { items: FeedItem[]; showReason?: boolean; onToast: (m: string) => void; /** แทรกบางอย่าง (เช่นโฆษณา) หลังรายการที่ after */ insert?: { after: number; node: ReactNode } }) {
  return (
    <div className="space-y-2.5">
      {items.map((i, n) => {
        // โพสต์แนะนำ (โฆษณา) แสดงป้าย "ได้รับการสนับสนุน" เสมอ
        const reason = showReason || 'adId' in i ? i.reasons[0] : undefined;
        const card = i.kind === 'survey'
          ? <SurveyCard s={i.survey} reason={reason} onToast={onToast} />
          : i.kind === 'event'
            ? <EventCard e={i.event} reason={reason} onToast={onToast} />
            : <TutorCard p={i.tutor} reason={reason} onToast={onToast} />;
        return <Fragment key={`${i.kind}-${i.id}`}>{card}{insert && n === Math.min(insert.after, items.length) - 1 && insert.node}</Fragment>;
      })}
    </div>
  );
}

export function itemText(i: FeedItem) {
  return i.kind === 'survey' ? `${i.survey.title} ${i.survey.description ?? ''} ${i.survey.ownerName ?? ''} ${i.survey.tags.join(' ')}`
    : i.kind === 'event' ? `${i.event.title} ${i.event.hostName} ${i.event.location} ${i.event.tags.join(' ')}`
      : `${i.tutor.topic} ${i.tutor.tutor.name} ${i.tutor.description} ${i.tutor.tags.join(' ')}`;
}
