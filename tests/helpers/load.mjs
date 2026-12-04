// Loads the compiled game scripts (build/js/*.js) into a Node VM so their pure functions can be unit-tested
// without a browser. Run `npm run build` (or `npx tsc -p .`) first so build/js is up to date.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FILES = ['core', 'cardart', 'storage', 'chart', 'team', 'live'];
const EXPORTS = [
  // core
  'STAMINA_MAX', 'STAMINA_MS', 'defaultProfile', 'defaultSettings', 'expToNext', 'liveStamina', 'uid', 'esc', 'fmtTime', 'fmtBytes', 'clamp', 'extOf',
  // cardart
  'CARD_DATA', 'CHAR_BY_ID', 'CARD_BY_ID', 'bgUrl', 'liveBgUrl', 'skillText', 'leaderText',
  // storage
  'unpackBlob', 'storageErrorText', 'State',
  // chart
  'DIFFS', 'hashStr', 'mulberry32', 'generateBpmChart', 'markSimultaneous', 'checkChart', 'chartToRecord', 'recordToChart', 'getChart',
  // team
  'cardExpToNext', 'maxLevelOf', 'cardStats', 'skillChance', 'skillPower', 'skillEffectText', 'teamPower',
  // live
  'WIN', 'JMULT', 'comboMult', 'rankOf', 'judgeIndex',
];

/** Returns the game's functions. `opts.data` overrides parts of MIR_DATA (e.g. backgrounds). */
export function loadGame(opts = {}) {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/cards.json'), 'utf8'));
  Object.assign(data, { images: {}, imgv: {} }, opts.data || {});
  const storage = opts.storage || {};
  const ctx = {
    console, Blob, ArrayBuffer, Map, Set, Math, Date, JSON, Promise, URL, TextEncoder, TextDecoder, crypto: globalThis.crypto,
    setTimeout, clearTimeout,
    MIR_CONFIG: { supabaseUrl: '', supabaseAnonKey: '' }, MIR_DATA: data,
    navigator: { storage: { estimate: async () => storage } },
    location: { hostname: 'localhost', search: '', hash: '' },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    localStorage: { getItem: () => null, setItem() {} },
    document: { documentElement: { style: { setProperty() {} } }, body: { classList: { toggle() {}, add() {}, remove() {} } }, createElement: () => ({}) },
    // stand-ins for modules that are not loaded here (Auth is only read when functions run)
    Auth: { signedIn: false, inventory: [] },
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  const src = FILES.map(f => fs.readFileSync(path.join(ROOT, 'build/js', f + '.js'), 'utf8').replace(/^"use strict";\s*/, '')).join('\n');
  const api = vm.runInContext(`${src}\n;({ ${EXPORTS.join(', ')} })`, ctx, { filename: 'game.js' });
  api.__ctx = ctx;
  return api;
}

/** a minimal song record */
export function song(over = {}) {
  return { id: 'song-1', title: 'Test', source: 'local', bpm: 128, offsetMs: 0, duration: 120, attribute: 'smile', ...over };
}
