import fs from 'fs';
const order = ['core','cardart','storage','sync','audio','chart','analysis','yt','ui','pages','live','chartui','auth','editor','team','achieve','gacha','main'];
const cardData = JSON.parse(fs.readFileSync('data/cards.json','utf8'));
import crypto from 'crypto';
// card art: separate files (img/card/<id>.webp, loaded on demand and cached) — EMBED_IMAGES=1 embeds them for single-file builds
const EMBED = process.env.EMBED_IMAGES === '1';
cardData.images = {}; cardData.imgv = {};
for (const f of fs.existsSync('data/img') ? fs.readdirSync('data/img') : []) if (f.endsWith('.webp')) {
  const buf = fs.readFileSync('data/img/' + f), id = f.replace('.webp', '');
  cardData.imgv[id] = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 8);
  if (EMBED) cardData.images[id] = 'data:image/webp;base64,' + buf.toString('base64');
}
const cfg = { supabaseUrl: (process.env.SUPABASE_URL || '').trim(), supabaseAnonKey: (process.env.SUPABASE_ANON_KEY || '').trim() };
if (cfg.supabaseAnonKey && (cfg.supabaseAnonKey.startsWith('sb_secret_') || /service_role/.test(Buffer.from((cfg.supabaseAnonKey.split('.')[1] || ''), 'base64').toString()))) { console.error('ERROR: SUPABASE_ANON_KEY is a secret/service_role key. Never ship it to the browser.'); process.exit(1); }
const dataJs = 'const MIR_CONFIG = ' + JSON.stringify(cfg) + ';\n' + 'const MIR_DATA = ' + JSON.stringify(cardData).replace(/</g,'\\u003c') + ';\n';
const js = dataJs + order.map(f => fs.readFileSync(`build/js/${f}.js`,'utf8').replace(/^"use strict";\s*/,'')).join('\n').replace(/<\/script/gi,'<\\/script');
const t = fs.readFileSync('src/index.template.html','utf8');
const css = fs.readFileSync('src/styles.css','utf8');
fs.writeFileSync('build/index.html', t.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => '{\n' + js + '\n}'));
fs.mkdirSync('dist',{recursive:true}); fs.copyFileSync('build/index.html','dist/index.html');
console.log('built', fs.statSync('build/index.html').size, 'bytes', cfg.supabaseUrl ? 'with Supabase: ' + cfg.supabaseUrl : '(no Supabase config: local/artifact mode)');
// full-size illustrations and card art are served as separate files, not embedded in the page
for (const out of ['build', 'dist']) {
  for (const [dir, sub] of [['data/full', 'img/full'], ['data/img', 'img/card'], ['data/bg', 'img/bg']]) {
    fs.mkdirSync(out + '/' + sub, { recursive: true });
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) if (f.endsWith('.webp')) fs.copyFileSync(dir + '/' + f, out + '/' + sub + '/' + f);
  }
}
