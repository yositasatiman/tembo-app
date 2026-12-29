'use client';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import type { OfficialPoster } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { Button, ErrorText } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { field, FieldLabel, LinkBtn, PageHead, Panel, StatusPill, Table, td } from '../ui';

/** สิทธิ์โพสต์ทางการ: Feed › มหาวิทยาลัย / คณะ และกิจกรรมประเภทเดียวกัน */
export default function OfficialPage() {
  const { t } = useT();
  const [rows, setRows] = useState<OfficialPoster[] | null>(null);
  const [email, setEmail] = useState('');
  const [uni, setUni] = useState(false);
  const [fac, setFac] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(() => api<OfficialPoster[]>('/admin/official-posters').then(setRows).catch((e) => setError((e as Error).message)), []);
  useEffect(() => { load(); }, [load]);
  async function save(body: { email: string; canPostUniversity: boolean; canPostFaculty: boolean }, done: string) {
    setError(''); setMsg('');
    try { await post('/admin/official-posters', body); setMsg(done); load(); return true; } catch (e) { setError((e as Error).message); return false; }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (email.trim() && await save({ email: email.trim(), canPostUniversity: uni, canPostFaculty: fac }, t('Access updated', 'อัปเดตสิทธิ์แล้ว'))) setEmail('');
  }
  return (
    <>
      <PageHead title={t('Official posting', 'สิทธิ์โพสต์ทางการ')} subtitle={t('Accounts allowed to post University or Faculty events. Their posts appear in Feed › University / Faculty.', 'บัญชีที่โพสต์กิจกรรมระดับมหาวิทยาลัยหรือคณะได้ โพสต์จะขึ้นในฟีด › มหาวิทยาลัย / คณะ')} />
      <div className="grid items-start gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        <Panel title={t('Give access', 'ให้สิทธิ์')}>
          <form onSubmit={submit} className="space-y-3">
            <FieldLabel label={t('Account email', 'อีเมลของบัญชี')}><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@cmu.ac.th" className={field} /></FieldLabel>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={uni} onChange={(e) => setUni(e.target.checked)} className="size-4 accent-primary" />{t('University', 'ระดับมหาวิทยาลัย')}</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={fac} onChange={(e) => setFac(e.target.checked)} className="size-4 accent-primary" />{t('Faculty (their own faculty)', 'ระดับคณะ (คณะของตัวเอง)')}</label>
            <ErrorText>{error}</ErrorText>
            {msg && <p className="text-xs font-bold text-success">{msg}</p>}
            <Button size="sm" disabled={!email.trim()}>{t('Save access', 'บันทึกสิทธิ์')}</Button>
          </form>
        </Panel>
        <Panel title={t('Accounts with access', 'บัญชีที่มีสิทธิ์')}>
          <Table head={[t('Account', 'บัญชี'), t('Access', 'สิทธิ์'), t('Action', 'จัดการ')]} empty={rows?.length === 0 && t('No accounts yet', 'ยังไม่มีบัญชี')}>
            {rows?.map((r) => (
              <tr key={r.id}>
                <td className={td}><b>{r.name}</b><span className="block text-[11px] text-muted-foreground">{r.email}{r.faculty ? ` · ${r.faculty}` : ''}</span></td>
                <td className={td}><span className="flex flex-wrap gap-1">{r.canPostUniversity && <StatusPill tone="info">{t('University', 'มหาวิทยาลัย')}</StatusPill>}{r.canPostFaculty && <StatusPill tone="success">{t('Faculty', 'คณะ')}</StatusPill>}</span></td>
                <td className={td}><LinkBtn danger onClick={() => save({ email: r.email, canPostUniversity: false, canPostFaculty: false }, t('Access removed', 'ถอนสิทธิ์แล้ว'))}>{t('Remove', 'ถอนสิทธิ์')}</LinkBtn></td>
              </tr>
            ))}
          </Table>
        </Panel>
      </div>
    </>
  );
}
