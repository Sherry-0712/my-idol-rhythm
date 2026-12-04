// Serves dist/ and drives it with Playwright, so the integration tests exercise the real shipped page.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './load.mjs';

const require = createRequire('/home/claude/.npm-global/lib/node_modules/');
export const { chromium } = require('playwright');
export const CHROME = '/usr/bin/google-chrome';
export const PORT = +(process.env.MIR_TEST_PORT || 8766);
export const URL_BASE = `http://localhost:${PORT}/index.html`;
// The account pages only render when the build carries a Supabase config, so the test build gets a
// dummy one. The real client is never reached: test/sbmock.js replaces it before the page runs.
const TEST_ENV = { SUPABASE_URL: 'https://test.supabase.co', SUPABASE_ANON_KEY: 'test-anon-key' };

let server = null;
const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', wav: 'audio/wav', mp3: 'audio/mpeg', svg: 'image/svg+xml' };

/** Serves dist/ from inside this process, so the server lives exactly as long as the tests do
 *  (a detached child can be reaped mid-run and every later test then fails with ECONNREFUSED). */
export async function startServer() {
  if (server) return;
  execFileSync('node', ['build.mjs'], { cwd: ROOT, env: { ...process.env, ...TEST_ENV }, stdio: 'ignore' });
  const root = path.join(ROOT, 'dist');
  server = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0].split('#')[0]).replace(/^\/+/, '') || 'index.html';
    const file = path.join(root, rel);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(file).slice(1)] || 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  server.unref();
  await new Promise((ok, no) => server.listen(PORT, '127.0.0.1', ok).on('error', no));
}
export function stopServer() {
  if (server) { server.close(); server = null; }
  try { execFileSync('node', ['build.mjs'], { cwd: ROOT, stdio: 'ignore' }); } catch { }   // restore the normal build
}

/** a browser context with the Supabase mock installed (signed-out unless the test registers) */
export async function newContext(browser, opts = {}) {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/cards.json'), 'utf8'));
  const ctx = await browser.newContext({
    viewport: opts.viewport || { width: 1280, height: 900 },
    deviceScaleFactor: 1, hasTouch: (opts.viewport?.width || 1280) < 600,
  });
  if (opts.mock !== false) {
    await ctx.addInitScript(
      `window.__MIR_TEST_CARDS = ${JSON.stringify(data.cards.map(c => ({ id: c.id, rarity: c.rarity, gachaWeight: c.gachaWeight, maxLevel: c.maxLevel })))};`
      + `window.__sbNoWait = true;\n` + fs.readFileSync(path.join(ROOT, 'test/sbmock.js'), 'utf8'));
  }
  if (opts.init) await ctx.addInitScript(opts.init);
  return ctx;
}

/** collects page errors and failed requests for the app's own files.
 *  Third-party hosts (Google Fonts, the YouTube API) are ignored: this sandbox blocks them,
 *  and the page is built to work without them. */
export function watch(page) {
  const errors = [], failed = [];
  const own = u => u.startsWith(`http://localhost:${PORT}/`);
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400 && own(r.url())) failed.push(`${r.status()} ${r.url()}`); });
  page.on('requestfailed', r => { if (own(r.url())) failed.push(`${r.failure()?.errorText} ${r.url()}`); });
  return { errors, failed };
}

/** starts a LIVE from the song list and returns once the chart is running */
export async function startLive(page, diff = 'easy', { auto = true, err = 0 } = {}) {
  if (auto) await page.evaluate(e => { window.__MIR_AUTO = true; window.__MIR_AUTO_ERR = e; }, err);
  await page.goto(URL_BASE + '#live'); await page.waitForTimeout(600);
  await page.waitForSelector('[data-pick]', { timeout: 30000 });
  await page.click('[data-pick]'); await page.waitForTimeout(700);
  await page.click(`[data-d="${diff}"]`);
  await page.click('[data-go]');
  await page.waitForFunction(() => window.__MIR_LIVE && window.__MIR_LIVE.songTime() > 0, null, { timeout: 30000 });
}

/** waits for the result overlay and returns what it shows */
export async function waitForResult(page, timeout = 120000) {
  await page.waitForSelector('.live-card.result', { timeout });
  return page.evaluate(() => {
    const r = document.querySelector('.live-card.result');
    const counts = {};
    r.querySelectorAll('.res-j li').forEach(li => { counts[li.querySelector('span').textContent.trim()] = +li.querySelector('b').textContent; });
    return {
      rank: r.querySelector('.rank')?.textContent.trim(),
      score: +(r.querySelector('.res-score')?.textContent.replace(/[^\d]/g, '') || 0),
      banner: r.querySelector('.res-banner')?.textContent.trim(),
      counts,
    };
  });
}

export async function registerPlayer(page, email = 'tester@example.com') {
  await page.goto(URL_BASE + '#login'); await page.waitForTimeout(600);
  await page.click('[data-mode="register"]');
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', 'secret123');
  await page.fill('input[name=password2]', 'secret123');
  await page.click('button[type=submit]'); await page.waitForTimeout(300);
  await page.evaluate(() => window.__sbClickMail()); await page.waitForTimeout(1500);
}

/** imports the short test wav and waits for its four charts to be generated */
export async function importSong(page, file = 'test/short128_lo.wav') {
  await page.goto(URL_BASE + '#music'); await page.waitForTimeout(600);
  await page.click('[data-up]');
  await page.setInputFiles('.drop input', path.join(ROOT, file));
  await page.check('[data-rights]');
  await page.click('[data-go]');
  await page.waitForFunction(() => [...window.__MIR.State.charts.values()].length === 4, null, { timeout: 60000 });
  // the charts exist in memory first; wait until the song and its audio are actually on disk,
  // otherwise navigating away can lose them and the song list comes up empty
  await page.waitForFunction(async () => {
    const s = window.__MIR.State.visibleSongs()[0];
    if (!s) return false;
    const rows = await window.__MIR.Local.all('songs').catch(() => null);
    const audio = await window.__MIR.Local.get('blobs', 'audio:' + s.id).catch(() => null);
    return (!rows || rows.some(r => r.id === s.id)) && !!audio;
  }, null, { timeout: 30000 });
}
