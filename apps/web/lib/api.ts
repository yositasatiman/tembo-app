'use client';
import type { MeResponse } from '@tembo/shared';
import { clientLang } from './i18n';

export class ApiError extends Error {
  constructor(public status: number, message: string, public errors?: Record<string, string>) { super(message); }
}

// refresh ได้ทีละครั้ง: ถ้าหลายคำขอเจอ 401 พร้อมกันจะรอผลเดียวกัน
// (ส่ง refresh token เดิมซ้ำ = เซิร์ฟเวอร์ถือว่าถูกขโมยและตัดทุกเซสชัน)
let refreshing: Promise<boolean> | null = null;
function refreshOnce() {
  refreshing ??= fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => { setTimeout(() => { refreshing = null; }, 0); });
  return refreshing;
}

/**
 * เซิร์ฟเวอร์ API (Render ฟรี) หลับเมื่อไม่มีคนใช้ ~15 นาที → คำขอแรกช้า/ได้ 502–504
 * ระหว่างรอ แจ้งหน้าเว็บ (event 'tembo:waking') ให้ขึ้น "กำลังเปิดระบบ รอสักครู่…" แล้วลองใหม่ให้เอง
 */
const WAKE_STATUSES = new Set([502, 503, 504]);
const WAKE_TRIES = 4;
let waking = 0;
function setWaking(on: boolean) {
  waking = Math.max(0, waking + (on ? 1 : -1));
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('tembo:waking', { detail: waking > 0 }));
}
async function fetchAwake(url: string, init: RequestInit): Promise<Response> {
  // คำขอที่เปลี่ยนข้อมูล ลองใหม่เฉพาะเมื่อแน่ใจว่าเซิร์ฟเวอร์ยังไม่ได้รับ (503) กันทำซ้ำ
  const safe = !init.method || init.method === 'GET';
  let shown = false;
  const show = () => { if (!shown) { shown = true; setWaking(true); } };
  const slow = setTimeout(show, 4000);
  try {
    for (let i = 0; ; i++) {
      const last = i >= WAKE_TRIES - 1;
      try {
        const res = await fetch(url, init);
        const retryable = safe ? WAKE_STATUSES.has(res.status) : res.status === 503;
        if (!retryable || last) return res;
      } catch (e) {
        if (last || !safe) throw e;
      }
      show();
      await new Promise((r) => setTimeout(r, 5000));
    }
  } finally {
    clearTimeout(slow);
    if (shown) setWaking(false);
  }
}

/** เรียก API ผ่าน /api (rewrite ไป NestJS) — ถ้า access token หมดอายุจะ refresh ให้อัตโนมัติ 1 ครั้ง */
export async function api<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const res = await fetchAwake(`/api${path}`, {
    ...init,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    if (await refreshOnce()) return api<T>(path, init, false);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = Array.isArray(body.message) ? body.message[0] : body.message;
    throw new ApiError(res.status, msg ?? (clientLang() === 'th' ? 'เกิดข้อผิดพลาด' : 'Something went wrong'), body.errors);
  }
  return body as T;
}

export const post = <T,>(path: string, data?: unknown) => api<T>(path, { method: 'POST', body: JSON.stringify(data ?? {}) });
export const patch = <T,>(path: string, data: unknown) => api<T>(path, { method: 'PATCH', body: JSON.stringify(data) });
export const getMe = () => api<MeResponse>('/me');
