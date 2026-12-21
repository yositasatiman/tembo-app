'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search, UsersRound } from 'lucide-react';
import { SOCIETY_FILTERS, type SocietyFilter, type SocietyPerson } from '@tembo/shared';
import { api } from '@/lib/api';
import { AppShell, useMe } from '@/components/shell';
import { PersonCard } from '@/components/society/ui';
import { Chip, EmptyState, Spinner, Toast } from '@/components/ui';
import { useT } from '@/lib/i18n';

export default function SocietyPage() {
  return <AppShell><Suspense fallback={<Spinner />}><Browse /></Suspense></AppShell>;
}

/** Figma: SOCIETY / Browse */
function Browse() {
  const { t } = useT();
  const { me } = useMe();
  const router = useRouter();
  const params = useSearchParams();
  const filter: SocietyFilter = (SOCIETY_FILTERS as readonly string[]).includes(params.get('filter') ?? '') ? (params.get('filter') as SocietyFilter) : 'best';
  const [q, setQ] = useState(params.get('q') ?? '');
  const [rows, setRows] = useState<SocietyPerson[] | null>(null);
  const [toast, setToast] = useState('');
  useEffect(() => {
    setRows(null);
    const timer = setTimeout(() => {
      const qs = new URLSearchParams();
      if (filter !== 'best') qs.set('filter', filter);
      if (q.trim()) qs.set('q', q.trim());
      api<SocietyPerson[]>(`/society/people${qs.size ? `?${qs}` : ''}`).then(setRows).catch(() => setRows([]));
    }, q ? 300 : 0);
    return () => clearTimeout(timer);
  }, [filter, q]);
  const label: Record<SocietyFilter, string> = { best: t('Best matches', 'เข้ากันที่สุด'), faculty: t('My faculty', 'คณะเดียวกัน'), year: me.studyYear ? t(`Year ${me.studyYear}`, `ปี ${me.studyYear}`) : t('My year', 'ชั้นปีเดียวกัน') };

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[26px] leading-tight font-extrabold tracking-tight">{t('Find your people', 'หาเพื่อนที่ใช่')}</h1>
          <p className="text-xs text-muted-foreground">{t('Connect through shared interests and skills', 'เจอเพื่อนจากความสนใจและทักษะที่ตรงกัน')}</p>
        </div>
        <Link href="/society/friends" className="flex shrink-0 items-center gap-1.5 rounded-full bg-card px-3.5 py-2 text-sm font-bold text-indigo shadow-card"><UsersRound className="size-4" />{t('Friends', 'เพื่อน')}</Link>
      </div>
      <label className="flex h-11 items-center gap-2 rounded-2xl bg-card px-3.5 shadow-card">
        <Search className="size-4 text-muted-foreground" />
        <input value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Search students, interests or skills', 'ค้นหาชื่อ ความสนใจ หรือทักษะ')} placeholder={t('Search name, interests, skills or full email', 'ค้นหาชื่อ ความสนใจ ทักษะ หรืออีเมลเต็ม')} className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
      </label>
      <div className="flex gap-2">{SOCIETY_FILTERS.map((f) => <Chip key={f} active={filter === f} onClick={() => router.replace(f === 'best' ? '/society' : `/society?filter=${f}`, { scroll: false })}>{label[f]}</Chip>)}</div>
      {!me.discoverable && <p className="rounded-2xl bg-coin-soft p-3 text-xs">{t('You’re hidden from Society. Others can’t find you here.', 'คุณซ่อนโปรไฟล์จาก Society อยู่ คนอื่นจะค้นหาคุณในหน้านี้ไม่เจอ')} <Link href="/profile" className="font-bold underline">{t('Change', 'เปลี่ยน')}</Link></p>}
      {rows === null ? <Spinner /> : !rows.length
        ? <EmptyState icon={<UsersRound />} title={q ? t('No one found', 'ไม่พบผู้ใช้') : t('No one here yet', 'ยังไม่มีใครในหมวดนี้')} text={t('Try another search or filter.', 'ลองค้นหาด้วยคำอื่นหรือเปลี่ยนตัวกรอง')} />
        : <div className="space-y-3">{rows.map((u) => <PersonCard key={u.id} u={u} onError={setToast} onChange={(n) => setRows((r) => r?.map((x) => (x.id === n.id ? { ...x, relation: n.relation, requestId: n.requestId } : x)) ?? r)} />)}</div>}
      {toast && <Toast onClose={() => setToast('')}>{toast}</Toast>}
    </div>
  );
}
