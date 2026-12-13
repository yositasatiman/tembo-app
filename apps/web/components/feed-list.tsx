'use client';
import type { FeedItem } from '@tembo/shared';
import { SurveyCard } from '@/components/survey/card';
import { EventCard } from '@/components/event/card';
import { TutorCard } from '@/components/tutor/ui';

/** รายการผสม แบบสอบถาม / กิจกรรม / ติวเตอร์ (ใช้ในหน้า All และ Feed) */
export function FeedList({ items, showReason, onToast }: { items: FeedItem[]; showReason?: boolean; onToast: (m: string) => void }) {
  return (
    <div className="space-y-2.5">
      {items.map((i) => i.kind === 'survey'
        ? <SurveyCard key={`s-${i.id}`} s={i.survey} reason={showReason ? i.reasons[0] : undefined} onToast={onToast} />
        : i.kind === 'event'
          ? <EventCard key={`e-${i.id}`} e={i.event} reason={showReason ? i.reasons[0] : undefined} onToast={onToast} />
          : <TutorCard key={`t-${i.id}`} p={i.tutor} reason={showReason ? i.reasons[0] : undefined} onToast={onToast} />)}
    </div>
  );
}

export function itemText(i: FeedItem) {
  return i.kind === 'survey' ? `${i.survey.title} ${i.survey.description ?? ''} ${i.survey.ownerName ?? ''} ${i.survey.tags.join(' ')}`
    : i.kind === 'event' ? `${i.event.title} ${i.event.hostName} ${i.event.location} ${i.event.tags.join(' ')}`
      : `${i.tutor.topic} ${i.tutor.tutor.name} ${i.tutor.description} ${i.tutor.tags.join(' ')}`;
}
