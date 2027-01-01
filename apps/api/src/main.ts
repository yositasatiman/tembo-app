import 'reflect-metadata';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { raw } from 'express';
import { IMAGE_RULES } from '@tembo/shared';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { langMiddleware } from './common/i18n';
import { config } from './config';

/** เตือนตอนเปิดเซิร์ฟเวอร์จริง ถ้าตั้งค่าความปลอดภัยไม่ครบ (cookie ต้องส่งผ่าน HTTPS เท่านั้น, อยู่หลัง proxy ต้องเชื่อ X-Forwarded-For) */
export function securityWarnings(): string[] {
  if (process.env.NODE_ENV !== 'production') return [];
  const w: string[] = [];
  if (!config.cookieSecure) w.push('COOKIE_SECURE is not "true": auth cookies may be sent over plain HTTP');
  if (!config.trustProxy) w.push('TRUST_PROXY is not "true": rate limits will count every user as the proxy IP');
  if (!process.env.WEB_ORIGIN || process.env.WEB_ORIGIN.includes('*')) w.push('WEB_ORIGIN must be the exact production web origin');
  return w;
}

export function configureApp(app: { use: (...a: any[]) => any; enableCors: (o: object) => void; getHttpAdapter?: () => { getInstance: () => any } }) {
  // หลัง proxy ของ Render/Vercel: ใช้ IP จริงของผู้ใช้จาก X-Forwarded-For
  if (config.trustProxy) app.getHttpAdapter?.().getInstance().set('trust proxy', true);
  app.use(helmet());
  app.use(cookieParser());
  app.use(langMiddleware);
  // อัปโหลดรูป: รับไฟล์ดิบ (ไม่ใช่ JSON) ขนาดไม่เกิน MAX_UPLOAD_BYTES
  app.use('/images', raw({ type: () => true, limit: IMAGE_RULES.MAX_UPLOAD_BYTES }));
  app.enableCors({ origin: config.webOrigin, credentials: true });
}

async function bootstrap() {
  // โหลด .env ที่รากของ monorepo (ถ้ามี)
  try { process.loadEnvFile(join(__dirname, '../../../.env')); } catch { /* ใช้ env ของระบบ */ }
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  await app.listen(config.port);
  console.log(`TEMBO API listening on http://localhost:${config.port}`);
  for (const w of securityWarnings()) console.warn(`[security] ${w}`);
}

if (require.main === module) bootstrap();
