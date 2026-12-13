'use client';
import { useEffect, useState } from 'react';
import { PLATFORM_DEFAULTS, type PostingAllowance, type SupportBudget } from '@tembo/shared';
import { api } from './api';

export interface PolicyInfo {
  allowance: PostingAllowance;
  tutorFeePercent: number;
  unverifiedCanPost: { survey: boolean; event: boolean; tutor: boolean };
  support: SupportBudget;
}

/** สิทธิ์โพสต์เดือนนี้ + ค่าธรรมเนียมติวเตอร์ + งบสนับสนุน (โหลดใหม่ทุกครั้งที่เปิดหน้า) */
export function usePolicy() {
  const [p, setP] = useState<PolicyInfo | null>(null);
  useEffect(() => { api<PolicyInfo>('/policy').then(setP).catch(() => undefined); }, []);
  return p;
}
export const feeOf = (p: PolicyInfo | null) => p?.tutorFeePercent ?? PLATFORM_DEFAULTS.tutorFeePercent;
