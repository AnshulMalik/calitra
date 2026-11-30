// Seeds the demo lab from the design's sample data (labdata.js).
// Bookings are placed relative to *today in the lab's time zone*, so the
// dashboard always looks alive. Run with: npm run db:seed
import { config } from 'dotenv';
import pg from 'pg';
import { createClient } from '@supabase/supabase-js';

config({ path: ['.env.local', '.env'] });

const TZ = 'Asia/Tokyo';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
const dbUrl = process.env.DATABASE_URL;
if (!url || !secret || !dbUrl) throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SECRET_KEY / DATABASE_URL');

// The seed TRUNCATES all app tables and DELETES ALL auth users. Refuse to run
// against anything but a local stack unless explicitly allowed.
const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url) && /@(127\.0\.0\.1|localhost)[:/]/.test(dbUrl);
if (!local && process.env.SEED_ALLOW_REMOTE !== '1') {
  console.error('Refusing to seed a non-local project: this wipes all users and data.\nSet SEED_ALLOW_REMOTE=1 only for a fresh, empty demo project.');
  process.exit(1);
}

const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
const db = new pg.Client({ connectionString: dbUrl });

const users = [
  { key: 'hayashi', name: 'Takeshi Hayashi', name_ja: '林 武史', furi: 'はやし たけし', email: 't.hayashi@mse.hokuto-u.ac.jp', role: 'admin', lang: 'ja' },
  { key: 'yamamoto', name: 'Yuki Yamamoto', name_ja: '山本 由紀', furi: 'やまもと ゆき', email: 'y.yamamoto@mse.hokuto-u.ac.jp', role: 'admin', lang: 'ja' },
  { key: 'carter', name: 'Emily Carter', email: 'e.carter@mse.hokuto-u.ac.jp', role: 'member', lang: 'en' },
  { key: 'zhang', name: 'Wei Zhang', email: 'w.zhang@mse.hokuto-u.ac.jp', role: 'member', lang: 'en' },
  { key: 'sato', name: 'Kenta Sato', name_ja: '佐藤 健太', furi: 'さとう けんた', email: 'k.sato@mse.hokuto-u.ac.jp', role: 'member', lang: 'ja' },
  { key: 'suzuki', name: 'Misaki Suzuki', name_ja: '鈴木 美咲', furi: 'すずき みさき', email: 'm.suzuki@mse.hokuto-u.ac.jp', role: 'member', lang: 'ja' },
  { key: 'takahashi', name: 'Sho Takahashi', name_ja: '高橋 翔', furi: 'たかはし しょう', email: 's.takahashi@mse.hokuto-u.ac.jp', role: 'member', lang: 'ja' },
  { key: 'nair', name: 'Priya Nair', email: 'p.nair@mse.hokuto-u.ac.jp', role: 'member', lang: 'en' },
  { key: 'ito', name: 'Daiki Ito', name_ja: '伊藤 大輝', furi: 'いとう だいき', email: 'd.ito@mse.hokuto-u.ac.jp', role: 'member', lang: 'ja', inactive: true },
];

const areas = { B1: ['Basement B1', '地下1階'], '3F': ['3rd floor', '3階'] };
const equipment = [
  { key: 'sem', code: 'SEM', model: 'JEOL JSM-IT800', floor: 'B1', room: 'B1-04', step: 15,
    name: ['Scanning electron microscope', '走査電子顕微鏡'],
    desc: ['Field-emission SEM with EDS for surface morphology and elemental mapping.', '表面形態観察と元素マッピング用のEDS付き電界放出形SEM。'],
    notes: [['Samples must be dry and conductive. Sputter-coat insulators first.', 'Record beam hours in the logbook beside the console.'], ['試料は乾燥した導電性のものに限ります。絶縁体は事前にスパッタコートしてください。', '使用後はコンソール横のログブックにビーム時間を記録してください。']],
    rules: [30, 240, 14] },
  { key: 'xrd', code: 'XRD', model: 'Rigaku SmartLab', floor: '3F', room: '312',
    name: ['X-ray diffractometer', 'X線回折装置'],
    desc: ['Powder and thin-film diffraction, Cu Kα source.', '粉末・薄膜X線回折（Cu Kα線源）。'],
    notes: [['Use the zero-background holder for powders under 50 mg.', 'Close the enclosure door fully before starting a scan.'], ['50 mg未満の粉末は無反射試料板を使用してください。', '測定開始前にエンクロージャーの扉を完全に閉めてください。']],
    rules: [30, 180, 14] },
  { key: 'glove', code: 'GB-1', model: 'UNICO UN-650F', floor: '3F', room: '315',
    name: ['Argon glove box', 'アルゴングローブボックス'],
    desc: ['Inert-atmosphere box for cell assembly. O₂, H₂O < 1 ppm.', '電池組立用の不活性雰囲気グローブボックス（O₂・H₂O 1 ppm未満）。'],
    notes: [['Check that O₂ and H₂O read below 1 ppm before opening the antechamber.', 'Purge the large antechamber three times.'], ['前室を開ける前にO₂・H₂Oが1 ppm未満であることを確認してください。', '大型前室は3回パージしてください。']],
    rules: [30, 480, 7] },
  { key: 'cycler', code: 'CDT-8', model: 'Hokuto Denko HJ1001SD8', floor: '3F', room: '315', step: 60,
    name: ['Charge/discharge tester', '充放電試験装置'],
    desc: ['8-channel battery cycler for coin and pouch cells.', 'コイン・ラミネートセル用8チャンネル充放電試験装置。'],
    notes: [['Label each channel with your initials and start date.'], ['各チャンネルにイニシャルと開始日を記入してください。']],
    rules: [60, 1440, 30] },
  { key: 'icp', code: 'ICP-OES', model: 'Agilent 5110', floor: 'B1', room: 'B1-02',
    name: ['ICP optical emission spectrometer', 'ICP発光分光分析装置'],
    desc: ['Trace elemental analysis of digested samples.', '酸分解試料の微量元素分析。'],
    notes: [['Run the 30-minute warm-up before calibration.', 'Acid waste goes in the labelled container only.'], ['校正前に30分間のウォームアップを行ってください。', '酸廃液は指定の容器に廃棄してください。']],
    rules: [60, 240, 14],
    maint: { days: 3, note: ['Torch replacement. Ask Yuki Yamamoto for urgent runs.', 'トーチ交換中。急ぎの測定は山本さんまで。'] } },
  { key: 'tube', code: 'TF-1', model: 'Koyo Thermo KTF433N', floor: '3F', room: '310', step: 60,
    name: ['Tube furnace', '管状炉'],
    desc: ['Up to 1100 °C under Ar or N₂ flow.', 'Ar・N₂フロー下で最高1100 °C。'],
    notes: [['Gas flow must be on before heating.'], ['加熱前に必ずガスを流してください。']],
    rules: [60, 1440, 30] },
  { key: 'muffle', code: 'MF-1', model: 'Yamato FO310', floor: '3F', room: '310', step: 60,
    name: ['Muffle furnace', 'マッフル炉'],
    desc: ['Calcination in air up to 1150 °C.', '大気中で最高1150 °Cの焼成。'],
    notes: [['Ceramic crucibles only.'], ['セラミックるつぼのみ使用可。']],
    rules: [60, 720, 30] },
  { key: 'tga', code: 'TG-DSC', model: 'Netzsch STA 449', floor: '3F', room: '312',
    name: ['Thermal analyzer (TG-DSC)', '熱重量・示差走査熱量計'],
    desc: ['Simultaneous TG and DSC up to 1500 °C.', '最高1500 °CまでのTG・DSC同時測定。'],
    notes: [['Tare an empty pan before every run.'], ['測定ごとに空のパンで風袋引きしてください。']],
    rules: [30, 360, 14] },
  { key: 'spin', code: 'SC-1', model: 'Mikasa MS-B100', floor: '3F', room: '315', inactive: true,
    name: ['Spin coater', 'スピンコーター'],
    desc: ['Retired. Replaced by the coater in Rm 318.', '使用終了。318室のコーターを使用してください。'],
    notes: [[], []], rules: [30, 120, 7] },
];

// d = day offset from today (lab time), s/e = minutes from local midnight
const bookings = [
  ['sem', 'sato', 0, 540, 780, ['Cathode cross-sections', '正極断面観察']],
  ['sem', 'suzuki', 0, 840, 930, ['NMC811 particle morphology', 'NMC811粒子の形態観察']],
  ['sem', 'carter', 0, 960, 1050],
  ['sem', 'zhang', 1, 600, 720],
  ['sem', 'sato', 2, 780, 1020],
  ['sem', 'takahashi', 3, 540, 660],
  ['sem', 'carter', 3, 840, 960],
  ['sem', 'nair', 4, 600, 780],
  ['sem', 'suzuki', 4, 900, 960],
  ['xrd', 'nair', 0, 510, 600],
  ['xrd', 'takahashi', 0, 780, 870],
  ['xrd', 'suzuki', 1, 600, 660, ['Phase check after calcination', '焼成後の相同定']],
  ['glove', 'zhang', 0, 570, 690],
  ['glove', 'takahashi', 0, 780, 960],
  ['glove', 'suzuki', 1, 780, 900, ['Coin cell assembly, batch 14', 'コインセル組立（第14バッチ）']],
  ['cycler', 'nair', 0, 900, 1140],
  ['cycler', 'suzuki', 3, 540, 780, ['Rate capability, cells 14-1 to 14-4', 'レート特性評価（セル14-1〜14-4）']],
  ['tube', 'carter', 0, 480, 1080],
  ['tga', 'takahashi', 0, 690, 810],
  ['sem', 'suzuki', -3, 600, 720, null],
  ['xrd', 'suzuki', -5, 840, 900, null],
  ['glove', 'suzuki', -7, 600, 780, null, 'cancelled'],
  ['tga', 'suzuki', -11, 780, 960, null],
];

/** UTC instant for a wall-clock time in TZ (offset found via Intl, DST-safe). */
function zoned(y, m, d, minutes) {
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(guess)).map(p => [p.type, p.value]));
  const asLocal = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  return new Date(guess - (asLocal - guess));
}
function todayInTz() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date()).map(x => [x.type, x.value]));
  return [+p.year, +p.month, +p.day];
}
function at(dayOffset, minutes) {
  const [y, m, d] = todayInTz();
  const base = new Date(Date.UTC(y, m - 1, d + dayOffset));
  return zoned(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), minutes);
}

async function main() {
  await db.connect();

  // Wipe app data and auth users so the seed is repeatable.
  await db.query('truncate public.bookings, public.equipment, public.users, public.labs cascade');
  const { data: existing } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const u of existing?.users ?? []) await admin.auth.admin.deleteUser(u.id);

  const { rows: [lab] } = await db.query(
    `insert into public.labs (name, dept, timezone, default_language)
     values ($1, $2, $3, 'ja') returning id`,
    [{ en: 'Komaba Lab', ja: '駒場研究室' }, { en: 'Materials Science & Engineering', ja: '材料工学専攻' }, TZ]);

  const uid = {};
  for (const u of users) {
    const { data, error } = await admin.auth.admin.createUser({ email: u.email, email_confirm: true, user_metadata: { lang: u.lang } });
    if (error) throw error;
    uid[u.key] = data.user.id;
    // Japanese members wrote their name in Japanese; its English rendering was given by hand.
    const src = u.name_ja ? 'ja' : 'en';
    const i18n = u.name_ja ? { en: u.name, ja: u.name_ja } : { en: u.name };
    await db.query(
      `insert into public.users (id, lab_id, email, name, name_i18n, translation_meta, name_furigana, role, preferred_language, is_active)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [data.user.id, lab.id, u.email, src === 'ja' ? u.name_ja : u.name, i18n,
       { name: { src, hand: Object.keys(i18n).filter((l) => l !== src) } },
       u.furi ?? null, u.role, u.lang, !u.inactive]);
    if (u.inactive) await admin.auth.admin.updateUserById(data.user.id, { ban_duration: '876000h' });
  }

  const eid = {};
  for (const e of equipment) {
    const [areaEn, areaJa] = areas[e.floor];
    // Seeded text exists in both languages, written by hand (English original).
    const map = (en, ja) => Object.fromEntries(Object.entries({ en, ja }).filter(([, v]) => v));
    const text = {
      name: map(e.name[0], e.name[1]),
      description: map(e.desc[0], e.desc[1]),
      usage_notes: map(e.notes[0].join('\n'), e.notes[1].join('\n')),
      area: map(areaEn, areaJa),
      location: map(`Bldg 3 · Rm ${e.room}`, `3号館 ${e.room}室`),
      maintenance_note: e.maint ? map(e.maint.note[0], e.maint.note[1]) : {},
    };
    const meta = Object.fromEntries(Object.entries(text).filter(([, m]) => Object.keys(m).length)
      .map(([k, m]) => [k, { src: 'en', hand: Object.keys(m).filter((l) => l !== 'en') }]));
    const { rows: [row] } = await db.query(
      `insert into public.equipment (lab_id, code, model, name, description, usage_notes, area, location, maintenance_note,
         translation_meta, min_slot_minutes, max_slot_minutes, slot_step_minutes, advance_days, status, maintenance_until)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) returning id`,
      [lab.id, e.code, e.model, text.name, text.description, text.usage_notes, text.area, text.location, text.maintenance_note,
       meta, e.rules[0], e.rules[1], e.step ?? 30, e.rules[2],
       e.inactive ? 'inactive' : e.maint ? 'maintenance' : 'active',
       e.maint ? at(e.maint.days, 9 * 60) : null]);
    eid[e.key] = row.id;
  }

  // Seed history and today's already-running bookings directly: skip the
  // validation trigger (it rightly rejects bookings in the past). The
  // exclusion constraint still applies.
  await db.query('begin');
  await db.query("set local session_replication_role = 'replica'");
  for (const [eq, u, d, s, e, p, status] of bookings) {
    const cancelled = status === 'cancelled';
    // Notes are written in the booker's language, with the stored one-time translation.
    const lang = users.find(x => x.key === u).lang;
    const [note, translated] = p ? (lang === 'en' ? [p[0], p[1]] : [p[1], p[0]]) : [null, null];
    await db.query(
      `insert into public.bookings (lab_id, equipment_id, user_id, time_range, purpose_note, purpose_lang, purpose_i18n, status, cancelled_at)
       values ($1,$2,$3,tstzrange($4,$5,'[)'),$6,$7,$8,$9,$10)`,
      [lab.id, eid[eq], uid[u], at(d, s), at(d, e), note, p ? lang : null, translated ? { [lang === 'en' ? 'ja' : 'en']: translated } : {},
       cancelled ? 'cancelled' : 'confirmed', cancelled ? at(d - 1, 18 * 60) : null]);
  }
  await db.query('commit');

  console.log(`Seeded lab ${lab.id}: ${users.length} users, ${equipment.length} instruments, ${bookings.length} bookings.`);
  console.log('Admins: y.yamamoto@mse.hokuto-u.ac.jp, t.hayashi@mse.hokuto-u.ac.jp · Member: m.suzuki@mse.hokuto-u.ac.jp');
  console.log('Get a sign-in link without email: npm run login-link -- <email>');
  await db.end();
}

main().catch(async (e) => { console.error(e); await db.end().catch(() => {}); process.exit(1); });
