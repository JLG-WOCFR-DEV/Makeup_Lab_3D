// Pilote sans écran de landmarks.html : node scripts/portrait-etude/landmarks-drive.mjs <sydney|scarlett>
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
const { chromium } = createRequire(import.meta.url)('/Volumes/Dev/Caches/npm/_npx/31e32ef8478fbf80/node_modules/playwright');
const person = process.argv[2], seconds = Number(process.argv[3] ?? 500);
const browser = await chromium.launch({ headless: true, executablePath: `${homedir()}/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing` });
const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
page.on('console', m => console.log('console', m.text().slice(0, 300)));
page.on('requestfailed', r => console.log('échec', r.url().slice(-90), r.failure()?.errorText));
page.on('response', r => { if (r.status() >= 400) console.log(r.status(), r.url().slice(-90)); });
page.on('pageerror', error => console.log('page', String(error).slice(0, 500)));
await page.goto(`http://127.0.0.1:3019/@fs${process.cwd()}/scripts/portrait-etude/landmarks.html?sink=${process.env.SINK ?? 5225}&person=${person}${process.argv[4] ? '&' + process.argv[4] : ''}`);
const result = await page.waitForFunction(() => window.__done, null, { timeout: seconds * 1000 }).then(() => 'terminé', e => 'délai ' + e.message.slice(0, 120));
console.log(result, await page.evaluate(() => document.querySelector('#report').textContent.slice(0, 500)));
await browser.close();
