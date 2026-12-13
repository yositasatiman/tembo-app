'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Check, Search, Sparkles, Wand2, X } from 'lucide-react';
import {
  INTEREST_COLOR, INTEREST_TOPICS, INTERESTS, interestLabel, PREFERENCE_TEXT_MAX, preferenceKeywords, topicLabel, topicOf,
  type Interest, type MeResponse,
} from '@tembo/shared';
import { patch } from '@/lib/api';
import { AppShell, useMe } from '@/components/shell';
import { cx, ErrorText, Spinner } from '@/components/ui';
import { useT } from '@/lib/i18n';

export default function PreferencesPage() {
  return <AppShell requireOnboarded={false}><Suspense fallback={<Spinner />}><Preferences /></Suspense></AppShell>;
}

/** ความสูงการ์ดแบบ Pinterest — คงที่ต่อหัวข้อ (ไม่สุ่มใหม่ทุกครั้ง) */
const tileHeight = (id: string) => [112, 148, 128, 172, 120, 156][[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 6];

const EXAMPLES = [
  { en: 'I’m into UX design and want an internship this summer.', th: 'ชอบออกแบบ UX ช่วงนี้กำลังหาที่ฝึกงานช่วงซัมเมอร์' },
  { en: 'I run every morning and love trying new cafés around Nimman.', th: 'วิ่งทุกเช้า ชอบลองคาเฟ่ใหม่ ๆ แถวนิมมาน' },
  { en: 'Looking for volunteer camps and Lanna culture events.', th: 'อยากไปค่ายอาสา และสนใจกิจกรรมประเพณีล้านนา' },
];

function Preferences() {
  const router = useRouter();
  const welcome = useSearchParams().get('welcome') === '1';
  const { t, p } = useT();
  const { me, reload } = useMe();
  const [topics, setTopics] = useState<string[]>(me.interestTopics);
  // หมวดหลักที่เคยเลือกไว้แบบเดิม (ก่อนมีหัวข้อละเอียด) และยังไม่มีหัวข้อย่อย
  const [parents, setParents] = useState<string[]>(me.interests.filter((i) => !me.interestTopics.some((x) => topicOf(x)?.parent === i)));
  const [text, setText] = useState(me.preferenceText ?? '');
  const [group, setGroup] = useState<Interest | 'ALL' | 'MINE'>('ALL');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setTopics(me.interestTopics); }, [me.interestTopics]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return INTEREST_TOPICS.filter((x) => (group === 'ALL' || (group === 'MINE' ? topics.includes(x.id) : x.parent === group))
      && (!s || x.id.includes(s) || x.en.toLowerCase().includes(s) || x.keywords.some((k) => k.includes(s))));
  }, [q, group, topics]);
  const keywords = useMemo(() => preferenceKeywords(text, 16), [text]);
  const total = topics.length + parents.length;

  const toggle = (id: string) => setTopics((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]));
  async function save() {
    setBusy(true); setError('');
    try {
      await patch<MeResponse>('/me/preferences', { topics, interests: parents, preferenceText: text });
      await reload();
      router.replace(welcome ? '/explore' : '/feed');
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4 pb-24">
      <div className="leading-tight">
        {welcome && <p className="text-xs font-bold text-primary">{t('Step 2 of 2', 'ขั้นที่ 2 จาก 2')}</p>}
        <h1 className="text-[26px] font-extrabold tracking-tight">{t('Your preferences', 'ปรับแต่งความชอบ')}</h1>
        <p className="text-sm text-muted-foreground">{t('Tap everything you’re into. Your For You feed is picked from these.', 'แตะเลือกทุกอย่างที่คุณชอบ ฟีด For You จะคัดโพสต์จากตรงนี้')}</p>
      </div>

      {/* ค้นหา + หมวด */}
      <div className="sticky top-[58px] z-30 -mx-5 space-y-2 bg-background/95 px-5 py-2 backdrop-blur">
        <label className="flex h-11 items-center gap-2 rounded-2xl border border-border bg-card px-3 focus-within:border-primary">
          <Search className="size-[18px] text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Search interests', 'ค้นหาความสนใจ')} placeholder={t('Search: cafés, AI, running…', 'ค้นหา: คาเฟ่, AI, วิ่ง…')} className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
          {q && <button type="button" aria-label={t('Clear', 'ล้าง')} onClick={() => setQ('')}><X className="size-4 text-muted-foreground" /></button>}
        </label>
        <div className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]">
          {(['ALL', 'MINE', ...INTERESTS] as const).map((g) => (
            <button key={g} type="button" onClick={() => setGroup(g)} aria-pressed={group === g}
              className={cx('shrink-0 rounded-full px-3 py-1.5 text-xs font-bold whitespace-nowrap', group === g ? 'bg-indigo text-white' : 'bg-card text-indigo shadow-sm')}>
              {g === 'ALL' ? t('All', 'ทั้งหมด') : g === 'MINE' ? t(`Selected (${total})`, `ที่เลือก (${total})`) : p(interestLabel(g))}
            </button>
          ))}
        </div>
      </div>

      {/* หมวดหลักแบบเดิมที่ยังเลือกอยู่ */}
      {parents.length > 0 && (group === 'ALL' || group === 'MINE') && (
        <div className="flex flex-wrap gap-1.5">
          {parents.map((x) => (
            <button key={x} type="button" onClick={() => setParents((v) => v.filter((y) => y !== x))} className="flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-white">
              <Check className="size-3.5" />{p(interestLabel(x))}<X className="size-3.5 opacity-70" />
            </button>
          ))}
        </div>
      )}

      {/* การ์ดสไตล์ Pinterest */}
      {shown.length ? (
        <div className="columns-2 gap-3 sm:columns-3">
          {shown.map((x) => {
            const on = topics.includes(x.id);
            return (
              <button key={x.id} type="button" onClick={() => toggle(x.id)} aria-pressed={on}
                style={{ height: tileHeight(x.id), background: INTEREST_COLOR[x.parent] }}
                className={cx('relative mb-3 flex w-full break-inside-avoid flex-col justify-between overflow-hidden rounded-[20px] p-3 text-left transition active:scale-[0.98]',
                  on ? 'ring-[3px] ring-primary ring-offset-2 ring-offset-background' : 'hover:brightness-[0.97]')}>
                <span className="text-[40px] leading-none drop-shadow-sm" aria-hidden>{x.emoji}</span>
                <span>
                  <span className="block text-[10px] font-bold text-indigo/60">{p(interestLabel(x.parent))}</span>
                  <span className="block text-sm leading-tight font-extrabold text-indigo">{p(topicLabel(x.id))}</span>
                </span>
                <span className={cx('absolute top-2.5 right-2.5 flex size-7 items-center justify-center rounded-full border-2 transition',
                  on ? 'border-primary bg-primary text-white' : 'border-white/80 bg-white/60 text-transparent')}><Check className="size-4" /></span>
              </button>
            );
          })}
        </div>
      ) : <p className="py-8 text-center text-sm text-muted-foreground">{group === 'MINE' ? t('Nothing selected yet', 'ยังไม่ได้เลือก') : t('No matching interests', 'ไม่พบความสนใจที่ค้นหา')}</p>}

      {/* คำถามปลายเปิด */}
      <section className="space-y-2.5 rounded-[20px] bg-card p-4 shadow-card">
        <div>
          <h2 className="flex items-center gap-2 text-base font-extrabold"><Wand2 className="size-5 text-primary" />{t('Tell us about what you like', 'บอกเราเกี่ยวกับความชอบของคุณ')}</h2>
          <p className="text-xs text-muted-foreground">{t('Write freely — hobbies, goals, what you’re looking for right now. We use it to tune your feed.', 'เขียนได้ยาวเลย งานอดิเรก เป้าหมาย หรือสิ่งที่กำลังมองหาช่วงนี้ เราจะใช้ช่วยปรับฟีดให้เหมาะกับคุณ')}</p>
        </div>
        <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={PREFERENCE_TEXT_MAX} rows={6}
          aria-label={t('Tell us about what you like', 'บอกเราเกี่ยวกับความชอบของคุณ')} placeholder={t(EXAMPLES[0].en, EXAMPLES[0].th)}
          className="w-full resize-y rounded-2xl border border-border bg-lavender-soft/40 p-3 text-sm leading-relaxed outline-none focus:border-primary focus:bg-card" />
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span>{t('Only used for recommendations. Not shown to others.', 'ใช้เพื่อแนะนำเนื้อหาเท่านั้น ไม่แสดงให้คนอื่นเห็น')}</span>
          <span>{text.length}/{PREFERENCE_TEXT_MAX}</span>
        </div>
        {!text.trim() && (
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLES.map((x) => <button key={x.en} type="button" onClick={() => setText(t(x.en, x.th))} className="rounded-full bg-lavender-soft px-2.5 py-1 text-[11px] text-indigo hover:bg-lavender">{t(x.en, x.th)}</button>)}
          </div>
        )}
        {keywords.length > 0 && (
          <div className="rounded-2xl bg-lavender-soft/60 p-2.5">
            <p className="mb-1.5 flex items-center gap-1 text-[11px] font-bold text-primary"><Sparkles className="size-3.5" />{t('What we picked up', 'สิ่งที่เราจับได้จากข้อความ')}</p>
            <div className="flex flex-wrap gap-1">{keywords.map((k) => <span key={k} className={cx('rounded-full px-2 py-0.5 text-[11px] font-bold', topicOf(k) ? 'bg-primary text-white' : 'bg-card text-indigo')}>{topicOf(k) ? p(topicLabel(k)) : k}</span>)}</div>
          </div>
        )}
      </section>

      <ErrorText>{error}</ErrorText>
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 px-5 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <p className="flex-1 text-xs text-muted-foreground">{total ? t(`${total} selected`, `เลือกแล้ว ${total} อย่าง`) : t('Pick at least 1', 'เลือกอย่างน้อย 1 อย่าง')}</p>
          <button type="button" onClick={save} disabled={busy || total === 0} className="h-11 rounded-[14px] bg-primary px-6 text-sm font-bold text-white disabled:opacity-50">
            {busy ? t('Saving…', 'กำลังบันทึก…') : welcome ? t('Start exploring', 'เริ่มใช้งาน') : t('Save preferences', 'บันทึกความชอบ')}
          </button>
        </div>
      </div>
    </div>
  );
}
