'use client';
import { Suspense, use, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Spinner } from '@/components/ui';

/** การจองย้ายไปอยู่ในหน้าโปรไฟล์ติวเตอร์ตาม Figma (03 Tutor Detail + 04 Booking Confirmation) — ลิงก์เดิมยังใช้ได้ */
export default function BookRedirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense fallback={<Spinner />}><Go id={id} /></Suspense>;
}
function Go({ id }: { id: string }) {
  const router = useRouter();
  const q = useSearchParams().toString();
  useEffect(() => { router.replace(`/tutors/${id}${q ? `?${q}` : ''}#book`); }, [id, q, router]);
  return <Spinner />;
}
