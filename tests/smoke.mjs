// Smoke test at 1920x1080 driven by remote keys only. Needs a running app (dev.mjs or deployed) and
// XF_TOKEN + XF_USER (a Jellyfin token/API key and the user id to act as).
// Usage: XF_TOKEN=... XF_USER=... node tests/smoke.mjs [baseUrl] [outDir]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');

const BASE = process.argv[2] || 'http://localhost:8097';
const OUT = process.argv[3] || 'shots';
const PLAY_ID = process.env.XF_PLAY_ID; // optional item to play (pick one with no resume point)
const fs = await import('node:fs');
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
const shot = async (name) => { await page.screenshot({ path: `${OUT}/${name}.png` }); console.log('shot', name); };
const key = async (k, n = 1, wait = 250) => { for (let i = 0; i < n; i++) { await page.keyboard.press(k); await page.waitForTimeout(wait); } };
const focused = () => page.evaluate(() => { const e = document.querySelector('.is-focused'); return e ? (e.getAttribute('aria-label') || e.textContent.trim().slice(0, 60)) : null; });

// 1. signed out -> login screen
await page.goto(BASE + '/#/home');
await page.waitForTimeout(2500);
await shot('01-login');

// 2. sign in by injecting a saved account
await page.evaluate(([t, u]) => {
  localStorage.setItem('xf.accounts', JSON.stringify([{ userId: u, name: 'admin', token: t, imageTag: null }, { userId: 'demo', name: 'Família', token: 'x', imageTag: null }]));
  localStorage.setItem('xf.current', JSON.stringify(u));
}, [process.env.XF_TOKEN, process.env.XF_USER]);
await page.goto(BASE + '/#/profiles');
await page.waitForTimeout(1200);
await shot('02-profiles');
await key('Enter');
await page.waitForTimeout(4500);
await shot('03-home');
console.log('home focus:', await focused());
await key('ArrowDown', 1, 900);
await shot('04-home-row1');
await key('ArrowRight', 3, 400);
await key('ArrowDown', 2, 700);
await page.waitForTimeout(800);
await shot('05-home-row3');
console.log('row focus:', await focused());
await key('ArrowLeft', 8, 150);
await page.waitForTimeout(600);
await shot('06-rail');
console.log('rail focus:', await focused());

// 3. library
await page.goto(BASE + '/#/home');
await page.waitForTimeout(1500);
const libs = await page.evaluate(() => Array.from(document.querySelectorAll('.rail-item')).map((a) => a.getAttribute('href')));
console.log('rail links', libs.length);
const series = libs.find((l) => l.includes('/library/'));
await page.goto(BASE + '/' + series);
await page.waitForTimeout(3500);
await shot('07-library');
await key('ArrowDown', 2, 300);
await key('ArrowRight', 2, 300);
await shot('08-library-focus');
await key('Enter');
await page.waitForTimeout(3500);
await shot('09-detail');
console.log('detail focus:', await focused());
await key('ArrowDown', 2, 600);
await shot('10-detail-episodes');

// 4. search
await page.goto(BASE + '/#/search');
await page.waitForTimeout(1500);
await page.keyboard.type('matrix', { delay: 60 });
await page.waitForTimeout(2500);
await shot('11-search');

// 5. player
if (PLAY_ID) {
  await page.goto(BASE + '/#/play/' + PLAY_ID + '/start');
  await page.waitForTimeout(12000);
  const st = await page.evaluate(() => { const v = document.querySelector('video'); return v && { t: v.currentTime, paused: v.paused, ready: v.readyState, src: (v.currentSrc || '').slice(0, 90), err: v.error && v.error.code, w: v.videoWidth }; });
  console.log('video', JSON.stringify(st));
  await key('ArrowDown', 1, 500);
  await shot('12-player-osd');
  await key('ArrowRight', 3, 120);
  await page.waitForTimeout(3000);
  const st2 = await page.evaluate(() => document.querySelector('video').currentTime);
  console.log('after seek', st2);
  await key('Escape', 1, 400);
  await key('Escape', 1, 1500);
  console.log('after back:', await page.evaluate(() => location.hash));
}
console.log('errors:', errors.length ? errors.join('\n') : 'none');
await browser.close();
