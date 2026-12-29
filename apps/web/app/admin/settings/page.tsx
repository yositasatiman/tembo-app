'use client';
import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { ChevronLeft, Plus, Shuffle, Trash2 } from 'lucide-react';
import { QUEST_METRIC_LABEL, QUEST_METRICS, QUESTS, type CustomQuest, type PlatformSettings, type QuestMetric } from '@tembo/shared';
import { api } from '@/lib/api';
import { Button, cx, ErrorText } from '@/components/ui';
import { CoinWord, useT } from '@/lib/i18n';
import { field, FieldLabel, PageHead, Panel, Pills } from '../ui';

const numIn = 'h-9 w-24 rounded-xl border border-[#E4DEF7] bg-card px-2 text-right text-sm font-bold outline-none focus:border-primary';
const small = 'h-8 w-14 rounded-lg border border-[#E4DEF7] bg-card px-1.5 text-right text-xs font-bold outline-none focus:border-primary';

function NumRow({ label, hint, value, onChange, step = 1, suffix }: { label: string; hint?: string; value: number; onChange: (n: number) => void; step?: number; suffix?: ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-3 py-2.5 text-sm">
      <span className="min-w-0 font-bold text-indigo">{label}{hint && <span className="block text-[11px] font-normal text-muted-foreground">{hint}</span>}</span>
      <span className="flex shrink-0 items-center gap-1.5">
        <input type="number" min={0} step={step} value={Number.isFinite(value) ? value : ''} onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))} className={numIn} />
        {suffix && <span className="w-12 text-xs text-muted-foreground">{suffix}</span>}
      </span>
    </label>
  );
}

type Tab = 'posting' | 'quests';
type View = 'list' | 'add';
const blankQuest = (): Omit<CustomQuest, 'id'> => ({ title: '', metric: 'SURVEY_ANSWERED', period: 'DAILY', target: 1, reward: 2, enabled: true, random: true });

/** ตั้งค่าแพลตฟอร์ม: แท็บ "การโพสต์และงบสนับสนุน" / "ภารกิจ" (เพิ่มภารกิจใหม่ + ตั้งค่าการสุ่ม) */
export default function SettingsPage() {
  const { t, p } = useT();
  const [s, setS] = useState<PlatformSettings | null>(null);
  const [tab, setTab] = useState<Tab>('posting');
  const [view, setView] = useState<View>('list');
  const [q, setQ] = useState(blankQuest());
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => { api<PlatformSettings>('/admin/policy/settings').then(setS).catch((e) => setError((e as Error).message)); }, []);
  useEffect(() => { setMsg(''); }, [tab, view]);
  if (!s) return <><PageHead title={t('Platform settings', 'ตั้งค่าแพลตฟอร์ม')} /><ErrorText>{error}</ErrorText></>;

  const set = <K extends keyof PlatformSettings>(k: K, v: PlatformSettings[K]) => setS({ ...s, [k]: v });
  const setOv = (id: string, k: 'reward' | 'target' | 'enabled' | 'random', v: number | boolean) => set('quests', { ...s.quests, [id]: { ...s.quests[id], [k]: v } });
  const setCustom = (id: string, patch: Partial<CustomQuest>) => set('customQuests', s.customQuests.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  async function persist(next: PlatformSettings, done: string) {
    setError(''); setMsg('');
    try { setS(await api<PlatformSettings>('/admin/policy/settings', { method: 'PUT', body: JSON.stringify(next) })); setMsg(done); return true; }
    catch (err) { setError((err as Error).message); return false; }
  }
  const save = (e?: FormEvent) => { e?.preventDefault(); return persist(s, t('Settings saved', 'บันทึกการตั้งค่าแล้ว')); };
  async function addQuest(e: FormEvent) {
    e.preventDefault();
    if (!s) return;
    const id = `c-${Math.random().toString(36).slice(2, 8)}`;
    const ok = await persist({ ...s, customQuests: [...s.customQuests, { id, ...q, title: q.title.trim() }] }, t('Mission added', 'เพิ่มภารกิจแล้ว'));
    if (ok) { setQ(blankQuest()); setView('list'); }
  }
  const coin = <CoinWord />;
  const periodLabel = (x: string) => ({ DAILY: t('Daily', 'รายวัน'), WEEKLY: t('Weekly', 'รายสัปดาห์'), SEMESTER: t('Semester', 'รายเทอม') }[x] ?? x);
  const saveBar = (
    <div className="flex items-center gap-3">
      <Button size="sm" type="submit">{t('Save settings', 'บันทึกการตั้งค่า')}</Button>
      {msg && <p className="text-xs font-bold text-success">{msg}</p>}
      <ErrorText>{error}</ErrorText>
    </div>
  );

  // ───── หน้าเพิ่มและสุ่มภารกิจ ─────
  if (tab === 'quests' && view === 'add') {
    return (
      <>
        <button type="button" onClick={() => setView('list')} className="flex items-center gap-1 text-xs font-bold text-primary hover:underline"><ChevronLeft className="size-4" />{t('Back to missions', 'กลับไปรายการภารกิจ')}</button>
        <PageHead title={t('Add & randomize missions', 'เพิ่มและสุ่มภารกิจ')} subtitle={t('Create a new mission and choose how missions are drawn for each user', 'สร้างภารกิจใหม่ และกำหนดวิธีสุ่มให้ผู้ใช้')} />
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Panel title={t('New mission', 'เพิ่มภารกิจใหม่')}>
            <form onSubmit={addQuest} className="space-y-3">
              <FieldLabel label={t('Mission name', 'ชื่อภารกิจ')}><input required minLength={2} maxLength={80} value={q.title} onChange={(e) => setQ({ ...q, title: e.target.value })} placeholder={t('e.g. Answer 2 surveys', 'เช่น ตอบแบบสอบถาม 2 แบบ')} className={field} /></FieldLabel>
              <FieldLabel label={t('Action type', 'ประเภทการกระทำ')}>
                <select value={q.metric} onChange={(e) => setQ({ ...q, metric: e.target.value as QuestMetric })} className={field}>
                  {QUEST_METRICS.map((m) => <option key={m} value={m}>{p(QUEST_METRIC_LABEL[m])}</option>)}
                </select>
              </FieldLabel>
              <div className="grid grid-cols-2 gap-3">
                <FieldLabel label={t('Times to do it', 'จำนวนครั้งที่ต้องทำ')}><input type="number" min={1} max={10000} required value={q.target} onChange={(e) => setQ({ ...q, target: Number(e.target.value) })} className={field} /></FieldLabel>
                <FieldLabel label={t('Coin reward', 'เหรียญรางวัล')}><input type="number" min={0} max={10000} required value={q.reward} onChange={(e) => setQ({ ...q, reward: Number(e.target.value) })} className={field} /></FieldLabel>
              </div>
              <FieldLabel label={t('Mission cycle', 'รอบของภารกิจ')}>
                <select value={q.period} onChange={(e) => setQ({ ...q, period: e.target.value as 'DAILY' })} className={field}>
                  <option value="DAILY">{t('Daily', 'รายวัน')}</option><option value="WEEKLY">{t('Weekly', 'รายสัปดาห์')}</option>
                </select>
              </FieldLabel>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-primary" checked={q.enabled} onChange={(e) => setQ({ ...q, enabled: e.target.checked })} />{t('Turn on', 'เปิดใช้งาน')}</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-primary" checked={q.random} onChange={(e) => setQ({ ...q, random: e.target.checked })} />{t('Include in the random draw', 'รวมในการสุ่ม')}</label>
              <div className="flex items-center gap-3 pt-1">
                <Button size="sm" disabled={q.title.trim().length < 2}><Plus className="size-4" />{t('Add mission', 'เพิ่มภารกิจ')}</Button>
                <ErrorText>{error}</ErrorText>
              </div>
            </form>
          </Panel>
          <RandomPanel s={s} set={set} onSave={() => save()} msg={msg} />
        </div>
      </>
    );
  }

  return (
    <>
      <PageHead title={t('Platform settings', 'ตั้งค่าแพลตฟอร์ม')} subtitle={t('Posting rights, fees, rewards, support budget and missions. Changes apply right away.', 'สิทธิ์โพสต์ ค่าธรรมเนียม รางวัล งบสนับสนุน และภารกิจ — มีผลทันที')} />
      <Pills label={t('Settings', 'การตั้งค่า')} value={tab} onChange={setTab} items={[['posting', t('Posting & support budget', 'การโพสต์และงบสนับสนุน')], ['quests', t('Missions', 'ภารกิจ')]]} />
      {tab === 'posting' ? (
        <form onSubmit={save} className="space-y-4">
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Panel title={t('Posting', 'การโพสต์')}>
              <div className="divide-y divide-border">
                <NumRow label={t('Free posts per month (verified)', 'โพสต์ฟรีต่อเดือน (ผู้ยืนยัน มช.)')} hint={t('Surveys + events counted together', 'นับแบบสอบถาม + กิจกรรมรวมกัน')} value={s.freePostsPerMonth} onChange={(n) => set('freePostsPerMonth', n)} suffix={t('posts', 'โพสต์')} />
                <NumRow label={t('Posting fee', 'ค่าโพสต์')} hint={t('Unverified users, or after the free quota', 'ผู้ยังไม่ยืนยัน หรือหลังใช้โควตาฟรีครบ')} value={s.postFee} onChange={(n) => set('postFee', n)} suffix={coin} />
                <NumRow label={t('Minimum reward per person', 'รางวัลต่อคนต่ำสุด')} hint={t('0 = posts without a reward are allowed', '0 = โพสต์แบบไม่มีรางวัลได้')} value={s.minReward} onChange={(n) => set('minReward', n)} suffix={coin} />
                <NumRow label={t('Maximum reward per person', 'รางวัลต่อคนสูงสุด')} value={s.maxReward} onChange={(n) => set('maxReward', n)} suffix={coin} />
                <div className="space-y-2 pt-3 text-sm">
                  <p className="font-bold text-indigo">{t('Unverified users can create', 'ผู้ยังไม่ยืนยันอีเมล มช. สร้างได้')}</p>
                  {(['survey', 'event', 'tutor'] as const).map((k) => (
                    <label key={k} className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-primary" checked={s.unverifiedCanPost[k]} onChange={(e) => set('unverifiedCanPost', { ...s.unverifiedCanPost, [k]: e.target.checked })} />
                      {{ survey: t('Surveys', 'แบบสอบถาม'), event: t('Events', 'กิจกรรม'), tutor: t('Tutor posts', 'โพสต์ติวเตอร์') }[k]}</label>
                  ))}
                </div>
              </div>
            </Panel>
            <Panel title={t('Support budget & tutor fee', 'งบสนับสนุนและค่าธรรมเนียมติวเตอร์')}>
              <div className="divide-y divide-border">
                <NumRow label={t('Total support budget', 'งบสนับสนุนทั้งหมด')} value={s.supportTotalBudget} onChange={(n) => set('supportTotalBudget', n)} suffix={coin} />
                <NumRow label={t('Max support per post', 'สนับสนุนสูงสุดต่อโพสต์')} value={s.supportMaxPerPost} onChange={(n) => set('supportMaxPerPost', n)} suffix={coin} />
                <NumRow label={t('Max support per participant', 'สนับสนุนสูงสุดต่อผู้เข้าร่วม 1 คน')} value={s.supportMaxPerParticipant} onChange={(n) => set('supportMaxPerParticipant', n)} suffix={coin} />
                <NumRow label={t('Tutor platform fee', 'ค่าธรรมเนียมติวเตอร์')} hint={t('% of the lesson price, deducted when the lesson completes', '% ของค่าเรียน หักตอนเรียนเสร็จ')} value={s.tutorFeePercent} step={0.5} onChange={(n) => set('tutorFeePercent', n)} suffix="%" />
              </div>
            </Panel>
          </div>
          {saveBar}
        </form>
      ) : (
        <form onSubmit={save} className="space-y-4">
          <Panel title={t('Missions', 'ภารกิจ')} action={
            <span className="flex flex-wrap gap-2">
              <Button size="sm" type="button" onClick={() => setView('add')}><Plus className="size-4" />{t('Add new mission', 'เพิ่มภารกิจใหม่')}</Button>
              <Button size="sm" type="button" variant="outline" onClick={() => setView('add')}><Shuffle className="size-4" />{t('Random settings', 'ตั้งค่าการสุ่ม')}</Button>
            </span>
          }>
            <p className="mb-2 text-[11px] text-muted-foreground">
              {t('Tick to turn on · target × reward · 🎲 = included in the random draw', 'ติ๊กเพื่อเปิดใช้ · เป้าหมาย × รางวัล · 🎲 = รวมในการสุ่ม')}
              {(s.questRandom.DAILY > 0 || s.questRandom.WEEKLY > 0) && ` · ${t(`Each user gets ${s.questRandom.DAILY || t('all', 'ทั้งหมด')} daily / ${s.questRandom.WEEKLY || t('all', 'ทั้งหมด')} weekly`, `ผู้ใช้แต่ละคนได้ ${s.questRandom.DAILY || 'ทั้งหมด'} ภารกิจรายวัน / ${s.questRandom.WEEKLY || 'ทั้งหมด'} รายสัปดาห์`)}`}
            </p>
            <div className="grid gap-x-8 md:grid-cols-2">
              {QUESTS.map((x) => {
                const o = s.quests[x.id] ?? {};
                return (
                  <QuestRow key={x.id} title={p(x.title)} period={periodLabel(x.period)} enabled={o.enabled !== false} onEnabled={(v) => setOv(x.id, 'enabled', v)}
                    target={o.target ?? x.target} onTarget={(n) => setOv(x.id, 'target', n)} reward={o.reward ?? x.reward} onReward={(n) => setOv(x.id, 'reward', n)}
                    random={x.period === 'SEMESTER' ? null : o.random !== false} onRandom={(v) => setOv(x.id, 'random', v)} />
                );
              })}
              {s.customQuests.map((c) => (
                <QuestRow key={c.id} title={c.title} period={periodLabel(c.period)} custom enabled={c.enabled} onEnabled={(v) => setCustom(c.id, { enabled: v })}
                  target={c.target} onTarget={(n) => setCustom(c.id, { target: n })} reward={c.reward} onReward={(n) => setCustom(c.id, { reward: n })}
                  random={c.random} onRandom={(v) => setCustom(c.id, { random: v })}
                  onDelete={() => set('customQuests', s.customQuests.filter((y) => y.id !== c.id))} />
              ))}
            </div>
          </Panel>
          {saveBar}
        </form>
      )}
    </>
  );
}

function QuestRow({ title, period, custom, enabled, onEnabled, target, onTarget, reward, onReward, random, onRandom, onDelete }: {
  title: string; period: string; custom?: boolean; enabled: boolean; onEnabled: (v: boolean) => void; target: number; onTarget: (n: number) => void;
  reward: number; onReward: (n: number) => void; random: boolean | null; onRandom: (v: boolean) => void; onDelete?: () => void;
}) {
  const { t } = useT();
  return (
    <div className="flex items-center gap-2 border-b border-border py-2 text-xs">
      <input type="checkbox" aria-label={t('Enabled', 'เปิดใช้')} className="size-4 accent-primary" checked={enabled} onChange={(e) => onEnabled(e.target.checked)} />
      <span title={title} className={cx('min-w-0 flex-1', !enabled && 'text-muted-foreground line-through')}>
        <span className="block truncate font-bold">{title}</span>
        <span className="text-[10px] text-muted-foreground">{period}{custom && ` · ${t('added by admin', 'แอดมินเพิ่ม')}`}</span>
      </span>
      <input type="number" aria-label={t('Target', 'เป้าหมาย')} min={1} value={target} onChange={(e) => onTarget(Number(e.target.value))} className={small} />
      <span className="text-muted-foreground">×</span>
      <input type="number" aria-label={t('Reward', 'รางวัล')} min={0} value={reward} onChange={(e) => onReward(Number(e.target.value))} className={small} />
      {random === null ? <span className="w-7" /> : (
        <button type="button" aria-pressed={random} title={t('Include in the random draw', 'รวมในการสุ่ม')} onClick={() => onRandom(!random)}
          className={cx('flex size-7 items-center justify-center rounded-lg text-sm', random ? 'bg-lavender' : 'opacity-30 grayscale hover:opacity-60')}>🎲</button>
      )}
      {onDelete ? <button type="button" aria-label={t('Delete mission', 'ลบภารกิจ')} onClick={onDelete} className="rounded-lg p-1 text-muted-foreground hover:bg-[#FDE3E3] hover:text-destructive"><Trash2 className="size-3.5" /></button> : <span className="w-5" />}
    </div>
  );
}

function RandomPanel({ s, set, onSave, msg }: { s: PlatformSettings; set: <K extends keyof PlatformSettings>(k: K, v: PlatformSettings[K]) => void; onSave: () => void; msg: string }) {
  const { t } = useT();
  const pool = (period: 'DAILY' | 'WEEKLY') => QUESTS.filter((q) => q.period === period && s.quests[q.id]?.enabled !== false && s.quests[q.id]?.random !== false).length
    + s.customQuests.filter((c) => c.period === period && c.enabled && c.random).length;
  return (
    <Panel title={t('Random settings', 'ตั้งค่าการสุ่ม')}>
      <p className="mb-3 text-xs text-muted-foreground">{t('Each user gets their own set each day / week. 0 = show every mission. Missions not ticked for the draw always show.', 'ผู้ใช้แต่ละคนได้ชุดภารกิจของตัวเองในแต่ละวัน/สัปดาห์ · 0 = แสดงทุกภารกิจ · ภารกิจที่ไม่ได้ติ๊ก "รวมในการสุ่ม" จะแสดงเสมอ')}</p>
      <div className="divide-y divide-border">
        <NumRow label={t('Daily missions per user', 'ภารกิจรายวันต่อคน')} hint={t(`${pool('DAILY')} in the draw`, `อยู่ในการสุ่ม ${pool('DAILY')} ภารกิจ`)} value={s.questRandom.DAILY} onChange={(n) => set('questRandom', { ...s.questRandom, DAILY: n })} suffix={t('missions', 'ภารกิจ')} />
        <NumRow label={t('Weekly missions per user', 'ภารกิจรายสัปดาห์ต่อคน')} hint={t(`${pool('WEEKLY')} in the draw`, `อยู่ในการสุ่ม ${pool('WEEKLY')} ภารกิจ`)} value={s.questRandom.WEEKLY} onChange={(n) => set('questRandom', { ...s.questRandom, WEEKLY: n })} suffix={t('missions', 'ภารกิจ')} />
      </div>
      <div className="mt-3 flex items-center gap-3">
        <Button size="sm" type="button" variant="outline" onClick={onSave}><Shuffle className="size-4" />{t('Save random settings', 'บันทึกการสุ่ม')}</Button>
        {msg && <p className="text-xs font-bold text-success">{msg}</p>}
      </div>
    </Panel>
  );
}
