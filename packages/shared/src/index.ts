import { z } from 'zod';

// ───────────────────────── ภาษา (EN / TH) ─────────────────────────
// ข้อความที่สร้างจากเซิร์ฟเวอร์ (error, แจ้งเตือน, ป้าย) เก็บทั้ง 2 ภาษาในสตริงเดียวด้วย bi()
// แล้วเลือกภาษาตอนส่งออกด้วย pick() ตาม cookie tembo_lang (ค่าเริ่มต้น = อังกฤษ)

export const LANGS = ['en', 'th'] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = 'en';
export const LANG_COOKIE = 'tembo_lang';
const BI_SEP = '\u241E';

/** ข้อความ 2 ภาษา */
export const bi = (en: string, th: string) => `${en}${BI_SEP}${th}`;
export const isBi = (s: string) => s.includes(BI_SEP);
export const asLang = (v: unknown): Lang => (v === 'th' ? 'th' : 'en');

/** เลือกภาษาจากข้อความ bi() — ข้อความธรรมดาคืนตามเดิม */
export function pick(s: string, lang: Lang): string {
  const i = s.indexOf(BI_SEP);
  if (i < 0) return s;
  return lang === 'th' ? s.slice(i + BI_SEP.length) : s.slice(0, i);
}

/** pick() ทุกสตริงในอ็อบเจ็กต์/อาร์เรย์ (ใช้กับผลลัพธ์ API ทั้งก้อน) */
export function pickDeep<T>(v: T, lang: Lang): T {
  if (typeof v === 'string') return (isBi(v) ? pick(v, lang) : v) as T;
  if (Array.isArray(v)) return v.map((x) => pickDeep(x, lang)) as T;
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[k] = pickDeep(x, lang);
    return out as T;
  }
  return v;
}

/** วันที่แบบ dd/mm/yyyy (ค.ศ., เวลาไทย) ทั้ง 2 ภาษา */
const DMY = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', day: '2-digit', month: '2-digit', year: 'numeric' });
const HM = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const fmtDMY = (d: Date | string) => DMY.format(new Date(d));
export const fmtDMYTime = (d: Date | string) => `${fmtDMY(d)} ${HM.format(new Date(d))}`;


/** กฎ Coin ที่ใช้ทั้ง Frontend และ Backend (ดู docs/coin-rules.md) */
export const COIN_RULES = {
  SIGNUP_BONUS: 100,
} as const;

export const CMU_EMAIL_DOMAIN = 'cmu.ac.th';

export const FACULTIES = [
  'มนุษยศาสตร์', 'ศึกษาศาสตร์', 'วิจิตรศิลป์', 'สังคมศาสตร์', 'วิทยาศาสตร์', 'วิศวกรรมศาสตร์',
  'แพทยศาสตร์', 'เกษตรศาสตร์', 'ทันตแพทยศาสตร์', 'เภสัชศาสตร์', 'เทคนิคการแพทย์', 'พยาบาลศาสตร์',
  'อุตสาหกรรมเกษตร', 'สัตวแพทยศาสตร์', 'บริหารธุรกิจ', 'เศรษฐศาสตร์', 'สถาปัตยกรรมศาสตร์',
  'การสื่อสารมวลชน', 'รัฐศาสตร์และรัฐประศาสนศาสตร์', 'นิติศาสตร์', 'สาธารณสุขศาสตร์',
  'วิทยาลัยศิลปะ สื่อ และเทคโนโลยี', 'อื่น ๆ',
] as const;

export const INTERESTS = [
  'เทคโนโลยี', 'สุขภาพ', 'ธุรกิจ', 'ศิลปะและการออกแบบ', 'การศึกษา', 'สิ่งแวดล้อม',
  'กีฬา', 'ดนตรี', 'อาสาสมัคร', 'สังคมและวัฒนธรรม', 'วิทยาศาสตร์', 'อาหาร',
] as const;

/**
 * หัวข้อความสนใจแบบละเอียด (หน้า "ปรับแต่งความชอบ" สไตล์ Pinterest)
 * แต่ละหัวข้ออยู่ใต้หมวดหลัก (INTERESTS) — เลือกหัวข้อแล้วได้หมวดหลักอัตโนมัติ · keywords ใช้จับคู่กับชื่อ/รายละเอียดโพสต์ในฟีด
 */
export interface InterestTopic { id: string; en: string; emoji: string; parent: Interest; keywords: string[] }
export type Interest = (typeof INTERESTS)[number];
const T = (id: string, en: string, emoji: string, parent: Interest, keywords: string[] = []): InterestTopic => ({ id, en, emoji, parent, keywords: [id, en.toLowerCase(), ...keywords] });
export const INTEREST_TOPICS: readonly InterestTopic[] = [
  T('เขียนโปรแกรม', 'Coding', '💻', 'เทคโนโลยี', ['programming', 'code', 'โค้ด', 'python', 'java']),
  T('ปัญญาประดิษฐ์ (AI)', 'AI & Machine Learning', '🤖', 'เทคโนโลยี', ['ai', 'machine learning', 'chatgpt', 'เอไอ']),
  T('ข้อมูลและสถิติ', 'Data & Analytics', '📊', 'เทคโนโลยี', ['data', 'ข้อมูล', 'สถิติ', 'analytics']),
  T('เกมและอีสปอร์ต', 'Games & Esports', '🎮', 'เทคโนโลยี', ['game', 'เกม', 'esports']),
  T('แกดเจ็ตและสมาร์ทโฟน', 'Gadgets', '📱', 'เทคโนโลยี', ['gadget', 'มือถือ', 'iphone']),
  T('ความปลอดภัยไซเบอร์', 'Cybersecurity', '🔐', 'เทคโนโลยี', ['security', 'hacking', 'ไซเบอร์']),
  T('หุ่นยนต์และ IoT', 'Robotics & IoT', '🦾', 'เทคโนโลยี', ['robot', 'หุ่นยนต์', 'iot', 'arduino']),
  T('สตาร์ทอัพ', 'Startups', '🚀', 'ธุรกิจ', ['startup', 'pitch', 'นวัตกรรม']),
  T('การตลาดและแบรนด์', 'Marketing', '📣', 'ธุรกิจ', ['marketing', 'การตลาด', 'แบรนด์']),
  T('การลงทุนและการเงิน', 'Investing & Finance', '💹', 'ธุรกิจ', ['ลงทุน', 'หุ้น', 'finance', 'การเงิน', 'คริปโต']),
  T('ขายของออนไลน์', 'E-commerce', '🛍️', 'ธุรกิจ', ['ขายของ', 'shopee', 'ecommerce']),
  T('ฝึกงานและหางาน', 'Internships & Careers', '💼', 'ธุรกิจ', ['ฝึกงาน', 'intern', 'งาน', 'career', 'สมัครงาน']),
  T('กราฟิกดีไซน์', 'Graphic Design', '🎨', 'ศิลปะและการออกแบบ', ['design', 'ออกแบบ', 'กราฟิก']),
  T('UX/UI', 'UX/UI Design', '🖌️', 'ศิลปะและการออกแบบ', ['ux', 'ui', 'figma']),
  T('ถ่ายภาพ', 'Photography', '📷', 'ศิลปะและการออกแบบ', ['photo', 'ถ่ายรูป', 'กล้อง']),
  T('วาดรูปและภาพประกอบ', 'Drawing & Illustration', '✏️', 'ศิลปะและการออกแบบ', ['วาด', 'drawing', 'illustration']),
  T('แฟชั่น', 'Fashion', '👗', 'ศิลปะและการออกแบบ', ['fashion', 'แต่งตัว', 'เสื้อผ้า']),
  T('ภาพยนตร์และซีรีส์', 'Film & Series', '🎬', 'ศิลปะและการออกแบบ', ['หนัง', 'ซีรีส์', 'movie', 'film']),
  T('งานคราฟต์และ DIY', 'Crafts & DIY', '🧶', 'ศิลปะและการออกแบบ', ['diy', 'คราฟต์', 'handmade']),
  T('ออกกำลังกาย', 'Fitness', '🏋️', 'สุขภาพ', ['ฟิตเนส', 'gym', 'ยิม', 'workout']),
  T('สุขภาพจิต', 'Mental Health', '🧠', 'สุขภาพ', ['ความเครียด', 'stress', 'mental', 'จิตใจ']),
  T('การนอนหลับ', 'Sleep', '😴', 'สุขภาพ', ['นอน', 'sleep']),
  T('โภชนาการ', 'Nutrition', '🥗', 'สุขภาพ', ['อาหารสุขภาพ', 'diet', 'nutrition']),
  T('โยคะและสมาธิ', 'Yoga & Mindfulness', '🧘', 'สุขภาพ', ['โยคะ', 'สมาธิ', 'meditation']),
  T('สกินแคร์และความงาม', 'Skincare & Beauty', '💄', 'สุขภาพ', ['สกินแคร์', 'แต่งหน้า', 'beauty', 'skincare']),
  T('ฟุตบอล', 'Football', '⚽', 'กีฬา', ['football', 'บอล']),
  T('บาสเกตบอล', 'Basketball', '🏀', 'กีฬา', ['basketball', 'บาส']),
  T('วิ่ง', 'Running', '🏃', 'กีฬา', ['running', 'มาราธอน', 'run']),
  T('แบดมินตัน', 'Badminton', '🏸', 'กีฬา', ['badminton', 'แบด']),
  T('ว่ายน้ำ', 'Swimming', '🏊', 'กีฬา', ['swim']),
  T('ปั่นจักรยาน', 'Cycling', '🚴', 'กีฬา', ['จักรยาน', 'cycling', 'bike']),
  T('เดินป่าและแคมป์ปิ้ง', 'Hiking & Camping', '🏕️', 'กีฬา', ['เดินป่า', 'แคมป์', 'hiking', 'ดอยสุเทพ']),
  T('เล่นดนตรี', 'Playing Music', '🎸', 'ดนตรี', ['กีตาร์', 'เปียโน', 'วงดนตรี', 'band']),
  T('ร้องเพลง', 'Singing', '🎤', 'ดนตรี', ['ร้องเพลง', 'คาราโอเกะ', 'singing']),
  T('คอนเสิร์ตและเทศกาล', 'Concerts & Festivals', '🎫', 'ดนตรี', ['คอนเสิร์ต', 'concert', 'festival', 'เทศกาล']),
  T('K-pop', 'K-pop', '💜', 'ดนตรี', ['kpop', 'เกาหลี']),
  T('ดนตรีไทย', 'Thai Music', '🪕', 'ดนตรี', ['ดนตรีไทย', 'สะล้อ', 'ซึง']),
  T('คาเฟ่', 'Cafés', '☕', 'อาหาร', ['คาเฟ่', 'กาแฟ', 'cafe', 'coffee']),
  T('สตรีทฟู้ด', 'Street Food', '🍜', 'อาหาร', ['สตรีทฟู้ด', 'ตลาด', 'ของกิน']),
  T('ทำอาหารและขนม', 'Cooking & Baking', '🧁', 'อาหาร', ['ทำอาหาร', 'เบเกอรี่', 'cooking', 'baking']),
  T('อาหารมังสวิรัติ', 'Vegetarian Food', '🥦', 'อาหาร', ['มังสวิรัติ', 'vegan', 'เจ']),
  T('ชานมและเครื่องดื่ม', 'Bubble Tea & Drinks', '🧋', 'อาหาร', ['ชานม', 'ไข่มุก', 'bubble tea']),
  T('ภาษาต่างประเทศ', 'Languages', '🗣️', 'การศึกษา', ['ภาษาอังกฤษ', 'ภาษาจีน', 'ภาษาญี่ปุ่น', 'language', 'ielts', 'toeic']),
  T('ทุนเรียนต่อต่างประเทศ', 'Scholarships & Study Abroad', '🎓', 'การศึกษา', ['ทุน', 'scholarship', 'เรียนต่อ', 'exchange']),
  T('เตรียมสอบ', 'Exam Prep', '📚', 'การศึกษา', ['สอบ', 'exam', 'ติว']),
  T('อ่านหนังสือ', 'Reading', '📖', 'การศึกษา', ['หนังสือ', 'นิยาย', 'reading', 'book']),
  T('งานวิจัย', 'Research', '🔬', 'การศึกษา', ['วิจัย', 'research', 'แบบสอบถาม']),
  T('พัฒนาตัวเอง', 'Self-improvement', '🌱', 'การศึกษา', ['พัฒนาตัวเอง', 'productivity', 'soft skill']),
  T('ลดขยะและรีไซเคิล', 'Zero Waste', '♻️', 'สิ่งแวดล้อม', ['รีไซเคิล', 'ขยะ', 'zero waste']),
  T('ปลูกต้นไม้', 'Gardening', '🪴', 'สิ่งแวดล้อม', ['ต้นไม้', 'ปลูก', 'garden']),
  T('สัตว์และสัตว์เลี้ยง', 'Animals & Pets', '🐶', 'สิ่งแวดล้อม', ['หมา', 'แมว', 'สัตว์เลี้ยง', 'pet']),
  T('พลังงานและโลกร้อน', 'Climate & Energy', '🌍', 'สิ่งแวดล้อม', ['โลกร้อน', 'climate', 'พลังงาน', 'ฝุ่น pm2.5']),
  T('ค่ายอาสา', 'Volunteer Camps', '🏗️', 'อาสาสมัคร', ['ค่ายอาสา', 'ค่าย', 'volunteer']),
  T('สอนน้อง', 'Teaching Kids', '🧒', 'อาสาสมัคร', ['สอนน้อง', 'โรงเรียน', 'teaching']),
  T('บริจาคและการกุศล', 'Charity', '🤝', 'อาสาสมัคร', ['บริจาค', 'charity', 'การกุศล']),
  T('ท่องเที่ยว', 'Travel', '✈️', 'สังคมและวัฒนธรรม', ['เที่ยว', 'travel', 'trip']),
  T('ประเพณีล้านนา', 'Lanna Culture', '🏮', 'สังคมและวัฒนธรรม', ['ล้านนา', 'ยี่เป็ง', 'สงกรานต์', 'ประเพณี']),
  T('ประวัติศาสตร์', 'History', '🏛️', 'สังคมและวัฒนธรรม', ['ประวัติศาสตร์', 'history']),
  T('การเมืองและสังคม', 'Politics & Society', '🗳️', 'สังคมและวัฒนธรรม', ['การเมือง', 'สังคม', 'politics']),
  T('ชมรมและกิจกรรมนักศึกษา', 'Clubs & Student Life', '🎉', 'สังคมและวัฒนธรรม', ['ชมรม', 'club', 'สโมสร', 'รับน้อง']),
  T('ดาราศาสตร์', 'Astronomy', '🔭', 'วิทยาศาสตร์', ['ดาว', 'astronomy', 'อวกาศ']),
  T('การแพทย์', 'Medicine', '🩺', 'วิทยาศาสตร์', ['แพทย์', 'medical', 'โรค']),
  T('เคมีและชีววิทยา', 'Chemistry & Biology', '🧪', 'วิทยาศาสตร์', ['เคมี', 'ชีวะ', 'biology', 'chemistry']),
  T('คณิตศาสตร์', 'Mathematics', '➗', 'วิทยาศาสตร์', ['คณิต', 'math']),
  T('เกษตรและอาหารแห่งอนาคต', 'Agritech', '🌾', 'วิทยาศาสตร์', ['เกษตร', 'agriculture', 'smart farm']),
];
export const topicOf = (id: string) => INTEREST_TOPICS.find((t) => t.id === id);
export const topicLabel = (id: string) => { const t = topicOf(id); return t ? bi(t.en, t.id) : id; };
/** สีพื้นของการ์ดแต่ละหมวด (หน้า Pinterest) */
export const INTEREST_COLOR: Record<Interest, string> = {
  'เทคโนโลยี': '#e6e0ff', 'สุขภาพ': '#ddf5e8', 'ธุรกิจ': '#fff1d6', 'ศิลปะและการออกแบบ': '#ffe0ee', 'การศึกษา': '#dfeeff', 'สิ่งแวดล้อม': '#e2f6d9',
  'กีฬา': '#ffe6d9', 'ดนตรี': '#f1e0ff', 'อาสาสมัคร': '#fde8e8', 'สังคมและวัฒนธรรม': '#fff4c9', 'วิทยาศาสตร์': '#dcf4f7', 'อาหาร': '#ffead1',
};
export const PREFERENCE_TEXT_MAX = 2000;
export const preferencesSchema = z.object({
  interests: z.array(z.enum(INTERESTS)).max(12).default([]),
  topics: z.array(z.string().refine((t) => !!topicOf(t), bi('Unknown topic', 'ไม่รู้จักหัวข้อนี้'))).max(60).default([]),
  preferenceText: z.string().trim().max(PREFERENCE_TEXT_MAX).default(''),
}).refine((v) => v.interests.length + v.topics.length > 0, { message: bi('Choose at least 1 interest', 'เลือกอย่างน้อย 1 ความสนใจ'), path: ['topics'] });
export type PreferencesInput = z.input<typeof preferencesSchema>;

const STOPWORDS = new Set(['และ', 'หรือ', 'ที่', 'ชอบ', 'ฉัน', 'เรา', 'ผม', 'หนู', 'มาก', 'ค่ะ', 'ครับ', 'คะ', 'นะ', 'เป็น', 'มี', 'ได้', 'ใน', 'การ', 'กับ', 'ให้', 'ไป', 'มา', 'จะ', 'ก็', 'แต่', 'ของ', 'อยาก', 'เวลา', 'ช่วง', 'นี้', 'ตอน', 'คือ', 'เรื่อง', 'อะไร', 'แบบ', 'เลย', 'ด้วย', 'หา', 'สาย', 'แถว', 'ไหน', 'บ้าง', 'กำลัง', 'สนใจ', 'อยู่', 'ทุก', 'วัน', 'the', 'and', 'like', 'love', 'with', 'for', 'about', 'really', 'very', 'looking', 'want', 'into']);
/**
 * ดึงคำสำคัญจากข้อความ "บอกเราเกี่ยวกับความชอบของคุณ" (ตัดคำภาษาไทยด้วย Intl.Segmenter) — ใช้จับคู่กับโพสต์ในฟีด
 * (เวอร์ชันแรกใช้คำสำคัญ ต่อไปเปลี่ยนเป็นให้ AI วิเคราะห์ได้โดยไม่ต้องแก้ส่วนอื่น)
 */
export function preferenceKeywords(text: string | null | undefined, max = 40): string[] {
  if (!text?.trim()) return [];
  const out = new Set<string>();
  const Seg = (Intl as unknown as { Segmenter?: new (l: string, o: { granularity: string }) => { segment: (s: string) => Iterable<{ segment: string; isWordLike?: boolean }> } }).Segmenter;
  const words = Seg ? [...new Seg('th', { granularity: 'word' }).segment(text.toLowerCase())].filter((w) => w.isWordLike).map((w) => w.segment) : text.toLowerCase().split(/[\s,.!?;:()"'/]+/);
  // หัวข้อที่ตรงกับข้อความ (เช่นเขียนว่า "ชอบไปคาเฟ่") — คำที่เป็นส่วนของหัวข้อนั้นไม่ต้องแยกนับซ้ำ
  const low = text.toLowerCase();
  const hit = INTEREST_TOPICS.map((t) => ({ t, k: t.keywords.filter((k) => k.length >= 2 && low.includes(k.toLowerCase())) })).filter((x) => x.k.length);
  const covered = hit.flatMap((x) => x.k.map((k) => k.toLowerCase()));
  const topicIds = hit.map((x) => x.t.id);
  for (const w of words) {
    const k = w.trim();
    const thai = /[\u0E00-\u0E7F]/.test(k);
    if (k.length < (thai ? 3 : 2) || STOPWORDS.has(k) || /^\d+$/.test(k) || covered.some((c) => c.includes(k))) continue;
    out.add(k);
    if (out.size + topicIds.length >= max) break;
  }
  return [...topicIds, ...out];
}

/** ชื่อคณะ/ความสนใจเก็บในฐานข้อมูลเป็นภาษาไทย — แสดงผลภาษาอังกฤษด้วยตารางนี้ */
export const FACULTY_EN: Record<(typeof FACULTIES)[number], string> = {
  'มนุษยศาสตร์': 'Humanities', 'ศึกษาศาสตร์': 'Education', 'วิจิตรศิลป์': 'Fine Arts', 'สังคมศาสตร์': 'Social Sciences',
  'วิทยาศาสตร์': 'Science', 'วิศวกรรมศาสตร์': 'Engineering', 'แพทยศาสตร์': 'Medicine', 'เกษตรศาสตร์': 'Agriculture',
  'ทันตแพทยศาสตร์': 'Dentistry', 'เภสัชศาสตร์': 'Pharmacy', 'เทคนิคการแพทย์': 'Associated Medical Sciences', 'พยาบาลศาสตร์': 'Nursing',
  'อุตสาหกรรมเกษตร': 'Agro-Industry', 'สัตวแพทยศาสตร์': 'Veterinary Medicine', 'บริหารธุรกิจ': 'Business Administration',
  'เศรษฐศาสตร์': 'Economics', 'สถาปัตยกรรมศาสตร์': 'Architecture', 'การสื่อสารมวลชน': 'Mass Communication',
  'รัฐศาสตร์และรัฐประศาสนศาสตร์': 'Political Science and Public Administration', 'นิติศาสตร์': 'Law', 'สาธารณสุขศาสตร์': 'Public Health',
  'วิทยาลัยศิลปะ สื่อ และเทคโนโลยี': 'College of Arts, Media and Technology', 'อื่น ๆ': 'Other',
};
export const INTEREST_EN: Record<(typeof INTERESTS)[number], string> = {
  'เทคโนโลยี': 'Technology', 'สุขภาพ': 'Health', 'ธุรกิจ': 'Business', 'ศิลปะและการออกแบบ': 'Art & Design', 'การศึกษา': 'Education',
  'สิ่งแวดล้อม': 'Environment', 'กีฬา': 'Sports', 'ดนตรี': 'Music', 'อาสาสมัคร': 'Volunteering', 'สังคมและวัฒนธรรม': 'Society & Culture',
  'วิทยาศาสตร์': 'Science', 'อาหาร': 'Food',
};
/** ชื่อคณะ 2 ภาษา (ค่าที่ไม่รู้จักคืนตามเดิม) */
export const facultyLabel = (v: string) => (v in FACULTY_EN ? bi(FACULTY_EN[v as keyof typeof FACULTY_EN], v) : v);
export const interestLabel = (v: string) => (v in INTEREST_EN ? bi(INTEREST_EN[v as keyof typeof INTEREST_EN], v) : v);

// ข้อความ error พื้นฐานของ zod เป็น 2 ภาษา (ข้อความที่กำหนดเองใช้ bi() ตรง ๆ)
z.setErrorMap((issue, ctx) => {
  const th = (() => {
    switch (issue.code) {
      case 'invalid_type': return issue.received === 'undefined' ? 'จำเป็นต้องกรอก' : 'รูปแบบข้อมูลไม่ถูกต้อง';
      case 'too_small': return issue.type === 'string' ? `ต้องมีอย่างน้อย ${issue.minimum} ตัวอักษร` : issue.type === 'array' ? `ต้องเลือกอย่างน้อย ${issue.minimum} รายการ` : `ต้องไม่น้อยกว่า ${issue.minimum}`;
      case 'too_big': return issue.type === 'string' ? `ยาวได้ไม่เกิน ${issue.maximum} ตัวอักษร` : issue.type === 'array' ? `เลือกได้ไม่เกิน ${issue.maximum} รายการ` : `ต้องไม่เกิน ${issue.maximum}`;
      case 'invalid_enum_value': return 'กรุณาเลือกจากรายการ';
      case 'invalid_string': return 'รูปแบบไม่ถูกต้อง';
      case 'invalid_date': return 'วันที่ไม่ถูกต้อง';
      default: return 'ข้อมูลไม่ถูกต้อง';
    }
  })();
  return { message: bi(ctx.defaultError, th) };
});

const email = z.string().trim().toLowerCase().email(bi('Invalid email address', 'อีเมลไม่ถูกต้อง')).max(254);
/** ลิงก์ https เท่านั้น */
export const httpsUrlSchema = z.string().trim().max(500).url(bi('Invalid link', 'ลิงก์ไม่ถูกต้อง')).refine((u) => u.startsWith('https://'), bi('Link must start with https://', 'ลิงก์ต้องขึ้นต้นด้วย https://'));
/** รูปที่อัปโหลดเข้า TEMBO: เก็บในฐานข้อมูล เรียกผ่าน /api/images/:id */
export const IMAGE_RULES = {
  /** รูปปก: สัดส่วน 16:9 ขนาดมาตรฐาน 1600×900 */
  COVER_WIDTH: 1600, COVER_HEIGHT: 900,
  /** ไฟล์ที่เลือกจากเครื่องได้ไม่เกิน (ก่อนครอป) */
  MAX_SOURCE_MB: 20,
  /** ไฟล์ที่ส่งขึ้นเซิร์ฟเวอร์หลังครอปไม่เกิน */
  MAX_UPLOAD_BYTES: 4 * 1024 * 1024,
  /** อัปโหลดได้ไม่เกิน … รูป / ชั่วโมง / คน */
  MAX_PER_HOUR: 30,
  QUALITY: 82,
} as const;
export const IMAGE_PATH_RE = /^\/api\/images\/[a-z0-9]{20,40}$/;
/** ลิงก์รูปปก: https://… หรือรูปที่อัปโหลดเข้า TEMBO (/api/images/…) */
export const isCoverUrl = (u: string) => IMAGE_PATH_RE.test(u.trim()) || /^https:\/\/\S+\.\S+/.test(u.trim());
export const coverUrlSchema = z.string().trim().max(500).refine((u) => isCoverUrl(u), bi('Upload an image or paste a link that starts with https://', 'อัปโหลดรูป หรือวางลิงก์ที่ขึ้นต้นด้วย https://'));
export interface UploadedImage { id: string; url: string; width: number; height: number; size: number }

const otpCode = z.string().trim().regex(/^\d{6}$/, bi('The code must be 6 digits', 'รหัส OTP ต้องเป็นตัวเลข 6 หลัก'));

/**
 * รหัสผ่าน: 8–72 ตัว มีตัวพิมพ์เล็ก ตัวพิมพ์ใหญ่ ตัวเลข และอักขระพิเศษ (ล็อกอิน = อีเมล + รหัสผ่าน + OTP ทุกครั้ง)
 */
export const PASSWORD_RULES = { MIN: 8, MAX: 72, MAX_FAILS: 5, LOCK_MINUTES: 15 } as const;
export const passwordSchema = z.string()
  .min(PASSWORD_RULES.MIN, bi(`At least ${PASSWORD_RULES.MIN} characters`, `อย่างน้อย ${PASSWORD_RULES.MIN} ตัวอักษร`))
  .max(PASSWORD_RULES.MAX, bi(`At most ${PASSWORD_RULES.MAX} characters`, `ไม่เกิน ${PASSWORD_RULES.MAX} ตัวอักษร`))
  .refine((v) => /[a-z]/.test(v), bi('Add a lowercase letter (a–z)', 'ต้องมีตัวพิมพ์เล็ก (a–z)'))
  .refine((v) => /[A-Z]/.test(v), bi('Add an uppercase letter (A–Z)', 'ต้องมีตัวพิมพ์ใหญ่ (A–Z)'))
  .refine((v) => /\d/.test(v), bi('Add a number (0–9)', 'ต้องมีตัวเลข (0–9)'))
  .refine((v) => /[^A-Za-z0-9\s]/.test(v), bi('Add a special character such as ! @ # $ %', 'ต้องมีอักขระพิเศษ เช่น ! @ # $ %'));
/** ขอ OTP: บัญชีที่มีรหัสผ่านต้องส่ง password มาด้วย · reset = ลืมรหัสผ่าน (ยืนยันอีเมลแล้วตั้งรหัสใหม่) */
/** signin = เข้าสู่ระบบบัญชีเดิมเท่านั้น (ไม่สร้างบัญชี) · signup = สมัครใหม่ (อีเมลต้องยังไม่มีบัญชี) · ไม่ส่ง = แบบเดิม */
export const AUTH_MODES = ['signin', 'signup'] as const;
export type AuthMode = (typeof AUTH_MODES)[number];
export const requestOtpSchema = z.object({ email, password: z.string().max(200).optional(), reset: z.boolean().optional(), mode: z.enum(AUTH_MODES).optional() });
export const verifyOtpSchema = z.object({
  email,
  code: otpCode,
  referralCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6}$/).optional(),
  /** ได้จากขั้นรหัสผ่าน (ผ่านรหัสผ่านแล้ว) — ใช้ได้ 10 นาที */
  ticket: z.string().max(2000).optional(),
  reset: z.boolean().optional(),
  mode: z.enum(AUTH_MODES).optional(),
});
export interface RequestOtpResponse {
  /** true = บัญชีนี้มีรหัสผ่าน ต้องกรอกรหัสผ่านก่อน (ยังไม่ได้ส่ง OTP) */
  needsPassword: boolean;
  otpSent: boolean;
  ticket?: string;
  /** รหัสหมดอายุใน (นาที) · ขอรหัสใหม่ได้อีกใน (วินาที) */
  expiresInMin?: number;
  resendInSec?: number;
}
export const setPasswordSchema = z.object({ password: passwordSchema, currentPassword: z.string().max(200).optional() });
export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(50),
  faculty: z.enum(FACULTIES),
  studyYear: z.number().int().min(1).max(8),
  /** ตั้งค่าที่หน้า "ปรับแต่งความชอบ" (PATCH /me/preferences) — ส่งมาด้วยก็ได้ (เข้ากันกับของเดิม) */
  interests: z.array(z.enum(INTERESTS)).max(12).optional(),
  bio: z.string().trim().max(300).optional(),
  major: z.string().trim().max(80).optional(),
  skills: z.array(z.string().trim().min(1).max(24)).max(8).optional(),
  discoverable: z.boolean().optional(),
  memberType: z.enum(['STUDENT', 'STAFF']).optional(),
});
export const MEMBER_TYPES = ['STUDENT', 'STAFF'] as const;
export type MemberType = (typeof MEMBER_TYPES)[number];
export const MEMBER_TYPE_LABEL: Record<MemberType, string> = { STUDENT: bi('Student', 'นักศึกษา'), STAFF: bi('Staff / faculty member', 'บุคลากร / อาจารย์') };

/** ฉบับของข้อกำหนดการใช้งาน + นโยบายความเป็นส่วนตัว — เปลี่ยนเนื้อหาเมื่อไร เปลี่ยนเลขนี้ ทุกคนต้องยอมรับใหม่ */
export const TERMS_VERSION = '2026-12-28';
export const acceptTermsSchema = z.object({ version: z.literal(TERMS_VERSION, { errorMap: () => ({ message: bi('Please reload the page and read the latest terms', 'กรุณาโหลดหน้าใหม่แล้วอ่านข้อกำหนดฉบับล่าสุด') }) }) });
export const requestCmuEmailSchema = z.object({
  cmuEmail: email.refine((e) => e.endsWith(`@${CMU_EMAIL_DOMAIN}`), bi('Must be a @cmu.ac.th email', 'ต้องเป็นอีเมล @cmu.ac.th')),
});
export const verifyCmuEmailSchema = z.object({ code: otpCode });

export type RequestOtpInput = z.infer<typeof requestOtpSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type RequestCmuEmailInput = z.infer<typeof requestCmuEmailSchema>;
export type VerifyCmuEmailInput = z.infer<typeof verifyCmuEmailSchema>;

export interface MeResponse {
  id: string;
  email: string;
  displayName: string | null;
  faculty: string | null;
  studyYear: number | null;
  interests: string[];
  /** หัวข้อละเอียดที่เลือก (INTEREST_TOPICS) */
  interestTopics: string[];
  /** "บอกเราเกี่ยวกับความชอบของคุณ" */
  preferenceText: string | null;
  /** ตั้งค่าโปรไฟล์ครบ (ชื่อ คณะ ชั้นปี) */
  profileDone: boolean;
  /** ตั้งรหัสผ่านแล้ว (บังคับทุกคน) */
  hasPassword: boolean;
  bio: string | null;
  major: string | null;
  skills: string[];
  discoverable: boolean;
  cmuEmail: string | null;
  cmuVerified: boolean;
  role: 'MEMBER' | 'ADMIN';
  /** สิทธิ์โพสต์เนื้อหาทางการ (แอดมินมอบให้) */
  canPostUniversity: boolean;
  canPostFaculty: boolean;
  referralCode: string;
  onboarded: boolean;
  /** ยอมรับข้อกำหนด/นโยบายฉบับปัจจุบันแล้ว */
  termsAccepted: boolean;
  memberType: MemberType;
  balance: number;
  stats: { responses: number; surveysPosted: number; coinEarned: number; eventsJoined: number; eventsCheckedIn: number };
}

// ───────────────────────── แบบสอบถาม + Escrow (ขั้นที่ 2) ─────────────────────────

export interface SurveyBand { maxQuestions: number; minReward: number; suggestedReward: number; postFee: number }

/** ตารางตามจำนวนข้อ — นโยบายใหม่ใช้แค่ suggestedReward เป็นค่าแนะนำ (ไม่มีรางวัลขั้นต่ำ, ค่าโพสต์มาจาก PlatformSettings) */
export const SURVEY_BANDS: readonly SurveyBand[] = [
  { maxQuestions: 10, minReward: 2, suggestedReward: 5, postFee: 10 },
  { maxQuestions: 20, minReward: 4, suggestedReward: 10, postFee: 20 },
  { maxQuestions: 30, minReward: 6, suggestedReward: 15, postFee: 30 },
  { maxQuestions: 40, minReward: 8, suggestedReward: 20, postFee: 40 },
  { maxQuestions: 50, minReward: 10, suggestedReward: 25, postFee: 50 },
];

export const SURVEY_RULES = {
  MAX_QUESTIONS: 50,
  MAX_REWARD: 1000,
  MAX_QUOTA: 1000,
  MAX_DURATION_DAYS: 60,
} as const;

export function surveyBand(questionCount: number): SurveyBand | null {
  if (!Number.isInteger(questionCount) || questionCount < 1) return null;
  return SURVEY_BANDS.find((b) => questionCount <= b.maxQuestions) ?? null;
}

export interface SurveyQuote {
  band: SurveyBand;
  targetPool: number;
  postFee: number;
  /** เหรียญที่ขอสนับสนุนจากแอดมิน (Request Support) — 0 = ไม่ขอ */
  subsidyAmount: number;
  /** ผู้โพสต์ลงได้สูงสุดเท่านี้ (ส่วนที่เหลือให้แอดมิน/เพื่อนเติม) */
  maxOwnerContribution: number;
  /** ต้องลงอย่างน้อยพอจ่าย 1 คน (ไม่มีรางวัล = 0) */
  minOwnerContribution: number;
}

/**
 * คำนวณค่าใช้จ่ายของแบบสอบถาม — ใช้ทั้งหน้าเว็บ (แสดงผล) และ API (ตัดสินจริง)
 * นโยบายใหม่: ไม่มีรางวัลขั้นต่ำ (ให้ 0 ได้) · ค่าโพสต์มาจากโควตาโพสต์ฟรีรายเดือน (postingAllowance) · ขอสนับสนุนจากแอดมินได้
 */
export function quoteSurvey(i: { questionCount: number; rewardPerResponse: number; quota: number; postFee: number; supportAmount?: number; prizes?: number[] }): SurveyQuote | null {
  const band = surveyBand(i.questionCount);
  if (!band) return null;
  const draw = !!i.prizes?.length;
  // สุ่มจับรางวัล: ยอดรวม = ผลรวมรางวัลทุกอันดับ และต้องลงครบตั้งแต่แรก (ไม่รอเพื่อนเติม)
  const targetPool = draw ? i.prizes!.reduce((a, b) => a + b, 0) : i.rewardPerResponse * i.quota;
  const subsidyAmount = Math.max(0, Math.min(i.supportAmount ?? 0, targetPool));
  const rest = targetPool - subsidyAmount;
  return {
    band,
    targetPool,
    postFee: i.postFee,
    subsidyAmount,
    maxOwnerContribution: rest,
    minOwnerContribution: targetPool === 0 ? 0 : draw ? rest : Math.min(i.rewardPerResponse, rest),
  };
}

const coin = (max: number) => z.number({ invalid_type_error: bi('Must be a number', 'ต้องเป็นตัวเลข') }).int(bi('Must be a whole number', 'ต้องเป็นจำนวนเต็ม')).min(1).max(max);
/** รางวัลต่อคน: 0 = ไม่มีรางวัล (นโยบายใหม่ไม่มีขั้นต่ำ) */
const rewardCoin = (max: number) => z.number({ invalid_type_error: bi('Must be a number', 'ต้องเป็นตัวเลข') }).int(bi('Must be a whole number', 'ต้องเป็นจำนวนเต็ม')).min(0).max(max);

// ───────────────────────── คำถาม / คำตอบ (ขั้นที่ 3) ─────────────────────────

export const QUESTION_TYPES = ['SINGLE_CHOICE', 'MULTI_CHOICE', 'SHORT_TEXT', 'LONG_TEXT', 'SCALE'] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];
export const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  SINGLE_CHOICE: bi('Single choice', 'เลือกได้ 1 ข้อ'),
  MULTI_CHOICE: bi('Multiple choice', 'เลือกได้หลายข้อ'),
  SHORT_TEXT: bi('Short text', 'ข้อความสั้น'),
  LONG_TEXT: bi('Long text', 'ข้อความยาว'),
  SCALE: bi('Rating scale', 'มาตรวัด (คะแนน)'),
};
export const QUESTION_RULES = { MAX_OPTIONS: 10, SCALES: [5, 7, 10] as const, SHORT_TEXT_MAX: 300, LONG_TEXT_MAX: 3000 };
export const isChoice = (t: QuestionType) => t === 'SINGLE_CHOICE' || t === 'MULTI_CHOICE';

export const questionInputSchema = z.object({
  type: z.enum(QUESTION_TYPES),
  title: z.string().trim().min(1, bi('Enter the question', 'กรอกคำถาม')).max(300),
  required: z.boolean().default(true),
  options: z.array(z.string().trim().min(1, bi('Options cannot be empty', 'ตัวเลือกห้ามว่าง')).max(200)).max(QUESTION_RULES.MAX_OPTIONS).default([]),
  scaleMax: z.number().int().optional(),
  minLabel: z.string().trim().max(50).optional(),
  maxLabel: z.string().trim().max(50).optional(),
}).superRefine((q, ctx) => {
  if (isChoice(q.type) && q.options.length < 2) ctx.addIssue({ code: 'custom', path: ['options'], message: bi('Choice questions need at least 2 options', 'คำถามแบบเลือกตอบต้องมีอย่างน้อย 2 ตัวเลือก') });
  if (isChoice(q.type) && new Set(q.options).size !== q.options.length) ctx.addIssue({ code: 'custom', path: ['options'], message: bi('Options must be unique', 'ตัวเลือกซ้ำกัน') });
  if (q.type === 'SCALE' && !QUESTION_RULES.SCALES.includes(q.scaleMax as 5)) ctx.addIssue({ code: 'custom', path: ['scaleMax'], message: bi('Scale must be 5, 7 or 10 points', 'มาตรวัดต้องเป็น 5, 7 หรือ 10 คะแนน') });
});
export type QuestionInput = z.infer<typeof questionInputSchema>;

export interface Question {
  id: string;
  order: number;
  type: QuestionType;
  title: string;
  required: boolean;
  options: string[];
  scaleMax: number | null;
  minLabel: string | null;
  maxLabel: string | null;
}

/** คำตอบต่อข้อ: เลือก 1 ข้อ = index, เลือกหลายข้อ = index[], ข้อความ = string, มาตรวัด = 1..scaleMax */
export type AnswerValue = number | number[] | string;
export type Answers = Record<string, AnswerValue>;

export const submitAnswersSchema = z.object({
  answers: z.record(z.string(), z.union([z.number().int(), z.array(z.number().int()).max(QUESTION_RULES.MAX_OPTIONS), z.string().max(QUESTION_RULES.LONG_TEXT_MAX)])),
});
export type SubmitAnswersInput = z.infer<typeof submitAnswersSchema>;

const isBlank = (v: AnswerValue | undefined) => v === undefined || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && v.length === 0);

/**
 * ตรวจคำตอบเทียบกับคำถาม — คืน { questionId: ข้อความผิดพลาด } (ว่าง = ผ่าน)
 * ใช้ทั้งหน้าเว็บ (แจ้งก่อนส่ง) และ API (ตัดสินจริง) และคืนคำตอบที่ทำความสะอาดแล้ว
 */
export function validateAnswers(questions: Pick<Question, 'id' | 'type' | 'required' | 'options' | 'scaleMax'>[], answers: Answers) {
  const errors: Record<string, string> = {};
  const clean: Answers = {};
  const known = new Set(questions.map((q) => q.id));
  for (const key of Object.keys(answers)) if (!known.has(key)) errors[key] = bi('Unknown question', 'ไม่มีคำถามนี้');
  for (const q of questions) {
    const v = answers[q.id];
    if (isBlank(v)) { if (q.required) errors[q.id] = bi('This question is required', 'ต้องตอบข้อนี้'); continue; }
    switch (q.type) {
      case 'SINGLE_CHOICE':
        if (typeof v !== 'number' || v < 0 || v >= q.options.length) errors[q.id] = bi('Choose one of the options', 'เลือกตัวเลือกที่มีอยู่');
        else clean[q.id] = v;
        break;
      case 'MULTI_CHOICE': {
        const arr = Array.isArray(v) ? [...new Set(v)].sort((a, b) => a - b) : null;
        if (!arr || arr.some((i) => i < 0 || i >= q.options.length)) errors[q.id] = bi('Choose one of the options', 'เลือกตัวเลือกที่มีอยู่');
        else clean[q.id] = arr;
        break;
      }
      case 'SHORT_TEXT':
      case 'LONG_TEXT': {
        const max = q.type === 'SHORT_TEXT' ? QUESTION_RULES.SHORT_TEXT_MAX : QUESTION_RULES.LONG_TEXT_MAX;
        if (typeof v !== 'string') errors[q.id] = bi('Must be text', 'ต้องเป็นข้อความ');
        else if (v.trim().length > max) errors[q.id] = bi(`Up to ${max} characters`, `ยาวได้ไม่เกิน ${max} ตัวอักษร`);
        else clean[q.id] = v.trim();
        break;
      }
      case 'SCALE':
        if (typeof v !== 'number' || v < 1 || v > (q.scaleMax ?? 5)) errors[q.id] = bi(`Rate 1–${q.scaleMax ?? 5}`, `ให้คะแนน 1–${q.scaleMax ?? 5}`);
        else clean[q.id] = v;
        break;
    }
  }
  return { ok: Object.keys(errors).length === 0, errors, clean };
}

export const SURVEY_MODES = ['IN_APP', 'EXTERNAL'] as const;
export type SurveyMode = (typeof SURVEY_MODES)[number];

/** แบบสอบถามลิงก์ภายนอก (ขั้นที่ 4.5) */
export const EXTERNAL_SURVEY_RULES = {
  /** ต้องเปิดฟอร์มก่อนกี่วินาทีจึงกรอกรหัสยืนยันได้ */
  MIN_SECONDS: 30,
  /** กรอกรหัสผิดได้กี่ครั้ง */
  MAX_ATTEMPTS: 5,
} as const;

/** หมวดของแบบสอบถาม (Figma: Create Information → Category) */
export const SURVEY_CATEGORIES = {
  EDUCATION: bi('Education', 'การศึกษา'), HEALTH: bi('Health', 'สุขภาพ'), TECHNOLOGY: bi('Technology', 'เทคโนโลยี'),
  SOCIAL: bi('Society & Behavior', 'สังคมและพฤติกรรม'), BUSINESS: bi('Business & Marketing', 'ธุรกิจและการตลาด'),
  ENVIRONMENT: bi('Environment', 'สิ่งแวดล้อม'), ARTS: bi('Art & Design', 'ศิลปะและการออกแบบ'), OTHER: bi('Other', 'อื่น ๆ'),
} as const;
export type SurveyCategory = keyof typeof SURVEY_CATEGORIES;
const CATEGORY_KEYS = Object.keys(SURVEY_CATEGORIES) as [SurveyCategory, ...SurveyCategory[]];

/** เวลาทำโดยประมาณ — เก็บค่าสูงสุดของช่วงเป็นนาที */
export const EST_MINUTES = [
  { value: 3, label: bi('Under 3 min', 'ไม่เกิน 3 นาที') }, { value: 5, label: bi('3–5 min', '3–5 นาที') }, { value: 10, label: bi('5–10 min', '5–10 นาที') },
  { value: 15, label: bi('10–15 min', '10–15 นาที') }, { value: 30, label: bi('15–30 min', '15–30 นาที') }, { value: 60, label: bi('Over 30 min', 'มากกว่า 30 นาที') },
] as const;
export const estMinutesLabel = (m: number | null | undefined) => EST_MINUTES.find((e) => e.value === m)?.label ?? null;

export const STUDY_YEARS = [1, 2, 3, 4, 5, 6] as const;

export const REWARD_MODES = ['EQUAL', 'DRAW'] as const;
export type RewardMode = (typeof REWARD_MODES)[number];
export const REWARD_MODE_LABEL: Record<RewardMode, string> = { EQUAL: bi('Same for everyone', 'ทุกคนได้เท่ากัน'), DRAW: bi('Lucky draw', 'สุ่มจับรางวัล') };
export const DRAW_RULES = { MAX_PRIZES: 10, MAX_PRIZE: 10_000 } as const;

/** วิธีตรวจว่าส่งฟอร์มภายนอกแล้ว: CODE = รหัสเดียวหน้าขอบคุณ (แบบเก่า), SCRIPT = Apps Script ส่งผลอัตโนมัติ */
export const EXTERNAL_VERIFY = ['CODE', 'SCRIPT'] as const;
export type ExternalVerify = (typeof EXTERNAL_VERIFY)[number];

/** สคริปต์ใช้คำนี้สร้างลิงก์กรอกล่วงหน้า เพื่อบอก TEMBO ว่าช่องรหัสคือ entry ไหน */
export const PREFILL_PLACEHOLDER = 'TEMBO';
/** รหัส TEMBO เฉพาะผู้ตอบ เช่น TB7K2M9QXA */
export const TEMBO_CODE_RE = /^TB[A-Z0-9]{8}$/;

/** ลิงก์ Google Form ทั่วไป: docs.google.com/forms/… หรือ forms.gle/… (ไม่ต้องมีอะไรพิเศษ) */
export function isGoogleFormUrl(raw: string) {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return false; }
  if (u.protocol !== 'https:') return false;
  if (u.hostname === 'forms.gle') return u.pathname.length > 1;
  return u.hostname === 'docs.google.com' && /^\/forms\/(u\/\d+\/)?d\//.test(u.pathname);
}

/**
 * แยกลิงก์กรอกล่วงหน้าที่สคริปต์ส่งมา → ลิงก์ฟอร์ม + ชื่อช่อง entry ของคำถามรหัส TEMBO
 * รองรับ https://docs.google.com/forms/d/e/<id>/viewform?usp=pp_url&entry.123=TEMBO
 */
export function parseGoogleFormPrefill(raw: string): { formUrl: string; entryId: string } | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.hostname !== 'docs.google.com' || !/^\/forms\/(u\/\d+\/)?d\/(e\/)?[\w-]+\/viewform$/.test(u.pathname)) return null;
  const entry = [...u.searchParams.entries()].find(([k, v]) => /^entry\.\d+$/.test(k) && v.trim().toUpperCase() === PREFILL_PLACEHOLDER);
  if (!entry) return null;
  return { formUrl: `${u.origin}${u.pathname}`, entryId: entry[0] };
}

export const createSurveySchema = z.object({
  title: z.string().trim().min(3, bi('Title needs at least 3 characters', 'ชื่ออย่างน้อย 3 ตัวอักษร')).max(150),
  description: z.string().trim().max(2000).optional(),
  mode: z.enum(SURVEY_MODES).default('IN_APP'),
  tags: z.array(z.enum(INTERESTS)).max(5, bi('Choose up to 5 tags', 'เลือกได้ไม่เกิน 5 หัวข้อ')).default([]),
  questions: z.array(questionInputSchema).max(SURVEY_RULES.MAX_QUESTIONS, bi(`Up to ${SURVEY_RULES.MAX_QUESTIONS} questions`, `ไม่เกิน ${SURVEY_RULES.MAX_QUESTIONS} คำถาม`)).default([]),
  /** EXTERNAL เท่านั้น */
  externalUrl: httpsUrlSchema.optional(),
  /** EXTERNAL เท่านั้น: จำนวนข้อในฟอร์มภายนอก (ใช้คิดรางวัลขั้นต่ำและค่าโพสต์) */
  externalQuestionCount: z.number().int().min(1).max(SURVEY_RULES.MAX_QUESTIONS, bi(`Up to ${SURVEY_RULES.MAX_QUESTIONS} questions`, `ไม่เกิน ${SURVEY_RULES.MAX_QUESTIONS} ข้อ`)).optional(),
  rewardPerResponse: rewardCoin(SURVEY_RULES.MAX_REWARD),
  quota: coin(SURVEY_RULES.MAX_QUOTA),
  closesAt: z.coerce.date(),
  ownerContribution: z.number().int().min(0),
  /** Request Support: เหรียญที่ขอให้แอดมินสนับสนุน (0 = ไม่ขอ) — แอดมินอนุมัติ/ปฏิเสธ/ปรับจำนวนได้ */
  supportAmount: z.number().int().min(0).default(0),
  supportReason: z.string().trim().max(500).optional().default(''),
  category: z.enum(CATEGORY_KEYS).optional(),
  estMinutes: z.number().int().refine((m) => EST_MINUTES.some((e) => e.value === m), bi('Choose a completion time from the list', 'เลือกเวลาทำจากรายการ')).optional(),
  eligibleFaculties: z.array(z.enum(FACULTIES)).max(FACULTIES.length).default([]),
  eligibleYears: z.array(z.number().int().min(1).max(8)).max(8).default([]),
  /** true = เฉพาะนักศึกษา มช. ที่ยืนยันตัวตนแล้วตอบได้ */
  verifiedOnly: z.boolean().default(false),
  rewardMode: z.enum(REWARD_MODES).default('EQUAL'),
  /** DRAW: รางวัลอันดับ 1, 2, 3, … */
  prizes: z.array(z.number().int().min(1).max(DRAW_RULES.MAX_PRIZE)).max(DRAW_RULES.MAX_PRIZES, bi(`Up to ${DRAW_RULES.MAX_PRIZES} prizes`, `ไม่เกิน ${DRAW_RULES.MAX_PRIZES} รางวัล`)).default([]),
  /** EXTERNAL: วิธีตรวจการส่ง */
  externalVerify: z.enum(EXTERNAL_VERIFY).default('CODE'),
  /** รูปปก (ลิงก์ https) — ไม่บังคับ */
  coverUrl: z.union([coverUrlSchema, z.literal('').transform(() => undefined)]).optional(),
}).superRefine((v, ctx) => {
  if (v.mode === 'EXTERNAL' && v.externalVerify === 'SCRIPT' && v.externalUrl && !isGoogleFormUrl(v.externalUrl)) {
    ctx.addIssue({ code: 'custom', path: ['externalUrl'], message: bi('Please enter your Google Form link', 'กรุณากรอกลิงก์ Google Form ของคุณ') });
  }
  if (v.rewardMode === 'DRAW') {
    if (!v.prizes.length) ctx.addIssue({ code: 'custom', path: ['prizes'], message: bi('Add at least 1 prize', 'ใส่รางวัลอย่างน้อย 1 รางวัล') });
    if (v.prizes.length > v.quota) ctx.addIssue({ code: 'custom', path: ['prizes'], message: bi('There cannot be more prizes than participants', 'จำนวนรางวัลต้องไม่เกินจำนวนผู้ตอบ') });
    if (v.rewardPerResponse !== Math.max(0, ...v.prizes)) ctx.addIssue({ code: 'custom', path: ['rewardPerResponse'], message: bi('rewardPerResponse must equal the top prize', 'rewardPerResponse ต้องเท่ากับรางวัลสูงสุด') });
  } else if (v.prizes.length) {
    ctx.addIssue({ code: 'custom', path: ['prizes'], message: bi('Prizes are only for lucky draws', 'ใส่รางวัลรายอันดับเฉพาะแบบสุ่มจับรางวัล') });
  }
  if (v.mode === 'IN_APP' && v.questions.length < 1) ctx.addIssue({ code: 'custom', path: ['questions'], message: bi('Add at least 1 question', 'ต้องมีอย่างน้อย 1 คำถาม') });
  if (v.mode === 'EXTERNAL') {
    if (!v.externalUrl) ctx.addIssue({ code: 'custom', path: ['externalUrl'], message: bi('Please enter your survey link', 'กรุณากรอกลิงก์แบบสอบถามของคุณ') });
    if (!v.externalQuestionCount) ctx.addIssue({ code: 'custom', path: ['externalQuestionCount'], message: bi('Enter the number of questions', 'ระบุจำนวนข้อในแบบสอบถาม') });
    if (v.questions.length) ctx.addIssue({ code: 'custom', path: ['questions'], message: bi('Link surveys do not need questions in TEMBO', 'แบบสอบถามลิงก์ภายนอกไม่ต้องสร้างคำถามใน TEMBO') });
  }
  const n = surveyQuestionCount(v);
  if (!surveyBand(n) && n > 0) ctx.addIssue({ code: 'custom', path: ['questions'], message: bi(`Up to ${SURVEY_RULES.MAX_QUESTIONS} questions`, `ไม่เกิน ${SURVEY_RULES.MAX_QUESTIONS} คำถาม`) });
  if (v.rewardMode === 'DRAW' && v.supportAmount > 0) ctx.addIssue({ code: 'custom', path: ['supportAmount'], message: bi('Lucky draws are funded by the creator only', 'สุ่มจับรางวัลต้องใช้เหรียญของผู้สร้างเท่านั้น') });
  const now = Date.now();
  if (v.closesAt.getTime() < now + 60 * 60_000) {
    ctx.addIssue({ code: 'custom', path: ['closesAt'], message: bi('The closing date must be at least 1 hour from now', 'วันปิดรับต้องอยู่ในอนาคตอย่างน้อย 1 ชั่วโมง') });
  }
  if (v.closesAt.getTime() > now + SURVEY_RULES.MAX_DURATION_DAYS * 86_400_000) {
    ctx.addIssue({ code: 'custom', path: ['closesAt'], message: bi(`Surveys can stay open for up to ${SURVEY_RULES.MAX_DURATION_DAYS} days`, `เปิดรับได้ไม่เกิน ${SURVEY_RULES.MAX_DURATION_DAYS} วัน`) });
  }
});

/** จำนวนข้อที่ใช้คิดรางวัลขั้นต่ำ/ค่าโพสต์ */
export function surveyQuestionCount(v: { mode?: SurveyMode; questions: unknown[]; externalQuestionCount?: number }) {
  return v.mode === 'EXTERNAL' ? v.externalQuestionCount ?? 0 : v.questions.length;
}

export const verifyExternalSchema = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4,12}$/, bi('Invalid confirmation code', 'รหัสยืนยันไม่ถูกต้อง')) });
export type VerifyExternalInput = z.infer<typeof verifyExternalSchema>;
export interface ExternalStartResponse {
  url: string; refCode: string; startedAt: string; canVerifyAt: string; attemptsLeft: number;
  /** SCRIPT: รหัส TEMBO ของผู้ตอบ (ใส่ในฟอร์มให้แล้วถ้ามีลิงก์กรอกล่วงหน้า) */
  code: string | null;
  /** SCRIPT: Google Form แจ้งว่าส่งแล้วเมื่อ */
  submittedAt: string | null;
}

export const sponsorSurveySchema = z.object({ amount: coin(100_000) });
export const reviewSubsidySchema = z.object({ approve: z.boolean(), note: z.string().trim().max(500).optional() });

export type CreateSurveyInput = z.infer<typeof createSurveySchema>;

/**
 * แก้ไขแบบสอบถามหลังเผยแพร่ (เจ้าของเท่านั้น ก่อนปิดรับ)
 * - แก้ไม่ได้: รางวัลต่อคน / รางวัลแต่ละอันดับ / ลิงก์ฟอร์ม / คำถาม (ผู้ตอบตอบไปแล้วตามเงื่อนไขเดิม)
 * - จำนวนผู้ตอบเพิ่มได้อย่างเดียว: แบบแจกเท่ากันต้องลงเหรียญเพิ่ม = รางวัลต่อคน × จำนวนที่เพิ่ม
 */
export const SURVEY_EDIT_RULES = { MAX_DURATION_DAYS: SURVEY_RULES.MAX_DURATION_DAYS } as const;
export const updateSurveySchema = z.object({
  title: z.string().trim().min(3, bi('Title needs at least 3 characters', 'ชื่ออย่างน้อย 3 ตัวอักษร')).max(150).optional(),
  description: z.string().trim().max(2000).optional(),
  category: z.enum(CATEGORY_KEYS).optional(),
  tags: z.array(z.enum(INTERESTS)).max(5, bi('Choose up to 5 tags', 'เลือกได้ไม่เกิน 5 หัวข้อ')).optional(),
  estMinutes: z.number().int().refine((m) => EST_MINUTES.some((e) => e.value === m), bi('Choose a completion time from the list', 'เลือกเวลาทำจากรายการ')).optional(),
  closesAt: z.coerce.date().optional(),
  eligibleFaculties: z.array(z.enum(FACULTIES)).max(FACULTIES.length).optional(),
  eligibleYears: z.array(z.number().int().min(1).max(8)).max(8).optional(),
  verifiedOnly: z.boolean().optional(),
  quota: coin(SURVEY_RULES.MAX_QUOTA).optional(),
  /** '' = ลบรูปปก */
  coverUrl: z.union([coverUrlSchema, z.literal('')]).optional(),
});
export type UpdateSurveyInput = z.infer<typeof updateSurveySchema>;

/** ประวัติการตอบแบบสอบถามของผู้ใช้ */
export const SURVEY_HISTORY_STATES = ['REWARDED', 'AWAITING_DRAW', 'WON', 'NOT_WON', 'SUBMITTED', 'STARTED'] as const;
export type SurveyHistoryState = (typeof SURVEY_HISTORY_STATES)[number];
export const SURVEY_HISTORY_LABEL: Record<SurveyHistoryState, string> = {
  REWARDED: bi('Coin received', 'ได้รับเหรียญแล้ว'),
  AWAITING_DRAW: bi('Waiting for the draw', 'รอจับรางวัล'),
  WON: bi('Won a prize', 'ได้รางวัล'),
  NOT_WON: bi('Not drawn this time', 'ไม่ได้รับรางวัลครั้งนี้'),
  SUBMITTED: bi('Submitted, checking', 'ส่งแล้ว กำลังตรวจ'),
  STARTED: bi('Not submitted yet', 'ยังไม่ได้ส่ง'),
};
export interface SurveyHistoryItem {
  survey: SurveySummary;
  state: SurveyHistoryState;
  /** เหรียญที่ได้จากแบบสอบถามนี้ */
  coins: number;
  prizeRank: number | null;
  /** เวลาที่ตอบ / เริ่มทำ */
  at: string;
}
export type SponsorSurveyInput = z.infer<typeof sponsorSurveySchema>;
export type ReviewSubsidyInput = z.infer<typeof reviewSubsidySchema>;

export type SurveyStatus = 'PENDING_REVIEW' | 'OPEN' | 'CLOSED';
export type SubsidyStatus = 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED';

export interface SurveySummary {
  id: string;
  isMine: boolean;
  mode: SurveyMode;
  title: string;
  description: string | null;
  tags: string[];
  ownerName: string | null;
  ownerFaculty: string | null;
  /** ผู้โพสต์ยืนยันตัวตน มช. แล้ว (ป้ายติ๊กฟ้า) */
  ownerVerified: boolean;
  /** ตอบได้เฉพาะคนที่ยืนยัน มช. */
  verifiedOnly: boolean;
  questionCount: number;
  rewardPerResponse: number;
  quota: number;
  responsesCount: number;
  status: SurveyStatus;
  closesAt: string;
  /** จ่ายได้อีกกี่คนจาก Coin ที่อยู่ใน Escrow ตอนนี้ */
  payableResponses: number;
  /** ผู้ดูตอบแล้วหรือยัง */
  responded: boolean;
  /** ผู้ดูบันทึกไว้หรือไม่ */
  saved: boolean;
  createdAt: string;
  category: SurveyCategory | null;
  estMinutes: number | null;
  eligibleFaculties: string[];
  eligibleYears: number[];
  rewardMode: RewardMode;
  prizes: number[];
  externalVerify: ExternalVerify | null;
  coverUrl: string | null;
}

export interface SurveyDetail extends SurveySummary {
  /** ใช้เปิดแชทกับผู้โพสต์ */
  ownerId: string;
  targetPool: number;
  postFee: number;
  escrowBalance: number;
  subsidyStatus: SubsidyStatus;
  subsidyAmount: number;
  subsidyNote: string | null;
  funded: { owner: number; system: number; sponsors: number; sponsorCount: number };
  /** ยังสนับสนุนเพิ่มได้อีกเท่าไร */
  remainingToFund: number;
  isOwner: boolean;
  myContribution: number;
  /** เท่ากับ responded (คงไว้ให้หน้าเดิมใช้) */
  hasResponded: boolean;
  canRespond: boolean;
  /** เหตุผลที่ตอบไม่ได้ (ถ้ามี) */
  respondBlockedReason: string | null;
  closedAt: string | null;
  /** EXTERNAL: ผู้โพสต์เห็นเสมอ / ผู้ตอบเห็นหลังกดเริ่ม */
  externalUrl: string | null;
  /** EXTERNAL: เฉพาะผู้โพสต์ */
  completionCode: string | null;
  /** EXTERNAL: ผู้ตอบเริ่มแล้วหรือยัง */
  myStart: ExternalStartResponse | null;
  /** SCRIPT: เฉพาะผู้โพสต์ — ใช้ติดตั้ง Apps Script ใน Google Form */
  script: { endpoint: string; secret: string; connectedAt: string | null } | null;
  /** DRAW: สุ่มแล้วเมื่อ / อันดับที่ผู้ดูได้ (null = ไม่ได้รางวัลหรือยังไม่สุ่ม) / ผลรางวัลทุกอันดับ */
  drawnAt: string | null;
  myPrizeRank: number | null;
  winners: { rank: number; prize: number; name: string | null }[];
}

export interface SurveyQuoteResponse { posting: PostingAllowance; support: SupportBudget & { eligible: boolean; reason: string | null } }

export interface SurveyForm {
  id: string;
  title: string;
  description: string | null;
  rewardPerResponse: number;
  questions: Question[];
}

export type QuestionResult =
  | { question: Question; answered: number; kind: 'choice'; counts: number[] }
  | { question: Question; answered: number; kind: 'scale'; counts: number[]; average: number | null }
  | { question: Question; answered: number; kind: 'text'; samples: string[] };

export interface SurveyResults {
  id: string;
  title: string;
  responses: number;
  /** ผู้ตอบที่ยืนยันตัวตน มช. แล้ว */
  verifiedResponses: number;
  questions: QuestionResult[];
  byFaculty: { faculty: string; count: number }[];
}

// ───────────────────────── Event (ขั้นที่ 4) ─────────────────────────

export const EVENT_CATEGORIES = ['UNIVERSITY', 'FACULTY', 'CLUB', 'STUDENT', 'STUDENT_GROUP', 'EXTERNAL', 'OTHER'] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];
export const EVENT_CATEGORY_LABEL: Record<EventCategory, string> = {
  UNIVERSITY: bi('University', 'มหาวิทยาลัย'), FACULTY: bi('Faculty', 'คณะ'), CLUB: bi('Club', 'ชมรม'),
  STUDENT: bi('Student-organized', 'นักศึกษาจัดเอง'), STUDENT_GROUP: bi('Student group', 'กลุ่มนักศึกษา'),
  EXTERNAL: bi('External organization', 'หน่วยงานภายนอก'), OTHER: bi('Other', 'อื่น ๆ'),
};
/** ชื่อประเภทที่แสดง (ถ้าเลือก "อื่น ๆ" ใช้ชื่อที่ผู้จัดกรอก) */
export const eventCategoryLabel = (c: EventCategory, other?: string | null) => (c === 'OTHER' && other?.trim() ? other.trim() : EVENT_CATEGORY_LABEL[c]);

/**
 * แท็กกิจกรรม: หมวดความสนใจหลัก (INTERESTS) + แท็กเพิ่มเติม · ผู้จัดสร้างแท็กเองได้ (เก็บตามที่พิมพ์ ตัดช่องว่างซ้ำ ไม่ซ้ำกันแบบไม่สนตัวพิมพ์)
 */
export const EVENT_TAG_GROUPS: { en: string; th: string; tags: { key: string; en: string }[] }[] = [
  { en: 'Academic', th: 'วิชาการ', tags: [{ key: 'วิชาการ', en: 'Academic' }, { key: 'การศึกษา', en: 'Education' }, { key: 'วิทยาศาสตร์', en: 'Science' }, { key: 'ภาษา', en: 'Languages' }, { key: 'ทุนการศึกษา', en: 'Scholarships' }, { key: 'สัมมนา', en: 'Seminars' }] },
  { en: 'Careers', th: 'อาชีพ', tags: [{ key: 'อาชีพและฝึกงาน', en: 'Careers & internships' }, { key: 'ธุรกิจ', en: 'Business' }, { key: 'สตาร์ทอัพ', en: 'Startups' }, { key: 'เวิร์กช็อป', en: 'Workshops' }] },
  { en: 'Technology', th: 'เทคโนโลยี', tags: [{ key: 'เทคโนโลยี', en: 'Technology' }, { key: 'AI และข้อมูล', en: 'AI & data' }, { key: 'โปรแกรมมิ่ง', en: 'Programming' }, { key: 'เกม', en: 'Gaming' }] },
  { en: 'Arts', th: 'ศิลปะ', tags: [{ key: 'ศิลปะและการออกแบบ', en: 'Art & design' }, { key: 'ดนตรี', en: 'Music' }, { key: 'ภาพยนตร์และสื่อ', en: 'Film & media' }, { key: 'ถ่ายภาพ', en: 'Photography' }, { key: 'นิทรรศการ', en: 'Exhibitions' }] },
  { en: 'Society', th: 'สังคม', tags: [{ key: 'สังคมและวัฒนธรรม', en: 'Society & culture' }, { key: 'อาสาสมัคร', en: 'Volunteering' }, { key: 'สิ่งแวดล้อม', en: 'Environment' }, { key: 'สุขภาพ', en: 'Health' }, { key: 'สุขภาพจิต', en: 'Mental wellbeing' }] },
  { en: 'Sports & competitions', th: 'กีฬาและการแข่งขัน', tags: [{ key: 'กีฬา', en: 'Sports' }, { key: 'ออกกำลังกาย', en: 'Fitness' }, { key: 'การแข่งขัน', en: 'Competitions' }, { key: 'แฮกกาธอน', en: 'Hackathons' }] },
  { en: 'Personal growth & general', th: 'พัฒนาตนเองและทั่วไป', tags: [{ key: 'พัฒนาตนเอง', en: 'Personal growth' }, { key: 'อาหาร', en: 'Food' }, { key: 'ท่องเที่ยว', en: 'Travel' }, { key: 'พบปะเพื่อนใหม่', en: 'Meet new people' }, { key: 'กิจกรรมทั่วไป', en: 'General' }] },
];
export const EVENT_TAGS: readonly string[] = EVENT_TAG_GROUPS.flatMap((g) => g.tags.map((t) => t.key));
const EVENT_TAG_EN: Record<string, string> = Object.fromEntries(EVENT_TAG_GROUPS.flatMap((g) => g.tags.map((t) => [t.key, t.en])));
/** ชื่อแท็กที่แสดง (แท็กในระบบมี 2 ภาษา แท็กที่ผู้จัดสร้างแสดงตามที่พิมพ์) */
export const tagLabel = (v: string) => (v in EVENT_TAG_EN ? bi(EVENT_TAG_EN[v], v) : interestLabel(v));
/** จัดรูปแท็ก: ตัดช่องว่าง, แท็กที่ตรงกับชื่อภาษาอังกฤษ/ไทยของแท็กในระบบใช้คีย์เดียวกัน, ไม่ซ้ำ (ไม่สนตัวพิมพ์) */
export function normalizeTags(tags: string[]): string[] {
  const out: string[] = []; const seen = new Set<string>();
  for (const raw of tags) {
    const v = raw.replace(/\s+/g, ' ').trim().replace(/^#/, '');
    if (!v) continue;
    const lc = v.toLowerCase();
    const known = EVENT_TAGS.find((k) => k.toLowerCase() === lc || EVENT_TAG_EN[k].toLowerCase() === lc);
    const key = known ?? v;
    if (seen.has(key.toLowerCase())) continue;
    seen.add(key.toLowerCase()); out.push(key);
  }
  return out;
}
export const EVENT_TAG_MAX_LEN = 30;
const eventTagsSchema = z.array(z.string().max(EVENT_TAG_MAX_LEN, bi(`Tags can be up to ${EVENT_TAG_MAX_LEN} characters`, `แท็กยาวได้ไม่เกิน ${EVENT_TAG_MAX_LEN} ตัวอักษร`)))
  .transform(normalizeTags);

/** รูปแบบแจกเหรียญจากการเช็กอิน */
export const EVENT_REWARD_MODES = ['FIXED', 'LIMITED', 'RANDOM'] as const;
export type EventRewardMode = (typeof EVENT_REWARD_MODES)[number];
export const EVENT_REWARD_MODE_LABEL: Record<EventRewardMode, { title: string; hint: string }> = {
  FIXED: { title: bi('Everyone who checks in', 'ทุกคนที่เช็กอิน'), hint: bi('Every approved attendee who checks in gets the same Coin', 'ผู้เข้าร่วมที่ผ่านการลงทะเบียนและเช็กอินสำเร็จทุกคนได้รับเท่ากัน') },
  LIMITED: { title: bi('First to check in', 'จำนวนจำกัด'), hint: bi('The first N people to check in get the Coin', 'N คนแรกที่เช็กอินสำเร็จได้รับเหรียญ') },
  RANDOM: { title: bi('Lucky draw', 'สุ่มผู้โชคดี'), hint: bi('After the event, N people are drawn from those who checked in', 'หลังงานจบ ระบบสุ่ม N คนจากผู้ที่เช็กอินสำเร็จเท่านั้น') },
};

export const EVENT_RULES = {
  MAX_REWARD: 100,
  MAX_REWARD_SLOTS: 1000,
  MAX_CAPACITY: 5000,
  MAX_TAGS: 8,
  MAX_DURATION_HOURS: 72,
  MAX_DAYS_AHEAD: 180,
  /** เช็กอินได้ตั้งแต่ก่อนเริ่มงาน … นาที ถึงหลังจบงาน … นาที */
  CHECKIN_OPENS_BEFORE_MIN: 60,
  CHECKIN_CLOSES_AFTER_MIN: 120,
  /** รหัสเช็กอินเปลี่ยนทุก … วินาที (รับรหัสปัจจุบันและรหัสก่อนหน้า 1 รอบ) */
  CHECKIN_CODE_SECONDS: 60,
  /** แจ้งเตือนผู้ลงทะเบียนก่อนเริ่ม … ชั่วโมง */
  REMIND_BEFORE_HOURS: 24,
  /** สแกนรับรางวัลอยู่จนจบงานได้ตั้งแต่ … นาทีก่อนจบ จนปิดช่วงเช็กอิน */
  COMPLETION_OPENS_BEFORE_END_MIN: 30,
} as const;

/** Coin ที่ต้องล็อกตอนสร้าง Event = ค่าโพสต์ + รางวัล × จำนวนคนที่ได้รางวัล */
export function quoteEvent(i: { rewardPerCheckIn: number; rewardSlots: number; postFee?: number; completionReward?: number }) {
  // รางวัลอยู่จนจบงาน มีได้เฉพาะเมื่อมีรางวัลเช็กอิน (ใช้จำนวนคนเดียวกัน)
  const rewardPool = i.rewardPerCheckIn > 0 ? (i.rewardPerCheckIn + (i.completionReward ?? 0)) * i.rewardSlots : 0;
  const postFee = i.postFee ?? 0;
  return { postFee, rewardPool, total: postFee + rewardPool };
}

const optionalUrl = z.union([httpsUrlSchema, z.literal('').transform(() => undefined)]).optional();

export const EVENT_APPROVALS = ['AUTO', 'MANUAL'] as const;
export type EventApproval = (typeof EVENT_APPROVALS)[number];
export const EVENT_REG_MODES = ['TEMBO', 'FORM', 'BOTH'] as const;
export type EventRegMode = (typeof EVENT_REG_MODES)[number];
export const CHECKIN_QR_MODES = ['DYNAMIC', 'STATIC'] as const;
export type CheckInQrMode = (typeof CHECKIN_QR_MODES)[number];

/** ตั้งค่าการลงทะเบียน (ใช้ทั้งตอนสร้างและแก้ไข) */
const registrationFields = {
  /** เฉพาะผู้ยืนยันอีเมล @cmu.ac.th */
  verifiedOnly: z.boolean(),
  eligibleMemberTypes: z.array(z.enum(['STUDENT', 'STAFF'])).max(2),
  /** กลุ่มกำหนดเอง: อีเมลที่สมัครได้ (ว่าง = ไม่จำกัด) */
  allowedEmails: z.array(email).max(500, bi('Up to 500 emails', 'ไม่เกิน 500 อีเมล')),
  approvalMode: z.enum(EVENT_APPROVALS),
  waitlistEnabled: z.boolean(),
  registrationOpensAt: z.coerce.date().nullable(),
  registrationMode: z.enum(EVENT_REG_MODES),
  formRequired: z.boolean(),
  isOnline: z.boolean(),
  contactInfo: z.string().trim().max(200),
};
const formLinkIssue = bi('Add the registration form link', 'ใส่ลิงก์ฟอร์มลงทะเบียน');

export const createEventSchema = z.object({
  title: z.string().trim().min(3, bi('Title needs at least 3 characters', 'ชื่ออย่างน้อย 3 ตัวอักษร')).max(120),
  description: z.string().trim().min(10, bi('Description needs at least 10 characters', 'รายละเอียดอย่างน้อย 10 ตัวอักษร')).max(3000),
  hostName: z.string().trim().min(2, bi('Enter the organizer name', 'กรอกชื่อผู้จัด')).max(80),
  category: z.enum(EVENT_CATEGORIES),
  /** ชื่อประเภทเมื่อเลือก "อื่น ๆ" */
  categoryOther: z.string().trim().max(40).optional().default(''),
  tags: eventTagsSchema.pipe(z.array(z.string()).max(EVENT_RULES.MAX_TAGS, bi(`Choose up to ${EVENT_RULES.MAX_TAGS} tags`, `เลือกได้ไม่เกิน ${EVENT_RULES.MAX_TAGS} แท็ก`))).default([]),
  coverUrl: z.union([coverUrlSchema, z.literal('').transform(() => undefined)]).optional(),
  location: z.string().trim().min(2, bi('Enter the location', 'กรอกสถานที่')).max(200),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  capacity: z.number().int().min(1).max(EVENT_RULES.MAX_CAPACITY).nullable().default(null),
  registrationUrl: optionalUrl,
  rewardPerCheckIn: z.number().int().min(0).max(EVENT_RULES.MAX_REWARD).default(0),
  rewardSlots: z.number().int().min(0).max(EVENT_RULES.MAX_REWARD_SLOTS).default(0),
  /** FIXED = ทุกคนที่เช็กอิน (จำนวนคน = จำนวนที่รับ) · LIMITED = N คนแรก · RANDOM = สุ่ม N คนหลังงานจบ */
  rewardMode: z.enum(EVENT_REWARD_MODES).default('LIMITED'),
  /** Request Support: ขอเหรียญสนับสนุนรางวัลจากแอดมิน (0 = ไม่ขอ) */
  supportAmount: z.number().int().min(0).default(0),
  supportReason: z.string().trim().max(500).optional().default(''),
  /** ปิดรับสมัครเมื่อ (ไม่ใส่ = รับจนกิจกรรมเริ่ม) */
  registrationClosesAt: z.coerce.date().nullable().default(null),
  eligibleFaculties: z.array(z.enum(FACULTIES)).max(FACULTIES.length).default([]),
  eligibleYears: z.array(z.number().int().min(1).max(8)).max(8).default([]),
  verifiedOnly: registrationFields.verifiedOnly.default(false),
  eligibleMemberTypes: registrationFields.eligibleMemberTypes.default([]),
  allowedEmails: registrationFields.allowedEmails.default([]),
  /** รางวัลเพิ่มเมื่ออยู่ร่วมจนจบงาน (ต่อคน) */
  completionReward: z.number().int().min(0).max(EVENT_RULES.MAX_REWARD).default(0),
  approvalMode: registrationFields.approvalMode.default('AUTO'),
  waitlistEnabled: registrationFields.waitlistEnabled.default(true),
  registrationOpensAt: registrationFields.registrationOpensAt.default(null),
  /** ไม่ส่ง = TEMBO (หรือ BOTH ถ้ามีลิงก์ฟอร์ม — เข้ากันกับของเดิม) */
  registrationMode: registrationFields.registrationMode.optional(),
  formRequired: registrationFields.formRequired.default(true),
  isOnline: registrationFields.isOnline.default(false),
  contactInfo: registrationFields.contactInfo.optional().default(''),
}).superRefine((v, ctx) => {
  const now = Date.now();
  if (v.category === 'OTHER' && v.categoryOther.length < 2) ctx.addIssue({ code: 'custom', path: ['categoryOther'], message: bi('Name the event type', 'กรอกชื่อประเภทกิจกรรม') });
  if (v.rewardPerCheckIn > 0 && v.rewardMode === 'FIXED' && v.capacity === null) ctx.addIssue({ code: 'custom', path: ['capacity'], message: bi('Set how many people can join, so the Coin for everyone can be set aside', 'กำหนดจำนวนที่รับ เพื่อพักเหรียญให้ครบทุกคน') });
  if (v.rewardPerCheckIn > 0 && v.rewardMode === 'FIXED' && v.capacity !== null && v.rewardSlots !== v.capacity) ctx.addIssue({ code: 'custom', path: ['rewardSlots'], message: bi('Everyone who checks in gets Coin, so reward slots must equal capacity', 'แจกทุกคนที่เช็กอิน จำนวนคนที่ได้รางวัลต้องเท่ากับจำนวนที่รับ') });
  if (v.rewardMode === 'RANDOM' && v.completionReward > 0) ctx.addIssue({ code: 'custom', path: ['completionReward'], message: bi('Lucky draws can’t have a stay-to-the-end reward', 'สุ่มผู้โชคดีใช้ร่วมกับรางวัลอยู่จนจบงานไม่ได้') });
  if (v.registrationMode && v.registrationMode !== 'TEMBO' && !v.registrationUrl) ctx.addIssue({ code: 'custom', path: ['registrationUrl'], message: formLinkIssue });
  if (v.registrationOpensAt) {
    if (v.registrationOpensAt >= v.startsAt) ctx.addIssue({ code: 'custom', path: ['registrationOpensAt'], message: bi('Registration must open before the event starts', 'ต้องเปิดรับสมัครก่อนกิจกรรมเริ่ม') });
    else if (v.registrationClosesAt && v.registrationOpensAt >= v.registrationClosesAt) ctx.addIssue({ code: 'custom', path: ['registrationOpensAt'], message: bi('Registration must open before it closes', 'วันเปิดรับสมัครต้องก่อนวันปิดรับ') });
  }
  if (v.registrationClosesAt) {
    if (v.registrationClosesAt.getTime() <= now) ctx.addIssue({ code: 'custom', path: ['registrationClosesAt'], message: bi('The registration deadline must be in the future', 'วันปิดรับสมัครต้องอยู่ในอนาคต') });
    else if (v.registrationClosesAt > v.startsAt) ctx.addIssue({ code: 'custom', path: ['registrationClosesAt'], message: bi('Registration must close before the event starts', 'ต้องปิดรับสมัครก่อนกิจกรรมเริ่ม') });
  }
  if (v.startsAt.getTime() < now + 60 * 60_000) ctx.addIssue({ code: 'custom', path: ['startsAt'], message: bi('The start time must be at least 1 hour from now', 'เวลาเริ่มต้องอยู่ในอนาคตอย่างน้อย 1 ชั่วโมง') });
  if (v.startsAt.getTime() > now + EVENT_RULES.MAX_DAYS_AHEAD * 86_400_000) ctx.addIssue({ code: 'custom', path: ['startsAt'], message: bi(`Events can be posted up to ${EVENT_RULES.MAX_DAYS_AHEAD} days ahead`, `โพสต์ล่วงหน้าได้ไม่เกิน ${EVENT_RULES.MAX_DAYS_AHEAD} วัน`) });
  if (v.endsAt <= v.startsAt) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: bi('The end time must be after the start time', 'เวลาจบต้องหลังเวลาเริ่ม') });
  else if (v.endsAt.getTime() - v.startsAt.getTime() > EVENT_RULES.MAX_DURATION_HOURS * 3_600_000) ctx.addIssue({ code: 'custom', path: ['endsAt'], message: bi(`Events can last up to ${EVENT_RULES.MAX_DURATION_HOURS} hours`, `งานยาวได้ไม่เกิน ${EVENT_RULES.MAX_DURATION_HOURS} ชั่วโมง`) });
  if (v.completionReward > 0 && v.rewardPerCheckIn <= 0) ctx.addIssue({ code: 'custom', path: ['completionReward'], message: bi('Add a check-in reward first', 'ต้องมีรางวัลเช็กอินก่อน จึงจะมีรางวัลอยู่จนจบงานได้') });
  if (v.rewardPerCheckIn > 0) {
    if (v.rewardSlots < 1) ctx.addIssue({ code: 'custom', path: ['rewardSlots'], message: bi('Enter how many people get the reward', 'ระบุจำนวนคนที่ได้รางวัล') });
    if (v.capacity !== null && v.rewardSlots > v.capacity) ctx.addIssue({ code: 'custom', path: ['rewardSlots'], message: bi('Reward slots cannot exceed capacity', 'จำนวนคนที่ได้รางวัลต้องไม่เกินจำนวนที่รับ') });
  } else if (v.rewardSlots > 0) ctx.addIssue({ code: 'custom', path: ['rewardPerCheckIn'], message: bi('Set Coin per person, or set reward slots to 0', 'ระบุเหรียญต่อคน หรือตั้งจำนวนคนที่ได้รางวัลเป็น 0') });
});
export type CreateEventInput = z.infer<typeof createEventSchema>;

/**
 * แก้ไขกิจกรรม (ผู้จัด ก่อนกิจกรรมเริ่ม) — ส่งเฉพาะช่องที่เปลี่ยน
 * - แก้ไม่ได้: รางวัลเช็กอิน (เหรียญถูกพักไว้แล้ว)
 * - จำนวนที่รับต้องไม่น้อยกว่าคนที่ลงทะเบียนแล้ว; เพิ่มแล้วเลื่อนคิวรอขึ้นมาให้อัตโนมัติ
 * - เปลี่ยนวันเวลา/สถานที่หลังเผยแพร่ → แจ้งเตือนผู้ลงทะเบียนทุกคน
 */
export const updateEventSchema = z.object({
  title: z.string().trim().min(3, bi('Title needs at least 3 characters', 'ชื่ออย่างน้อย 3 ตัวอักษร')).max(120).optional(),
  description: z.string().trim().min(10, bi('Description needs at least 10 characters', 'รายละเอียดอย่างน้อย 10 ตัวอักษร')).max(3000).optional(),
  hostName: z.string().trim().min(2, bi('Enter the organizer name', 'กรอกชื่อผู้จัด')).max(80).optional(),
  category: z.enum(EVENT_CATEGORIES).optional(),
  categoryOther: z.string().trim().max(40).optional(),
  tags: eventTagsSchema.pipe(z.array(z.string()).max(EVENT_RULES.MAX_TAGS, bi(`Choose up to ${EVENT_RULES.MAX_TAGS} tags`, `เลือกได้ไม่เกิน ${EVENT_RULES.MAX_TAGS} แท็ก`))).optional(),
  /** '' = ลบ */
  coverUrl: z.union([coverUrlSchema, z.literal('')]).optional(),
  location: z.string().trim().min(2, bi('Enter the location', 'กรอกสถานที่')).max(200).optional(),
  startsAt: z.coerce.date().optional(),
  endsAt: z.coerce.date().optional(),
  capacity: z.number().int().min(1).max(EVENT_RULES.MAX_CAPACITY).nullable().optional(),
  registrationUrl: z.union([httpsUrlSchema, z.literal('')]).optional(),
  registrationClosesAt: z.coerce.date().nullable().optional(),
  eligibleFaculties: z.array(z.enum(FACULTIES)).max(FACULTIES.length).optional(),
  eligibleYears: z.array(z.number().int().min(1).max(8)).max(8).optional(),
  verifiedOnly: registrationFields.verifiedOnly.optional(),
  eligibleMemberTypes: registrationFields.eligibleMemberTypes.optional(),
  allowedEmails: registrationFields.allowedEmails.optional(),
  approvalMode: registrationFields.approvalMode.optional(),
  waitlistEnabled: registrationFields.waitlistEnabled.optional(),
  registrationOpensAt: registrationFields.registrationOpensAt.optional(),
  registrationMode: registrationFields.registrationMode.optional(),
  formRequired: registrationFields.formRequired.optional(),
  isOnline: registrationFields.isOnline.optional(),
  contactInfo: registrationFields.contactInfo.optional(),
});
export type UpdateEventInput = z.infer<typeof updateEventSchema>;

/** ผู้จัดตั้งค่าเช็กอิน (แก้ได้ระหว่างงาน) — ช่วงเวลา null = ค่าเริ่มต้น */
export const checkInSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  opensAt: z.coerce.date().nullable().optional(),
  closesAt: z.coerce.date().nullable().optional(),
  qrMode: z.enum(CHECKIN_QR_MODES).optional(),
});
export type CheckInSettingsInput = z.infer<typeof checkInSettingsSchema>;

/** ผู้จัดตัดสินผู้สมัคร: อนุมัติ / ปฏิเสธ (ใส่เหตุผลได้) / ย้ายเข้าคิวรอ */
export const registrationDecisionSchema = z.object({
  action: z.enum(['approve', 'reject', 'waitlist']),
  reason: z.string().trim().max(300).optional(),
});
export type RegistrationDecisionInput = z.infer<typeof registrationDecisionSchema>;

export const checkInSchema = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6,8}$/, bi('Invalid check-in code', 'รหัสเช็กอินไม่ถูกต้อง')) });
export type CheckInInput = z.infer<typeof checkInSchema>;
export const reviewEventSchema = z.object({ approve: z.boolean(), note: z.string().trim().max(500).optional() });
export type ReviewEventInput = z.infer<typeof reviewEventSchema>;

export type EventStatus = 'PENDING_REVIEW' | 'PUBLISHED' | 'REJECTED' | 'CANCELLED' | 'ENDED';
/** REGISTERED = อนุมัติแล้ว (Approved) · เช็กอินแล้วดูจาก checkedInAt */
export type RegistrationStatus = 'REGISTERED' | 'WAITLISTED' | 'CANCELLED' | 'PENDING' | 'REJECTED';
/**
 * สถานะกิจกรรมที่แสดงผล: ร่างแยกเก็บใน Drafts
 * PUBLISHED (เปิดรับ) → REGISTRATION_CLOSED → ONGOING → COMPLETED · หรือ CANCELLED
 */
export type EventPhase = 'PENDING_REVIEW' | 'REJECTED' | 'UPCOMING' | 'PUBLISHED' | 'REGISTRATION_CLOSED' | 'ONGOING' | 'COMPLETED' | 'CANCELLED';
export const EVENT_PHASE_LABEL: Record<EventPhase, string> = {
  PENDING_REVIEW: bi('Waiting for review', 'รอแอดมินตรวจ'),
  REJECTED: bi('Not approved', 'ไม่ผ่านการตรวจ'),
  UPCOMING: bi('Registration not open yet', 'ยังไม่เปิดรับสมัคร'),
  PUBLISHED: bi('Open for registration', 'เปิดรับสมัคร'),
  REGISTRATION_CLOSED: bi('Registration closed', 'ปิดรับสมัคร'),
  ONGOING: bi('Happening now', 'กำลังจัด'),
  COMPLETED: bi('Completed', 'จบแล้ว'),
  CANCELLED: bi('Cancelled', 'ยกเลิก'),
};
/** เมนู Events: All / University / Faculty / Clubs / Saved / My Events */
export const EVENT_FILTERS = ['all', 'UNIVERSITY', 'FACULTY', 'CLUB', 'saved', 'mine'] as const;
export type EventFilter = (typeof EVENT_FILTERS)[number];

export interface EventSummary {
  id: string;
  title: string;
  hostName: string;
  category: EventCategory;
  /** ชื่อประเภทเมื่อเลือก "อื่น ๆ" */
  categoryOther: string | null;
  rewardMode: EventRewardMode;
  tags: string[];
  coverUrl: string | null;
  location: string;
  startsAt: string;
  endsAt: string;
  capacity: number | null;
  registeredCount: number;
  isFull: boolean;
  rewardPerCheckIn: number;
  /** รางวัลเหลืออีกกี่คน */
  rewardsLeft: number;
  status: EventStatus;
  isOrganizer: boolean;
  myStatus: RegistrationStatus | null;
  myCheckedIn: boolean;
  /** เคยลงทะเบียนแล้วยกเลิก (ใช้ในแท็บ "ยกเลิก" ของกิจกรรมของฉัน) */
  myCancelled: boolean;
  /** กด "สนใจ" ไว้ */
  saved: boolean;
  createdAt: string;
  registrationClosesAt: string | null;
  /** ปิดรับสมัครแล้ว (เลยวันปิดรับ) */
  registrationClosed: boolean;
  eligibleFaculties: string[];
  eligibleYears: number[];
  phase: EventPhase;
  verifiedOnly: boolean;
  eligibleMemberTypes: MemberType[];
  /** มีรายชื่ออีเมลที่สมัครได้ (กลุ่มกำหนดเอง) */
  restrictedToList: boolean;
  completionReward: number;
  approvalMode: EventApproval;
  registrationMode: EventRegMode;
  formRequired: boolean;
  waitlistEnabled: boolean;
  registrationOpensAt: string | null;
  isOnline: boolean;
}

export interface EventDetail extends EventSummary {
  description: string;
  registrationUrl: string | null;
  /** ใช้เปิดแชทกับผู้จัด */
  organizerId: string;
  organizerVerified: boolean;
  checkedInCount: number;
  waitlistCount: number;
  /** อักษรย่อชื่อผู้ลงทะเบียนล่าสุด (ไม่เกิน 3 คน) */
  participantInitials: string[];
  /** อยู่ในคิวลำดับที่เท่าไร (เฉพาะ WAITLISTED) */
  myWaitlistPosition: number | null;
  myReward: number;
  hidden: boolean;
  checkInOpen: boolean;
  checkInOpensAt: string;
  checkInClosesAt: string;
  /** เหตุผลที่ลงทะเบียนไม่ได้ (null = ลงได้) */
  registerBlockedReason: string | null;
  // เฉพาะผู้จัด
  postFee: number;
  /** คำขอสนับสนุนจากแอดมิน */
  subsidyStatus: SubsidyStatus;
  subsidyAmount: number;
  subsidyNote: string | null;
  escrowBalance: number | null;
  rewardSlots: number;
  rewardedCount: number;
  reviewNote: string | null;
  contactInfo: string | null;
  /** เหตุผลที่ผู้จัดปฏิเสธ (เฉพาะของผู้ดู) */
  myRejectReason: string | null;
  // ตั้งค่าเช็กอิน
  checkInEnabled: boolean;
  checkInQrMode: CheckInQrMode;
  /** ผู้จัดกำหนดช่วงเช็กอินเอง (false = ค่าเริ่มต้น) */
  checkInCustomWindow: boolean;
  /** เฉพาะผู้จัด: จำนวนที่รออนุมัติ / ถูกปฏิเสธ */
  pendingCount: number | null;
  rejectedCount: number | null;
  /** เฉพาะผู้จัด: รายชื่ออีเมลกลุ่มกำหนดเอง */
  allowedEmails: string[];
  /** เวลาที่สแกนเพื่อรับรางวัลอยู่จนจบงานได้ (ช่วงท้ายงาน) */
  completionOpensAt: string;
  myCompleted: boolean;
  /** สุ่มผู้โชคดีแล้วเมื่อ (RANDOM) */
  rewardDrawnAt: string | null;
}

/** รายชื่อผู้สมัคร (เฉพาะผู้จัด/แอดมิน) */
export interface EventAttendee {
  id: string;
  name: string | null;
  email: string;
  faculty: string | null;
  studyYear: number | null;
  verified: boolean;
  status: RegistrationStatus;
  checkedInAt: string | null;
  registeredAt: string;
  reward: number;
  rejectReason: string | null;
  decidedAt: string | null;
  /** ผู้จัดเช็กอินให้แทน */
  checkedInByOrganizer: boolean;
  completedAt: string | null;
  completionPaid: number;
}
/** QR เช็กอิน — แบบคงที่: expiresInSec = null · windowOpen = อยู่ในช่วงเช็กอิน */
export interface CheckInCodeResponse { code: string; expiresInSec: number | null; checkInUrl: string; qrMode: CheckInQrMode; windowOpen: boolean; opensAt: string; closesAt: string; enabled: boolean }
/** completion = สแกนรอบสองช่วงท้ายงาน (รางวัลอยู่จนจบ) */
export interface CheckInResponse { checkedInAt: string; reward: number; balance: number; note: string | null; completion?: boolean }

// ───────────────────────── ฟีดรวม + จับคู่ความสนใจ (ขั้นที่ 5) ─────────────────────────

/** เมนู Feed: For You (ตามความสนใจ) / Faculty (คณะของฉัน) / University (ทางการ) */
export const FEED_TABS = ['foryou', 'faculty', 'university'] as const;
/** เมนู All (Explore Everything): ใหม่สุด / ใกล้หมดเขต / รางวัลสูงสุด / บันทึกไว้ — รวมทุกประเภท */
export const EXPLORE_SORTS = ['newest', 'closing', 'rewards', 'saved'] as const;
export type ExploreSort = (typeof EXPLORE_SORTS)[number];
export type FeedTab = (typeof FEED_TABS)[number];

export type FeedItem =
  | { kind: 'survey'; id: string; score: number; reasons: string[]; survey: SurveySummary }
  | { kind: 'event'; id: string; score: number; reasons: string[]; event: EventSummary }
  | { kind: 'tutor'; id: string; score: number; reasons: string[]; tutor: TutorPostSummary };

export interface FeedViewer { interests: string[]; faculty: string | null; /** แท็กของกิจกรรมที่กด "สนใจ" ไว้ */ savedTags?: string[]; /** หัวข้อละเอียดที่เลือก */ topics?: string[]; /** คำสำคัญจากข้อความเล่าความชอบ (preferenceKeywords) */ keywords?: string[] }

/**
 * คะแนนจับคู่ของโพสต์ในฟีด "ฟีดของคุณ" (docs/coin-rules.md ข้อ 1: รางวัลสูงช่วยดันฟีด แต่เป็นแค่ปัจจัยหนึ่ง)
 * - ตรงกับความสนใจ: 2 ต่อหัวข้อ (สูงสุด 3 หัวข้อ)
 * - แบบสอบถามจากคณะเดียวกัน: +1
 * - รางวัล: แบบสอบถาม 0–1.5 ตามสัดส่วนกับค่าแนะนำ / Event ที่ยังมีรางวัลเช็กอิน +0.5
 * - ใกล้ปิดรับ (48 ชม.) / Event เริ่มภายใน 3 วัน: +0.5
 * ความตรงกับความสนใจหนักกว่ารางวัลเสมอ คนที่ลง Coin เยอะจึงดันได้ไม่เกินโพสต์ที่ตรงความสนใจ 1 หัวข้อ
 */
export function scoreFeedItem(item: { kind: 'survey'; survey: SurveySummary } | { kind: 'event'; event: EventSummary }, viewer: FeedViewer, now = Date.now()) {
  const tags = item.kind === 'survey' ? item.survey.tags : item.event.tags;
  const matched = tags.filter((t) => viewer.interests.includes(t)).slice(0, 3);
  const reasons = matched.map((t) => bi(`You like ${INTEREST_EN[t as keyof typeof INTEREST_EN] ?? t}`, `สนใจ${t}`));
  let score = matched.length * 2;
  let relevant = matched.length > 0;
  // หัวข้อละเอียด + ข้อความเล่าความชอบ: จับคู่กับชื่อ/รายละเอียด/แท็กของโพสต์
  const text = (item.kind === 'survey' ? `${item.survey.title} ${item.survey.description ?? ''} ${item.survey.tags.join(' ')}` : `${item.event.title} ${item.event.hostName} ${item.event.location} ${item.event.tags.join(' ')}`).toLowerCase();
  const topicHit = (viewer.topics ?? []).map(topicOf).filter((t): t is InterestTopic => !!t && t.keywords.some((k) => k.length >= 2 && text.includes(k.toLowerCase()))).slice(0, 2);
  if (topicHit.length) { score += topicHit.length * 1.5; relevant = true; reasons.unshift(...topicHit.map((t) => bi(`You like ${t.en}`, `สนใจ${t.id}`))); }
  const kwHit = (viewer.keywords ?? []).filter((k) => {
    if (topicHit.some((t) => t.id === k)) return false;
    const tp = topicOf(k); // คำสำคัญที่เป็นหัวข้อ → ใช้ keywords ของหัวข้อนั้นจับคู่
    return tp ? tp.keywords.some((w) => w.length >= 2 && text.includes(w.toLowerCase())) : text.includes(k);
  }).slice(0, 2);
  if (kwHit.length) { score += kwHit.length; relevant = true; reasons.push(bi('Matches what you told us', 'ตรงกับที่คุณเล่าไว้')); }
  if (item.kind === 'survey') {
    const s = item.survey;
    if (viewer.faculty && s.ownerFaculty === viewer.faculty) { score += 1; relevant = true; reasons.push(bi('Your faculty', 'คณะเดียวกับคุณ')); }
    const band = surveyBand(s.questionCount);
    if (band) score += Math.min(1.5, s.rewardPerResponse / band.suggestedReward);
    if (new Date(s.closesAt).getTime() - now < 48 * 3_600_000) { score += 0.5; reasons.push(bi('Closing soon', 'ใกล้ปิดรับ')); }
  } else {
    const e = item.event;
    // แท็กเดียวกับกิจกรรมที่กด "สนใจ" ไว้ (ไม่นับซ้ำกับความสนใจในโปรไฟล์)
    const similar = e.tags.filter((t) => !matched.includes(t) && viewer.savedTags?.includes(t)).slice(0, 2);
    if (similar.length) { score += similar.length; relevant = true; reasons.push(bi('Like events you are interested in', 'คล้ายกิจกรรมที่คุณสนใจ')); }
    if (e.rewardPerCheckIn > 0 && e.rewardsLeft > 0) score += 0.5;
    if (new Date(e.startsAt).getTime() - now < 3 * 86_400_000) { score += 0.5; reasons.push(bi('Coming up', 'เร็ว ๆ นี้')); }
  }
  return { score: Math.round(score * 100) / 100, relevant, reasons };
}

// ───────────────────────── กระเป๋า Coin ─────────────────────────

export type TxType = 'SIGNUP_BONUS' | 'ADMIN_ADJUST' | 'POST_FEE' | 'ESCROW_FUND' | 'SUBSIDY' | 'SURVEY_REWARD' | 'ESCROW_REFUND' | 'EVENT_REWARD'
  | 'REWARD_REDEEM' | 'REWARD_REFUND' | 'QUEST_REWARD' | 'TUTOR_DEPOSIT' | 'TUTOR_REFUND' | 'TUTOR_FORFEIT' | 'REVIEW_REWARD'
  | 'TUTOR_PAYOUT' | 'PLATFORM_FEE' | 'COIN_PURCHASE' | 'TUTOR_BALANCE';
export const TX_LABEL: Record<TxType, string> = {
  SIGNUP_BONUS: bi('Sign-up bonus', 'โบนัสสมัครสมาชิก'), ADMIN_ADJUST: bi('Admin adjustment', 'ปรับยอดโดยแอดมิน'),
  POST_FEE: bi('Posting fee', 'ค่าโพสต์'), ESCROW_FUND: bi('Reward funding', 'ลงเหรียญรางวัล'), SUBSIDY: bi('TEMBO support', 'เงินสนับสนุนจาก TEMBO'),
  SURVEY_REWARD: bi('Survey reward', 'รางวัลตอบแบบสอบถาม'), ESCROW_REFUND: bi('Coin refund', 'คืนเหรียญ'),
  EVENT_REWARD: bi('Event check-in reward', 'รางวัลเช็กอินกิจกรรม'), REWARD_REDEEM: bi('Reward redemption', 'แลกของรางวัล'),
  REWARD_REFUND: bi('Redemption refund', 'คืนเหรียญจากการแลกของรางวัล'),
  QUEST_REWARD: bi('Quest reward', 'รางวัลภารกิจ'),
  TUTOR_DEPOSIT: bi('Tutor booking deposit', 'มัดจำค่าเรียนติวเตอร์'), TUTOR_BALANCE: bi('Tutor lesson balance', 'ยอดคงเหลือค่าเรียนติวเตอร์'), TUTOR_REFUND: bi('Tutor booking refund', 'คืนค่าเรียนติวเตอร์'),
  TUTOR_FORFEIT: bi('Tutor deposit forfeited', 'มัดจำติวเตอร์ถูกริบ'), REVIEW_REWARD: bi('Review reward', 'รางวัลเขียนรีวิว'),
  TUTOR_PAYOUT: bi('Tutoring income', 'รายได้จากการสอน'), PLATFORM_FEE: bi('Platform fee', 'ค่าธรรมเนียมแพลตฟอร์ม'),
  COIN_PURCHASE: bi('Coin top-up', 'เติมเหรียญ'),
};
export interface WalletEntry { id: string; delta: number; type: TxType; memo: string | null; createdAt: string }
export interface WalletResponse {
  balance: number; earned: number; spent: number; entries: WalletEntry[]; nextBefore: string | null;
  /** ช่วงเวลาที่กรอง + ยอดเข้า/ออกในช่วงนั้น (จากรายการธุรกรรมจริง) */
  period: CoinPeriod; periodIn: number; periodOut: number; periodStart: string | null; periodLabel: string | null;
}
/** ตัวกรองประวัติเหรียญ: วันนี้ / เดือนนี้ / ภาคการศึกษานี้ (ตามปฏิทินเดียวกับภารกิจ) / ทั้งหมด — ตามเวลาไทย */
export const COIN_PERIODS = ['today', 'month', 'semester', 'all'] as const;
export type CoinPeriod = (typeof COIN_PERIODS)[number];
export function coinPeriodStart(period: CoinPeriod, now: Date = new Date()): { start: Date | null; label: string | null } {
  if (period === 'today') return { start: questWindow('DAILY', now).start, label: null };
  if (period === 'semester') { const w = questWindow('SEMESTER', now); return { start: w.start, label: semesterLabel(w.key) }; }
  if (period === 'month') {
    const b = new Date(now.getTime() + 7 * 3_600_000);
    return { start: new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), 1) - 7 * 3_600_000), label: null };
  }
  return { start: null, label: null };
}

// ───────────────────────── แจ้งเตือน + บันทึก (ขั้นที่ 5.2) ─────────────────────────

export type NotificationType = 'EVENT_APPROVED' | 'EVENT_REJECTED' | 'EVENT_CANCELLED' | 'WAITLIST_PROMOTED' | 'REGISTRATION_APPROVED' | 'REGISTRATION_REJECTED' | 'REGISTRATION_WAITLISTED' | 'REGISTRATION_PENDING'
  | 'SUBSIDY_APPROVED' | 'SUBSIDY_REJECTED' | 'SURVEY_SPONSORED' | 'SURVEY_CLOSED'
  | 'REWARD_FULFILLED' | 'REWARD_CANCELLED' | 'SURVEY_REWARDED' | 'SURVEY_PRIZE_WON' | 'SURVEY_CONNECTED'
  | 'EVENT_REGISTERED' | 'EVENT_REMINDER' | 'EVENT_UPDATED'
  | 'QUEST_COMPLETED' | 'CHAT_REQUEST' | 'CHAT_ACCEPTED' | 'CHAT_MESSAGE'
  | 'TUTOR_BOOKED' | 'TUTOR_CANCELLED' | 'TUTOR_REMINDER' | 'TUTOR_ENDED' | 'TUTOR_SETTLED' | 'TUTOR_REVIEWED'
  | 'TUTOR_POST_APPROVED' | 'TUTOR_POST_REJECTED' | 'TUTOR_PAYMENT'
  | 'FRIEND_REQUEST' | 'FRIEND_ACCEPTED' | 'TOPUP_REQUESTED' | 'TOPUP_APPROVED' | 'TOPUP_REJECTED';
export interface NotificationItem { id: string; type: NotificationType; title: string; body: string; link: string | null; read: boolean; createdAt: string }
export interface NotificationList { items: NotificationItem[]; unread: number; nextBefore: string | null }

// ───────────────────────── ร้านรางวัล (ขั้นที่ 6) ─────────────────────────
// Coin ได้จากกิจกรรมในแอปเท่านั้น แลกเป็นของรางวัลได้ แต่เติมเงินซื้อ Coin หรือแลกกลับเป็นเงินไม่ได้

export const REWARD_RULES = {
  MAX_COST: 100_000,
  MAX_STOCK: 10_000,
  MAX_PER_USER: 100,
} as const;


const rewardFields = {
  title: z.string().trim().min(2, bi('Name needs at least 2 characters', 'ชื่ออย่างน้อย 2 ตัวอักษร')).max(80),
  description: z.string().trim().min(1, bi('Add details and how to collect it', 'กรุณาใส่รายละเอียดและวิธีรับของ')).max(1000),
  imageUrl: z.union([coverUrlSchema, z.literal('').transform(() => undefined)]).optional(),
  cost: z.coerce.number().int().min(1, bi('Price must be at least 1 Coin', 'ราคาอย่างน้อย 1 เหรียญ')).max(REWARD_RULES.MAX_COST),
  stock: z.coerce.number().int().min(0, bi('Stock cannot be negative', 'จำนวนต้องไม่ติดลบ')).max(REWARD_RULES.MAX_STOCK),
  perUserLimit: z.coerce.number().int().min(1).max(REWARD_RULES.MAX_PER_USER),
  /** true = แลกได้เฉพาะผู้ที่ยืนยันอีเมล @cmu.ac.th แล้ว */
  verifiedOnly: z.boolean(),
  active: z.boolean(),
};
export const rewardSchema = z.object({
  ...rewardFields, perUserLimit: rewardFields.perUserLimit.default(1), verifiedOnly: rewardFields.verifiedOnly.default(true), active: rewardFields.active.default(true),
});
export type RewardInput = z.input<typeof rewardSchema>;
/** แก้ไข: ส่งเฉพาะช่องที่เปลี่ยน (ไม่มีค่า default เพื่อไม่ให้ทับค่าเดิม) */
export const updateRewardSchema = z.object(rewardFields).partial();
export type UpdateRewardInput = z.input<typeof updateRewardSchema>;

export const decideRedemptionSchema = z.object({
  action: z.enum(['FULFILL', 'CANCEL']),
  note: z.string().trim().max(300).optional(),
}).refine((v) => v.action === 'FULFILL' || !!v.note, { message: bi('Please give a reason for cancelling', 'กรุณาใส่เหตุผลที่ยกเลิก'), path: ['note'] });
export type DecideRedemptionInput = z.infer<typeof decideRedemptionSchema>;

export type RedemptionStatus = 'PENDING' | 'FULFILLED' | 'CANCELLED';
export const REDEMPTION_STATUS_LABEL: Record<RedemptionStatus, string> = { PENDING: bi('Waiting for pickup', 'รอรับของ'), FULFILLED: bi('Received', 'ได้รับแล้ว'), CANCELLED: bi('Cancelled', 'ยกเลิกแล้ว') };

export interface RewardItem {
  id: string; title: string; description: string; imageUrl: string | null; cost: number; stock: number;
  perUserLimit: number; active: boolean;
  /** แลกได้เฉพาะผู้ยืนยัน มช. */
  verifiedOnly: boolean;
  /** จำนวนครั้งที่ผู้ใช้คนนี้แลกไปแล้ว (ไม่นับที่ยกเลิก) */
  redeemedByMe: number;
}
export interface RedemptionItem {
  id: string; status: RedemptionStatus; cost: number; note: string | null; createdAt: string; decidedAt: string | null;
  reward: { id: string; title: string; imageUrl: string | null };
}
export interface AdminRedemptionItem extends RedemptionItem {
  user: { displayName: string | null; email: string; cmuEmail: string | null; faculty: string | null };
}

// ───────────────────────── แอดมิน: เพิ่ม Coin ทดสอบ ─────────────────────────
export const grantCoinSchema = z.object({
  email: z.string().trim().toLowerCase().email(bi('Invalid email address', 'อีเมลไม่ถูกต้อง')),
  amount: z.coerce.number().int().min(1).max(100_000, bi('Up to 100,000 Coin at a time', 'เพิ่มได้ครั้งละไม่เกิน 100,000 เหรียญ')),
  memo: z.string().trim().min(1, bi('Please give a reason', 'กรุณาใส่เหตุผล')).max(120),
});
export type GrantCoinInput = z.infer<typeof grantCoinSchema>;

/** Apps Script ส่งผลการส่งฟอร์มมา (ไม่ต้องล็อกอิน — ตรวจด้วย secret ของแบบสอบถาม) */
export const formHookSchema = z.object({
  secret: z.string().min(16).max(128),
  ping: z.boolean().optional(),
  /** ping: ลิงก์กรอกล่วงหน้าที่สคริปต์สร้าง (ช่องรหัสใส่คำว่า TEMBO) — บอกว่าช่องรหัสคือ entry ไหน */
  prefillUrl: z.string().max(2000).optional(),
  /** ข้อความทุกช่องที่เป็นรูปแบบรหัส TEMBO ในคำตอบที่ส่ง */
  codes: z.array(z.string().trim().toUpperCase()).max(20).default([]),
});
export type FormHookInput = z.infer<typeof formHookSchema>;

// ───────────────────────── ฉบับร่างแบบสอบถาม ─────────────────────────
export const DRAFT_RULES = { MAX_PER_USER: 20, MAX_BYTES: 20_000 } as const;
export const DRAFT_KINDS = ['SURVEY', 'EVENT', 'TUTOR'] as const;
export type DraftKind = (typeof DRAFT_KINDS)[number];
export const saveDraftSchema = z.object({
  title: z.string().trim().max(150).default(''),
  stepsDone: z.number().int().min(0).max(4),
  /** ข้อมูลฟอร์มทั้งหมด (โครงสร้างตามหน้าเว็บ) */
  data: z.record(z.unknown()),
});
export type SaveDraftInput = z.input<typeof saveDraftSchema>;
export interface DraftSummary { id: string; title: string; stepsDone: number; updatedAt: string }
export interface DraftDetail extends DraftSummary { data: Record<string, unknown> }

// ───────────────────────── ภารกิจ (Quest / Gamification) ─────────────────────────
// ภารกิจทั้งหมดกำหนดในโค้ด ระบบนับความคืบหน้าจากข้อมูลจริง (ตอบแบบสอบถาม เช็กอิน ฯลฯ) ภายในรอบนั้น
// ผู้ใช้กด "รับรางวัล" เมื่อทำครบ → ได้เหรียญ (สร้างใหม่จาก SYSTEM_MINT) 1 ครั้งต่อภารกิจต่อรอบ
// รายวัน/รายสัปดาห์ทำได้อิสระ ส่วนภารกิจภาคการศึกษาเป็น "แผนที่" ต้องรับรางวัลด่านก่อนหน้าก่อนจึงปลดล็อกด่านถัดไป

export const QUEST_PERIODS = ['DAILY', 'WEEKLY', 'SEMESTER'] as const;
export type QuestPeriod = (typeof QUEST_PERIODS)[number];
export const QUEST_METRICS = [
  'ACTIVE_TODAY', 'ACTIVE_DAYS', 'SURVEY_ANSWERED', 'EVENT_REGISTERED', 'EVENT_ATTENDED', 'PROFILE_DONE',
  'CHAT_CONNECTED', 'POSTED', 'RESPONSES_RECEIVED', 'SAVED',
] as const;
export type QuestMetric = (typeof QUEST_METRICS)[number];
export interface QuestDef { id: string; period: QuestPeriod; metric: QuestMetric; target: number; reward: number; title: string; description: string; link: string }

export const QUESTS: QuestDef[] = [
  { id: 'd-visit', period: 'DAILY', metric: 'ACTIVE_TODAY', target: 1, reward: 1, link: '/feed', title: bi('Make today count', 'เข้ามาวันนี้'), description: bi('Open TEMBO today', 'เปิด TEMBO วันนี้') },
  { id: 'd-survey', period: 'DAILY', metric: 'SURVEY_ANSWERED', target: 1, reward: 2, link: '/surveys', title: bi('Answer a survey', 'ตอบแบบสอบถาม 1 แบบ'), description: bi('Help a researcher today', 'ช่วยงานวิจัยของเพื่อนวันนี้') },
  { id: 'd-save', period: 'DAILY', metric: 'SAVED', target: 1, reward: 1, link: '/events', title: bi('Find something you like', 'เก็บสิ่งที่สนใจ'), description: bi('Save a survey or an event', 'บันทึกแบบสอบถามหรือกิจกรรม 1 อย่าง') },
  { id: 'w-streak', period: 'WEEKLY', metric: 'ACTIVE_DAYS', target: 5, reward: 5, link: '/feed', title: bi('5-day streak', 'เข้าแอป 5 วัน'), description: bi('Open TEMBO on 5 days this week', 'เปิด TEMBO 5 วันในสัปดาห์นี้') },
  { id: 'w-survey', period: 'WEEKLY', metric: 'SURVEY_ANSWERED', target: 3, reward: 5, link: '/surveys', title: bi('Answer 3 surveys', 'ตอบแบบสอบถาม 3 แบบ'), description: bi('Any survey counts', 'แบบไหนก็นับ') },
  { id: 'w-event', period: 'WEEKLY', metric: 'EVENT_ATTENDED', target: 1, reward: 5, link: '/events', title: bi('Attend an event', 'เข้าร่วมกิจกรรม 1 งาน'), description: bi('Check in at any campus event', 'เช็กอินที่กิจกรรมไหนก็ได้') },
  // แผนที่ภาคการศึกษา (เรียงตามลำดับด่าน)
  { id: 's1-profile', period: 'SEMESTER', metric: 'PROFILE_DONE', target: 1, reward: 5, link: '/me', title: bi('Set up your profile', 'ตั้งค่าโปรไฟล์'), description: bi('Verify your CMU email and pick interests', 'ยืนยันอีเมล มช. และเลือกความสนใจ') },
  { id: 's2-survey5', period: 'SEMESTER', metric: 'SURVEY_ANSWERED', target: 5, reward: 10, link: '/surveys', title: bi('Answer 5 surveys', 'ตอบแบบสอบถาม 5 แบบ'), description: bi('Help 5 research projects', 'ช่วยงานวิจัย 5 ชิ้น') },
  { id: 's3-register', period: 'SEMESTER', metric: 'EVENT_REGISTERED', target: 1, reward: 5, link: '/events', title: bi('Join a campus event', 'ลงทะเบียนกิจกรรม'), description: bi('Register for any event', 'ลงทะเบียนกิจกรรมไหนก็ได้') },
  { id: 's4-attend2', period: 'SEMESTER', metric: 'EVENT_ATTENDED', target: 2, reward: 10, link: '/events', title: bi('Attend 2 events', 'เข้าร่วมกิจกรรม 2 งาน'), description: bi('Check in at 2 events', 'เช็กอินที่กิจกรรม 2 งาน') },
  { id: 's5-chat', period: 'SEMESTER', metric: 'CHAT_CONNECTED', target: 1, reward: 5, link: '/chat', title: bi('Connect with a classmate', 'ทักทายเพื่อนใหม่'), description: bi('Start a chat that gets accepted', 'เริ่มแชทกับเพื่อน 1 คน') },
  { id: 's6-post', period: 'SEMESTER', metric: 'POSTED', target: 1, reward: 10, link: '/surveys/new', title: bi('Post your first activity', 'โพสต์กิจกรรมแรก'), description: bi('Post a survey or an event', 'โพสต์แบบสอบถามหรือกิจกรรม') },
  { id: 's7-survey15', period: 'SEMESTER', metric: 'SURVEY_ANSWERED', target: 15, reward: 15, link: '/surveys', title: bi('Answer 15 surveys', 'ตอบแบบสอบถาม 15 แบบ'), description: bi('Keep helping researchers', 'ช่วยงานวิจัยต่อเนื่อง') },
  { id: 's8-attend5', period: 'SEMESTER', metric: 'EVENT_ATTENDED', target: 5, reward: 20, link: '/events', title: bi('Attend 5 events', 'เข้าร่วมกิจกรรม 5 งาน'), description: bi('Be part of campus life', 'ออกไปใช้ชีวิตในมหาวิทยาลัย') },
  { id: 's9-responses', period: 'SEMESTER', metric: 'RESPONSES_RECEIVED', target: 10, reward: 20, link: '/surveys?tab=mine', title: bi('Get 10 responses', 'มีคนตอบแบบสอบถามของคุณ 10 คน'), description: bi('Responses to surveys you posted', 'นับคนตอบแบบสอบถามที่คุณโพสต์') },
  { id: 's10-survey30', period: 'SEMESTER', metric: 'SURVEY_ANSWERED', target: 30, reward: 30, link: '/surveys', title: bi('Answer 30 surveys', 'ตอบแบบสอบถาม 30 แบบ'), description: bi('Semester champion', 'แชมป์ประจำเทอม') },
];
export const QUEST_RULES = {
  /** เป้าภารกิจทั้งเทอม (รวมทุกประเภท) ใช้แสดงแถบ "x / 20 ภารกิจ" */
  SEMESTER_GOAL: 20,
} as const;
/** ระดับตามจำนวนภารกิจที่สำเร็จทั้งหมด */
export const QUEST_LEVELS = [
  { at: 0, name: bi('Newcomer', 'มือใหม่') }, { at: 1, name: bi('Starter', 'เริ่มต้น') }, { at: 3, name: bi('Regular', 'ขาประจำ') },
  { at: 6, name: bi('Explorer', 'นักสำรวจ') }, { at: 10, name: bi('Achiever', 'นักล่าภารกิจ') }, { at: 15, name: bi('Champion', 'แชมป์') },
  { at: 21, name: bi('Legend', 'ตำนาน') },
] as const;
export function levelOf(totalClaimed: number) {
  let i = 0;
  while (i + 1 < QUEST_LEVELS.length && totalClaimed >= QUEST_LEVELS[i + 1].at) i++;
  const next = QUEST_LEVELS[i + 1];
  return { level: i + 1, name: QUEST_LEVELS[i].name as string, nextLevelAt: next ? next.at : null };
}

const BKK_OFFSET = 7 * 3_600_000;
/** วันที่ตามเวลาไทย YYYY-MM-DD */
export const bkkDay = (d: Date = new Date()) => new Date(d.getTime() + BKK_OFFSET).toISOString().slice(0, 10);
const bkkStart = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d) - BKK_OFFSET);
/** รอบของภารกิจ: key + ช่วงเวลา [start, end) ตามเวลาไทย
 *  ภาคการศึกษา (ตามปฏิทิน มช. โดยประมาณ): ภาค 1 มิ.ย.–ต.ค. · ภาค 2 พ.ย.–มี.ค. · ภาคฤดูร้อน เม.ย.–พ.ค. */
export function questWindow(period: QuestPeriod, now: Date = new Date()) {
  const b = new Date(now.getTime() + BKK_OFFSET);
  const y = b.getUTCFullYear(); const m = b.getUTCMonth(); const d = b.getUTCDate();
  if (period === 'DAILY') return { key: bkkDay(now), start: bkkStart(y, m, d), end: bkkStart(y, m, d + 1) };
  if (period === 'WEEKLY') {
    const dow = (b.getUTCDay() + 6) % 7; // จันทร์ = 0
    const start = bkkStart(y, m, d - dow);
    return { key: `W${bkkDay(start)}`, start, end: bkkStart(y, m, d - dow + 7) };
  }
  if (m >= 5 && m <= 9) return { key: `${y + 543}-1`, start: bkkStart(y, 5, 1), end: bkkStart(y, 10, 1) };
  if (m >= 10) return { key: `${y + 543}-2`, start: bkkStart(y, 10, 1), end: bkkStart(y + 1, 3, 1) };
  if (m <= 2) return { key: `${y - 1 + 543}-2`, start: bkkStart(y - 1, 10, 1), end: bkkStart(y, 3, 1) };
  return { key: `${y - 1 + 543}-S`, start: bkkStart(y, 3, 1), end: bkkStart(y, 5, 1) };
}
export const semesterLabel = (key: string) => {
  const [yr, t] = key.split('-');
  return t === 'S' ? bi(`Summer ${yr}`, `ภาคฤดูร้อน ${yr}`) : bi(`Semester ${t}/${yr}`, `ภาคเรียนที่ ${t}/${yr}`);
};

export type QuestStatus = 'LOCKED' | 'IN_PROGRESS' | 'READY' | 'CLAIMED';
export interface QuestView {
  id: string; period: QuestPeriod; title: string; description: string; link: string;
  target: number; progress: number; reward: number; status: QuestStatus;
  /** ลำดับด่าน (เฉพาะภาคการศึกษา เริ่ม 1) */
  stage: number | null; endsAt: string; claimedAt: string | null;
}
export interface QuestOverview {
  streak: number; activeToday: boolean;
  level: number; levelName: string; nextLevelAt: number | null; totalClaimed: number;
  semester: { key: string; label: string; claimed: number; goal: number };
  quests: QuestView[];
  /** ภารกิจที่รับรางวัลได้ (ใช้แสดงจุดแดงที่เมนู) */
  ready: number;
}
export interface QuestClaimResult { quest: QuestView; reward: number; balance: number; overview: QuestOverview }
export interface QuestHistoryItem { id: string; questId: string; title: string; period: QuestPeriod; periodKey: string; reward: number; createdAt: string }

// ───────────────────────── แชท ─────────────────────────
// แชท 1:1 ต้องส่งคำขอและให้อีกฝ่ายรับก่อนจึงส่งข้อความได้ บล็อกแล้วส่งไม่ได้ทั้ง 2 ทาง

export const CHAT_RULES = { MAX_BODY: 2000, MAX_INTRO: 200, PAGE: 50, ONLINE_MINUTES: 5 } as const;
export const CHAT_SHARE_TYPES = ['SURVEY', 'EVENT', 'TUTOR'] as const;
export type ChatShareType = (typeof CHAT_SHARE_TYPES)[number];
export const REPORT_REASONS = ['SPAM', 'HARASSMENT', 'INAPPROPRIATE', 'FAKE', 'SCAM', 'OTHER'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_REASON_LABEL: Record<ReportReason, string> = {
  SPAM: bi('Spam', 'สแปม'), HARASSMENT: bi('Harassment or bullying', 'คุกคามหรือกลั่นแกล้ง'), INAPPROPRIATE: bi('Inappropriate content', 'เนื้อหาไม่เหมาะสม'),
  FAKE: bi('Fake profile', 'โปรไฟล์ปลอม'), SCAM: bi('Scam or fraud', 'หลอกลวง'), OTHER: bi('Something else', 'อื่น ๆ'),
};

export const chatRequestSchema = z.object({ userId: z.string().min(1), intro: z.string().trim().max(CHAT_RULES.MAX_INTRO).optional().default('') });
export type ChatRequestInput = z.input<typeof chatRequestSchema>;
export const sendMessageSchema = z.object({
  body: z.string().trim().max(CHAT_RULES.MAX_BODY).default(''),
  share: z.object({ type: z.enum(CHAT_SHARE_TYPES), id: z.string().min(1) }).optional(),
  clientId: z.string().min(8).max(64),
}).refine((m) => m.body.length > 0 || !!m.share, { message: bi('Type a message', 'พิมพ์ข้อความก่อนส่ง'), path: ['body'] });
export type SendMessageInput = z.input<typeof sendMessageSchema>;
export const reportUserSchema = z.object({ reason: z.enum(REPORT_REASONS), detail: z.string().trim().max(500).optional().default(''), conversationId: z.string().optional() });
export type ReportUserInput = z.input<typeof reportUserSchema>;

export interface ChatUser { id: string; name: string; faculty: string | null; studyYear: number | null; verified: boolean; online: boolean }
export interface ChatProfile extends ChatUser {
  sharedInterests: string[];
  conversation: { id: string; status: 'PENDING' | 'ACCEPTED' | 'DECLINED'; requestedByMe: boolean } | null;
  blockedByMe: boolean;
}
export interface SharedCard { type: ChatShareType; id: string; title: string; meta: string; available: boolean }
export interface ChatMessageItem { id: string; body: string; mine: boolean; createdAt: string; read: boolean; share: SharedCard | null; clientId: string | null }
export interface ConversationSummary {
  id: string; other: ChatUser; status: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  /** คำขอที่ส่งมาหาฉัน (รอฉันตอบ) */
  incoming: boolean; intro: string | null;
  last: { body: string; mine: boolean; at: string; share: ChatShareType | null } | null;
  unread: number; lastMessageAt: string;
}
export interface ConversationDetail extends ConversationSummary { blockedByMe: boolean; blockedMe: boolean; messages: ChatMessageItem[]; hasMore: boolean }
export const REPORT_STATUSES = ['NEW', 'REVIEWING', 'RESOLVED'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];
export const resolveReportSchema = z.object({ note: z.string().trim().max(300).optional().default('') });
export interface AdminReportItem {
  id: string; reporter: ChatUser; reported: ChatUser; reason: ReportReason; detail: string | null; conversationId: string | null; createdAt: string; resolved: boolean;
  /** NEW = ใหม่ · REVIEWING = กำลังตรวจ · RESOLVED = ตรวจแล้ว */
  status: ReportStatus; resolutionNote: string | null; resolvedAt: string | null;
  /** รายงานรีวิวติวเตอร์ */
  review: { id: string; postId: string; comment: string; rating: number; hidden: boolean } | null;
}

// ───────────────────────── ติวเตอร์ (Tutor) ─────────────────────────
// ค่าเรียนเป็นเหรียญ ชำระผ่าน TEMBO เท่านั้น: มัดจำ (DEPOSIT_PERCENT) ตอนจองเข้า Escrow → หลังเรียนเสร็จผู้เรียนชำระยอดคงเหลือ
// เรียนเสร็จ (ทั้ง 2 ฝ่ายยืนยัน หรือไม่มีใครแจ้งปัญหาภายใน 48 ชม.) → คืนมัดจำผู้เรียนเต็มจำนวน
// ติวเตอร์ไม่มา/ยกเลิก → คืนเต็ม · ผู้เรียนไม่มา → มัดจำถูกริบ (ออกจากระบบ ไม่โอนให้ติวเตอร์ กันการโอนเหรียญหากัน)
// ผู้เรียนยกเลิกก่อนเริ่ม ≥ 24 ชม. คืนเต็ม / น้อยกว่านั้นคืนครึ่งเดียว · ทั้ง 2 ฝ่ายแจ้งไม่ตรงกัน → แอดมินตัดสิน

export const TUTOR_RULES = {
  DEPOSIT_PER_HOUR: 50,
  DURATIONS: [30, 60, 90, 120] as readonly number[],
  SLOT_STEP_MINUTES: 30,
  MIN_LEAD_HOURS: 2,
  MAX_DAYS_AHEAD: 30,
  FREE_CANCEL_HOURS: 24,
  LATE_CANCEL_REFUND_PERCENT: 50,
  SETTLE_AFTER_HOURS: 48,
  REMIND_BEFORE_MINUTES: 60,
  REVIEW_REWARD: 10,
  REVIEW_MAX: 500,
  MAX_PRICE: 5000,
  MAX_TAGS: 6,
  /** มัดจำตอนจอง (% ของค่าเรียนรวม) — ส่วนที่เหลือชำระผ่าน TEMBO หลังเรียนเสร็จ */
  DEPOSIT_PERCENT: 20,
} as const;
export const tutorDeposit = (minutes: number) => Math.ceil((minutes / 60) * TUTOR_RULES.DEPOSIT_PER_HOUR);
export const tutorPrice = (pricePerHour: number, minutes: number) => Math.round((pricePerHour * minutes) / 60);
/** มัดจำของการจอง: ค่าเรียนรวม × DEPOSIT_PERCENT (ปัดขึ้น) · ค่าเรียน 0 = ไม่มีมัดจำ */
export const tutorBookingDeposit = (price: number) => (price > 0 ? Math.min(price, Math.max(1, Math.ceil((price * TUTOR_RULES.DEPOSIT_PERCENT) / 100))) : 0);
/** ข้อความเตือนในหน้าจอง (ตามเอกสาร Tutor System Update) */
export const TUTOR_PAY_WARNING = bi(
  'For safe transactions, please pay through TEMBO only. We don’t recommend transferring money or paying the tutor directly.',
  'เพื่อความปลอดภัยในการทำธุรกรรม กรุณาชำระเงินผ่านระบบ TEMBO เท่านั้น ไม่แนะนำให้โอนเงินหรือชำระเงินกับผู้สอนโดยตรง',
);

export const TUTOR_SUBJECTS = ['PROGRAMMING', 'MATH', 'SCIENCE', 'ENGINEERING', 'LANGUAGE', 'BUSINESS', 'DESIGN', 'EXAM', 'OTHER'] as const;
export type TutorSubject = (typeof TUTOR_SUBJECTS)[number];
export const TUTOR_SUBJECT_LABEL: Record<TutorSubject, string> = {
  PROGRAMMING: bi('Programming', 'เขียนโปรแกรม'), MATH: bi('Mathematics', 'คณิตศาสตร์'), SCIENCE: bi('Science', 'วิทยาศาสตร์'),
  ENGINEERING: bi('Engineering', 'วิศวกรรม'), LANGUAGE: bi('Languages', 'ภาษา'), BUSINESS: bi('Business & Economics', 'ธุรกิจและเศรษฐศาสตร์'),
  DESIGN: bi('Design & Arts', 'ออกแบบและศิลปะ'), EXAM: bi('Exam prep', 'เตรียมสอบ'), OTHER: bi('Other', 'อื่น ๆ'),
};
export const TUTOR_MODES = ['ONLINE', 'ONSITE', 'BOTH'] as const;
export type TutorMode = (typeof TUTOR_MODES)[number];
export const TUTOR_MODE_LABEL: Record<TutorMode, string> = { ONLINE: bi('Online', 'ออนไลน์'), ONSITE: bi('On-site', 'เจอตัว'), BOTH: bi('Online / On-site', 'ออนไลน์ / เจอตัว') };
export const REVIEW_TAGS = ['CLEAR', 'PATIENT', 'PREPARED', 'EXAMPLES', 'ON_TIME', 'FRIENDLY'] as const;
export type ReviewTag = (typeof REVIEW_TAGS)[number];
export const REVIEW_TAG_LABEL: Record<ReviewTag, string> = {
  CLEAR: bi('Clear explanations', 'อธิบายเข้าใจง่าย'), PATIENT: bi('Patient', 'ใจเย็น'), PREPARED: bi('Well prepared', 'เตรียมตัวมาดี'),
  EXAMPLES: bi('Great examples', 'ยกตัวอย่างดี'), ON_TIME: bi('On time', 'ตรงเวลา'), FRIENDLY: bi('Friendly', 'เป็นกันเอง'),
};
export const WEEKDAY_LABEL = [bi('Sun', 'อา.'), bi('Mon', 'จ.'), bi('Tue', 'อ.'), bi('Wed', 'พ.'), bi('Thu', 'พฤ.'), bi('Fri', 'ศ.'), bi('Sat', 'ส.')];

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, bi('Use HH:MM', 'ใช้รูปแบบ HH:MM'));
export const availabilitySchema = z.array(z.object({ day: z.number().int().min(0).max(6), start: hhmm, end: hhmm })
  .refine((w) => w.start < w.end, { message: bi('End after start', 'เวลาจบต้องหลังเวลาเริ่ม'), path: ['end'] })).max(21);
export type Availability = z.infer<typeof availabilitySchema>;

/**
 * หมวดวิชาจากชื่อวิชาที่ผู้สอนพิมพ์เอง (Figma: ช่อง "วิชา" เป็นข้อความอิสระ) — ใช้กับตัวกรองหมวดและชิปหมวดบนการ์ด
 * ตรวจคำเฉพาะก่อนคำกว้าง เช่น "ภาษา JAVA" → เขียนโปรแกรม (ไม่ใช่ ภาษา)
 */
export function inferTutorSubject(text: string): TutorSubject {
  const s = ` ${text.toLowerCase()} `;
  const rules: [TutorSubject, RegExp][] = [
    ['PROGRAMMING', /java|python|c\+\+|c#|javascript|typescript|\bjs\b|program|coding|\bcode|โปรแกรม|โค้ด|algorithm|อัลกอริทึม|data struct|โครงสร้างข้อมูล|\bweb|เว็บ|\bsql|database|ฐานข้อมูล|react|flutter|kotlin|swift|machine learning|\bai\b|คอมพิวเตอร์|computer/],
    ['LANGUAGE', /english|ภาษาอังกฤษ|toeic|ielts|toefl|cu-tep|japanese|ญี่ปุ่น|chinese|ภาษาจีน|จีนกลาง|korean|เกาหลี|french|ฝรั่งเศส|german|เยอรมัน|spanish|สเปน|ภาษาไทย|grammar|แกรมม่า|speaking|conversation/],
    ['EXAM', /tgat|tpat|a-level|alevel|o-net|onet|\bgat\b|\bpat\b|tcas|สอบเข้า|เตรียมสอบ|ติวสอบ|exam/],
    ['MATH', /math|คณิต|calculus|แคลคูลัส|statistic|สถิติ|algebra|พีชคณิต|linear|เมทริกซ์|matrix|probability|ความน่าจะเป็น|discrete|ดิสครีต/],
    ['SCIENCE', /physics|ฟิสิกส์|chem|เคมี|biolog|ชีวะ|ชีววิทยา|science|วิทยาศาสตร์|anatomy|กายวิภาค/],
    ['ENGINEERING', /engineer|วิศว|circuit|วงจร|electr|ไฟฟ้า|mechanic|กลศาสตร์|thermo|อุณหพลศาสตร์|static|สถิตยศาสตร์|cad\b|drawing eng/],
    ['BUSINESS', /business|ธุรกิจ|econ|เศรษฐ|account|บัญชี|marketing|การตลาด|finance|การเงิน|management|การจัดการ|lawyer|กฎหมาย|\blaw\b/],
    ['DESIGN', /design|ออกแบบ|figma|photoshop|illustrator|art\b|ศิลป|วาด|drawing|ดนตรี|music|กีตาร์|guitar|piano|เปียโน|ถ่ายภาพ|photo/],
  ];
  return rules.find(([, r]) => r.test(s))?.[0] ?? 'OTHER';
}

const tutorFields = {
  /** หมวด — ไม่ส่งมา = ระบบจัดหมวดจากชื่อวิชา */
  subject: z.enum(TUTOR_SUBJECTS).optional(),
  /** Figma: "วิชา" (พิมพ์เอง) */
  subjectName: z.string().trim().max(80).optional().default(''),
  /** Figma: "หัวข้อ (ไม่บังคับ)" — ว่าง = ใช้ชื่อวิชา */
  topic: z.string().trim().max(80).optional().default(''),
  description: z.string().trim().min(20, bi('Tell students a bit more (at least 20 characters)', 'เล่ารายละเอียดอย่างน้อย 20 ตัวอักษร')).max(1500),
  experience: z.string().trim().max(300).optional().default(''),
  flexibleDuration: z.boolean().optional().default(false),
  pricePerHour: z.number().int().min(0).max(TUTOR_RULES.MAX_PRICE),
  mode: z.enum(TUTOR_MODES),
  place: z.string().trim().max(150).optional().default(''),
  tags: z.array(z.string().trim().min(1).max(24)).max(TUTOR_RULES.MAX_TAGS).default([]),
  coverUrl: z.string().trim().max(500).refine((u) => u === '' || isCoverUrl(u), bi('Upload an image or paste a link that starts with https://', 'อัปโหลดรูป หรือวางลิงก์ที่ขึ้นต้นด้วย https://')).optional().default(''),
  durations: z.array(z.number().int().refine((n) => TUTOR_RULES.DURATIONS.includes(n))).min(1, bi('Pick at least one lesson length', 'เลือกความยาวคาบอย่างน้อย 1 แบบ')).default([60]),
  availability: availabilitySchema.min(1, bi('Add at least one available time', 'เพิ่มเวลาว่างอย่างน้อย 1 ช่วง')),
};
export const createTutorPostSchema = z.object(tutorFields).refine((t) => (t.subjectName || t.topic).length >= 2, { message: bi('Add the subject you teach', 'กรอกชื่อวิชา'), path: ['subjectName'] });
export type CreateTutorPostInput = z.input<typeof createTutorPostSchema>;
export const updateTutorPostSchema = z.object({ ...tutorFields, subjectName: z.string().trim().max(80).optional(), topic: z.string().trim().max(80).optional(), experience: z.string().trim().max(300).optional(), flexibleDuration: z.boolean().optional(), place: z.string().trim().max(150).optional(), tags: tutorFields.tags.optional(), coverUrl: z.string().trim().max(500).refine((u) => u === '' || isCoverUrl(u)).optional(), durations: z.array(z.number().int().refine((n) => TUTOR_RULES.DURATIONS.includes(n))).min(1).optional() }).partial().extend({ open: z.boolean().optional() });
/** สถานะการตรวจโพสต์ (แยกจากสถานะการจอง) */
export const TUTOR_POST_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type TutorPostStatus = (typeof TUTOR_POST_STATUSES)[number];
export const TUTOR_POST_STATUS_LABEL: Record<TutorPostStatus, string> = {
  PENDING: bi('Pending approval', 'รอตรวจสอบ'), APPROVED: bi('Approved', 'อนุมัติแล้ว'), REJECTED: bi('Not approved', 'ไม่ผ่านการตรวจสอบ'),
};
export const rejectTutorPostSchema = z.object({ reason: z.string().trim().min(3, bi('Tell the tutor why (at least 3 characters)', 'ระบุเหตุผลอย่างน้อย 3 ตัวอักษร')).max(300) });
export type UpdateTutorPostInput = z.input<typeof updateTutorPostSchema>;

export interface TutorPerson { id: string; name: string; faculty: string | null; studyYear: number | null; verified: boolean }
export interface TutorPostSummary {
  id: string; tutor: TutorPerson; subject: TutorSubject; subjectName: string; topic: string; flexibleDuration: boolean; description: string; tags: string[];
  pricePerHour: number; mode: TutorMode; place: string | null; coverUrl: string | null; durations: number[];
  rating: number | null; ratingCount: number; bookingCount: number; open: boolean; saved: boolean;
  /** เวลาว่างใกล้ที่สุดที่จองได้ (ไม่มี = null) */
  nextSlot: string | null; isMine: boolean; createdAt: string;
  /** สถานะการตรวจ — คนอื่นเห็นเฉพาะโพสต์ APPROVED */
  status: TutorPostStatus;
  /** เหตุผลที่ไม่ผ่าน (เฉพาะเจ้าของโพสต์ / แอดมิน) */
  reviewNote: string | null; submittedAt: string | null; reviewedAt: string | null;
}
export interface TutorReviewItem { id: string; author: string; rating: number; tags: ReviewTag[]; comment: string; createdAt: string; mine: boolean }
export interface TutorPostDetail extends TutorPostSummary {
  experience: string; availability: Availability; nextSlots: string[];
  reviews: TutorReviewItem[]; tagCounts: { tag: ReviewTag; count: number }[];
  /** เหตุผลที่จองไม่ได้ (null = จองได้) */
  bookBlocked: string | null;
}
export interface TutorSlot { startsAt: string; available: boolean }
/** คิวตรวจโพสต์ติวเตอร์ (Admin) */
export interface AdminTutorPostItem extends TutorPostDetail { tutorEmail: string | null }
/** เมนู Tutor: All (ติวเตอร์) / Classes (คลาสเรียน) / My Bookings / My Classes */
export const TUTOR_FILTERS = ['all', 'classes', 'bookings', 'myclasses'] as const;
export type TutorFilter = (typeof TUTOR_FILTERS)[number];

export const createBookingSchema = z.object({
  startsAt: z.coerce.date(),
  minutes: z.number().int().refine((n) => TUTOR_RULES.DURATIONS.includes(n), bi('Pick a lesson length', 'เลือกความยาวคาบ')),
  note: z.string().trim().max(300).optional().default(''),
});
export type CreateBookingInput = z.input<typeof createBookingSchema>;
export const BOOKING_OUTCOMES = ['HAPPENED', 'OTHER_NO_SHOW', 'MY_NO_SHOW'] as const;
export const bookingOutcomeSchema = z.object({ outcome: z.enum(BOOKING_OUTCOMES) });
export type BookingOutcome = (typeof BOOKING_OUTCOMES)[number];
export const cancelBookingSchema = z.object({ reason: z.string().trim().max(200).optional().default('') });
export const tutorReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  tags: z.array(z.enum(REVIEW_TAGS)).max(REVIEW_TAGS.length).default([]),
  comment: z.string().trim().max(TUTOR_RULES.REVIEW_MAX).default(''),
});
export type TutorReviewInput = z.input<typeof tutorReviewSchema>;
export const reportReviewSchema = z.object({ reason: z.enum(REPORT_REASONS), detail: z.string().trim().max(500).optional().default('') });
export const RESOLVE_OUTCOMES = ['COMPLETED', 'REFUNDED', 'NO_SHOW'] as const;
export const resolveBookingSchema = z.object({ outcome: z.enum(RESOLVE_OUTCOMES), note: z.string().trim().max(300).optional().default('') });

export type TutorBookingStatus = 'CONFIRMED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW' | 'REFUNDED' | 'DISPUTED';
/** ช่วงของการจองที่หน้าเว็บใช้เลือกปุ่ม */
export type BookingPhase = 'UPCOMING' | 'IN_PROGRESS' | 'AWAITING' | 'SETTLED' | 'CANCELLED' | 'DISPUTED';
/**
 * สถานะการชำระเงิน (แยกจากสถานะการจอง)
 * DEPOSIT_PAID = จ่ายมัดจำแล้ว รอเรียน · BALANCE_DUE = เรียนจบแล้ว รอชำระยอดคงเหลือ · PAID = ชำระครบ
 * REFUNDED = คืนเงินแล้ว · CLOSED = ปิดแล้ว (เช่น ผู้เรียนไม่มา มัดจำเป็นของติวเตอร์)
 */
export type TutorPaymentStatus = 'DEPOSIT_PAID' | 'BALANCE_DUE' | 'PAID' | 'REFUNDED' | 'CLOSED';
export const TUTOR_PAYMENT_STATUS_LABEL: Record<TutorPaymentStatus, string> = {
  DEPOSIT_PAID: bi('Deposit paid', 'ชำระมัดจำแล้ว'), BALANCE_DUE: bi('Balance due', 'รอชำระยอดคงเหลือ'), PAID: bi('Paid in full', 'ชำระครบแล้ว'),
  REFUNDED: bi('Refunded', 'คืนเงินแล้ว'), CLOSED: bi('Closed', 'ปิดการชำระแล้ว'),
};
/** รายการเงินของการจอง (ตรวจสอบย้อนหลังได้จาก ledger) */
export interface TutorPaymentLine { kind: 'DEPOSIT' | 'BALANCE' | 'REFUND' | 'PAYOUT' | 'FEE'; amount: number; at: string; ref: string }
export interface TutorBookingItem {
  id: string; code: string; role: 'LEARNER' | 'TUTOR';
  post: { id: string; topic: string; subject: TutorSubject };
  tutor: TutorPerson; learner: TutorPerson;
  startsAt: string; endsAt: string; minutes: number; price: number; mode: TutorMode; place: string | null;
  /** deposit = มัดจำที่ผู้เรียนจ่ายเข้า Escrow ตอนจอง · forfeited = ส่วนที่จ่ายให้ติวเตอร์ (ก่อนหักค่าธรรมเนียม) */
  deposit: number; refunded: number; forfeited: number;
  /** ยอดคงเหลือหลังหักมัดจำ (price − deposit) · ที่จ่ายแล้ว · ที่ยังค้างตอนนี้ */
  remaining: number; paidRemaining: number; remainingDue: number;
  paymentStatus: TutorPaymentStatus; canPayRemaining: boolean; payments: TutorPaymentLine[];
  feePercent: number; platformFee: number; tutorPayout: number;
  /** ประมาณการตอนเรียนเสร็จ: ค่าธรรมเนียม / ติวเตอร์ได้รับ */
  feePreview: { fee: number; net: number };
  status: TutorBookingStatus; phase: BookingPhase;
  note: string | null; cancelReason: string | null; cancelledByMe: boolean;
  myReport: string | null; otherReport: string | null; myReportAt: string | null;
  /** ยกเลิกตอนนี้จะได้คืนกี่เหรียญ (null = ยกเลิกไม่ได้) */
  cancelRefund: number | null;
  canReport: boolean; canReview: boolean; reviewed: boolean;
  /** เวลาที่ระบบจะสรุปผลอัตโนมัติ (กรณีอีกฝ่ายยังไม่ตอบ) */
  autoSettleAt: string; settledAt: string | null; createdAt: string;
}
export interface TutorBoard {
  posts: TutorPostSummary[];
  stats: { upcoming: number; completed: number; students: number; /** เหรียญที่ได้รับจริง (หลังหักค่าธรรมเนียม) */ earned: number; rating: number | null; ratingCount: number };
}
export interface AdminDisputeItem extends TutorBookingItem { learnerReport: string | null; tutorReport: string | null; adminDecidedAt: string | null; adminNote: string | null }

// ───────────────────────── Society (เพื่อน) ─────────────────────────
// หาเพื่อนจากความสนใจ/คณะ/ชั้นปี → ส่งคำขอเป็นเพื่อน → อีกฝ่ายรับ = เป็นเพื่อน + แชทกันได้ทันที

export const SOCIETY_RULES = { MAX_MESSAGE: 200, PAGE: 50 } as const;
export const SOCIETY_FILTERS = ['best', 'faculty', 'year'] as const;
export type SocietyFilter = (typeof SOCIETY_FILTERS)[number];
export type FriendRelation = 'NONE' | 'OUTGOING' | 'INCOMING' | 'FRIENDS';
export const friendRequestSchema = z.object({ userId: z.string().min(1), message: z.string().trim().max(SOCIETY_RULES.MAX_MESSAGE).optional().default('') });
export type FriendRequestInput = z.input<typeof friendRequestSchema>;

export interface SocietyPerson {
  id: string; name: string; faculty: string | null; major: string | null; studyYear: number | null; verified: boolean; online: boolean;
  interests: string[]; skills: string[]; sharedInterests: string[]; mutualFriends: number;
  relation: FriendRelation;
  /** id ของคำขอเป็นเพื่อน (ถ้ามี) */
  requestId: string | null;
}
export interface SocietyActivity { type: 'SURVEY' | 'EVENT' | 'TUTOR'; id: string; title: string; meta: string; at: string }
export interface SocietyProfile extends SocietyPerson {
  bio: string | null;
  /** ข้อความที่แนบมากับคำขอ (เฉพาะคำขอที่ส่งมาหาฉัน) */
  requestMessage: string | null;
  mutualNames: string[];
  activity: SocietyActivity[]; activityCount: number;
  reviews: { rating: number | null; count: number; latest: { comment: string; reviewer: string } | null };
  blockedByMe: boolean; isMe: boolean;
}
export interface FriendsResponse {
  friends: SocietyPerson[];
  incoming: (SocietyPerson & { message: string | null; at: string })[];
  outgoing: (SocietyPerson & { at: string })[];
}

export interface OfficialPoster { id: string; name: string; email: string; faculty: string | null; canPostUniversity: boolean; canPostFaculty: boolean }
export const officialPosterSchema = z.object({ email: z.string().trim().toLowerCase().email(), canPostUniversity: z.boolean(), canPostFaculty: z.boolean() });

// ───────────────────────── นโยบายรางวัลและรายได้ (Reward, Incentive & Monetization Policy) ─────────────────────────
// ค่าทั้งหมดแอดมินปรับได้จากหลังบ้าน (Admin Configuration) — ค่าเริ่มต้นอยู่ที่นี่

export interface PlatformSettings {
  /** ผู้ยืนยันอีเมลมหาวิทยาลัย: โพสต์ฟรีต่อเดือน (แบบสอบถาม + กิจกรรม นับรวมกัน) */
  freePostsPerMonth: number;
  /** ค่าโพสต์สำหรับผู้ยังไม่ยืนยัน (และผู้ยืนยันที่ใช้โควตาฟรีหมดแล้ว) */
  postFee: number;
  /** รางวัลต่อคนต่ำสุด/สูงสุด (0 = ให้โพสต์แบบไม่มีรางวัลได้) */
  minReward: number;
  maxReward: number;
  /** งบสนับสนุนจากแอดมิน */
  supportTotalBudget: number;
  supportMaxPerPost: number;
  supportMaxPerParticipant: number;
  /** ค่าธรรมเนียมติวเตอร์ (% ของค่าเรียน) */
  tutorFeePercent: number;
  /** สิทธิ์การสร้างเนื้อหาของผู้ที่ยังไม่ยืนยันอีเมลมหาวิทยาลัย */
  unverifiedCanPost: { survey: boolean; event: boolean; tutor: boolean };
  /** ปรับภารกิจ: รางวัล / เป้าหมาย / เปิด-ปิด / รวมในการสุ่ม (ตาม id ใน QUESTS หรือภารกิจที่แอดมินเพิ่ม) */
  quests: Record<string, { reward?: number; target?: number; enabled?: boolean; random?: boolean }>;
  /** ภารกิจที่แอดมินเพิ่มเอง (ใช้ตัวนับเดียวกับภารกิจในระบบ) */
  customQuests: CustomQuest[];
  /** สุ่มภารกิจให้ผู้ใช้แต่ละคน: จำนวนภารกิจต่อรอบ (0 = แสดงทั้งหมด) — ภารกิจที่ไม่ได้ติ๊ก "รวมในการสุ่ม" แสดงเสมอ */
  questRandom: { DAILY: number; WEEKLY: number };
}
export interface CustomQuest { id: string; title: string; metric: QuestMetric; period: 'DAILY' | 'WEEKLY'; target: number; reward: number; enabled: boolean; random: boolean }
export const QUEST_METRIC_LABEL: Record<QuestMetric, string> = {
  ACTIVE_TODAY: bi('Open TEMBO', 'เข้าแอป'),
  ACTIVE_DAYS: bi('Days active', 'จำนวนวันที่เข้าแอป'),
  SURVEY_ANSWERED: bi('Answer surveys', 'ตอบแบบสอบถาม'),
  EVENT_REGISTERED: bi('Register for events', 'ลงทะเบียนกิจกรรม'),
  EVENT_ATTENDED: bi('Check in at events', 'เข้าร่วมกิจกรรม (เช็กอิน)'),
  PROFILE_DONE: bi('Complete profile', 'ตั้งค่าโปรไฟล์'),
  CHAT_CONNECTED: bi('Start chats', 'ทักทายเพื่อนใหม่'),
  POSTED: bi('Post something', 'โพสต์'),
  RESPONSES_RECEIVED: bi('Get survey responses', 'มีคนตอบแบบสอบถามของคุณ'),
  SAVED: bi('Save posts', 'เก็บสิ่งที่สนใจ'),
};
export const QUEST_METRIC_LINK: Record<QuestMetric, string> = {
  ACTIVE_TODAY: '/feed', ACTIVE_DAYS: '/feed', SURVEY_ANSWERED: '/surveys', EVENT_REGISTERED: '/events', EVENT_ATTENDED: '/events',
  PROFILE_DONE: '/me', CHAT_CONNECTED: '/society', POSTED: '/surveys/new', RESPONSES_RECEIVED: '/me/surveys', SAVED: '/events',
};
export const PLATFORM_DEFAULTS: PlatformSettings = {
  freePostsPerMonth: 5, postFee: 50, minReward: 0, maxReward: 1000,
  supportTotalBudget: 5000, supportMaxPerPost: 500, supportMaxPerParticipant: 20,
  tutorFeePercent: 5, unverifiedCanPost: { survey: true, event: true, tutor: false }, quests: {},
  customQuests: [], questRandom: { DAILY: 0, WEEKLY: 0 },
};
const nonNeg = (max: number) => z.number().int().min(0).max(max);
export const platformSettingsSchema = z.object({
  freePostsPerMonth: nonNeg(100), postFee: nonNeg(10_000), minReward: nonNeg(1000), maxReward: z.number().int().min(1).max(100_000),
  supportTotalBudget: nonNeg(10_000_000), supportMaxPerPost: nonNeg(1_000_000), supportMaxPerParticipant: nonNeg(10_000),
  tutorFeePercent: z.number().min(0).max(50),
  unverifiedCanPost: z.object({ survey: z.boolean(), event: z.boolean(), tutor: z.boolean() }),
  quests: z.record(z.object({ reward: nonNeg(10_000).optional(), target: z.number().int().min(1).max(10_000).optional(), enabled: z.boolean().optional(), random: z.boolean().optional() })).default({}),
  customQuests: z.array(z.object({
    id: z.string().regex(/^c-[a-z0-9]{4,20}$/),
    title: z.string().trim().min(2, bi('Name the mission', 'ตั้งชื่อภารกิจ')).max(60),
    metric: z.enum(QUEST_METRICS), period: z.enum(['DAILY', 'WEEKLY']),
    target: z.number().int().min(1).max(10_000), reward: nonNeg(10_000), enabled: z.boolean(), random: z.boolean(),
  })).max(50).default([]),
  questRandom: z.object({ DAILY: nonNeg(20), WEEKLY: nonNeg(20) }).default({ DAILY: 0, WEEKLY: 0 }),
}).refine((v) => v.minReward <= v.maxReward, { message: bi('Minimum reward must not exceed maximum', 'รางวัลต่ำสุดต้องไม่เกินสูงสุด'), path: ['minReward'] });

/** สิทธิ์โพสต์ของผู้ใช้เดือนนี้ */
export interface PostingAllowance {
  verified: boolean; freePerMonth: number; usedThisMonth: number; freeLeft: number;
  /** ค่าโพสต์ของโพสต์ถัดไป (0 = ฟรี) */
  nextFee: number;
  minReward: number; maxReward: number;
}
/** งบสนับสนุน (Admin Support & Budget Management) */
export interface SupportBudget { total: number; used: number; pending: number; remaining: number; maxPerPost: number; maxPerParticipant: number }
export interface SupportRequestItem {
  id: string; kind: 'SURVEY' | 'EVENT'; title: string; description: string | null; reason: string | null;
  owner: { name: string | null; email: string; faculty: string | null; verified: boolean };
  participants: number; rewardPerParticipant: number; requested: number; responses: number; createdAt: string;
}
export const reviewSupportSchema = z.object({ approve: z.boolean(), amount: z.number().int().min(0).optional(), note: z.string().trim().max(300).optional() });
export interface SupportHistoryItem { id: string; kind: 'SURVEY' | 'EVENT'; title: string; status: string; requested: number; approved: number; participants: number; reached: number; createdAt: string }
export interface AdminOverview {
  budget: SupportBudget; history: SupportHistoryItem[];
  revenue: { postFees: number; tutorFees: number; total: number };
}

// ───────── โฆษณาและประชาสัมพันธ์ (Advertisement & Promotion) ─────────
export const AD_KINDS = ['BANNER', 'FEATURED'] as const;
export type AdKind = (typeof AD_KINDS)[number];
export const AD_TARGETS = ['SURVEY', 'EVENT', 'TUTOR'] as const;
export const adInputSchema = z.object({
  kind: z.enum(AD_KINDS),
  title: z.string().trim().min(2).max(100),
  body: z.string().trim().max(200).optional().default(''),
  advertiser: z.string().trim().min(2).max(100),
  imageUrl: z.union([coverUrlSchema, z.literal('')]).optional().default(''),
  linkUrl: z.union([httpsUrlSchema, z.literal('')]).optional().default(''),
  targetType: z.enum(AD_TARGETS).optional(),
  targetId: z.string().trim().max(50).optional(),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  active: z.boolean().default(true),
  /** ราคาที่ตกลงกับผู้ลงโฆษณา (บันทึกไว้อ้างอิง ไม่ได้เรียกเก็บผ่านระบบ) */
  priceNote: z.string().trim().max(100).optional().default(''),
  /** แบนเนอร์: TOP = บนสุด (ของ TEMBO) · SIDE = กล่องด้านข้าง (ผู้ลงโฆษณา) */
  slot: z.enum(['TOP', 'SIDE']).optional().default('TOP'),
  paymentStatus: z.enum(['UNPAID', 'PAID', 'FREE']).optional().default('FREE'),
}).refine((a) => a.endsAt > a.startsAt, { message: bi('End after start', 'วันสิ้นสุดต้องหลังวันเริ่ม'), path: ['endsAt'] })
  .refine((a) => a.kind === 'BANNER' || (!!a.targetType && !!a.targetId), { message: bi('Pick the post to feature', 'เลือกโพสต์ที่จะโปรโมต'), path: ['targetId'] });
export type AdInput = z.input<typeof adInputSchema>;
export interface AdItem {
  id: string; kind: AdKind; title: string; body: string | null; advertiser: string; imageUrl: string | null; linkUrl: string | null;
  targetType: 'SURVEY' | 'EVENT' | 'TUTOR' | null; targetId: string | null; startsAt: string; endsAt: string; active: boolean;
  priceNote: string | null; impressions: number; clicks: number;
  slot: 'TOP' | 'SIDE'; paymentStatus: 'UNPAID' | 'PAID' | 'FREE';
}
export interface ActiveAds { banners: AdItem[]; featured: (FeedItem & { adId: string })[]; /** กล่องโฆษณาด้านข้าง (ผู้ลงโฆษณา) */ side: AdItem | null }

/** ค่าธรรมเนียมติวเตอร์: คืน { fee, net } จากค่าเรียน (เหรียญ) */
export function tutorFee(price: number, percent: number) {
  const fee = Math.round((price * percent) / 100);
  return { fee, net: price - fee };
}

// ───────── Reminder (คอลัมน์ขวาของหน้า Feed) ─────────
/** Reminder (คอลัมน์ขวา): กำหนดการที่กำลังจะมาถึงของผู้ใช้ เรียงตามความใกล้ — ไม่รวมแบบสอบถาม */
export type ReminderKind = 'EVENT' | 'WAITLIST' | 'HOSTING' | 'LESSON' | 'TUTOR_NOTE';
export interface ReminderItem {
  id: string; kind: ReminderKind; title: string;
  /** สถานที่ / กับใคร / ข้อความจากติวเตอร์ */
  detail: string | null;
  /** เวลาเริ่ม (หรือเวลาที่แจ้งเตือน สำหรับ TUTOR_NOTE) */
  at: string;
  /** "อีก 3 วัน" / "พรุ่งนี้ · 18:00" / "กำลังจัดอยู่" */
  when: string;
  urgent: boolean;
  link: string;
}
export interface RemindersResponse { items: ReminderItem[] }

// ───────── สนใจลงโฆษณา → ส่งข้อความหาแอดมิน ─────────
/** ตำแหน่งที่ผู้ลงโฆษณาเลือกได้ (การปักหมุดโพสต์ไว้บนสุดเป็นของแอดมินเท่านั้น) */
export const AD_PLACEMENTS = ['TOP_BANNER', 'SIDEBAR', 'NOT_SURE'] as const;
export type AdPlacement = (typeof AD_PLACEMENTS)[number];
export const AD_PLACEMENT_LABEL: Record<AdPlacement, string> = {
  TOP_BANNER: bi('Top banner (full width)', 'แบนเนอร์บนสุด (เต็มความกว้าง)'),
  SIDEBAR: bi('Side box 300 × 250 (stays on screen)', 'กล่องด้านข้าง 300 × 250 (แสดงค้างขณะเลื่อน)'),
  NOT_SURE: bi('Not sure yet', 'ยังไม่แน่ใจ ขอคำแนะนำ'),
};
export const adInquirySchema = z.object({
  placement: z.enum(AD_PLACEMENTS).default('NOT_SURE'),
  organization: z.string().trim().max(100).optional().default(''),
  note: z.string().trim().max(500).optional().default(''),
});
export type AdInquiryInput = z.input<typeof adInquirySchema>;

// ───────────────────────── เติมเหรียญ (โอนเงิน + แนบสลิป → แอดมินอนุมัติ) ─────────────────────────

export const TOPUP_RULES = {
  /** 10 เหรียญ = 1 บาท */
  COINS_PER_BAHT: 10,
  PACKS: [50, 200, 500, 1000],
  MIN_COINS: 10,
  MAX_COINS: 100_000,
  /** คำขอที่รอตรวจได้พร้อมกันไม่เกิน */
  MAX_PENDING: 3,
  /** วันเวลาที่โอนย้อนหลังได้ไม่เกิน … วัน */
  MAX_PAID_DAYS_AGO: 7,
} as const;
export const coinsToBaht = (coins: number) => coins / TOPUP_RULES.COINS_PER_BAHT;
export const topupCoinsSchema = z.number({ invalid_type_error: bi('Enter the number of Coin', 'กรอกจำนวนเหรียญ') }).int(bi('Whole numbers only', 'ต้องเป็นจำนวนเต็ม'))
  .min(TOPUP_RULES.MIN_COINS, bi(`At least ${TOPUP_RULES.MIN_COINS} Coin`, `อย่างน้อย ${TOPUP_RULES.MIN_COINS} เหรียญ`))
  .max(TOPUP_RULES.MAX_COINS, bi(`Up to ${TOPUP_RULES.MAX_COINS.toLocaleString()} Coin per request`, `ไม่เกิน ${TOPUP_RULES.MAX_COINS.toLocaleString()} เหรียญต่อครั้ง`))
  .refine((n) => n % TOPUP_RULES.COINS_PER_BAHT === 0, bi('The amount must be divisible by 10', 'จำนวนเหรียญต้องหาร 10 ลงตัว'));
export const createTopupSchema = z.object({
  coins: topupCoinsSchema,
  paidAt: z.coerce.date({ invalid_type_error: bi('Enter the transfer date and time', 'กรอกวันเวลาที่โอน') }),
  slipImageId: z.string().trim().regex(/^[a-z0-9]{20,40}$/, bi('Attach your transfer slip', 'แนบสลิปการโอนเงิน')),
});
export type CreateTopupInput = z.infer<typeof createTopupSchema>;
export const reviewTopupSchema = z.object({
  approve: z.boolean(),
  /** อนุมัติ: เหรียญที่เติมให้จริง (ไม่ใส่ = ตามที่ขอ) */
  creditedCoins: z.number().int().min(1).max(TOPUP_RULES.MAX_COINS).optional(),
  /** ปฏิเสธ: เหตุผล (ผู้ใช้เห็น) */
  note: z.string().trim().max(300).optional(),
});
export type ReviewTopupInput = z.infer<typeof reviewTopupSchema>;
export type TopupStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export interface TopupItem {
  id: string; coins: number; amountBaht: number; paidAt: string; slipUrl: string; status: TopupStatus;
  creditedCoins: number | null; note: string | null; reviewedAt: string | null; createdAt: string;
}
export interface AdminTopupItem extends TopupItem { user: { id: string; name: string | null; email: string; verified: boolean } ; reviewer: string | null }

/** งานค้างของแอดมิน (ป้ายตัวเลขในเมนูหน้าแอดมิน) */
export interface AdminSummary { topups: number; events: number; tutorPosts: number; support: number; redemptions: number; disputes: number; reports: number }
/** ตัวเลขแยกสถานะ สำหรับการ์ดสรุปบนหน้าแอดมินแต่ละหน้า */
export interface AdminStats {
  topups: { pending: number; approved: number; rejected: number };
  events: { pending: number; approved: number; rejected: number; reviewed: number };
  reports: { new: number; reviewing: number; resolved: number };
  disputes: { pending: number; decided: number };
  tutorPosts: { pending: number; approved: number; rejected: number };
}
export type AdminActivityKind = 'TOPUP' | 'EVENT' | 'SUPPORT' | 'REDEMPTION' | 'DISPUTE' | 'REPORT';
export interface AdminActivityItem { id: string; kind: AdminActivityKind; title: string; result: string; at: string; link: string }
export const ADMIN_EVENT_FILTERS = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type AdminEventFilter = (typeof ADMIN_EVENT_FILTERS)[number];
