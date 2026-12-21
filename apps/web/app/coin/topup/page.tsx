'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Coins, Download, ImagePlus, LoaderCircle, QrCode, Receipt, ShieldCheck, Trash2 } from 'lucide-react';
import { coinsToBaht, TOPUP_RULES, type TopupItem, type UploadedImage } from '@tembo/shared';
import { api, post } from '@/lib/api';
import { AppShell } from '@/components/shell';
import { Button, Card, cx, ErrorText, fmtDate, Spinner } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { TopupStatusBadge } from '@/components/coin/topup-status';

export default function TopupPage() {
  return <AppShell><Topup /></AppShell>;
}

const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const baht = (n: number) => n.toLocaleString('th-TH', { maximumFractionDigits: 2 });

/** อัปโหลดสลิป (ไม่ครอป · เซิร์ฟเวอร์ย่อ + ลบ EXIF · เปิดดูได้เฉพาะเจ้าของและแอดมิน) */
async function uploadSlip(file: File, retry = true): Promise<UploadedImage> {
  const res = await fetch('/api/images?kind=slip', { method: 'POST', credentials: 'include', headers: { 'Content-Type': file.type || 'image/jpeg' }, body: file });
  if (res.status === 401 && retry) {
    const ok = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' }).then((r) => r.ok).catch(() => false);
    if (ok) return uploadSlip(file, false);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(Array.isArray(body.message) ? body.message[0] : body.message || 'Upload failed');
  return body as UploadedImage;
}

/**
 * เติมเหรียญ 3 ขั้น: เลือกจำนวน → สแกน QR พร้อมเพย์โอนเงิน → แนบสลิป + วันเวลาที่โอน → แอดมินตรวจแล้วเติมให้
 * 10 เหรียญ = 1 บาท · แพ็ก 50/200/500/1000 หรือระบุเองแต่ต้องหาร 10 ลงตัว
 */
function Topup() {
  const { t } = useT();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [coins, setCoins] = useState<number>(200);
  const [custom, setCustom] = useState('');
  const [useCustom, setUseCustom] = useState(false);
  const [history, setHistory] = useState<TopupItem[] | null>(null);
  const top = useRef<HTMLDivElement>(null);

  const load = useCallback(() => api<TopupItem[]>('/topups').then(setHistory).catch(() => setHistory([])), []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [step]);

  const customN = Number(custom);
  const customErr = !useCustom ? '' : !custom ? t('Enter the number of Coin', 'กรอกจำนวนเหรียญ')
    : !Number.isInteger(customN) ? t('Whole numbers only', 'ต้องเป็นจำนวนเต็ม')
      : customN < TOPUP_RULES.MIN_COINS ? t(`At least ${TOPUP_RULES.MIN_COINS} Coin`, `อย่างน้อย ${TOPUP_RULES.MIN_COINS} เหรียญ`)
        : customN > TOPUP_RULES.MAX_COINS ? t(`Up to ${TOPUP_RULES.MAX_COINS.toLocaleString()} Coin`, `ไม่เกิน ${TOPUP_RULES.MAX_COINS.toLocaleString()} เหรียญ`)
          : customN % TOPUP_RULES.COINS_PER_BAHT !== 0 ? t('Must be divisible by 10 (10 Coin = 1 THB)', 'ต้องหาร 10 ลงตัว (10 เหรียญ = 1 บาท)') : '';
  const amount = useCustom ? (customErr ? 0 : customN) : coins;
  const pending = history?.filter((h) => h.status === 'PENDING').length ?? 0;

  return (
    <div ref={top} className="mx-auto max-w-xl scroll-mt-24 space-y-3">
      <Link href="/coin" className="inline-flex items-center gap-1.5 text-sm font-bold text-muted-foreground hover:text-primary"><ArrowLeft className="size-4" />{t('Back to Coin', 'กลับไปหน้าเหรียญ')}</Link>
      <div>
        <h1 className="text-[22px] font-extrabold tracking-tight">{t('Top up Coin', 'เติมเหรียญ')}</h1>
        <p className="text-sm text-muted-foreground">{t('10 Coin = 1 THB · pay by PromptPay, then attach your slip. An admin checks it and adds your Coin.', '10 เหรียญ = 1 บาท · โอนผ่านพร้อมเพย์ แล้วแนบสลิป แอดมินจะตรวจและเติมเหรียญให้')}</p>
      </div>

      {step < 4 && <Steps step={step} />}

      {step === 1 && (
        <Card className="space-y-4 p-5">
          <h2 className="font-extrabold">{t('1. Choose an amount', '1. เลือกจำนวนเหรียญ')}</h2>
          <div className="grid grid-cols-2 gap-2.5">
            {TOPUP_RULES.PACKS.map((n) => {
              const on = !useCustom && coins === n;
              return (
                <button key={n} type="button" aria-pressed={on} onClick={() => { setUseCustom(false); setCoins(n); }}
                  className={cx('flex flex-col items-start gap-1 rounded-2xl border-2 p-4 text-left transition-colors', on ? 'border-primary bg-lavender-soft' : 'border-border bg-card hover:border-primary/40')}>
                  <span className="flex items-center gap-1.5 text-lg font-extrabold"><Coins className="size-5 text-warning" />{n.toLocaleString()}</span>
                  <span className={cx('text-sm font-bold', on ? 'text-primary' : 'text-muted-foreground')}>{t(`${baht(coinsToBaht(n))} THB`, `${baht(coinsToBaht(n))} บาท`)}</span>
                </button>
              );
            })}
          </div>
          <div className={cx('rounded-2xl border-2 p-4 transition-colors', useCustom ? 'border-primary bg-lavender-soft' : 'border-border')}>
            <label className="flex cursor-pointer items-center gap-2 text-sm font-bold">
              <input type="radio" checked={useCustom} onChange={() => setUseCustom(true)} className="accent-primary" />{t('Custom amount', 'ระบุจำนวนเอง')}
            </label>
            <div className="mt-2 flex items-center gap-2">
              <input type="number" inputMode="numeric" min={TOPUP_RULES.MIN_COINS} step={10} value={custom} placeholder={t('e.g. 300', 'เช่น 300')}
                aria-label={t('Number of Coin', 'จำนวนเหรียญ')} aria-invalid={!!customErr || undefined}
                onFocus={() => setUseCustom(true)} onChange={(e) => { setUseCustom(true); setCustom(e.target.value); }}
                className="h-11 w-36 rounded-xl border border-input bg-card px-3 text-base font-bold outline-none focus:border-primary" />
              <span className="text-sm text-muted-foreground">{t('Coin', 'เหรียญ')} = <b className="text-indigo">{useCustom && !customErr ? baht(coinsToBaht(customN)) : '–'}</b> {t('THB', 'บาท')}</span>
            </div>
            {useCustom && customErr && custom && <p className="mt-1.5 text-xs font-bold text-destructive">{customErr}</p>}
            <p className="mt-1.5 text-[11px] text-muted-foreground">{t('Must be divisible by 10', 'ต้องหาร 10 ลงตัว')}</p>
          </div>
          {pending >= TOPUP_RULES.MAX_PENDING && <p className="rounded-xl bg-coin-soft px-3 py-2 text-xs font-bold text-warning-foreground">{t(`You have ${pending} requests waiting for review. Please wait for an admin before sending more.`, `มีคำขอรอตรวจ ${pending} รายการแล้ว รอแอดมินตรวจก่อนส่งเพิ่มนะ`)}</p>}
          <Button className="w-full" disabled={!amount || pending >= TOPUP_RULES.MAX_PENDING} onClick={() => setStep(2)}>
            {amount ? t(`Continue · pay ${baht(coinsToBaht(amount))} THB`, `ถัดไป · โอน ${baht(coinsToBaht(amount))} บาท`) : t('Continue', 'ถัดไป')}
          </Button>
        </Card>
      )}

      {step === 2 && (
        <Card className="space-y-4 p-5">
          <h2 className="font-extrabold">{t('2. Scan to pay', '2. สแกน QR เพื่อโอนเงิน')}</h2>
          <div className="rounded-2xl bg-indigo p-4 text-center text-white">
            <p className="text-sm opacity-80">{t('Transfer exactly', 'โอนเงินจำนวน')}</p>
            <p className="text-[34px] leading-tight font-extrabold">{baht(coinsToBaht(amount))} <span className="text-lg">{t('THB', 'บาท')}</span></p>
            <p className="text-sm text-coin">{t(`for ${amount.toLocaleString()} Coin`, `ได้ ${amount.toLocaleString()} เหรียญ`)}</p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/topup-qr.png" alt={t('TEMBO PromptPay QR code', 'QR พร้อมเพย์สำหรับเติมเหรียญ TEMBO')} className="mx-auto w-full max-w-[320px] rounded-2xl shadow-card" />
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            <li>{t('Open any Thai banking app and scan this QR (or save it and choose “Scan from image”).', 'เปิดแอปธนาคารใดก็ได้ แล้วสแกน QR นี้ (หรือบันทึกรูป แล้วเลือก “สแกนจากรูปภาพ”)')}</li>
            <li>{t(`Type the amount yourself: ${baht(coinsToBaht(amount))} THB.`, `กรอกจำนวนเงินเอง: ${baht(coinsToBaht(amount))} บาท`)}</li>
            <li>{t('Keep the slip. You’ll attach it in the next step.', 'เก็บสลิปไว้ ใช้แนบในขั้นถัดไป')}</li>
          </ol>
          <a href="/topup-qr.png" download="TEMBO-PromptPay.png" className="flex h-11 items-center justify-center gap-2 rounded-xl border border-input text-sm font-bold text-indigo hover:bg-lavender-soft"><Download className="size-4" />{t('Save QR image', 'บันทึกรูป QR')}</a>
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setStep(1)}>{t('Back', 'ย้อนกลับ')}</Button>
            <Button className="flex-1" onClick={() => setStep(3)}>{t('I’ve paid', 'โอนแล้ว ถัดไป')}</Button>
          </div>
        </Card>
      )}

      {step === 3 && <SlipForm coins={amount} onBack={() => setStep(2)} onDone={() => { setStep(4); void load(); }} />}

      {step === 4 && (
        <Card className="space-y-3 p-6 text-center">
          <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-success-soft text-success"><CheckCircle2 className="size-7" /></span>
          <h2 className="text-lg font-extrabold">{t('Sent for review', 'ส่งแจ้งโอนเรียบร้อย')}</h2>
          <p className="text-sm text-muted-foreground">{t(`An admin will check your slip and add ${amount.toLocaleString()} Coin. You’ll get a notification.`, `แอดมินจะตรวจสลิปแล้วเติม ${amount.toLocaleString()} เหรียญให้ และจะมีแจ้งเตือนเมื่อเสร็จ`)}</p>
          <div className="flex gap-2 pt-1">
            <Link href="/coin" className="flex h-11 flex-1 items-center justify-center rounded-xl border border-input text-sm font-bold">{t('Back to Coin', 'กลับหน้าเหรียญ')}</Link>
            <Button className="flex-1" onClick={() => { setStep(1); setCustom(''); }}>{t('Top up again', 'เติมอีกครั้ง')}</Button>
          </div>
        </Card>
      )}

      <p className="flex items-start gap-2 rounded-2xl bg-lavender-soft p-3 text-xs text-indigo">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
        {t('Your slip is only visible to you and TEMBO admins. Coin you buy can’t be cashed out or transferred.', 'สลิปของคุณเห็นได้เฉพาะคุณและแอดมิน TEMBO · เหรียญที่ซื้อแล้วแลกคืนเป็นเงินหรือโอนให้คนอื่นไม่ได้')}
      </p>

      <History items={history} />
    </div>
  );
}

function Steps({ step }: { step: number }) {
  const { t } = useT();
  const labels = [t('Amount', 'จำนวน'), t('Pay', 'โอนเงิน'), t('Slip', 'แนบสลิป')];
  return (
    <ol className="flex items-center gap-2">
      {labels.map((l, i) => (
        <li key={l} className="flex flex-1 items-center gap-2">
          <span className={cx('flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-extrabold', step > i + 1 ? 'bg-success text-white' : step === i + 1 ? 'bg-primary text-white' : 'bg-muted text-muted-foreground')}>{step > i + 1 ? '✓' : i + 1}</span>
          <span className={cx('text-xs font-bold', step === i + 1 ? 'text-indigo' : 'text-muted-foreground')}>{l}</span>
          {i < 2 && <span className="h-0.5 flex-1 rounded bg-border" />}
        </li>
      ))}
    </ol>
  );
}

function SlipForm({ coins, onBack, onDone }: { coins: number; onBack: () => void; onDone: () => void }) {
  const { t } = useT();
  const now = new Date();
  const [date, setDate] = useState(localDate(now));
  const [time, setTime] = useState(localTime(now));
  const [slip, setSlip] = useState<UploadedImage | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tried, setTried] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const minDate = localDate(new Date(Date.now() - TOPUP_RULES.MAX_PAID_DAYS_AGO * 86_400_000));

  async function pick(f?: File | null) {
    if (!f) return;
    setError('');
    if (!f.type.startsWith('image/')) { setError(t('Please choose an image of your slip', 'กรุณาเลือกรูปสลิป')); return; }
    if (f.size > 4 * 1024 * 1024) { setError(t('The slip image must be under 4 MB', 'รูปสลิปต้องไม่เกิน 4 MB')); return; }
    setUploading(true);
    try { setSlip(await uploadSlip(f)); } catch (e) { setError((e as Error).message); } finally { setUploading(false); }
  }

  async function submit() {
    setTried(true); setError('');
    if (!slip || !date || !time) return;
    setBusy(true);
    try {
      await post('/topups', { coins, paidAt: new Date(`${date}T${time}:00`).toISOString(), slipImageId: slip.id });
      onDone();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <Card className="space-y-4 p-5">
      <div>
        <h2 className="font-extrabold">{t('3. Attach your slip', '3. แจ้งโอนและแนบสลิป')}</h2>
        <p className="text-xs text-muted-foreground">{t(`${coins.toLocaleString()} Coin · ${baht(coinsToBaht(coins))} THB`, `${coins.toLocaleString()} เหรียญ · ${baht(coinsToBaht(coins))} บาท`)}</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-[13px] font-bold text-indigo">{t('Transfer date', 'วันที่โอน')}
          <input type="date" value={date} min={minDate} max={localDate(new Date())} onChange={(e) => setDate(e.target.value)} required
            className="h-11 rounded-xl border border-input bg-card px-3 text-sm font-normal text-foreground outline-none focus:border-primary" />
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-bold text-indigo">{t('Transfer time', 'เวลาที่โอน')}
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} required
            className="h-11 rounded-xl border border-input bg-card px-3 text-sm font-normal text-foreground outline-none focus:border-primary" />
        </label>
      </div>
      <p className="-mt-2 text-[11px] text-muted-foreground">{t('Use the date and time shown on your slip', 'ใส่ตามวันเวลาที่อยู่บนสลิป')}</p>

      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
      {slip ? (
        <div className="relative mx-auto w-fit">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={slip.url} alt={t('Your transfer slip', 'สลิปการโอนเงินของคุณ')} className="max-h-[420px] rounded-2xl border border-border shadow-card" />
          <div className="absolute right-2 bottom-2 flex gap-1.5">
            <button type="button" onClick={() => input.current?.click()} className="flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-indigo shadow-card"><ImagePlus className="size-4" />{t('Change', 'เปลี่ยน')}</button>
            <button type="button" onClick={() => setSlip(null)} aria-label={t('Remove slip', 'ลบสลิป')} className="rounded-full bg-white/95 p-1.5 text-destructive shadow-card"><Trash2 className="size-4" /></button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => input.current?.click()} disabled={uploading}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void pick(e.dataTransfer.files?.[0]); }}
          className={cx('flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-[1.5px] border-dashed px-4 py-8 text-center', tried && !slip ? 'border-destructive bg-[#fff5f5]' : 'border-[#cbbcf5] bg-lavender-soft/50 hover:bg-lavender-soft')}>
          {uploading ? <LoaderCircle className="size-7 animate-spin text-primary" /> : <Receipt className="size-7 text-primary" />}
          <span className="text-sm font-extrabold text-indigo">{uploading ? t('Uploading…', 'กำลังอัปโหลด…') : t('Upload your slip', 'อัปโหลดรูปสลิป')}</span>
          <span className="text-[11px] text-muted-foreground">{t('Screenshot or photo of the slip · JPG or PNG up to 4 MB', 'ภาพหน้าจอหรือรูปถ่ายสลิป · JPG หรือ PNG ไม่เกิน 4 MB')}</span>
        </button>
      )}
      {tried && !slip && !error && <p className="text-xs font-bold text-destructive">{t('Attach your transfer slip', 'แนบสลิปการโอนเงิน')}</p>}
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <Button variant="outline" className="flex-1" onClick={onBack} disabled={busy}>{t('Back', 'ย้อนกลับ')}</Button>
        <Button className="flex-1" onClick={submit} disabled={busy || uploading}>{busy ? t('Sending…', 'กำลังส่ง…') : t('Send for review', 'ส่งให้แอดมินตรวจ')}</Button>
      </div>
    </Card>
  );
}

function History({ items }: { items: TopupItem[] | null }) {
  const { t } = useT();
  if (!items) return <Spinner />;
  if (!items.length) return null;
  return (
    <section className="space-y-2 pt-2">
      <h2 className="flex items-center gap-1.5 text-[15px] font-extrabold"><QrCode className="size-4" />{t('My top-ups', 'ประวัติการเติมเหรียญ')}</h2>
      <ul className="divide-y divide-border rounded-2xl bg-card px-3 shadow-card">
        {items.map((h) => (
          <li key={h.id} className="flex items-start gap-3 py-3">
            <a href={h.slipUrl} target="_blank" rel="noreferrer" className="shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={h.slipUrl} alt={t('Slip', 'สลิป')} className="h-14 w-10 rounded-md border border-border object-cover" />
            </a>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold">{t(`${h.coins.toLocaleString()} Coin · ${baht(h.amountBaht)} THB`, `${h.coins.toLocaleString()} เหรียญ · ${baht(h.amountBaht)} บาท`)}</p>
              <p className="text-[11px] text-muted-foreground">{t('Paid', 'โอนเมื่อ')} {fmtDate(h.paidAt)}</p>
              {h.status === 'APPROVED' && h.creditedCoins !== h.coins && <p className="text-[11px] font-bold text-success">{t(`Admin added ${h.creditedCoins?.toLocaleString()} Coin`, `แอดมินเติมให้ ${h.creditedCoins?.toLocaleString()} เหรียญ`)}{h.note ? ` · ${h.note}` : ''}</p>}
              {h.status === 'REJECTED' && h.note && <p className="text-[11px] font-bold text-destructive">{h.note}</p>}
            </div>
            <TopupStatusBadge s={h.status} />
          </li>
        ))}
      </ul>
    </section>
  );
}
