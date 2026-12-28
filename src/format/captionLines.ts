/** Line breaking for captions, including scripts written without spaces between words (Chinese, Japanese, Thai,
 *  Lao, Khmer, Burmese, Tibetan). A fixed rule table instead of `Intl.Segmenter`: ICU data differs per runtime,
 *  and the output must match the Hushscript app byte for byte. */

type Ranges = readonly number[];

const inRanges = (c: number, ranges: Ranges): boolean => {
  for (let i = 0; i < ranges.length; i += 2)
    if (c >= (ranges[i] ?? 0) && c <= (ranges[i + 1] ?? 0)) return true;
  return false;
};
const codePoints = (s: string): number[] => Array.from(s, (ch) => ch.codePointAt(0) ?? 0);
const charSet = (s: string): ReadonlySet<number> => new Set(codePoints(s));

const HAN: Ranges = [
  0x3005, 0x3007, 0x3400, 0x4dbf, 0x4e00, 0x9fff, 0xf900, 0xfaff, 0x20000, 0x3ffff,
];
const HIRAGANA: Ranges = [0x3041, 0x309f];
const KATAKANA: Ranges = [0x30a0, 0x30ff, 0x31f0, 0x31ff, 0xff66, 0xff9f];
const CJK_MARKS: Ranges = [0x3000, 0x3004, 0x3008, 0x303f, 0xff01, 0xff65];
/** Drawn two columns wide: Han, kana, CJK punctuation, fullwidth forms and Hangul. */
const WIDE: Ranges = [
  0x1100, 0x11ff, 0x3000, 0x30ff, 0x3130, 0x318f, 0x31f0, 0x31ff, 0x3400, 0x4dbf, 0x4e00, 0x9fff,
  0xac00, 0xd7a3, 0xf900, 0xfaff, 0xff01, 0xff60, 0x20000, 0x3ffff,
];
/** Vowels, tone marks and joiners drawn above, below or inside their base character. */
const ZERO_WIDTH: Ranges = [
  0x300, 0x36f, 0xe31, 0xe31, 0xe34, 0xe3a, 0xe47, 0xe4e, 0xeb1, 0xeb1, 0xeb4, 0xebc, 0xec8, 0xece,
  0xf71, 0xf7e, 0xf80, 0xf84, 0xf90, 0xfbc, 0x102d, 0x1030, 0x1032, 0x1037, 0x1039, 0x103a, 0x103d,
  0x103e, 0x17b4, 0x17b5, 0x17b7, 0x17bd, 0x17c6, 0x17c6, 0x17c9, 0x17d3, 0x17dd, 0x17dd, 0x200b,
  0x200d, 0x3099, 0x309a, 0xfe00, 0xfe0f, 0xe0100, 0xe01ef,
];
const ATTACHED: Ranges = [
  0x300, 0x36f, 0x200b, 0x200b, 0x200d, 0x200d, 0x3099, 0x309a, 0xfe00, 0xfe0f, 0xe0100, 0xe01ef,
];

/** Digits of the scripts written without spaces: a number stays whole. */
const DIGITS: Ranges = [0xe50, 0xe59, 0xed0, 0xed9, 0xf20, 0xf29, 0x1040, 0x1049, 0x17e0, 0x17e9];

const NO_LINE_START = charSet(
  "、。，．,.！？!?：；:;」』）】〕〉》”’)]}…‥・ー〜～々ゝゞヽヾぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ％%‰℃゛゜ｰﾞﾟｧｨｩｪｫｬｭｮｯ၊။།༎\"'",
);
const NO_LINE_END = charSet("「『（【〔〈《“‘([{¥￥$\"'");
const CLAUSE_END = charSet("、。，．！？；：,.!?;:…」』）】〕〉》၊။།༎");
/** Connecting words a line should start with (`BEFORE`) or end with (`AFTER`), and words to keep whole (`KEEP`), some
 *  of which hold a connecting one. The Lao, Khmer and Burmese lists are the words that improved breaks most against
 *  ICU word boundaries on public text (Wikipedia, TED, QED). */
const ZH_BEFORE = charSet("和與与及或但而在從从對对把被將将讓让為为因如若並并也都就才是有會会可不");
const ZH_AFTER = charSet("的了");
const TH_BEFORE =
  "ที่ และ หรือ แต่ เพื่อ เพราะ ซึ่ง โดย จาก กับ ของ ใน เมื่อ ให้ ได้ ไม่ จะ ว่า เป็น คือ แล้ว ก็ จึง ถ้า หาก ด้วย สำหรับ ระหว่าง ตาม ถึง ต้อง สามารถ กำลัง ยัง เรา คุณ เขา ผม ฉัน นี้ นั้น ทุก";
const TH_AFTER = "ครับ ค่ะ คะ นะ แล้ว";
const TH_KEEP =
  "ระหว่าง เท่านั้น ดังนั้น ทั้งนั้น ที่สุด ที่อยู่ อย่างไร อะไร เมื่อไร ทำให้ กำหนด กำกับ สำรอง สำเร็จ สำคัญ จำกัด จำนวน จำเป็น ต้องการ ตำแหน่ง ดำเนิน คำสั่ง ว่าง ในขณะ ตัวอย่าง ความ การ";
const LO_BEFORE =
  "ຂອງ ບໍ່ ແລະ ຜູ້ ປີ ໄດ້ ຖືກ ລາວ ໂດຍ ໄທ ນ້ຳ ຢູ່ ເຮົາ ວັນທີ ປະກວດ ທ່ານ ແມ່ນ ອັນ ໃຊ້ ເພື່ອ ພາສາ ທັງ ອີກ ເວລາ ພຣະ ປະເທດ ແລ້ວ ຊາວ ມະຫາ ດ້ານ ເມື່ອ ຈັດ ຕອນ ຕິດ ແຫ່ງ ຜ່ານ ທີ່ມີ ຕຳແໜ່ງ ໄດ້ຮັບ ຕ່າງໆ";
const LO_AFTER =
  "ໃນ ຂອງ ແລະ ເປັນ ລາວ ໃຫ້ ປະເທດ ແມ່ນ ເມືອງ ມັນ ເຊິ່ງ ກັບ ພະເຈົ້າ ຕາມ ຖືກ ທ່ານ ໄປ ເມື່ອ ໄດ້ຮັບ ຄອງ ໃຊ້ ງານ ນ້ຳ ເຮົາ ເພື່ອ ສາມາດ ໜຶ່ງ ນັ້ນ ທີ່ມີ ຢູ່ໃນ ແຂວງ ເຂດ ຂ້າພະເຈົ້າ ຮຽນ ແບບ ຈັງຫວັດ ຈາກ ນີ້ ປະກວດ ເວລາ ສຽງ ເວົ້າ ເຮັດໃຫ້ ສົມເດັດ ອານາຈັກ ທີ່ສຸດ ສອງ ລະດັບ ຂ້ອຍ ຈຶ່ງ ໂລກ ໄທ ແລ້ວ ພວກເຂົາ";
const LO_KEEP =
  "ຂອງ ການ ເມືອງ ປະເທດ ຈາກ ທາງ ໂດຍ ລາວ ຄອງ ບໍ່ໄດ້ ດ້ວຍ ພວກ ຕາເວັນອອກ ແມ່ນ ຫວຽດນາມ ສ່ວນ ປະກວດ ຕັ້ງ ນັ້ນ ຕ້ອງ ນະຄອນ ການປົກຄອງ ຫຼາຍ ລະຫວ່າງ ແຂວງ ຫຼວງ ຖືກ ຂຶ້ນ ສາມາດ ເຂດ ຕາມ ປະກອບ ສອງ ຢ່າງ ພວກເຂົາ ສະແດງ ທີ່ສຸດ ເຊິ່ງ ນະຄອນຫຼວງ ເສດຖະກິດ ກ່ອນ ຈັງຫວັດ ເພື່ອ ໜຶ່ງ ກອງ ການສຶກສາ ທ່ານ ຂ້າພະເຈົ້າ ຈຳນວນ ມະຫາວິທະຍາໄລ ສ້າງ ທາງການ ທີ່ຢູ່ ເຖິງ ເມື່ອ ຕ່າງປະເທດ ລວມ ຕອນ ເປັນການ ສຶກສາ ນ້ອຍ ໂຮງຮຽນ ບາງ ເດືອນ ໂລກ ພະເຈົ້າ ງານ ເຖິງແມ່ນວ່າ ແລ້ວ ສາທາລະນະລັດ ຊາດ ຂ້ອຍ ນອກຈາກນີ້ ປະກອບດ້ວຍ ບາງກອກ ເປັນຕົ້ນ ລັດຖະບານ ແບບ ຊີວິດ ການເມືອງ ເຄື່ອງ ປັດຈຸບັນ ທ່ອງທ່ຽວ ມະຫາ ວັນທີ ໃນຂະນະທີ່ ເກີດ ທາງທິດ ຮຽນ ປະຫວັດສາດ ສິ່ງ ເນື່ອງຈາກ ຮອບ ປະຊາຊົນ ແຫ່ງ ໃຫຍ່ ປະມານ ທິດຕາເວັນອອກ ນາງ ຕ້ອງການ ຍີ່ປຸ່ນ ພາສາ ຂະຫຍາຍ ມີການ ດັ່ງກ່າວ ພັດທະນາ ຕົ້ນ ທີ່ມີ ພາກ ອານາຈັກ ພື້ນທີ່ ເຊັ່ນ ພຣະ ສຸດທ້າຍ ນີ້ແມ່ນ ຜະລິດ ຕິດ ປະຊາທິປະໄຕ ເລື່ອງ ເຂົ້າຮ່ວມ ສູງສຸດ ເຢຍລະມັນ ຊາວ ອີກ ສົງຄາມ ອອກຈາກ ໃຫ້ເປັນ ໄດ້ຮັບ ເວລາ ອັງກິດ ກະຊວງ ຫຼັງຈາກ ທຸກ ຄິດ ຮອງ ບໍລິເວນ ອື່ນ ບ່ອນ ກອງທັບ ທຳອິດ ສູງ ບ້ານ ຕັ້ງແຕ່ ກ່ຽວກັບ ຄັ້ງ ຄວາມຄິດ ຫຼັງຈາກນັ້ນ";
const KM_BEFORE =
  "បាន របស់ នៃ ដែល អ្នក យើង ត្រូវ ប្រទេស គឺ មិន ធ្វើ អាច កម្ពុជា ពួកគេ វៀតណាម និយាយ សម្រាប់ ដែរ ជាមួយ គាត់ ដ៏ ចង់ ឱ្យ គឺជា និង ថៃ តំបន់ ទាំងអស់ ដើម្បី គិត ថ្ងៃទី នូវ ផ្សេង ទទួល មនុស្ស សរសេរ កំពុង ភាសា ម្ចាស់ បង្ហាញ ជនជាតិ ប្តូរ ឡាវ ខ្លាំង គួរ ផ្តល់ ក្លាយជា អំពី ខាងត្បូង";
const KM_AFTER =
  "បាន ដែល និង ខ្ញុំ យើង នេះ ហើយ នៃ របស់ ប្រទេស នៅក្នុង នឹង គាត់ អាច គេ គឺជា ត្រូវ នោះ ពួកគេ អោយ បង្កើត សម្រាប់ ប៉ុន្តែ នៅពេល ដ៏ និយាយ ទីក្រុង ដើម្បី ដល់ វៀតណាម ឱ្យ ទៀត ផ្នែក ព្រះអង្គ នូវ ប្រសិនបើ តំបន់ នាង ឲ្យ បំផុត គ្រប់គ្រង ចាប់ផ្តើម ប្រជាជន ក្លាយជា បន្ទាប់ពី ផ្តល់ សិក្សា ខេត្ត ផង រដ្ឋាភិបាល ដឹង";
const KM_KEEP =
  "បាន របស់ ការ ដែល មាន និង ក្នុង ប្រទេស ហើយ មួយ អ្នក ត្រូវ យើង នៅក្នុង នឹង ដោយ វៀតណាម ពួកគេ កម្ពុជា មិន ជាមួយ ចំនួន អាច របស់ខ្ញុំ និយាយ ភាព សម្រាប់ ទទួល ទាំងអស់ បង្កើត លោក គាត់ ជនជាតិ នៅពេល មនុស្ស រដ្ឋាភិបាល បន្ទាប់មក គឺជា ឡើង សរសេរ ប្រជាជន តំបន់ ប្រសិនបើ ទៀត មិនបាន ដល់ បន្ទាប់ពី ត្រូវការ ជាមួយនឹង ចាប់ផ្តើម ភាគ ទីក្រុង គ្រប់គ្រង ក៏បាន ពិភពលោក ទំនាក់ទំនង កន្លែង បំផុត លេខ ត្រូវតែ ខាងជើង មួយចំនួន ខាងត្បូង ជាច្រើន ព្រះអង្គ ដើម្បី រហូតដល់ យ៉ាង តាម កម្មវិធី ដូចជា ត្រឹមត្រូវ កំពុង ដំបូង ខ្លួន ផ្សេងទៀត អោយ សហរដ្ឋអាមេរិក បង្ហាញ បូក ដំណើរការ បានទេ មានការ ប៉ុន្តែ ដែលគេ រយៈពេល ដោយសារ ប្រហែល ក្រុម នយោបាយ ការគ្រប់គ្រង ជាង កងទ័ព ភាគច្រើន វិទ្យាល័យ អាមេរិក បច្ចុប្បន្ន ដូចនេះ អន្តរជាតិ ក្នុងចំណោម ធ្វើការ ក្លាយជា បារាំង ដូច្នេះ កណ្តាល ដែរ ចង់ មានន័យថា ចូលរួម ប្រហែលជា ដឹង ខ្លួនឯង ភូមិ ក៏អាច ឃើញ ខ្មែរ គិត មុន សតវត្ស ជីវិត ចិន គ្រាន់តែ អារម្មណ៍ ឥឡូវ ផ្សេង មើល មិនមែន សំខាន់ បន្ត នាង អញ្ចឹង រឿង ខេត្ត សំរាប់ ដដែល ខាងកើត ទាំងនេះ បញ្ចូល ខ្មែរក្រហម ការសិក្សា ក្រោយមក ផ្លូវការ ជនជាតិភាគតិច ក្នុងរយៈពេល អង់គ្លេស";
const MY_BEFORE =
  "တယ် ကို တဲ့ ပါ တာ တို့ တွေ မယ် ဟာ ခဲ့ လို့ ပြီး ပဲ ရဲ့ ဘူး နိုင် ဖို့ တစ် နဲ့ ဒါ ထဲ ပေါ့ လိုက် သွား လည်း ကတော့ သူ အတွက် ရအောင် နေရာ";
const MY_AFTER =
  "ပါ တွေ တာ ခဲ့ ရှိ ဆို ကို ကျွန်တော် တို့ မှာ လို့ လာ ပြီး တဲ့ ပြော သွား နဲ့ တယ် မှု ထား ကျွန်မ ခု ထဲ ချင် အဲဒီ နိုင် တော့ ခင်ဗျား များ ခြင်း မယ် မဟုတ် သူ့ ဖို့ လောက် နေရာ ရဲ့ ပဲ ခေါ် ဘက် မြင် ပေး လဲဆို ဘူး အရာ ရှင် ဘယ်လို";
const MY_KEEP =
  "ကျွန်တော် လိုက်ပါ ကျွန်မ ဒါနဲ့ တစ်ခုခု ဒါပေမဲ့ မဟုတ် ခင်ဗျား အဲဒီ အတွက် ပထမ နောက်ပြီး နိုင်ငံ နေရာ ကတော့ အကြောင်း အလုပ် အခု ရအောင် အရာ အချိန် နံပါတ် ဘယ်လို ကျေးဇူးတင် ပါသည် ကြည့်ပါ စရာ တကယ် တကယ်လို့ ပါဝင် ပေးလိုက် အနေ အခြေခံ အမျိုးသမီး ဘာသာစကား အခါ အားလုံး အစား အခြေအနေ အမျိုး သူမ ဆရာ စကားလုံး";

const PREFER = 1,
  KEEP = 2,
  EDGE = 4;

/** The words above by first character. The scripts do not overlap, so the four languages share one index. */
const WORDS = new Map<
  number,
  { word: readonly number[]; start: number; inside: number; end: number }[]
>();
const addWords = (list: string, start: number, inside: number, end: number): void => {
  for (const word of list.split(" ").map(codePoints)) {
    const first = word[0] ?? 0;
    WORDS.set(first, [...(WORDS.get(first) ?? []), { word, start, inside, end }]);
  }
};
addWords(`${TH_BEFORE} ${LO_BEFORE} ${KM_BEFORE} ${MY_BEFORE}`, PREFER, 0, 0);
addWords(`${TH_AFTER} ${LO_AFTER} ${KM_AFTER} ${MY_AFTER}`, 0, 0, PREFER);
addWords(`${TH_KEEP} ${LO_KEEP} ${KM_KEEP} ${MY_KEEP}`, EDGE, KEEP, EDGE);

/** What the listed words say about the break before each character, `PREFER`, `KEEP` and `EDGE` added up. */
function wordMarks(cp: readonly number[]): Uint8Array {
  const marks = new Uint8Array(cp.length + 1);
  const mark = (i: number, bit: number): void => {
    marks[i] = (marks[i] ?? 0) | bit;
  };
  cp.forEach((c, at) => {
    for (const { word, start, inside, end } of WORDS.get(c) ?? []) {
      if (!word.every((w, k) => cp[at + k] === w)) continue;
      mark(at, start);
      for (let k = 1; k < word.length; k += 1) mark(at + k, inside);
      mark(at + word.length, end);
    }
  });
  return marks;
}

/** The syllable's grade corrected by the words around it: never inside a kept word, best next to a connecting
 *  one, good at the edge of a kept one. */
function wordGrade(grade: number, marks: number): number {
  if (grade === 0 || grade >= 4) return grade;
  if (marks & KEEP) return 0;
  if (marks & PREFER) return 4;
  return marks & EDGE ? Math.max(grade, 3) : grade;
}

/** 1 Thai, 2 Lao, 3 Khmer, 4 Burmese, 5 Tibetan, 0 anything else. */
function unspacedBlock(c: number): number {
  if (c >= 0xe00 && c <= 0xe7f) return 1;
  if (c >= 0xe80 && c <= 0xeff) return 2;
  if (c >= 0x1780 && c <= 0x17ff) return 3;
  if (c >= 0x1000 && c <= 0x109f) return 4;
  return c >= 0xf00 && c <= 0xfff ? 5 : 0;
}

/** Lao is encoded 0x80 above Thai in the same order, so both share the syllable rules. */
function thaiLaoGrade(cp: readonly number[], i: number, lao: boolean): number {
  const shift = lao ? 0x80 : 0;
  const at = (k: number): number => (cp[k] ?? 0) - shift;
  const a = at(i - 1),
    b = at(i),
    next = at(i + 1);
  if ((b >= 0xe2f && b <= 0xe3a) || (b >= 0xe45 && b <= 0xe4e) || (lao && b >= 0xe3b && b <= 0xe3d))
    return 0;
  if ((a >= 0xe40 && a <= 0xe44) || a === 0xe31 || a === 0xe47 || (lao && a === 0xe3b)) return 0;
  if (next === 0xe4c || (at(i + 2) === 0xe4c && next >= 0xe34 && next <= 0xe39)) return 0;
  if (a === 0xe46) return 4;
  if (b >= 0xe40 && b <= 0xe44) return a === 0xe30 ? 2 : 3;
  return a === 0xe4c ? 3 : 1;
}

function khmerGrade(a: number, b: number): number {
  if (a === 0x17d2 || (b >= 0x17b4 && b <= 0x17d5) || b === 0x17d7 || b === 0x17dd) return 0;
  return a === 0x17d4 || a === 0x17d5 || a === 0x17d7 ? 5 : 1;
}

/** Vowel signs, medials and tone marks of Burmese, Shan, Mon and Karen. */
const BURMESE_MARKS: Ranges = [
  0x102b, 0x103e, 0x1056, 0x1059, 0x105e, 0x1060, 0x1062, 0x1064, 0x1067, 0x106d, 0x1071, 0x1074,
  0x1082, 0x108d, 0x108f, 0x108f, 0x109a, 0x109d,
];

function burmeseGrade(cp: readonly number[], i: number): number {
  const b = cp[i] ?? 0,
    next = cp[i + 1];
  if (cp[i - 1] === 0x1039 || inRanges(b, BURMESE_MARKS)) return 0;
  return next === 0x103a || next === 0x1039 || (next === 0x1037 && cp[i + 2] === 0x103a) ? 0 : 2;
}

function cjkGrade(a: number, b: number): number {
  const kind = (c: number): number =>
    inRanges(c, HAN) ? 1 : inRanges(c, HIRAGANA) ? 2 : inRanges(c, KATAKANA) ? 3 : 0;
  const before = kind(a),
    after = kind(b);
  if (!before && !after) return CLAUSE_END.has(a) && inRanges(a, CJK_MARKS) ? 5 : 0;
  if (CLAUSE_END.has(a)) return 5;
  if (!before || !after) return (a >= 0x30 && a <= 0x39) || (a >= 0xff10 && a <= 0xff19) ? 1 : 3;
  if (before === 2) return after === 2 ? 2 : 4;
  if (before === 3 && after === 3) return 1;
  if (after === 2) return 2;
  return before === 1 && after === 1 && (ZH_AFTER.has(a) || ZH_BEFORE.has(b)) ? 4 : 3;
}

/** How good a line break between `cp[i - 1]` and `cp[i]` is, neither being a space: 0 never, 5 best. */
function breakGrade(cp: readonly number[], i: number, marks: Uint8Array): number {
  const a = cp[i - 1] ?? 0,
    b = cp[i] ?? 0;
  if (inRanges(b, ATTACHED) || a === 0x200d) return 0;
  if (a === 0x200b) return 5;
  if (NO_LINE_START.has(b) || NO_LINE_END.has(a)) return 0;
  if (inRanges(a, DIGITS) && inRanges(b, DIGITS)) return 0;
  const before = unspacedBlock(a),
    after = unspacedBlock(b);
  if (!before && !after) return cjkGrade(a, b);
  if (CLAUSE_END.has(a)) return 5;
  if (before !== after) return 3;
  if (before === 5) return a === 0xf0b && !(b >= 0xf0b && b <= 0xf14) ? 3 : 0;
  const syllable =
    before <= 2
      ? thaiLaoGrade(cp, i, before === 2)
      : before === 3
        ? khmerGrade(a, b)
        : burmeseGrade(cp, i);
  return wordGrade(syllable, marks[i] ?? 0);
}

const SPACE_GRADE = 6;

type Script = "wide" | "stacked" | "other";

/** The script that decides line length: the one a third or more of the characters belong to. */
function scriptOf(cp: readonly number[]): Script {
  const wide = cp.filter((c) => inRanges(c, WIDE)).length;
  if (cp.length > 0 && wide * 3 >= cp.length) return "wide";
  const stacked = cp.filter((c) => unspacedBlock(c) > 0).length;
  return cp.length > 0 && stacked * 3 >= cp.length ? "stacked" : "other";
}

/** Characters per line by script (Netflix timed text guides: Chinese and Korean 16, Thai 35, English 42). */
const DEFAULT_LINE_CHARS: Record<Script, number> = { wide: 16, stacked: 35, other: 42 };

const wordsOf = (text: string): string[] => text.split(/\s+/).filter(Boolean);

export interface CaptionLimits {
  /** Characters per line; the default for the text's script when absent. A half-width character next to
   *  full-width ones counts as half, and stacked vowels and tone marks do not count. */
  maxCharsPerLine?: number | undefined;
  maxLines: number;
  maxCueMs: number;
}

/** Splits `text`, spoken over `spanMs`, into cue texts of at most `maxLines` lines, breaking where the script
 *  allows. Speech too slow for full cues gets shorter ones, so that a cue's share of the span stays within
 *  `maxCueMs`, but never below half a line. A word with no break in it keeps its own line, however long. */
export function wrapIntoCues(text: string, spanMs: number, limits: CaptionLimits): string[] {
  const words = wordsOf(text);
  if (!words.length) return [""];
  const cp: number[] = [];
  const grades: number[] = [];
  for (const word of words) {
    const points = codePoints(word);
    const marks = wordMarks(points);
    points.forEach((c, i) => {
      cp.push(c);
      grades.push(i === 0 ? SPACE_GRADE : breakGrade(points, i, marks));
    });
  }
  const script = scriptOf(cp);
  const lineChars = limits.maxCharsPerLine ?? DEFAULT_LINE_CHARS[script];
  const lineWidth = script === "wide" ? lineChars * 2 : lineChars;
  const units = (c: number): number => (c > 0xffff ? 2 : 1);
  const widthOf = (c: number): number => {
    if (script === "other") return units(c);
    if (inRanges(c, ZERO_WIDTH)) return 0;
    return script === "wide" && inRanges(c, WIDE) ? 2 : 1;
  };

  const total = words.join(" ").length;
  const halfLine = Math.ceil(lineChars / 2);
  const cueChars =
    spanMs > limits.maxCueMs
      ? Math.max(halfLine, Math.floor((total * limits.maxCueMs) / spanMs))
      : Infinity;

  const render = (from: number, to: number): string => {
    let out = "";
    for (let i = from; i < to; i += 1)
      out += (i > from && grades[i] === SPACE_GRADE ? " " : "") + String.fromCodePoint(cp[i] ?? 0);
    return out;
  };

  /** End of the line starting at `from`: the best break in its second half (of `maxChars` when that is the shorter
   *  limit), else the last one that fits, else the end of the unbreakable word. */
  const lineEnd = (from: number, maxChars: number): number => {
    let width = 0,
      chars = 0,
      last = 0,
      best = 0,
      bestGrade = 0;
    for (let i = from; i <= cp.length; i += 1) {
      const grade = i === cp.length ? SPACE_GRADE + 1 : (grades[i] ?? 0);
      if (i > from && grade > 0) {
        if (width > lineWidth || chars > maxChars) return best || last || i;
        last = i;
        if ((width * 2 >= lineWidth || chars * 2 >= maxChars) && grade >= bestGrade) {
          best = i;
          bestGrade = grade;
        }
      }
      if (i === cp.length) break;
      const c = cp[i] ?? 0;
      const space = i > from && grade === SPACE_GRADE ? 1 : 0;
      width += space + widthOf(c);
      chars += space + units(c);
    }
    return cp.length;
  };

  const cues: string[] = [];
  let from = 0;
  while (from < cp.length) {
    const lines: string[] = [];
    let used = 0;
    do {
      const left = cueChars - used - (lines.length ? 1 : 0);
      const end = lineEnd(from, left);
      const line = render(from, end);
      if (lines.length && (line.length > left || (left < halfLine && end < cp.length))) break;
      lines.push(line);
      used += line.length + (lines.length > 1 ? 1 : 0);
      from = end;
    } while (lines.length < limits.maxLines && from < cp.length);
    cues.push(lines.join("\n"));
  }
  return cues;
}

const isCjk = (c: number): boolean =>
  inRanges(c, HAN) || inRanges(c, HIRAGANA) || inRanges(c, KATAKANA) || inRanges(c, CJK_MARKS);

/** Joins two utterances of one speaker with a space, except between Chinese or Japanese characters. */
export function joinUtterances(first: string, second: string): string {
  const a = codePoints(first.slice(-2)).at(-1),
    b = second.codePointAt(0);
  return a !== undefined && b !== undefined && isCjk(a) && isCjk(b)
    ? first + second
    : `${first} ${second}`;
}
