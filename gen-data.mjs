import crypto from 'crypto';
// Generates data/cards.json (client) and supabase/seed.sql (database) from one source of truth.
import fs from 'fs';
const characters = [
  { id: 'hinata', name: '星宮ひなた', kana: 'ほしみや ひなた', attribute: 'smile', color: '#ff8fc0', intro: '像太陽一樣元氣滿滿的隊長，最喜歡大海和旅行，口頭禪是「今天也要閃閃發光！」。',
    art: { hair: 'twintails', hairColor: '#ff9fca', eye: '#ff6fa8', skin: '#ffe8dc', acc: 'star', accColor: '#ffd75e' } },
  { id: 'ringo', name: '桃瀬りんご', kana: 'ももせ りんご', attribute: 'smile', color: '#ffb3c9', intro: '溫柔又愛笑的女孩，喜歡花束和甜點，總是提醒大家「要好好珍惜可愛的自己」。',
    art: { hair: 'wavybob', hairColor: '#f9a9c4', eye: '#e86f93', skin: '#ffeade', acc: 'ribbon', accColor: '#ff8fb1' } },
  { id: 'koharu', name: '朝日奈こはる', kana: 'あさひな こはる', attribute: 'smile', color: '#ff8aa0', intro: '活力爆表的運動系少女，夏天一定泡在水上樂園，笑聲能讓整間教室亮起來。',
    art: { hair: 'sidetails', hairColor: '#ff7d98', eye: '#e8506f', skin: '#ffe8d6', acc: 'ribbon', accColor: '#6cb6ff' } },
  { id: 'shizuku', name: '白雪しずく', kana: 'しらゆき しずく', attribute: 'pure', color: '#8fcfe8', intro: '溫柔的圖書委員，最愛推理小說。理想的星期天是穿著條紋睡衣窩在沙發上，配著貓咪和一杯熱可可看完一整本書。',
    art: { hair: 'wavy', hairColor: '#7a5038', eye: '#6b4430', skin: '#fff0e8', acc: 'none', accColor: '#8fcfe8' } },
  { id: 'kotone', name: '若葉ことね', kana: 'わかば ことね', attribute: 'pure', color: '#f2a65a', intro: '喜歡一個人旅行的少女，背著相機走遍各地溫泉街。口頭禪是「出發前的心跳，就是最好的前奏」。',
    art: { hair: 'wavy', hairColor: '#c06a34', eye: '#7a4426', skin: '#ffeede', acc: 'flower', accColor: '#ff9fbf' } },
  { id: 'aoi', name: '水瀨あおい', kana: 'みなせ あおい', attribute: 'pure', color: '#ffc46b', intro: '有點沒自信、卻比誰都努力的女孩。正在學著稱讚自己，每天睡前都會在日記寫下「今天的我也是 100 分」。',
    art: { hair: 'twintails', hairColor: '#cf9a5e', eye: '#8a5a32', skin: '#ffe9da', acc: 'flower', accColor: '#ffd75e' } },
  { id: 'reika', name: '月城れいか', kana: 'つきしろ れいか', attribute: 'cool', color: '#8f7bea', intro: '冷靜可靠的學生會長，其實私下很怕寂寞。',
    art: { hair: 'hime', hairColor: '#5b4a9e', eye: '#9b7bff', skin: '#fff0ea', acc: 'moon', accColor: '#ffe27a' } },
  { id: 'runa', name: '黒羽ルナ', kana: 'くろば るな', attribute: 'cool', color: '#6a5acd', intro: '自稱「黑夜的歌姬」的吉他手，中二台詞多但很照顧後輩。',
    art: { hair: 'wavy', hairColor: '#3b3355', eye: '#ff4f9c', skin: '#fff1ee', acc: 'catears', accColor: '#3b3355' } },
  { id: 'sena', name: '氷室セナ', kana: 'ひむろ せな', attribute: 'cool', color: '#5b9bff', intro: '天才舞者，話不多，但每個動作都精準又優雅。',
    art: { hair: 'short', hairColor: '#9fb8ff', eye: '#3c6fe0', skin: '#fff0e6', acc: 'pin', accColor: '#c9e2ff' } },
];
// classmates: N-only characters (school friends of the idols)
const classmates = [
  { id: 'hikari', name: '金城ひかり', kana: 'きんじょう ひかり', attribute: 'smile', color: '#ffc94a', intro: '放送社社長，聲音超有精神，學校的大小消息都是她播報的。',
    art: { hair: 'twintails', hairColor: '#ffd75e', eye: '#ff9a3c', skin: '#ffeade', acc: 'clip', accColor: '#ff5f6d' }, title: '午休廣播時間' },
  { id: 'marin', name: '橘まりん', kana: 'たちばな まりん', attribute: 'smile', color: '#ff9a4a', intro: '田徑社短跑選手，直來直往，最討厭輸。',
    art: { hair: 'short', hairColor: '#ff9a4a', eye: '#d98a2b', skin: '#f6d2b8', acc: 'headband', accColor: '#ffffff' }, title: '最後一圈' },
  { id: 'cocoa', name: '茶屋ここあ', kana: 'ちゃや ここあ', attribute: 'smile', color: '#c9a27e', intro: '在咖啡廳打工的同學，拉花超厲害，熟客都叫她「ここあ店長」。',
    art: { hair: 'wavybob', hairColor: '#c9a27e', eye: '#a0652e', skin: '#ffeade', acc: 'clip', accColor: '#6b4226' }, title: '打工的咖啡店' },
  { id: 'mei', name: '緑川めい', kana: 'みどりかわ めい', attribute: 'pure', color: '#7fd6b0', intro: '園藝社，跟植物說話比跟人說話還自在，種的花在校內很有名。',
    art: { hair: 'short', hairColor: '#9fe3c8', eye: '#3fa77a', skin: '#ffeede', acc: 'flower', accColor: '#ffb3cf' }, title: '花壇的約定' },
  { id: 'amane', name: '銀河あまね', kana: 'ぎんが あまね', attribute: 'pure', color: '#a9cdf5', intro: '合唱團，身體有點虛弱但歌聲很透明，大家叫她「音樂教室的天使」。',
    art: { hair: 'long', hairColor: '#e8ecf5', eye: '#8fc3ff', skin: '#fff3ee', acc: 'none', accColor: '#ffffff' }, title: '放學後的合唱' },
  { id: 'sumire', name: '藤宮すみれ', kana: 'ふじみや すみれ', attribute: 'pure', color: '#c9b3ea', intro: '美術社，作品得過獎，專注起來會忘記吃飯。',
    art: { hair: 'ponytail', hairColor: '#c9b3ea', eye: '#8a7aa6', skin: '#ffeede', acc: 'ribbon', accColor: '#8f7bea' }, title: '黃昏的美術室' },
  { id: 'rin', name: '黒崎りん', kana: 'くろさき りん', attribute: 'cool', color: '#5a5a72', intro: '劍道社主將，寡言可靠，其實看到可愛的東西會臉紅。',
    art: { hair: 'short', hairColor: '#2b2b3a', eye: '#4a4a5a', skin: '#fff0e6', acc: 'none', accColor: '#ffffff' }, title: '道場的一閃' },
  { id: 'yuu', name: '紺野ゆう', kana: 'こんの ゆう', attribute: 'cool', color: '#3f5bb5', intro: '電玩社，排行榜常駐高手，白天在上課打瞌睡。',
    art: { hair: 'long', hairColor: '#2f3e7a', eye: '#4a7bd8', skin: '#fff0e6', acc: 'pin', accColor: '#9fb8ff' }, title: '通宵電玩之夜' },
  { id: 'karen', name: '緋村かれん', kana: 'ひむら かれん', attribute: 'cool', color: '#a83a52', intro: '弓道社的大小姐，嘴上高傲但很會照顧學妹。',
    art: { hair: 'wavy', hairColor: '#8a2c3e', eye: '#d8334a', skin: '#fff1ee', acc: 'ribbon', accColor: '#222222' }, title: '弓道場的晨光' },
];
// idol N cards became classmates' N cards (one-to-one, by attribute)
const LEGACY_N = { hinata_n: 'hikari_n', ringo_n: 'marin_n', koharu_n: 'cocoa_n', shizuku_n: 'mei_n', kotone_n: 'amane_n', aoi_n: 'sumire_n', reika_n: 'rin_n', runa_n: 'yuu_n', sena_n: 'karen_n' };
const titles = {
  hinata: ['閃閃發光的約定', '晨練的約定', '放學後的冰淇淋', '可愛的海邊旅行'],
  ringo: ['甜點時光', '家政課的蛋糕', '戀愛是草莓沙瓦', '珍惜可愛的自己'],
  koharu: ['放學後的飾品店', '游泳社的課後練習', '夏日海灘漫步', '水花飛濺樂園'],
  shizuku: ['書籤與紅茶', '圖書室的午後', '懶洋洋的星期天', '故事裡的主角'],
  kotone: ['地圖上的下一站', '校外教學', '充飽電的一人旅行', '環遊世界的歌聲'],
  aoi: ['房間裡的小練習', '夕陽下的日記', '100 分滿分的我', '世界第一喜歡自己'],
  reika: ['紫傘下的放學路', '學生會的早晨', '紫羅蘭之夜', '月之女王'],
  runa: ['唱片行的寶藏', '輕音社的練習', '午夜的歌姬', '漆黑之翼的覺醒'],
  sena: ['初雪', '頂樓的舞步', '鏡前的芭蕾', '絕對零度的舞姬'],
};
const RAR = ['N', 'R', 'SR', 'SSR', 'UR'];
const TOTAL = { N: 1200, R: 2400, SR: 3600, SSR: 4400, UR: 5200 };
const MAXLV = { N: 40, R: 60, SR: 80, SSR: 90, UR: 100 };
const LEADER = { N: 0, R: 0, SR: 3, SSR: 6, UR: 9 };
const SKILL = {
  score_up: { name: ['', '笑容加分', '笑容爆發', '閃耀之心', '超新星笑容'], v: [0, 220, 450, 900, 1500] },
  heal: { name: ['', '治癒微風', '溫柔旋律', '純淨祈禱', '女神的祝福'], v: [0, 3, 5, 8, 12] },
  judgement: { name: ['', '專注', '完美專注', '冷靜之眼', '絕對判定'], v: [0, 2, 3, 4.5, 6] },
  combo: { name: ['', '', '', '', '無限連擊'], v: [0, 0, 0, 0, 0.12] },
};
const TRIG = [null, { trigger: 'notes', every: 22, chance: 0.30 }, { trigger: 'notes', every: 20, chance: 0.33 }, { trigger: 'seconds', every: 14, chance: 0.36 }, { trigger: 'notes', every: 18, chance: 0.42 }];
let h = 7; const rnd = () => { h = (h * 1103515245 + 12345) % 2147483648; return h / 2147483648; };
const cards = [];
const imgOf = id => fs.existsSync(`data/img/${id}.webp`) ? id : undefined;
const fullOf = id => fs.existsSync(`data/full/${id}.webp`) ? `img/full/${id}.webp` : undefined;
for (const c of characters) {
  c.group = 'idol';
  RAR.forEach((r, i) => {
    const total = TOTAL[r] * (0.97 + rnd() * 0.06);
    if (r === 'N') return;                        // idols start at R; N cards belong to the classmates
    const stat = { smile: 0.2, pure: 0.2, cool: 0.2 }; stat[c.attribute] = 0.6;
    let type = c.attribute === 'smile' ? 'score_up' : c.attribute === 'pure' ? 'heal' : 'judgement';
    if (r === 'UR' && ['koharu', 'kotone', 'sena'].includes(c.id)) type = 'combo';
    const card = {
      id: `${c.id}_${r.toLowerCase()}`, characterId: c.id, rarity: r, attribute: c.attribute,
      title: r === 'N' ? '新人練習生' : titles[c.id][i - 1],
      smile: Math.round(total * stat.smile), pure: Math.round(total * stat.pure), cool: Math.round(total * stat.cool),
      maxLevel: MAXLV[r], gachaWeight: r === 'N' ? 0 : 1,
      skill: r === 'N' ? null : { type, name: SKILL[type].name[i], ...TRIG[i], value: SKILL[type].v[i], duration: type === 'judgement' ? SKILL[type].v[i] : type === 'combo' ? 6 : 0 },
      leader: LEADER[r] ? { attribute: c.attribute, percent: LEADER[r] } : null,
      image: fs.existsSync(`data/img/${c.id}_${r.toLowerCase()}.webp`) ? `${c.id}_${r.toLowerCase()}` : undefined,
      full: fs.existsSync(`data/full/${c.id}_${r.toLowerCase()}.webp`) ? `img/full/${c.id}_${r.toLowerCase()}.webp` : undefined,
      art: { tier: i, wink: (r === 'SR' && rnd() < 0.5) || (r === 'SSR' && c.attribute === 'cool'), open: r !== 'N' && r !== 'R' },
    };
    if (card.skill && card.skill.type === 'judgement') card.skill.value = 0;
    cards.push(card);
  });
}
for (const c of classmates) {
  const total = TOTAL.N * (0.97 + rnd() * 0.06);
  const stat = { smile: 0.2, pure: 0.2, cool: 0.2 }; stat[c.attribute] = 0.6;
  const id = `${c.id}_n`;
  cards.push({ id, characterId: c.id, rarity: 'N', attribute: c.attribute, title: c.title,
    smile: Math.round(total * stat.smile), pure: Math.round(total * stat.pure), cool: Math.round(total * stat.cool),
    maxLevel: MAXLV.N, gachaWeight: 0, skill: null, leader: null, image: imgOf(id), full: fullOf(id),
    art: { tier: 0, wink: false, open: rnd() < 0.5 } });
  const { title: _t, ...ch } = c; ch.group = 'classmate'; characters.push(ch);
}
const rates = { R: 0.80, SR: 0.15, SSR: 0.04, UR: 0.01 };
// achievements: reward > 0 means the server checks the condition itself before paying 星晶 (claim_achievement)
const achievements = [
  ['first_clear', 'play', '初次登台', '第一次完成一首歌曲', 0, 1],
  ['first_fc', 'play', '一個都沒漏', '第一次 Full Combo', 0, 1],
  ['first_pfc', 'play', '完美演出', '第一次 Perfect Full Combo', 0, 1],
  ['rank_s', 'play', 'S 級偶像', '第一次拿到 S 評價', 0, 1],
  ['expert_clear', 'play', '高手之路', '通關一首 EXPERT 譜面', 0, 1],
  ['plays_10', 'play', '熱身完畢', '遊玩 10 次', 0, 10],
  ['plays_50', 'play', '每天都在舞台上', '遊玩 50 次', 0, 50],
  ['plays_200', 'play', '舞台常駐', '遊玩 200 次', 0, 200],
  ['songs_5', 'play', '多才多藝', '遊玩 5 首不同的歌曲', 0, 5],
  ['score_10m', 'play', '千萬巨星', '累計分數 10,000,000', 0, 10000000],
  ['first_upload', 'music', '第一首歌', '上傳第一首歌曲', 0, 1],
  ['first_youtube', 'music', 'YouTube 歌單', '加入第一首 YouTube 歌曲', 0, 1],
  ['songs_10', 'music', '歌單豐富', '收錄 10 首歌曲', 0, 10],
  ['lives_10', 'live', 'LIVE 新星', '登入帳號完成 10 次 LIVE', 20, 10],
  ['lives_100', 'live', 'LIVE 傳說', '登入帳號完成 100 次 LIVE', 80, 100],
  ['daily_7', 'live', '每天見面', '領取 7 次每日登入獎勵', 30, 7],
  ['first_ur', 'cards', '命運的相遇', '第一次抽到 UR', 50, 1],
  ['cards_10', 'cards', '收藏家', '收集 10 張卡片', 20, 10],
  ['cards_30', 'cards', '大收藏家', '收集 30 張卡片', 40, 30],
  ['catalog_18', 'cards', '半本圖鑑', '圖鑑收集 18 種卡片', 60, 18],
  ['first_awaken', 'cards', '覺醒', '第一次覺醒卡片', 30, 1],
  ['first_skill_up', 'cards', '技能磨練', '第一次提升技能等級', 20, 1],
  ['card_lv_max', 'cards', '練到滿等', '讓一張卡片達到等級上限', 50, 1],
  ['full_team', 'cards', '全員集合', '編成 9 人的完整隊伍', 10, 9],
  ['first_design', 'create', '我的卡面', '在卡片編輯器建立第一個設計', 0, 1],
  ['first_skin', 'create', '換上新衣', '把自己的設計套用到卡片上', 0, 1],
  ['first_custom', 'create', '原創偶像誕生', '建立第一位自創角色', 20, 1],
].map(([id, group, title, desc, reward, goal], i) => ({ id, group, title, desc, reward, goal, sort: i + 1 }));
// background art: data/bg/<name>.webp → img/bg/<name>.webp (names in README: bg_live_<attr>_<wide|tall>, bg_home_<wide|tall>, home_keyvisual)
const backgrounds = {}, bgSize = {};
/** canvas size from a webp header, so the page can reserve the picture's own shape */
function webpSize(b) {
  const tag = b.toString('ascii', 12, 16);
  if (tag === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (tag === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  const bits = b.readUInt32LE(21);
  return [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)];
}
for (const f of fs.existsSync('data/bg') ? fs.readdirSync('data/bg').sort() : []) if (f.endsWith('.webp')) {
  const buf = fs.readFileSync('data/bg/' + f), name = f.slice(0, -5);
  backgrounds[name] = crypto.createHash('md5').update(buf).digest('hex').slice(0, 8);
  bgSize[name] = webpSize(buf);
}
fs.writeFileSync('data/cards.json', JSON.stringify({ version: 4, characters, cards, rates, legacy: LEGACY_N, achievements, backgrounds, bgSize, costs: { single: 25, ten: 250 } }));
const q = s => s == null ? 'null' : `'${String(s).replace(/'/g, "''")}'`;
let sql = `-- Generated by gen-data.mjs — characters and card definitions (safe to re-run)\n`;
for (const c of characters) sql += `insert into public.characters(id,name,kana,intro,attribute,color,art) values (${q(c.id)},${q(c.name)},${q(c.kana)},${q(c.intro)},${q(c.attribute)},${q(c.color)},${q(JSON.stringify(c.art))}::jsonb)\n  on conflict (id) do update set name=excluded.name,kana=excluded.kana,intro=excluded.intro,attribute=excluded.attribute,color=excluded.color,art=excluded.art;\n`;
for (const d of cards) sql += `insert into public.card_definitions(id,character_id,rarity,attribute,title,base_smile,base_pure,base_cool,max_level,skill_type,skill_name,skill_params,leader_params,art,gacha_weight) values (${q(d.id)},${q(d.characterId)},${q(d.rarity)},${q(d.attribute)},${q(d.title)},${d.smile},${d.pure},${d.cool},${d.maxLevel},${q(d.skill && d.skill.type)},${q(d.skill && d.skill.name)},${q(JSON.stringify(d.skill))}::jsonb,${q(JSON.stringify(d.leader))}::jsonb,${q(JSON.stringify(d.art))}::jsonb,${d.gachaWeight})\n  on conflict (id) do update set character_id=excluded.character_id,rarity=excluded.rarity,attribute=excluded.attribute,title=excluded.title,base_smile=excluded.base_smile,base_pure=excluded.base_pure,base_cool=excluded.base_cool,max_level=excluded.max_level,skill_type=excluded.skill_type,skill_name=excluded.skill_name,skill_params=excluded.skill_params,leader_params=excluded.leader_params,art=excluded.art,gacha_weight=excluded.gacha_weight;\n`;
const legacyVals = Object.entries(LEGACY_N).map(([o, n]) => `(${q(o)},${q(n)})`).join(',');
sql += `-- idol N cards were replaced by the classmates' N cards: move owned copies, then drop the old definitions
update public.player_inventory i set card_def_id = m.new_id from (values ${legacyVals}) as m(old_id, new_id) where i.card_def_id = m.old_id;
delete from public.card_definitions where id in (${Object.keys(LEGACY_N).map(q).join(',')});
`;
for (const a of achievements) sql += `insert into public.achievements(id,title,description,reward_gems,sort) values (${q(a.id)},${q(a.title)},${q(a.desc)},${a.reward},${a.sort})\n  on conflict (id) do update set title=excluded.title,description=excluded.description,reward_gems=excluded.reward_gems,sort=excluded.sort;\n`;
fs.mkdirSync('supabase', { recursive: true });
fs.writeFileSync('supabase/seed.sql', sql);
console.log('characters', characters.length, 'cards', cards.length);
