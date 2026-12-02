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
const titles = {
  hinata: ['晨練的約定', '第一次的舞台', '放學後的冰淇淋', '可愛的海邊旅行'],
  ringo: ['甜點時光', '草莓聖代派對', '戀愛是草莓沙瓦', '珍惜可愛的自己'],
  koharu: ['向日葵田', '夏祭的煙火', '陽光少女', '水花飛濺樂園'],
  shizuku: ['圖書室的午後', '雨天的書籤', '懶洋洋的星期天', '故事裡的主角'],
  kotone: ['溫泉街散步', '車窗外的風景', '充飽電的一人旅行', '環遊世界的歌聲'],
  aoi: ['房間裡的小練習', '日記裡的星星', '100 分滿分的我', '世界第一喜歡自己'],
  reika: ['學生會的日常', '月下的誓言', '紫羅蘭之夜', '月之女王'],
  runa: ['夜色吉他', '黑暗的獨奏', '午夜的歌姬', '漆黑之翼的覺醒'],
  sena: ['舞蹈室', '冰上的華爾滋', '藍色旋風', '絕對零度的舞姬'],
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
for (const c of characters) {
  RAR.forEach((r, i) => {
    const total = TOTAL[r] * (0.97 + rnd() * 0.06);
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
const rates = { R: 0.80, SR: 0.15, SSR: 0.04, UR: 0.01 };
fs.writeFileSync('data/cards.json', JSON.stringify({ version: 2, characters, cards, rates, costs: { single: 25, ten: 250 } }));
const q = s => s == null ? 'null' : `'${String(s).replace(/'/g, "''")}'`;
let sql = `-- Generated by gen-data.mjs — characters and card definitions (safe to re-run)\n`;
for (const c of characters) sql += `insert into public.characters(id,name,kana,intro,attribute,color,art) values (${q(c.id)},${q(c.name)},${q(c.kana)},${q(c.intro)},${q(c.attribute)},${q(c.color)},${q(JSON.stringify(c.art))}::jsonb)\n  on conflict (id) do update set name=excluded.name,kana=excluded.kana,intro=excluded.intro,attribute=excluded.attribute,color=excluded.color,art=excluded.art;\n`;
for (const d of cards) sql += `insert into public.card_definitions(id,character_id,rarity,attribute,title,base_smile,base_pure,base_cool,max_level,skill_type,skill_name,skill_params,leader_params,art,gacha_weight) values (${q(d.id)},${q(d.characterId)},${q(d.rarity)},${q(d.attribute)},${q(d.title)},${d.smile},${d.pure},${d.cool},${d.maxLevel},${q(d.skill && d.skill.type)},${q(d.skill && d.skill.name)},${q(JSON.stringify(d.skill))}::jsonb,${q(JSON.stringify(d.leader))}::jsonb,${q(JSON.stringify(d.art))}::jsonb,${d.gachaWeight})\n  on conflict (id) do update set character_id=excluded.character_id,rarity=excluded.rarity,attribute=excluded.attribute,title=excluded.title,base_smile=excluded.base_smile,base_pure=excluded.base_pure,base_cool=excluded.base_cool,max_level=excluded.max_level,skill_type=excluded.skill_type,skill_name=excluded.skill_name,skill_params=excluded.skill_params,leader_params=excluded.leader_params,art=excluded.art,gacha_weight=excluded.gacha_weight;\n`;
fs.mkdirSync('supabase', { recursive: true });
fs.writeFileSync('supabase/seed.sql', sql);
console.log('characters', characters.length, 'cards', cards.length);
