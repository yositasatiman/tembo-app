'use client';
import { useState } from 'react';
import { Check, Eye, EyeOff, X } from 'lucide-react';
import { PASSWORD_RULES } from '@tembo/shared';
import { cx } from '@/components/ui';
import { useT } from '@/lib/i18n';

const box = 'h-11 w-full rounded-xl border border-border bg-card pr-11 pl-3 text-[15px] outline-none focus:border-primary';

/** ช่องรหัสผ่าน + ปุ่มแสดง/ซ่อน */
export function PasswordInput({ label, value, onChange, autoComplete, autoFocus }: { label: string; value: string; onChange: (v: string) => void; autoComplete: string; autoFocus?: boolean }) {
  const { t } = useT();
  const [show, setShow] = useState(false);
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      <span className="relative block">
        <input type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} autoFocus={autoFocus} maxLength={PASSWORD_RULES.MAX} className={box} />
        <button type="button" onClick={() => setShow(!show)} aria-label={show ? t('Hide password', 'ซ่อนรหัสผ่าน') : t('Show password', 'แสดงรหัสผ่าน')}
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg p-1.5 text-muted-foreground hover:bg-lavender-soft">{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
      </span>
    </label>
  );
}

export const passwordChecks = (pw: string, confirm: string) => [
  { ok: pw.length >= PASSWORD_RULES.MIN, en: `At least ${PASSWORD_RULES.MIN} characters`, th: `อย่างน้อย ${PASSWORD_RULES.MIN} ตัวอักษร` },
  { ok: /[a-z]/.test(pw), en: 'A lowercase letter (a–z)', th: 'ตัวพิมพ์เล็ก (a–z)' },
  { ok: /[A-Z]/.test(pw), en: 'An uppercase letter (A–Z)', th: 'ตัวพิมพ์ใหญ่ (A–Z)' },
  { ok: /\d/.test(pw), en: 'A number (0–9)', th: 'ตัวเลข (0–9)' },
  { ok: /[^A-Za-z0-9\s]/.test(pw), en: 'A special character (! @ # $ % …)', th: 'อักขระพิเศษ (! @ # $ % …)' },
  { ok: !!pw && pw === confirm, en: 'Both passwords match', th: 'รหัสผ่านทั้งสองช่องตรงกัน' },
];

/** รหัสผ่านใหม่ + ยืนยัน + เช็กลิสต์ */
export function NewPasswordFields({ pw, setPw, confirm, setConfirm }: { pw: string; setPw: (v: string) => void; confirm: string; setConfirm: (v: string) => void }) {
  const { t } = useT();
  return (
    <div className="space-y-3">
      <PasswordInput label={t('New password', 'รหัสผ่านใหม่')} value={pw} onChange={setPw} autoComplete="new-password" />
      <PasswordInput label={t('Confirm new password', 'ยืนยันรหัสผ่านใหม่')} value={confirm} onChange={setConfirm} autoComplete="new-password" />
      <ul className="space-y-1 text-xs">
        {passwordChecks(pw, confirm).map((c) => (
          <li key={c.en} className={cx('flex items-center gap-1.5', c.ok ? 'text-success' : 'text-muted-foreground')}>
            {c.ok ? <Check className="size-3.5" /> : <X className="size-3.5" />}{t(c.en, c.th)}
          </li>
        ))}
      </ul>
    </div>
  );
}
