'use client';
import { useEffect, useState } from 'react';
import { Check, CheckCircle2, Copy, ExternalLink, Gift, Hourglass, Play, Plug, RefreshCw } from 'lucide-react';
import type { ExternalStartResponse, SurveyDetail } from '@tembo/shared';
import { post } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { Button, Card, cx } from '../ui';
import { buildFormScript } from './form-script';

function CopyButton({ text, label }: { text: string; label?: string }) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  return (
    <Button type="button" variant="outline" size="sm"
      onClick={async () => { await navigator.clipboard.writeText(text).catch(() => undefined); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>
      {copied ? <><Check />{t('Copied', 'คัดลอกแล้ว')}</> : <><Copy />{label ?? t('Copy', 'คัดลอก')}</>}
    </Button>
  );
}

/** โหลดข้อมูลใหม่ทุก 5 วินาทีระหว่างรอ (หยุดเมื่อ active เป็น false) */
function usePoll(active: boolean, reload: () => void) {
  useEffect(() => {
    if (!active) return;
    const t = setInterval(reload, 5000);
    return () => clearInterval(t);
  }, [active, reload]);
}

/** ผู้โพสต์: ติดตั้ง Apps Script ใน Google Form เพื่อให้ TEMBO รู้เมื่อมีคนส่งฟอร์ม */
export function ScriptOwnerSetup({ s, reload }: { s: SurveyDetail; reload: () => void }) {
  const { t, lang } = useT();
  const sc = s.script!;
  const connected = !!sc.connectedAt;
  usePoll(!connected, reload);
  const code = buildFormScript(sc.endpoint, sc.secret, lang);

  if (connected) {
    return (
      <Card className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success"><CheckCircle2 className="size-5" /></span>
        <div className="text-sm">
          <p className="font-extrabold">{t('Google Form connected', 'เชื่อม Google Form แล้ว')}</p>
          <p className="text-muted-foreground">{s.rewardMode === 'DRAW'
            ? t('When someone submits the form, TEMBO enters them in the lucky draw automatically. Answers stay in your Google Form.', 'เมื่อมีคนส่งฟอร์ม TEMBO จะให้สิทธิ์ลุ้นรางวัลอัตโนมัติ · คำตอบอยู่ใน Google Form ของคุณ')
            : t('When someone submits the form, TEMBO gives them Coin automatically. Answers stay in your Google Form.', 'เมื่อมีคนส่งฟอร์ม TEMBO จะให้เหรียญอัตโนมัติ · คำตอบอยู่ใน Google Form ของคุณ')}</p>
        </div>
      </Card>
    );
  }
  return (
    <Card className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-coin-soft text-warning"><Plug className="size-5" /></span>
        <div>
          <h3 className="font-extrabold">{t('Last step: connect your Google Form', 'ขั้นสุดท้าย: เชื่อม Google Form กับ TEMBO')}</h3>
          <p className="text-sm text-muted-foreground">{t('A one-time setup, about 3 minutes. Your survey appears in the feed once it is connected.', 'ทำครั้งเดียวประมาณ 3 นาที — ก่อนเชื่อมเสร็จ แบบสอบถามจะยังไม่ขึ้นฟีด')}</p>
        </div>
      </div>
      <ol className="space-y-4 text-sm">
        <SetupStep n={1}>
          {t('Open your form in', 'เปิดฟอร์มของคุณใน')} <a href={formEditUrl(s.externalUrl)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 font-bold text-primary underline">Google Forms<ExternalLink className="size-3.5" /></a>
          {t(' (edit mode) → the ', ' (โหมดแก้ไข) → เมนู ')}<b>⋮</b>{t(' menu at the top right → ', ' มุมขวาบน → ')}<b>{t('Script editor', 'ตัวแก้ไขสคริปต์')}</b>
          {!isEditUrl(s.externalUrl) && <p className="mt-1 text-xs text-muted-foreground">{t('The link opens your form. If you see the answer page, press the pencil ✎ (Edit) at the top right first.', 'ลิงก์จะเปิดฟอร์มของคุณ ถ้าขึ้นเป็นหน้าตอบฟอร์ม ให้กดไอคอนดินสอ ✎ (แก้ไข) มุมขวาบนก่อน')}</p>}
          <span className="mt-2 flex w-fit items-center gap-2 rounded-xl border border-border bg-white px-3 py-1.5 text-xs text-muted-foreground">
            {t('It opens a new tab called', 'จะเปิดแท็บใหม่ชื่อ')}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/apps-script/logo.png" alt="Apps Script" width={140} height={48} className="h-10 w-auto" />
          </span>
        </SetupStep>
        <SetupStep n={2}>
          {t('Delete the existing code, paste this code, then press Save', 'ลบโค้ดเดิมทั้งหมด แล้ววางโค้ดนี้ → กดปุ่มบันทึก')} <Icon src="/apps-script/save.png" alt={t('Save', 'บันทึก')} w={18} h={18} />
          <div className="mt-2 space-y-2">
            <pre className="max-h-40 overflow-auto rounded-xl bg-indigo p-3 text-[11px] leading-relaxed text-white/90">{code}</pre>
            <CopyButton text={code} label={t('Copy code', 'คัดลอกโค้ด')} />
          </div>
        </SetupStep>
        <SetupStep n={3}>
          {t('Make sure the function next to the Run button is ', 'ดูให้ช่องเลือกฟังก์ชันข้างปุ่มเรียกใช้เป็น ')}<code className="rounded bg-lavender-soft px-1.5 font-bold">setup</code>
          {t(', then press', ' แล้วกด')} <RunButton label={t('Run', 'เรียกใช้')} />
          <p className="mt-1 text-xs text-muted-foreground">{t('The script adds a “TEMBO code” question to your form for you.', 'สคริปต์จะเพิ่มคำถาม “รหัส TEMBO” ในฟอร์มให้เอง')}</p>
        </SetupStep>
        <SetupStep n={4}>
          <p>{t('The first time, Google asks you to allow the script. Follow these steps:', 'ครั้งแรก Google จะให้อนุญาตสิทธิ์สคริปต์ ทำตามนี้:')}</p>
          <ol className="mt-2 space-y-1.5 rounded-xl bg-lavender-soft/70 p-3">
            {[
              [t('Review permissions', 'ตรวจสอบสิทธิ์'), t('in the pop-up, then choose your Google account', 'ในหน้าต่างที่เด้งขึ้น แล้วเลือกบัญชี Google ของคุณ')],
              [t('Advanced', 'ขั้นสูง'), t('if you see “Google hasn’t verified this app”', 'ถ้าขึ้นว่า “Google ไม่ได้ยืนยันแอปนี้”')],
              [t('Go to Untitled project (unsafe)', 'ไปที่ โครงการไม่มีชื่อ (ไม่ปลอดภัย)'), t('(the script is your own, so this is fine)', '(สคริปต์เป็นของคุณเอง กดได้ปลอดภัย)')],
              [t('Select all', 'เลือกทั้งหมด'), t('to tick every permission', 'ให้ติ๊กครบทุกสิทธิ์')],
              [t('Continue', 'ดำเนินการต่อ'), ''],
            ].map(([btn, note], k) => (
              <li key={k} className="flex flex-wrap items-center gap-1.5 text-[13px]">
                <span className="w-4 shrink-0 text-xs font-extrabold text-primary">{k + 1}.</span>
                {t('Press', 'กด')}<span className="rounded-md border border-[#c7c9cc] bg-white px-2 py-0.5 text-xs font-bold text-[#1a73e8] shadow-sm">{btn}</span>
                {note && <span className="text-xs text-muted-foreground">{note}</span>}
              </li>
            ))}
          </ol>
          <p className="mt-2 text-xs text-muted-foreground">{t('The script only reads this form and tells TEMBO when someone submits it. If nothing happens after allowing, press Run again.', 'สคริปต์อ่านเฉพาะฟอร์มนี้ และแจ้ง TEMBO เมื่อมีคนส่งฟอร์มเท่านั้น · ถ้าอนุญาตแล้วยังไม่เชื่อม ให้กด “เรียกใช้” อีกครั้ง')}</p>
        </SetupStep>
      </ol>
      <p className="flex items-center gap-2 rounded-xl bg-lavender-soft px-3 py-2.5 text-xs text-muted-foreground">
        <RefreshCw className="size-4 shrink-0 animate-spin text-primary" />{t('Waiting for the script… this page updates by itself once connected.', 'กำลังรอสัญญาณจากสคริปต์… หน้านี้จะอัปเดตเองเมื่อเชื่อมสำเร็จ')}
      </p>
      <p className="text-xs text-muted-foreground">{t('The code contains this survey’s secret key. Do not share it.', 'โค้ดมีรหัสลับของแบบสอบถามนี้ อย่าแชร์ให้คนอื่น')}</p>
    </Card>
  );
}

/** ลิงก์ฟอร์มที่ผู้โพสต์วางไว้: ลิงก์แก้ไข (/forms/d/<id>/…) → เปิดโหมดแก้ไขตรง ๆ · ลิงก์เผยแพร่ (/d/e/…, forms.gle) → เปิดฟอร์มนั้น */
function isEditUrl(url: string | null) {
  return !!url && /^https:\/\/docs\.google\.com\/forms\/(u\/\d+\/)?d\/(?!e\/)[\w-]+/.test(url);
}
function formEditUrl(url: string | null) {
  if (!url) return 'https://docs.google.com/forms';
  const m = url.match(/^(https:\/\/docs\.google\.com\/forms\/(?:u\/\d+\/)?d\/(?!e\/)[\w-]+)/);
  return m ? `${m[1]}/edit` : url;
}

/** รูปปุ่มจริงใน Apps Script วางในบรรทัดข้อความ */
function Icon({ src, alt, w, h }: { src: string; alt: string; w: number; h: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} width={w} height={h} className="mx-0.5 inline-block rounded border border-border bg-white align-middle" style={{ width: w, height: h }} />;
}

/** ปุ่ม ▷ เรียกใช้ / ▷ Run ของ Apps Script (ทำเป็นตัวหนังสือให้เปลี่ยนตามภาษาได้) */
function RunButton({ label }: { label: string }) {
  return (
    <span className="mx-0.5 inline-flex items-center gap-1 rounded border border-border bg-white px-1.5 py-0.5 align-middle text-xs font-medium text-[#3c4043]">
      <Play className="size-3 fill-current" strokeWidth={2.5} />{label}
    </span>
  );
}

function SetupStep({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-lavender text-xs font-extrabold text-primary">{n}</span>
      <div className="min-w-0 flex-1 pt-0.5">{children}</div>
    </li>
  );
}

/** ผู้ตอบ: เปิดฟอร์ม (รหัส TEMBO ใส่ให้แล้ว) → ส่งฟอร์ม → TEMBO รู้เองจากสคริปต์ */
export function ScriptRespond({ s, reload }: { s: SurveyDetail; reload: () => void }) {
  const { t } = useT();
  const [start, setStart] = useState<ExternalStartResponse | null>(s.myStart);
  const [error, setError] = useState('');
  const waiting = !!start && !s.hasResponded;
  usePoll(waiting, reload);
  useEffect(() => { if (s.myStart) setStart(s.myStart); }, [s.myStart]);
  const draw = s.rewardMode === 'DRAW';

  async function open() {
    setError('');
    const tab = window.open('', '_blank'); // เปิดทันทีที่กด กันเบราว์เซอร์บล็อกป๊อปอัป
    try {
      const r = await post<ExternalStartResponse>(`/surveys/${s.id}/start`);
      setStart(r);
      if (tab) { tab.opener = null; tab.location.href = r.url; } else window.location.href = r.url;
    } catch (e) { tab?.close(); setError((e as Error).message); }
  }

  if (s.hasResponded) {
    const title = draw
      ? (s.drawnAt ? (s.myPrizeRank ? t(`You won prize #${s.myPrizeRank}!`, `ได้รางวัลอันดับ ${s.myPrizeRank}!`) : t('Results are out. No prize this time.', 'ประกาศผลแล้ว รอบนี้ยังไม่ได้รางวัล')) : t('You are in the lucky draw', 'ได้สิทธิ์ลุ้นรางวัลแล้ว'))
      : s.rewardPerResponse === 0 ? t('Submitted. Thanks for helping!', 'ส่งแล้ว ขอบคุณที่ช่วยตอบ') : t(`Submitted. You received ${s.rewardPerResponse} Coin`, `ส่งแล้ว ได้รับ ${s.rewardPerResponse} เหรียญ`);
    return (
      <Card className="flex items-start gap-3">
        <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-xl', draw ? 'bg-coin-soft text-warning' : 'bg-success-soft text-success')}>{draw ? <Gift className="size-5" /> : <CheckCircle2 className="size-5" />}</span>
        <div className="text-sm">
          <p className="font-extrabold">{title}</p>
          <p className="text-muted-foreground">{draw && !s.drawnAt
            ? t('Winners are drawn when the survey closes. We will notify you if you win.', 'ระบบจะสุ่มผู้ได้รางวัลตอนปิดแบบสอบถาม และแจ้งเตือนถ้าคุณได้รางวัล')
            : t('Thanks for helping a fellow CMU researcher!', 'ขอบคุณที่ช่วยงานวิจัยของเพื่อนชาว มช.')}</p>
        </div>
      </Card>
    );
  }
  return (
    <Card className="space-y-4">
      <div>
        <h3 className="font-extrabold">{t('Take the survey', 'ตอบแบบสอบถาม')}</h3>
        <p className="text-sm text-muted-foreground">{draw
          ? t(`${s.questionCount} questions · submit the Google Form to enter the lucky draw automatically. No code needed.`, `${s.questionCount} ข้อ · ส่ง Google Form แล้วได้สิทธิ์ลุ้นรางวัลอัตโนมัติ ไม่ต้องกรอกรหัสยืนยัน`)
          : s.rewardPerResponse === 0 ? t(`${s.questionCount} questions · submit the Google Form. No reward, but it counts toward your quests.`, `${s.questionCount} ข้อ · ส่ง Google Form ได้เลย ไม่มีรางวัลแต่นับความคืบหน้าภารกิจ`) : t(`${s.questionCount} questions · submit the Google Form to get ${s.rewardPerResponse} Coin automatically. No code needed.`, `${s.questionCount} ข้อ · ส่ง Google Form แล้วรับ ${s.rewardPerResponse} เหรียญอัตโนมัติ ไม่ต้องกรอกรหัสยืนยัน`)}</p>
      </div>
      <Button type="button" className="w-full" variant={start ? 'outline' : 'primary'} onClick={open}><ExternalLink />{start ? t('Open the survey again', 'เปิดแบบสอบถามอีกครั้ง') : t('Open the survey', 'เปิดแบบสอบถาม')}</Button>
      {start?.code && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-lavender-soft p-3">
          <div>
            <p className="text-xs text-muted-foreground">{t('Your TEMBO code (already filled in the form, do not change it)', 'รหัส TEMBO ของคุณ (ใส่ในฟอร์มให้แล้ว อย่าแก้)')}</p>
            <p className="font-mono text-lg font-extrabold tracking-widest">{start.code}</p>
          </div>
          <CopyButton text={start.code} />
        </div>
      )}
      {waiting && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Hourglass className="size-4 shrink-0 text-primary" />
          {start?.submittedAt ? t('Submission received, checking…', 'ได้รับการส่งแล้ว กำลังตรวจ…') : t('After you submit the form, wait a moment. This page updates by itself (the first time can take up to a minute).', 'ส่งฟอร์มแล้วรอสักครู่ หน้านี้จะอัปเดตเอง (ครั้งแรกอาจใช้เวลาถึง 1 นาที)')}
        </p>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </Card>
  );
}
