// Скачивает оригинальную графику «Шакала» и конвертирует её в WebP.
// Требуется ffmpeg с libwebp в PATH (или переменная FFMPEG).
// Исходники «Шакала» принадлежат Magellan; используются только для личной игры.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = resolve(root, 'source/original-assets');
const outDir = resolve(root, 'packages/client/public/tiles');
mkdirSync(srcDir, { recursive: true });
mkdirSync(outDir, { recursive: true });

const REV = '8b2441d6d4216cee74556e166439a03ec815cca9';
const GH = `https://raw.githubusercontent.com/HemulGM/Jackal/${REV}`;
const JACKAL_SU = 'https://cdn2.4dd.pw/jackal/images/400';

// имя в игре -> файл из набора HemulGM/Jackal
const TILES = {
  empty_1: 'Field1_10.png',
  empty_2: 'Field2_10.png',
  empty_3: 'Field3_10.png',
  empty_4: 'Field4_10.png',
  arrow_1s: 'Field6_3.png',
  arrow_1d: 'Field7_3.png',
  arrow_2s: 'Field8_3.png',
  arrow_2d: 'Field9_3.png',
  arrow_3: 'Field10_3.png',
  arrow_4s: 'Field11_3.png',
  arrow_4d: 'Field12_3.png',
  whirlpool_2: 'Field14_5.png',
  whirlpool_3: 'Field15_4.png',
  whirlpool_4: 'Field16_2.png',
  whirlpool_5: 'Field17_1.png',
  ice: 'Field5_6.png',
  trap: 'Field13_3.png',
  crocodile: 'Field19_4.png',
  cannibal: 'Field38_1.png',
  fortress: 'Field28_2.png',
  aboriginal: 'Field29_1.png',
  chest_1: 'Field22_5.png',
  chest_2: 'Field23_5.png',
  chest_3: 'Field24_3.png',
  chest_4: 'Field25_2.png',
  chest_5: 'Field26_1.png',
  rum: 'Field18_4.png',
  balloon: 'Field20_2.png',
  cannon: 'Field21_2.png',
  plane: 'Field30_1.png',
  back: 'Field_Empty.png',
};

// имя в игре -> файл (корабли и фишки)
const PIECES = {
  ship_white: 'Field32_1.png',
  ship_yellow: 'Field33_1.png',
  ship_black: 'Field34_1.png',
  ship_red: 'Field35_1.png',
  pirate_red: 'p1.png',
  pirate_yellow: 'p2.png',
  pirate_black: 'p3.png',
  pirate_white: 'p4.png',
  coin: 'coin.png',
};

async function download(url, file) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

function convert(src, dst, extra = []) {
  const ffmpeg = process.env.FFMPEG || 'ffmpeg';
  const args = ['-y', '-loglevel', 'error', '-i', src, ...extra, '-c:v', 'libwebp', '-quality', '85', dst];
  const run = spawnSync(ffmpeg, args, { encoding: 'utf8' });
  if (run.status !== 0) {
    throw new Error(`ffmpeg не смог конвертировать ${src}: ${run.stderr || run.error?.message || 'неизвестная ошибка'}`);
  }
  console.log(`+ ${dst.replace(root + '\\', '')}`);
}

const webp = [];

for (const [name, file] of Object.entries(TILES)) {
  const src = resolve(srcDir, file);
  if (!existsSync(src)) await download(`${GH}/data/${file}`, src);
  convert(src, resolve(outDir, `${name}.webp`), ['-vf', 'scale=200:200']);
  webp.push(name);
}

// Коня нет в наборе HemulGM/Jackal — берём камень-коня из «Архипелага» с jackal.su.
const horseSrc = resolve(srcDir, 'arch-horse.jpg');
if (!existsSync(horseSrc)) await download(`${JACKAL_SU}/arch-f3-horse.jpg`, horseSrc);
convert(horseSrc, resolve(outDir, 'horse.webp'), ['-vf', 'scale=200:200']);
webp.push('horse');

for (const [name, file] of Object.entries(PIECES)) {
  const src = resolve(srcDir, file);
  if (!existsSync(src)) await download(`${GH}/data/${file}`, src);
  convert(src, resolve(outDir, `${name}.webp`));
  webp.push(name);
}

const seaSrc = resolve(srcDir, 'water.png');
if (!existsSync(seaSrc)) {
  await download(`${GH}/Src/seamless-abstract-water-texture-background-vector-1349827.png`, seaSrc);
}
convert(seaSrc, resolve(outDir, 'sea.webp'), ['-vf', 'scale=256:256']);
webp.push('sea');

webp.sort();
writeFileSync(resolve(outDir, 'manifest.json'), JSON.stringify({ webp }, null, 2) + '\n');
console.log(`\nГотово: ${webp.length} WebP, manifest.json обновлён.`);
