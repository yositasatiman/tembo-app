import type { NextConfig } from 'next';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  // เว็บเรียก /api/* แล้ว Next.js ส่งต่อไปที่ NestJS → cookie เป็นของโดเมนเว็บเอง (first-party)
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_URL}/:path*` }];
  },
  transpilePackages: ['@tembo/shared'],
  // Security headers ทุกหน้า: กันถูกฝังใน iframe (clickjacking), กันเบราว์เซอร์เดาชนิดไฟล์, ไม่ส่ง URL เต็มไปเว็บอื่น
  // ไม่ใส่ CSP เต็มรูปแบบ (Next.js ใช้ inline script) — ใช้ frame-ancestors อย่างเดียวซึ่งปลอดภัยกับทุกหน้า
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        // กล้องใช้สแกน QR เช็กอินกิจกรรม (เฉพาะเว็บนี้) · ปิดไมค์/ตำแหน่ง/การชำระเงินผ่านเบราว์เซอร์
        { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(), payment=()' },
      ],
    }];
  },
};

export default nextConfig;
