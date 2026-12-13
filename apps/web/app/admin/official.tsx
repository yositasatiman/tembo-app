'use client';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import type { OfficialPoster } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { Button, Card, ErrorText, Input, SectionHeader } from '@/components/ui';
import { useT } from '@/lib/i18n';

/** สิทธิ์โพสต์ทางการ: Feed › University / Faculty และกิจกรรมประเภทเดียวกัน */
export function OfficialPosters() {
  const { t } = useT();
  const [rows, setRows] = useState<OfficialPoster[] | null>(null);
  const [email, setEmail] = useState('');
  const [uni, setUni] = useState(false);
  const [fac, setFac] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(() => api<OfficialPoster[]>('/admin/official-posters').then(setRows).catch((e) => setError((e as Error).message)), []);
  useEffect(() => { load(); }, [load]);
  async function save(body: { email: string; canPostUniversity: boolean; canPostFaculty: boolean }, done?: string) {
    setError(''); setMsg('');
    try { await post('/admin/official-posters', body); setMsg(done ?? t('Saved', 'บันทึกแล้ว')); load(); } catch (e) { setError((e as Error).message); }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    save({ email: email.trim(), canPostUniversity: uni, canPostFaculty: fac }, t('Access updated', 'อัปเดตสิทธิ์แล้ว')).then(() => setEmail(''));
  }
  return (
    <div className="space-y-4">
      <SectionHeader title={t('Official posters', 'สิทธิ์โพสต์ทางการ')} subtitle={t('Accounts allowed to post University or Faculty events. Their posts appear in Feed › University / Faculty.', 'บัญชีที่โพสต์กิจกรรมระดับมหาวิทยาลัยหรือคณะได้ โพสต์จะขึ้นในฟีด › มหาวิทยาลัย / คณะ')} />
      <Card className="space-y-3 p-5">
        <form onSubmit={submit} className="space-y-3">
          <Input label={t('Email of the account', 'อีเมลของบัญชี')} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@cmu.ac.th" />
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={uni} onChange={(e) => setUni(e.target.checked)} className="size-4 accent-[var(--color-primary)]" />{t('University', 'ระดับมหาวิทยาลัย')}</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={fac} onChange={(e) => setFac(e.target.checked)} className="size-4 accent-[var(--color-primary)]" />{t('Faculty (their own faculty)', 'ระดับคณะ (คณะของตัวเอง)')}</label>
          </div>
          <Button size="sm" disabled={!email.trim()}>{t('Save access', 'บันทึกสิทธิ์')}</Button>
        </form>
        <ErrorText>{error}</ErrorText>
        {msg && <p className="text-xs font-bold text-success">{msg}</p>}
      </Card>
      {rows?.map((r) => (
        <Card key={r.id} className="flex items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{r.name}</p>
            <p className="truncate text-xs text-muted-foreground">{r.email}{r.faculty ? ` · ${r.faculty}` : ''}</p>
            <p className="text-[11px] font-bold text-primary">{[r.canPostUniversity && t('University', 'มหาวิทยาลัย'), r.canPostFaculty && t('Faculty', 'คณะ')].filter(Boolean).join(' · ')}</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => save({ email: r.email, canPostUniversity: false, canPostFaculty: false }, t('Access removed', 'ถอนสิทธิ์แล้ว'))}>{t('Remove', 'ถอนสิทธิ์')}</Button>
        </Card>
      ))}
    </div>
  );
}
