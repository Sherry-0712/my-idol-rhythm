// ===== Original idols & card art (procedural SVG — no external images) =====
declare const MIR_DATA: any;
const CARD_DATA: { characters: any[]; cards: any[]; rates: Record<string, number>; costs: { single: number; ten: number } } =
  typeof MIR_DATA !== 'undefined' ? MIR_DATA : { characters: [], cards: [], rates: {}, costs: { single: 25, ten: 250 } };
const CHAR_BY_ID = new Map<string, any>(CARD_DATA.characters.map(c => [c.id, c]));
const CARD_BY_ID = new Map<string, any>(CARD_DATA.cards.map(c => [c.id, c]));
// retired card ids (e.g. the idols' old N cards) still resolve, e.g. in old gacha history
for (const [o, n] of Object.entries<string>((CARD_DATA as any).legacy || {})) if (!CARD_BY_ID.has(o) && CARD_BY_ID.has(n)) CARD_BY_ID.set(o, CARD_BY_ID.get(n));
const RARITIES = ['N', 'R', 'SR', 'SSR', 'UR'];
const ATTR_LABEL: Record<string, string> = { smile: 'Smile', pure: 'Pure', cool: 'Cool' };
const ATTR_COLOR: Record<string, [string, string]> = { smile: ['#ff6fae', '#ffe0ef'], pure: ['#3fc79a', '#dcf8ec'], cool: ['#5b7cff', '#dfe6ff'] };

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16); const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
  const ch = (v: number) => Math.round((t - v) * p + v).toString(16).padStart(2, '0');
  return '#' + ch(n >> 16) + ch((n >> 8) & 255) + ch(n & 255);
}
const mirror = (inner: string) => `<g transform="translate(300 0) scale(-1 1)">${inner}</g>`;

function hairBack(style: string, c: string): string {
  const d = shade(c, -0.18);
  const bob = `<path d="M76 150C68 56 232 56 224 150C230 190 228 225 220 246C200 258 100 258 80 246C72 225 70 190 76 150Z" fill="${d}"/>`;
  switch (style) {
    case 'long': return `<path d="M76 150C68 56 232 56 224 150L238 342C200 360 100 360 62 342Z" fill="${d}"/>`;
    case 'hime': return `<path d="M78 150C70 58 230 58 222 150L228 334L72 334Z" fill="${d}"/>`;
    case 'wavy': return `<path d="M76 150C68 56 232 56 224 150C236 200 222 240 240 280C252 320 226 352 206 340C186 358 166 336 150 352C134 336 114 358 94 340C74 352 48 320 60 280C78 240 64 200 76 150Z" fill="${d}"/>`;
    case 'wavybob': return `<path d="M76 150C66 56 234 56 224 150C232 178 236 206 226 226C236 244 220 262 204 254C196 268 176 266 170 254L130 254C124 266 104 268 96 254C80 262 64 244 74 226C64 206 68 178 76 150Z" fill="${d}"/>`;
    case 'sidetails': { const t = `<path d="M90 128C58 120 44 160 52 198C56 216 74 214 74 200C70 176 78 158 98 146Z" fill="${d}"/>`; return `<path d="M80 150C72 62 228 62 220 150C222 182 218 210 210 222L90 222C82 210 78 182 80 150Z" fill="${d}"/>` + t + mirror(t); }
    case 'short': return `<path d="M80 150C72 62 228 62 220 150C222 180 218 205 210 216L90 216C82 205 78 180 80 150Z" fill="${d}"/>`;
    case 'twintails': { const t = `<path d="M94 126C40 128 24 230 40 322C46 352 74 354 76 330C62 270 66 190 106 150Z" fill="${d}"/>`; return bob + t + mirror(t); }
    case 'ponytail': return bob + `<path d="M206 96C270 96 278 232 250 320C242 346 216 346 222 322C242 242 236 162 196 126Z" fill="${d}"/>`;
    case 'sidetail': return bob + `<path d="M96 130C40 140 32 242 58 304C66 326 90 322 84 300C68 242 78 182 112 156Z" fill="${d}"/>`;
    case 'buns': return bob + `<circle cx="94" cy="88" r="30" fill="${d}"/><circle cx="206" cy="88" r="30" fill="${d}"/><path d="M76 84a20 20 0 0 1 30-14" stroke="${shade(c, 0.35)}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
    default: return bob;
  }
}
function hairFront(style: string, c: string): string {
  const hl = shade(c, 0.35), sd = shade(c, -0.12);
  const shine = `<path d="M104 104C124 90 176 90 196 104" stroke="${hl}" stroke-width="6" fill="none" stroke-linecap="round" opacity=".75"/>`;
  const locks = `<path d="M82 150C74 196 80 238 94 264C97 232 97 196 105 160Z" fill="${c}"/>`;
  if (style === 'hime') return `<path d="M80 154C74 82 226 82 220 154Z" fill="${c}"/><path d="M82 150L80 262L101 262L104 152Z" fill="${c}"/>${mirror('<path d="M82 150L80 262L101 262L104 152Z" fill="' + c + '"/>')}${shine}`;
  if (style === 'short') return `<path d="M80 162C72 80 228 80 222 152C200 130 170 128 150 150C140 132 118 124 100 142L92 168Z" fill="${c}"/><path d="M84 150C78 180 82 204 92 222C94 200 94 182 100 160Z" fill="${sd}"/>${shine}`;
  return `<path d="M80 162C74 84 226 84 220 162L210 160L201 141L190 158L177 137L164 156L150 133L136 156L123 137L110 158L99 141L90 164Z" fill="${c}"/>${locks}${mirror(locks)}${shine}`;
}
function accessory(kind: string, col: string, hair: string): string {
  switch (kind) {
    case 'ribbon': return `<g transform="translate(208 104) rotate(18)"><path d="M0 0L-26-14C-30 2-30 10-26 18Z" fill="${col}"/><path d="M0 0L26-14C30 2 30 10 26 18Z" fill="${col}"/><circle r="7" fill="${shade(col, -0.2)}"/></g>`;
    case 'clip': return `<g transform="translate(204 120) rotate(-30)" fill="${col}"><rect x="-14" y="-4" width="28" height="7" rx="3"/><rect x="-14" y="6" width="28" height="7" rx="3"/></g>`;
    case 'flower': return `<g transform="translate(208 110)">${[0, 72, 144, 216, 288].map(a => `<circle cx="${(Math.cos(a * Math.PI / 180) * 9).toFixed(1)}" cy="${(Math.sin(a * Math.PI / 180) * 9).toFixed(1)}" r="8" fill="${col}"/>`).join('')}<circle r="6" fill="#ffe27a"/></g>`;
    case 'headband': return `<path d="M84 128C104 82 196 82 216 128" stroke="${col}" stroke-width="10" fill="none" stroke-linecap="round"/><circle cx="204" cy="110" r="7" fill="#fff"/>`;
    case 'note': return `<g transform="translate(206 92)" fill="${col}" stroke="${shade(hair, -0.4)}" stroke-width="2"><ellipse cx="0" cy="22" rx="9" ry="7"/><path d="M8 22V-6L22 0V8L10 4"/></g>`;
    case 'star': return `<path transform="translate(208 108)" d="M0-15L4.4-4.6 15.5-4.6 6.6 2.4 9.8 13.4 0 7 -9.8 13.4 -6.6 2.4 -15.5-4.6 -4.4-4.6Z" fill="${col}" stroke="#fff" stroke-width="2"/>`;
    case 'moon': return `<path transform="translate(208 104)" d="M6-16A16 16 0 1 0 6 16A12 12 0 1 1 6-16Z" fill="${col}" stroke="#fff" stroke-width="2"/>`;
    case 'catears': { const e = `<path d="M92 104L96 52L132 88Z" fill="${hair}"/><path d="M98 96L100 66L122 88Z" fill="#ff9fc6"/>`; return e + mirror(e); }
    case 'pin': return `<g stroke="${col}" stroke-width="5" stroke-linecap="round"><path d="M192 104L220 124"/><path d="M196 122L222 106"/></g>`;
    default: return '';
  }
}
function eye(x: number, ey: number, color: string, wink: boolean, sparkle: boolean): string {
  const lash = '#3a2a4a';
  if (wink) return `<path d="M${x - 16} ${ey} C${x - 8} ${ey + 9} ${x + 8} ${ey + 9} ${x + 16} ${ey}" stroke="${lash}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
  return `<ellipse cx="${x}" cy="${ey}" rx="15" ry="17" fill="#fff"/>
    <ellipse cx="${x}" cy="${ey + 2}" rx="11.5" ry="14.5" fill="url(#iris)"/>
    <ellipse cx="${x}" cy="${ey + 3}" rx="5.5" ry="7.5" fill="${shade(color, -0.55)}"/>
    ${sparkle ? `<path transform="translate(${x + 4} ${ey - 4})" d="M0-6L1.6-1.6 6 0 1.6 1.6 0 6 -1.6 1.6 -6 0 -1.6-1.6Z" fill="#fff"/>` : `<circle cx="${x + 4}" cy="${ey - 4}" r="4.5" fill="#fff"/>`}
    <circle cx="${x - 4}" cy="${ey + 7}" r="2" fill="#fff" opacity=".85"/>
    <path d="M${x - 17} ${ey - 6} C${x - 10} ${ey - 20} ${x + 10} ${ey - 20} ${x + 17} ${ey - 7} L${x + 20} ${ey - 11} C${x + 12} ${ey - 25} ${x - 12} ${ey - 25} ${x - 19} ${ey - 9}Z" fill="${lash}"/>`;
}
function outfit(tier: number, col: string, acc: string, skin: string): string {
  const shoulders = 'M36 400C40 322 86 288 132 272C140 282 160 282 168 272C214 288 260 322 264 400Z';
  switch (tier) {
    case 0: return `<path d="${shoulders}" fill="#3d4675"/><path d="M98 284L150 352L202 284L234 300L150 394L66 300Z" fill="#fff"/><path d="M84 300L150 376L216 300" stroke="#3d4675" stroke-width="4" fill="none"/><path d="M150 322L128 308L130 336Z M150 322L172 308L170 336Z" fill="#e5486f"/><circle cx="150" cy="322" r="6" fill="#c9365a"/>`;
    case 1: return `<path d="${shoulders}" fill="${shade(col, 0.5)}"/><path d="M126 272L150 336L174 272Z" fill="#fff"/><path d="M126 272L150 336M174 272L150 336" stroke="${shade(col, 0.1)}" stroke-width="5"/>${[350, 372].map(y => `<circle cx="150" cy="${y}" r="4" fill="${shade(col, -0.1)}"/>`).join('')}`;
    case 2: return `<path d="${shoulders}" fill="${col}"/><path d="M128 272L150 330L172 272Z" fill="#fff"/><path d="M128 272L150 340L136 400M172 272L150 340L164 400" stroke="#ffd75e" stroke-width="5" fill="none"/><rect x="64" y="300" width="44" height="12" rx="5" fill="#ffd75e" transform="rotate(-24 86 306)"/><rect x="192" y="300" width="44" height="12" rx="5" fill="#ffd75e" transform="rotate(24 214 306)"/>`;
    case 3: return `<path d="${shoulders}" fill="${col}"/><path d="M96 290${[0, 1, 2, 3, 4, 5].map(i => ` a9 9 0 0 0 18 0`).join('')}L204 290L196 284C170 300 130 300 104 284Z" fill="#fff"/><g transform="translate(150 330)"><path d="M0 0L-34-18C-40 4-38 16-32 22Z M0 0L34-18C40 4 38 16 32 22Z" fill="${acc}"/><circle r="9" fill="${shade(acc, -0.2)}"/></g>`;
    default: return `<path d="M40 400C46 336 90 306 120 300C130 296 170 296 180 300C210 306 254 336 260 400Z" fill="${skin}"/><path d="M58 400C66 352 96 334 122 330C140 340 160 340 178 330C204 334 234 352 242 400Z" fill="url(#gown)"/><path d="M116 300C130 324 170 324 184 300" stroke="#ffd75e" stroke-width="3" fill="none"/><circle cx="150" cy="322" r="7" fill="#7fd6ff" stroke="#fff" stroke-width="2"/>`;
  }
}
function background(attr: string, tier: number, seed: number): string {
  const [a, l] = ATTR_COLOR[attr];
  let h = seed; const r = () => { h = (h * 9301 + 49297) % 233280; return h / 233280; };
  const pastel = ['#ffd1e3', '#cfe8ff', '#fff1b8', '#e3d9ff', '#d6f5e6'];
  let s = `<rect width="300" height="400" fill="url(#bg)"/>`;
  // watercolour blooms
  s += `<g filter="url(#wc)" opacity=".75">${Array.from({ length: 7 }, (_, i) => `<circle cx="${(r() * 300).toFixed(0)}" cy="${(r() * 330).toFixed(0)}" r="${(50 + r() * 60).toFixed(0)}" fill="${i % 2 ? l : pastel[Math.floor(r() * pastel.length)]}"/>`).join('')}</g>`;
  if (tier >= 2) s += `<g fill="#fff" opacity=".22">${[0, 1, 2, 3, 4, 5, 6].map(i => `<path d="M150 -20L${(i * 50 - 20)} 420L${(i * 50 + 6)} 420Z"/>`).join('')}</g>`;
  if (tier >= 1) { // hand-drawn clouds
    const cloud = (x: number, y: number, k: number) => `<path transform="translate(${x} ${y}) scale(${k})" d="M-40 10C-52 10-56-6-44-12C-46-28-24-34-16-24C-10-40 16-40 20-24C32-32 50-22 44-8C56-4 54 10 42 10Z" fill="#fff" stroke="#e7b9c6" stroke-width="2"/>`;
    s += cloud(50 + r() * 30, 40 + r() * 30, 0.9) + cloud(240 + r() * 30, 70 + r() * 40, 0.75) + (tier >= 3 ? cloud(30, 250, 0.7) : '');
  }
  const heart = (x: number, y: number, k: number, c: string) => `<path transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) scale(${k.toFixed(2)})" d="M0 8C-10 0-12-6-8-10C-5-13-1-12 0-8C1-12 5-13 8-10C12-6 10 0 0 8Z" fill="${c}" stroke="#d98aa0" stroke-width="1.2"/>`;
  const star = (x: number, y: number, k: number) => `<path transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) scale(${k.toFixed(2)})" d="M0-10L3-3 10-3 4.5 1.5 6.5 9 0 4.5 -6.5 9 -4.5 1.5 -10-3 -3-3Z" fill="#fff3a6" stroke="#e8c15a" stroke-width="1.2"/>`;
  const n = 4 + tier * 3;
  for (let i = 0; i < n; i++) { const x = 14 + r() * 272, y = 14 + r() * 300, k = 0.6 + r() * 0.9; s += r() < 0.55 ? heart(x, y, k, ['#ffc2d6', '#ffd6e5', '#cfe4ff'][Math.floor(r() * 3)]) : star(x, y, k); }
  if (tier >= 4) s += `<g fill="none" stroke-width="14" opacity=".3" filter="url(#wc)">${['#ff9fc6', '#ffe08a', '#9fd8ff', '#c9b6ff'].map((c, i) => `<path d="M-40 ${300 - i * 16}C60 ${170 - i * 16} 240 ${170 - i * 16} 340 ${300 - i * 16}" stroke="${c}"/>`).join('')}</g>`;
  if (tier >= 3) s += `<circle cx="150" cy="170" r="120" fill="url(#halo)"/>`;
  return s;
}
const FRAME: Record<string, [string, string, string]> = {
  N: ['#cfc8dc', '#f3eff8', '#8a80a0'], R: ['#a9bddd', '#eef4ff', '#5f7aa8'], SR: ['#e8b94a', '#fff2c6', '#a8740a'],
  SSR: ['#ff8fc4', '#ffe08a', '#c2407c'], UR: ['#ff6fae', '#7fd6ff', '#6b4bd8'],
};
function attrIcon(attr: string): string {
  if (attr === 'smile') return `<path d="M0 8C-10 0-12-6-8-10C-5-13-1-12 0-8C1-12 5-13 8-10C12-6 10 0 0 8Z" fill="#fff"/>`;
  if (attr === 'pure') return `<path d="M0-11C6-4 9 1 9 5A9 9 0 0 1-9 5C-9 1-6-4 0-11Z" fill="#fff"/>`;
  return `<path d="M0-11L3-3.5 11-3.5 4.6 1.4 7 9.5 0 4.6 -7 9.5 -4.6 1.4 -11-3.5 -3-3.5Z" fill="#fff"/>`;
}

function cardSvg(def: any, bare = false): string {
  const ch = CHAR_BY_ID.get(def.characterId) || { art: {}, name: '', color: '#ff8fc4' };
  const A = ch.art || {}, tier = def.art?.tier ?? RARITIES.indexOf(def.rarity);
  const [ac, al] = ATTR_COLOR[def.attribute] || ATTR_COLOR.smile;
  const [f1, f2, f3] = FRAME[def.rarity] || FRAME.N;
  const skin = A.skin || '#ffe6da', skinS = shade(skin, -0.12), hair = A.hairColor || '#ff9ccf', col = ch.color;
  const seed = [...def.id].reduce((a: number, c: string) => a + c.charCodeAt(0), 0);
  const open = def.art?.open, wink = def.art?.wink, sparkle = tier >= 4;
  const img = def.image ? CardImgData.get(def.image) || '' : '';
  const esc2 = (t: string) => String(t).replace(/[&<>]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[m]));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400"${bare ? ' width="900" height="1200"' : ''} font-family="'Hiragino Maru Gothic ProN','PingFang TC','Noto Sans TC','Microsoft JhengHei',sans-serif">
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(al, 0.3)}"/><stop offset="1" stop-color="${shade(ac, 0.62)}"/></linearGradient>
  <radialGradient id="halo"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <linearGradient id="iris" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(A.eye || '#ff5fa2', -0.35)}"/><stop offset="1" stop-color="${shade(A.eye || '#ff5fa2', 0.35)}"/></linearGradient>
  <linearGradient id="gown" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}"/><stop offset="1" stop-color="${shade(col, 0.6)}"/></linearGradient>
  <linearGradient id="frame" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${f1}"/><stop offset=".5" stop-color="${f2}"/><stop offset="1" stop-color="${f1}"/></linearGradient>
  <clipPath id="clip"><rect x="8" y="8" width="284" height="384" rx="18"/></clipPath>
  <filter id="wc" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency="0.025" numOctaves="3" seed="${seed % 97}" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="26"/><feGaussianBlur stdDeviation="3"/></filter>
  <filter id="ink"><feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.6"/></filter>
  <filter id="paper"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="9"/><feColorMatrix values="0 0 0 0 .42  0 0 0 0 .32  0 0 0 0 .28  0 0 0 .07 0"/></filter>
</defs>
<g${bare ? '' : ' clip-path="url(#clip)"'}>
  ${img ? `<image href="${img}" x="${bare ? 0 : 8}" y="${bare ? 0 : 8}" width="${bare ? 300 : 284}" height="${bare ? 400 : 384}" preserveAspectRatio="xMidYMid slice"/>` : def.image ? `${background(def.attribute, tier, seed)}<!--loading ${esc2(def.id)}-->` : `${background(def.attribute, tier, seed)}
  <g stroke="#8a5a62" stroke-width="1.6" stroke-linejoin="round" filter="url(#ink)">
  ${hairBack(A.hair, hair)}
  ${outfit(tier, col, A.accColor || '#ffd75e', skin)}
  <path d="M134 232L134 270C142 277 158 277 166 270L166 232Z" fill="${skinS}"/>
  <path d="M88 150C88 105 212 105 212 150C212 205 180 240 150 247C120 240 88 205 88 150Z" fill="${skin}"/>
  </g>
  <path d="M${150 - 14} 156Q122 151 108 156M${150 + 14} 156Q178 151 192 156" stroke="${shade(hair, -0.35)}" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  ${eye(122, 184, A.eye || '#ff5fa2', false, sparkle)}${eye(178, 184, A.eye || '#ff5fa2', !!wink, sparkle)}
  <ellipse cx="108" cy="210" rx="12" ry="6" fill="#ff8fb0" opacity=".45" filter="url(#wc)"/><ellipse cx="192" cy="210" rx="12" ry="6" fill="#ff8fb0" opacity=".45" filter="url(#wc)"/>
  <path d="M150 203l-2 5" stroke="${skinS}" stroke-width="2" stroke-linecap="round"/>
  ${open ? `<path d="M138 218Q150 236 162 218Z" fill="#c94f6d"/><path d="M143 225Q150 231 157 225" fill="#ff9fb4"/>` : `<path d="M140 220Q150 229 160 220" stroke="#b3546a" stroke-width="2.6" fill="none" stroke-linecap="round"/>`}
  <g stroke="#8a5a62" stroke-width="1.5" stroke-linejoin="round" filter="url(#ink)">${hairFront(A.hair, hair)}</g>
  ${accessory(A.acc, A.accColor || '#ffd75e', hair)}
  ${tier >= 4 ? `<g transform="translate(150 74)"><path d="M-30 12L-34-14-16 0 0-20 16 0 34-14 30 12Z" fill="#ffd75e" stroke="#fff" stroke-width="2.5"/><circle cy="-2" r="5" fill="#ff6fae"/><circle cx="-20" cy="4" r="3.5" fill="#7fd6ff"/><circle cx="20" cy="4" r="3.5" fill="#7fd6ff"/></g>` : ''}
  <rect width="300" height="400" filter="url(#paper)"/>`}
<!--CUT-->
  <rect x="8" y="330" width="284" height="62" fill="#fffaf5" opacity=".92"/>
  <path d="M8 331C80 326 220 336 292 330" stroke="${ac}" stroke-width="3" fill="none" stroke-linecap="round"/>
  <text x="22" y="354" font-size="13" font-weight="700" fill="${shade(ac, -0.35)}">${esc2(def.title)}</text>
  <text x="22" y="380" font-size="19" font-weight="800" fill="#3f2f5c">${esc2(ch.name)}</text>
</g>
<rect x="6" y="6" width="288" height="388" rx="20" fill="none" stroke="url(#frame)" stroke-width="10"/>
<rect x="13" y="13" width="274" height="374" rx="15" fill="none" stroke="#fff" stroke-width="2" opacity=".85"/>
<g transform="translate(40 40)"><circle r="21" fill="${ac}" stroke="#fff" stroke-width="3"/>${attrIcon(def.attribute)}</g>
<text x="276" y="50" text-anchor="end" font-size="${def.rarity.length > 2 ? 26 : 30}" font-weight="900" fill="${f3}" stroke="#fff" stroke-width="5" paint-order="stroke">${def.rarity}</text>
</svg>`;
  return bare ? svg.slice(0, svg.indexOf('<!--CUT-->')) + '</g></svg>' : svg;
}
const cardImgCache = new Map<string, string>();
function cardImg(defId: string): string {
  if (defId.startsWith('custom:')) return customCardFace(defId);
  let u = cardImgCache.get(defId);
  if (u) return u;
  const def = CARD_BY_ID.get(defId);
  if (!def) return '';
  u = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(cardSvg(def));
  if (def.image && !CardImgData.has(def.image)) { Placeholders.set(u, def.id); loadCardImage(def.image); return u; }   // art not here yet: show a soft placeholder
  cardImgCache.set(defId, u);
  return u;
}

// ---- card art files: fetched on demand, kept in IndexedDB for offline play ----
const CardImgData = new Map<string, string>(Object.entries<string>((CARD_DATA as any).images || {}));
const CardImgWait = new Map<string, Promise<void>>();
const Placeholders = new Map<string, string>();          // placeholder URL → card id
function loadCardImage(imgId: string): Promise<void> {
  if (CardImgData.has(imgId)) return Promise.resolve();
  let p = CardImgWait.get(imgId);
  if (p) return p;
  const v = ((CARD_DATA as any).imgv || {})[imgId] || '0';
  p = (async () => {
    const key = `cardimg:${imgId}:${v}`;
    let blob: Blob | null = null;
    try { blob = (await Local.get<Blob>('blobs', key)) || null; } catch { }
    if (!blob) {
      const r = await fetch(`img/card/${imgId}.webp?v=${v}`);
      if (!r.ok) throw new Error('card art ' + r.status);
      blob = await r.blob();
      try { await Local.put('blobs', blob, key); } catch { }
    }
    const url = await new Promise<string>((ok, ko) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result)); fr.onerror = () => ko(fr.error); fr.readAsDataURL(blob!); });
    CardImgData.set(imgId, url);
    for (const d of CARD_DATA.cards) if (d.image === imgId) cardImgCache.delete(d.id);
    // swap every placeholder on screen for the real card
    document.querySelectorAll<HTMLImageElement>('img').forEach(im => { const id = Placeholders.get(im.getAttribute('src') || ''); if (id && CARD_BY_ID.get(id)?.image === imgId) im.src = im.dataset.face ? cardFace(id) : cardImg(id); });
  })().catch(e => { console.warn(e); CardImgWait.delete(imgId); });
  CardImgWait.set(imgId, p);
  return p;
}
/** wait (at most `ms`) until these cards' art is ready, e.g. before a gacha reveal */
function ensureCardArt(defIds: string[], ms = 4000): Promise<void> {
  const jobs = defIds.map(id => CARD_BY_ID.get(id)?.image).filter(Boolean).map((i: string) => loadCardImage(i));
  return Promise.race([Promise.all(jobs).then(() => { }), new Promise<void>(r => setTimeout(r, ms))]);
}
/** fetch every card's art in the background after start-up, a few at a time */
function prefetchCardArt() {
  const ids = [...new Set(CARD_DATA.cards.map(c => c.image).filter(Boolean))] as string[];
  let i = 0;
  const next = () => { if (i >= ids.length) return; const id = ids[i++]; loadCardImage(id).finally(() => setTimeout(next, 30)); };
  for (let k = 0; k < 3; k++) next();
}
function skillText(sk: any): string {
  if (!sk) return '無技能';
  const trig = sk.trigger === 'notes' ? `每 ${sk.every} 個音符` : sk.trigger === 'seconds' ? `每 ${sk.every} 秒` : sk.trigger === 'combo' ? `每 ${sk.every} Combo` : `每 ${sk.every} 個 PERFECT`;
  const eff = sk.type === 'score_up' ? `分數 +${sk.value}` : sk.type === 'heal' ? `回復生命值 ${sk.value}` : sk.type === 'judgement' ? `${sk.duration} 秒內 GREAT 也算 PERFECT` : `${sk.duration} 秒內分數 +${Math.round(sk.value * 100)}%`;
  return `${trig}有 ${Math.round(sk.chance * 100)}% 機率：${eff}`;
}
function leaderText(ld: any): string { return ld ? `${ATTR_LABEL[ld.attribute]} 屬性 +${ld.percent}%` : '無隊長技能'; }

// ===== background art (img/bg) =====
const BG: Record<string, string> = (CARD_DATA as any).backgrounds || {};
const BG_SIZE: Record<string, [number, number]> = (CARD_DATA as any).bgSize || {};
/** URL of a background image, or '' when that file was not shipped */
function bgUrl(name: string): string { return BG[name] ? `img/bg/${name}.webp?v=${BG[name]}` : ''; }
/** LIVE stage background for an attribute, preferring the orientation of the screen */
function liveBgUrl(attr: string, wide: boolean): string {
  const a = ['smile', 'pure', 'cool'].includes(attr) ? attr : 'smile', o = wide ? ['wide', 'tall'] : ['tall', 'wide'];
  return bgUrl(`bg_live_${a}_${o[0]}`) || bgUrl(`bg_live_${a}_${o[1]}`);
}
/** home page backdrop: sets CSS variables once, so the art shows behind every menu page */
function applyHomeBackdrop() {
  const w = bgUrl('bg_home_wide') || bgUrl('bg_home_tall'), t = bgUrl('bg_home_tall') || w;
  if (!w) return;
  const r = document.documentElement.style;
  r.setProperty('--bg-wide', `url("${w}")`); r.setProperty('--bg-tall', `url("${t}")`);
  document.body.classList.add('has-bg');
}
/** the key visual's own width/height, so its box never crops it */
function applyKeyVisualRatio() {
  const s = BG_SIZE['home_keyvisual'];
  if (s) document.documentElement.style.setProperty('--kv-ar', `${s[0]}/${s[1]}`);
}
