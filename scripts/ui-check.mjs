import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { playBotMatch } from '../packages/engine/dist/index.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const shotsDir = resolve(root, 'docs/shots');
mkdirSync(shotsDir, { recursive: true });

function findChrome() {
  if (process.env.CHROME && existsSync(process.env.CHROME)) return process.env.CHROME;
  const msPlaywright = join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  if (existsSync(msPlaywright)) {
    const dirs = readdirSync(msPlaywright).filter((d) => d.startsWith('chromium-')).sort().reverse();
    for (const d of dirs) {
      const candidate = join(msPlaywright, d, 'chrome-win64', 'chrome.exe');
      if (existsSync(candidate)) return candidate;
    }
  }
  const winChrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  if (existsSync(winChrome)) return winChrome;
  throw new Error('Chrome/Chromium не найден. Укажите переменную CHROME.');
}

const PORT = 3200 + (process.pid % 300);
const BASE = `http://127.0.0.1:${PORT}`;
const matchesDir = mkdtempSync(join(tmpdir(), 'jackal-ui-'));

const server = spawn(process.execPath, ['packages/server/dist/index.js'], {
  cwd: root,
  env: { ...process.env, PORT: String(PORT), MATCHES_DIR: matchesDir },
  stdio: 'ignore',
});

const checks = [];
const check = (name, ok, details = '') => {
  checks.push({ name, ok: Boolean(ok), details });
  console.log(ok ? '  ✓' : '  ✗', name, details ? `(${details})` : '');
};

async function waitServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE}/health`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Сервер не запустился');
}

await waitServer();
const browser = await chromium.launch({ executablePath: findChrome() });

try {
  // 1. Проверка разрешений 1280x720, 1440x900, 1920x1080 и 390x844
  for (const vp of [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
    { width: 390, height: 844 },
  ]) {
    const ctx = await browser.newContext({ viewport: vp });
    const page = await ctx.newPage();
    const errors = [];
    const failedUrls = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('response', (r) => { if (r.status() >= 400) failedUrls.push(`${r.status()} ${r.url()}`); });

    await page.goto(`${BASE}/?nocurtain#/local`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.table-shell');

    const metrics = await page.evaluate(async () => {
      await document.fonts.ready;
      const fonts = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family);
      return {
        scrollH: document.documentElement.scrollHeight,
        innerH: window.innerHeight,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        fonts,
      };
    });

    check(
      `Нет прокрутки на ${vp.width}×${vp.height}`,
      metrics.scrollH <= metrics.innerH && metrics.scrollW <= metrics.innerW,
      `${metrics.scrollW}×${metrics.scrollH} <= ${metrics.innerW}×${metrics.innerH}`,
    );
    check(`Консоль без ошибок (${vp.width}×${vp.height})`, errors.length === 0 && failedUrls.length === 0, [...errors, ...failedUrls].join(' | '));
    if (vp.width === 1440) {
      check('Шрифты загружены', metrics.fonts.some((f) => f.includes('Ruslan')) && metrics.fonts.some((f) => f.includes('PT Sans')), metrics.fonts.join(', '));
      await page.screenshot({ path: join(shotsDir, 'start.png') });
    }
    await ctx.close();
  }

  // 2. Интерактив стола: выбор пирата, зум колесом, правила, середина партии, итоги
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/?nocurtain&autoplay=40#/local`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.table-shell');

    // Зум колесом и сохранение масштаба после хода
    const pctBefore = await page.$eval('.zoom-pct', (el) => el.textContent);
    const stageBox = await page.$eval('.board-stage', (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    await page.mouse.move(stageBox.x, stageBox.y);
    await page.mouse.wheel(0, -180);
    await new Promise((r) => setTimeout(r, 100));
    const pctZoomed = await page.$eval('.zoom-pct', (el) => el.textContent);
    check('Зум колесом изменяет масштаб', pctZoomed !== pctBefore, `${pctBefore} -> ${pctZoomed}`);

    // Клик по своему пирату подсвечивает допустимые ходы, повторный снимает выбор
    const selectable = await page.$('.pirate-token.selectable');
    if (selectable) {
      await selectable.click();
      const legalCount = (await page.$$('.cell.legal-target')).length;
      check('Подсветка допустимых ходов', legalCount > 0, `клеток: ${legalCount}`);
      await page.screenshot({ path: join(shotsDir, 'midgame.png') });
      await selectable.click();
      const afterDeselect = (await page.$$('.cell.legal-target')).length;
      check('Повторный клик снимает выбор', afterDeselect === 0, `осталось: ${afterDeselect}`);
    }

    // Двойной клик сбрасывает масштаб ("Всё поле")
    await page.mouse.dblclick(stageBox.x, stageBox.y);
    await new Promise((r) => setTimeout(r, 100));
    const pctAfterDbl = await page.$eval('.zoom-pct', (el) => el.textContent);
    check('Двойной щелчок возвращает «Всё поле»', pctAfterDbl === pctBefore, `${pctZoomed} -> ${pctAfterDbl}`);

    // Правила
    await page.getByRole('button', { name: 'Правила' }).click();
    const hasRules = await page.isVisible('text=Правила игры «Шакал»');
    check('Кнопка «Правила» открывает справку', hasRules);
    await page.getByRole('button', { name: 'Закрыть' }).click();

    // Скриншот итогов (подставляем реально доигранную партию ботов)
    const finished = playBotMatch(2, 'ui-end-1', 3000);
    await page.evaluate((st) => {
      localStorage.setItem('jackal-local', JSON.stringify({ state: st }));
    }, finished.state);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('text=Итоги партии');
    await page.screenshot({ path: join(shotsDir, 'results.png') });
    check('Окно итогов отображается при окончании партии', true);

    await ctx.close();
  }

  // 3. Лобби и зритель в сетевой комнате
  {
    const createRes = await fetch(`${BASE}/games/jackal/create`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ numPlayers: 2 }),
    });
    const { matchID } = await createRes.json();

    const ctx1 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p1 = await ctx1.newPage();
    await p1.goto(`${BASE}/#/m/${matchID}`, { waitUntil: 'networkidle' });
    await p1.fill('#player-name-input', 'Аня');
    await p1.getByRole('button', { name: 'Занять место' }).first().click();
    await p1.waitForSelector('text=Аня (вы)');
    await p1.screenshot({ path: join(shotsDir, 'lobby.png') });
    check('Лобби комнаты отображается и занимает место', true);

    const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p2 = await ctx2.newPage();
    await p2.goto(`${BASE}/#/m/${matchID}`, { waitUntil: 'networkidle' });
    await p2.fill('#player-name-input', 'Боря');
    await p2.getByRole('button', { name: 'Занять место' }).first().click();
    await p2.waitForSelector('text=Боря (вы)');

    await p1.waitForSelector('button:has-text("Начать партию"):not([disabled])');
    await p1.getByRole('button', { name: 'Начать партию' }).click();
    await p1.waitForSelector('.table-shell');

    const ctxWatch = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pw = await ctxWatch.newPage();
    await pw.goto(`${BASE}/#/m/${matchID}/watch`, { waitUntil: 'networkidle' });
    await pw.waitForSelector('.table-shell');
    const watcherSelectable = (await pw.$$('.pirate-token.selectable')).length;
    check('Зритель видит стол без прав хода', watcherSelectable === 0);
    await pw.screenshot({ path: join(shotsDir, 'watch.png') });

    await ctx1.close();
    await ctx2.close();
    await ctxWatch.close();
  }
} finally {
  await browser.close();
  server.kill();
  rmSync(matchesDir, { recursive: true, force: true });
}

const failed = checks.filter((c) => !c.ok);
if (failed.length) {
  console.error(`\nПровалено проверок: ${failed.length}`);
  process.exit(1);
}
console.log(`\nВсе ${checks.length} UI-проверок пройдены!`);
