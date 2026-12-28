'use client';
import { TERMS_VERSION } from '@tembo/shared';
import { useT } from '@/lib/i18n';

/**
 * ข้อกำหนดการใช้งาน + นโยบายความเป็นส่วนตัว (ไทย/อังกฤษ)
 * แก้เนื้อหาเมื่อไร ให้เปลี่ยน TERMS_VERSION ใน @tembo/shared ด้วย — ผู้ใช้ทุกคนจะต้องยอมรับฉบับใหม่
 */
const SECTIONS: { en: [string, string[]]; th: [string, string[]] }[] = [
  {
    en: ['1. About TEMBO', [
      'TEMBO is a platform for the Chiang Mai University (CMU) community to find research surveys, campus events and tutors. It is a student project and is not an official CMU service.',
      'By creating an account or using TEMBO, you agree to these Terms of Use and the Privacy Policy below. If you do not agree, please do not use TEMBO.',
    ]],
    th: ['1. เกี่ยวกับ TEMBO', [
      'TEMBO เป็นแพลตฟอร์มสำหรับชาวมหาวิทยาลัยเชียงใหม่ (มช.) ใช้ค้นหาแบบสอบถามงานวิจัย กิจกรรมในมหาวิทยาลัย และติวเตอร์ เป็นโครงงานของนักศึกษา ไม่ใช่บริการทางการของมหาวิทยาลัยเชียงใหม่',
      'เมื่อสมัครบัญชีหรือใช้งาน TEMBO ถือว่าคุณยอมรับข้อกำหนดการใช้งานและนโยบายความเป็นส่วนตัวนี้ หากไม่ยอมรับ กรุณาอย่าใช้งาน TEMBO',
    ]],
  },
  {
    en: ['2. Your account', [
      'One person may have one account. Give true information (name, faculty, year, whether you are a student or staff) and keep it up to date.',
      'Keep your password and one-time codes secret. You are responsible for what happens in your account. Tell an admin right away if you think someone else used it.',
      'Verifying a @cmu.ac.th email gives you the blue badge and access to CMU-only features. Do not verify an email that is not yours.',
    ]],
    th: ['2. บัญชีผู้ใช้', [
      'หนึ่งคนมีได้หนึ่งบัญชี กรอกข้อมูลตามจริง (ชื่อ คณะ ชั้นปี สถานะนักศึกษาหรือบุคลากร) และอัปเดตให้เป็นปัจจุบัน',
      'เก็บรหัสผ่านและรหัส OTP เป็นความลับ คุณรับผิดชอบสิ่งที่เกิดขึ้นในบัญชีของคุณ หากสงสัยว่ามีผู้อื่นใช้บัญชี ให้แจ้งแอดมินทันที',
      'การยืนยันอีเมล @cmu.ac.th ทำให้ได้ติ๊กฟ้าและใช้ฟีเจอร์เฉพาะ มช. ได้ ห้ามยืนยันด้วยอีเมลที่ไม่ใช่ของตัวเอง',
    ]],
  },
  {
    en: ['3. Coin', [
      'Coin is a credit used only inside TEMBO. It is not money: it cannot be cashed out or transferred to another person.',
      'You get Coin from the sign-up bonus, answering surveys, checking in at events and completing quests. You can also buy Coin (10 Coin = 1 baht) by uploading a transfer slip, which an admin checks before adding the Coin.',
      'Coin for rewards is held by the system (escrow) until it is paid out. Unpaid Coin is returned according to the Coin rules shown when you post.',
      'Admins may cancel Coin gained by cheating, by mistake or by breaking these terms.',
    ]],
    th: ['3. เหรียญ (Coin)', [
      'เหรียญเป็นเครดิตที่ใช้ได้เฉพาะใน TEMBO ไม่ใช่เงิน แลกคืนเป็นเงินหรือโอนให้ผู้อื่นไม่ได้',
      'ได้รับเหรียญจากโบนัสสมัครสมาชิก การตอบแบบสอบถาม การเช็กอินกิจกรรม และภารกิจ และซื้อเหรียญได้ (10 เหรียญ = 1 บาท) โดยอัปโหลดสลิปโอนเงิน แอดมินตรวจสอบก่อนเติมเหรียญให้',
      'เหรียญรางวัลจะถูกพักไว้ในระบบ (Escrow) จนกว่าจะจ่าย เหรียญที่ไม่ได้จ่ายจะคืนตามกฎเหรียญที่แสดงตอนโพสต์',
      'แอดมินยกเลิกเหรียญที่ได้จากการโกง ความผิดพลาดของระบบ หรือการทำผิดข้อกำหนดได้',
    ]],
  },
  {
    en: ['4. Surveys, events and tutoring', [
      'If you post a survey, event or tutoring service, the information must be true, and you are responsible for it. Research surveys must follow research ethics and tell people how their answers will be used.',
      'Event organizers decide who can join and approve registrations. Check in with the QR code only when you are really at the event. Sharing a QR code so others get Coin without attending is cheating.',
      'Tutoring bookings use Coin held in escrow and are settled according to the booking rules. Meet in safe public places on campus.',
      'Outside forms (such as Google Forms) belong to their owners. TEMBO cannot see what you fill in there.',
    ]],
    th: ['4. แบบสอบถาม กิจกรรม และการติว', [
      'ผู้โพสต์แบบสอบถาม กิจกรรม หรือบริการติว ต้องให้ข้อมูลตามจริงและรับผิดชอบต่อโพสต์นั้น แบบสอบถามงานวิจัยต้องเป็นไปตามจริยธรรมการวิจัย และแจ้งผู้ตอบว่าจะนำคำตอบไปใช้อย่างไร',
      'ผู้จัดกิจกรรมเป็นผู้กำหนดคุณสมบัติและอนุมัติผู้สมัคร เช็กอินด้วย QR เฉพาะเมื่ออยู่ที่งานจริง การส่ง QR ให้ผู้อื่นเช็กอินรับเหรียญโดยไม่ได้มาร่วมงานถือเป็นการโกง',
      'การจองติวใช้เหรียญที่พักไว้ใน Escrow และสรุปผลตามกฎการจอง ควรนัดพบในที่สาธารณะภายในมหาวิทยาลัย',
      'ฟอร์มภายนอก (เช่น Google Forms) เป็นของเจ้าของฟอร์ม TEMBO มองไม่เห็นข้อมูลที่คุณกรอกในฟอร์มนั้น',
    ]],
  },
  {
    en: ['5. Not allowed', [
      'Fake or duplicate accounts, or pretending to be someone else.',
      'Cheating to get Coin, such as fake answers, fake check-ins or working with others to move Coin.',
      'Spam, scams, harassment, hate speech, sexual content, or anything illegal or that breaks someone else’s rights.',
      'Trying to break, overload or get around the security of the system.',
      'Admins may hide content, cancel Coin, or suspend accounts that break these rules.',
    ]],
    th: ['5. สิ่งที่ห้ามทำ', [
      'สร้างบัญชีปลอม บัญชีซ้ำ หรือแอบอ้างเป็นผู้อื่น',
      'โกงเพื่อให้ได้เหรียญ เช่น ตอบแบบสอบถามมั่ว เช็กอินโดยไม่ได้มางาน หรือร่วมมือกันเพื่อโยกย้ายเหรียญ',
      'สแปม หลอกลวง คุกคาม ใช้ถ้อยคำสร้างความเกลียดชัง เนื้อหาทางเพศ หรือสิ่งที่ผิดกฎหมายหรือละเมิดสิทธิ์ผู้อื่น',
      'พยายามเจาะ ทำให้ระบบล่ม หรือหลบเลี่ยงระบบความปลอดภัย',
      'แอดมินซ่อนเนื้อหา ยกเลิกเหรียญ หรือระงับบัญชีที่ทำผิดข้อกำหนดได้',
    ]],
  },
  {
    en: ['6. Privacy: what we collect', [
      'Account: email, @cmu.ac.th email (if verified), password (stored only as a secure hash), name, faculty, year, student/staff status, bio, skills and interests.',
      'Activity: surveys you answer, events you register for and check in to, tutoring bookings, quests, Coin history, chat messages, images you upload (such as covers and transfer slips) and notifications.',
      'Technical: login sessions, language setting, and basic logs used to keep the system secure.',
    ]],
    th: ['6. ความเป็นส่วนตัว: ข้อมูลที่เราเก็บ', [
      'ข้อมูลบัญชี: อีเมล อีเมล @cmu.ac.th (ถ้ายืนยัน) รหัสผ่าน (เก็บเป็นค่าแฮชที่ปลอดภัยเท่านั้น) ชื่อ คณะ ชั้นปี สถานะนักศึกษา/บุคลากร ข้อมูลแนะนำตัว ทักษะ และความสนใจ',
      'ข้อมูลการใช้งาน: แบบสอบถามที่ตอบ กิจกรรมที่ลงทะเบียนและเช็กอิน การจองติว ภารกิจ ประวัติเหรียญ ข้อความแชท รูปที่อัปโหลด (เช่น รูปปก สลิปโอนเงิน) และการแจ้งเตือน',
      'ข้อมูลทางเทคนิค: เซสชันการเข้าสู่ระบบ การตั้งค่าภาษา และบันทึกการทำงานพื้นฐานเพื่อความปลอดภัยของระบบ',
    ]],
  },
  {
    en: ['7. Privacy: how we use and share it', [
      'To run your account, show you surveys and events that match your interests, pay rewards, prevent cheating, and send you notifications and one-time codes.',
      'Event organizers see the name, email, faculty and year of people who register for their events. Survey owners see the answers to their surveys. Other users see your profile only if you allow it in your settings.',
      'We do not sell your data. We use service providers to host the system and send email; they only process data to provide that service.',
      'We keep your data while your account is active, or as long as needed for the purposes above and for resolving disputes.',
    ]],
    th: ['7. ความเป็นส่วนตัว: การใช้และเปิดเผยข้อมูล', [
      'ใช้เพื่อดูแลบัญชี แสดงแบบสอบถามและกิจกรรมที่ตรงกับความสนใจ จ่ายรางวัล ป้องกันการโกง และส่งการแจ้งเตือนกับรหัส OTP',
      'ผู้จัดกิจกรรมเห็นชื่อ อีเมล คณะ และชั้นปีของผู้สมัครกิจกรรมของตน เจ้าของแบบสอบถามเห็นคำตอบของแบบสอบถามตน ผู้ใช้อื่นเห็นโปรไฟล์ของคุณเฉพาะเมื่อคุณเปิดให้ค้นหาได้ในการตั้งค่า',
      'เราไม่ขายข้อมูลของคุณ เราใช้ผู้ให้บริการภายนอกสำหรับโฮสต์ระบบและส่งอีเมล ซึ่งประมวลผลข้อมูลเพื่อให้บริการนั้นเท่านั้น',
      'เราเก็บข้อมูลตราบที่บัญชียังใช้งาน หรือเท่าที่จำเป็นตามวัตถุประสงค์ข้างต้นและเพื่อแก้ไขข้อพิพาท',
    ]],
  },
  {
    en: ['8. Your rights', [
      'Under Thailand’s Personal Data Protection Act B.E. 2562 (PDPA), you can ask to see, copy, correct or delete your data, object to or limit its use, and withdraw consent. Withdrawing consent may mean you can no longer use some or all of TEMBO.',
      'You can edit most of your information on your profile page. For other requests, message an admin in TEMBO chat.',
    ]],
    th: ['8. สิทธิของคุณ', [
      'ตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA) คุณขอเข้าถึง ขอสำเนา แก้ไข หรือลบข้อมูล คัดค้านหรือจำกัดการใช้ข้อมูล และถอนความยินยอมได้ การถอนความยินยอมอาจทำให้ใช้งาน TEMBO บางส่วนหรือทั้งหมดไม่ได้',
      'แก้ไขข้อมูลส่วนใหญ่ได้เองที่หน้าโปรไฟล์ คำขออื่น ๆ ส่งข้อความหาแอดมินผ่านแชทใน TEMBO',
    ]],
  },
  {
    en: ['9. Changes and contact', [
      'We may update these terms. When we do, you will be asked to read and accept the new version before you continue using TEMBO.',
      'TEMBO is provided as is. We try to keep it running and correct, but we cannot promise it will always be available or error-free.',
      'Questions? Message an admin in TEMBO chat.',
    ]],
    th: ['9. การเปลี่ยนแปลงและการติดต่อ', [
      'เราอาจปรับปรุงข้อกำหนดนี้ เมื่อมีการเปลี่ยนแปลง คุณจะต้องอ่านและยอมรับฉบับใหม่ก่อนใช้งานต่อ',
      'TEMBO ให้บริการตามสภาพที่เป็นอยู่ เราพยายามดูแลให้ระบบทำงานได้ถูกต้อง แต่ไม่รับประกันว่าจะใช้งานได้ตลอดเวลาหรือไม่มีข้อผิดพลาด',
      'มีคำถาม ส่งข้อความหาแอดมินผ่านแชทใน TEMBO',
    ]],
  },
];

export function TermsContent() {
  const { lang, t } = useT();
  return (
    <div className="space-y-5 text-sm leading-relaxed">
      <p className="text-xs text-muted-foreground">{t(`Version ${TERMS_VERSION} · Terms of Use and Privacy Policy`, `ฉบับวันที่ ${TERMS_VERSION} · ข้อกำหนดการใช้งานและนโยบายความเป็นส่วนตัว`)}</p>
      {SECTIONS.map((s) => {
        const [title, items] = lang === 'th' ? s.th : s.en;
        return (
          <section key={s.en[0]} className="space-y-1.5">
            <h2 className="text-[15px] font-extrabold text-indigo">{title}</h2>
            <ul className="list-disc space-y-1 pl-5 text-indigo/85">{items.map((x) => <li key={x}>{x}</li>)}</ul>
          </section>
        );
      })}
    </div>
  );
}
