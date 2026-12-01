import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'packages/client/public/tiles');
mkdirSync(outDir, { recursive: true });

const svgWrap = (body, bg = '#e9d3a3') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">` +
  `<defs>` +
  `<radialGradient id="g" cx="50%" cy="45%" r="65%"><stop offset="0%" stop-color="#f7e8c4" stop-opacity="0.6"/><stop offset="100%" stop-color="#c39c62" stop-opacity="0.35"/></radialGradient>` +
  `</defs>` +
  `<rect x="2" y="2" width="116" height="116" rx="12" fill="${bg}" stroke="#6c4926" stroke-width="4"/>` +
  `<rect x="5" y="5" width="110" height="110" rx="9" fill="url(#g)"/>` +
  body +
  `</svg>`;

const arrowHead = (angleDeg, len = 36) => {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const x2 = 60 + Math.cos(rad) * len;
  const y2 = 60 + Math.sin(rad) * len;
  const px = Math.cos(rad + Math.PI / 2);
  const py = Math.sin(rad + Math.PI / 2);
  const bx = 60 + Math.cos(rad) * (len - 13);
  const by = 60 + Math.sin(rad) * (len - 13);
  return (
    `<line x1="60" y1="60" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="#3b2314" stroke-width="8" stroke-linecap="round"/>` +
    `<line x1="60" y1="60" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="#b83a24" stroke-width="4.5" stroke-linecap="round"/>` +
    `<polygon points="${x2.toFixed(1)},${y2.toFixed(1)} ${(bx + px * 9).toFixed(1)},${(by + py * 9).toFixed(1)} ${(bx - px * 9).toFixed(1)},${(by - py * 9).toFixed(1)}" fill="#b83a24" stroke="#3b2314" stroke-width="2.5" stroke-linejoin="round"/>`
  );
};

const tiles = {
  back: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
    <rect x="2" y="2" width="116" height="116" rx="12" fill="#2f5233" stroke="#1b331e" stroke-width="4"/>
    <rect x="9" y="9" width="102" height="102" rx="8" fill="#3a663f" stroke="#7aa874" stroke-width="2" stroke-dasharray="6 4"/>
    <circle cx="60" cy="60" r="28" fill="#27462b" stroke="#c9a45c" stroke-width="3"/>
    <path d="M60 36 L66 54 L84 60 L66 66 L60 84 L54 66 L36 60 L54 54 Z" fill="#d9b468"/>
    <circle cx="60" cy="60" r="6" fill="#27462b"/>
  </svg>`,

  sea: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
    <rect width="120" height="120" fill="#1b5e7a"/>
    <path d="M8 32 Q24 22 40 32 T72 32 T104 32" fill="none" stroke="#3c8bad" stroke-width="3" stroke-linecap="round" opacity="0.55"/>
    <path d="M16 64 Q32 54 48 64 T80 64 T112 64" fill="none" stroke="#4ba3c7" stroke-width="3" stroke-linecap="round" opacity="0.5"/>
    <path d="M6 94 Q22 84 38 94 T70 94 T102 94" fill="none" stroke="#3c8bad" stroke-width="3" stroke-linecap="round" opacity="0.55"/>
  </svg>`,

  empty_1: svgWrap(`
    <path d="M22 92 Q45 78 60 88 Q78 96 98 84" fill="none" stroke="#6c8f43" stroke-width="4" stroke-linecap="round"/>
    <circle cx="42" cy="52" r="14" fill="#528238" stroke="#2d4c1d" stroke-width="2.5"/>
    <circle cx="58" cy="44" r="16" fill="#689d47" stroke="#2d4c1d" stroke-width="2.5"/>
    <circle cx="72" cy="55" r="13" fill="#4f7c35" stroke="#2d4c1d" stroke-width="2.5"/>
    <rect x="54" y="58" width="8" height="24" rx="2" fill="#6f4726"/>
  `, '#dfcf9f'),

  empty_2: svgWrap(`
    <ellipse cx="60" cy="80" rx="34" ry="12" fill="#d8b979"/>
    <circle cx="40" cy="70" r="5" fill="#9a8b74" stroke="#5b5142" stroke-width="2"/>
    <circle cx="76" cy="64" r="7" fill="#8b7d68" stroke="#5b5142" stroke-width="2"/>
    <path d="M58 76 Q62 55 56 40" stroke="#78502b" stroke-width="4" fill="none"/>
    <path d="M56 40 Q42 36 34 46 M56 40 Q70 32 82 44 M56 40 Q52 24 64 24" stroke="#4f8336" stroke-width="5" stroke-linecap="round" fill="none"/>
  `, '#ebd49d'),

  empty_3: svgWrap(`
    <path d="M36 86 Q40 58 38 42" stroke="#6d4726" stroke-width="5" fill="none"/>
    <path d="M38 42 Q22 36 18 48 M38 42 Q52 34 56 46 M38 42 Q38 24 48 26" stroke="#477a32" stroke-width="4.5" stroke-linecap="round" fill="none"/>
    <path d="M78 88 Q74 56 80 38" stroke="#6d4726" stroke-width="5" fill="none"/>
    <path d="M80 38 Q64 32 60 44 M80 38 Q96 32 102 44 M80 38 Q78 20 88 22" stroke="#59913f" stroke-width="4.5" stroke-linecap="round" fill="none"/>
  `, '#e4d19c'),

  empty_4: svgWrap(`
    <polygon points="32,84 44,58 58,84" fill="#8f8678" stroke="#4d473e" stroke-width="2.5"/>
    <polygon points="52,84 70,50 88,84" fill="#a29788" stroke="#4d473e" stroke-width="2.5"/>
    <path d="M26 44 Q38 38 48 44" fill="none" stroke="#6e8c45" stroke-width="3" stroke-linecap="round"/>
    <path d="M74 38 Q84 32 94 38" fill="none" stroke="#6e8c45" stroke-width="3" stroke-linecap="round"/>
  `, '#e2cfa0'),

  arrow_1s: svgWrap(arrowHead(90, 42) + `<circle cx="60" cy="60" r="7" fill="#3b2314"/>`),
  arrow_1d: svgWrap(arrowHead(45, 44) + `<circle cx="60" cy="60" r="7" fill="#3b2314"/>`),
  arrow_2s: svgWrap(arrowHead(90, 42) + arrowHead(270, 42) + `<circle cx="60" cy="60" r="7" fill="#3b2314"/>`),
  arrow_2d: svgWrap(arrowHead(45, 42) + arrowHead(225, 42) + `<circle cx="60" cy="60" r="7" fill="#3b2314"/>`),
  arrow_3: svgWrap(arrowHead(315, 42) + arrowHead(90, 42) + arrowHead(180, 42) + `<circle cx="60" cy="60" r="7" fill="#3b2314"/>`),
  arrow_4s: svgWrap(arrowHead(0, 40) + arrowHead(90, 40) + arrowHead(180, 40) + arrowHead(270, 40) + `<circle cx="60" cy="60" r="7" fill="#3b2314"/>`),
  arrow_4d: svgWrap(arrowHead(45, 42) + arrowHead(135, 42) + arrowHead(225, 42) + arrowHead(315, 42) + `<circle cx="60" cy="60" r="7" fill="#3b2314"/>`),

  horse: svgWrap(`
    <path d="M40 92 L44 68 Q34 58 42 42 L56 26 L66 30 L64 42 L80 48 L74 58 L62 56 Q64 72 78 92 Z" fill="#6b4226" stroke="#301a0c" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="56" cy="40" r="2.5" fill="#fff"/>
    <path d="M46 32 L50 22 L56 30" fill="#6b4226" stroke="#301a0c" stroke-width="2.5"/>
  `, '#e8d09e'),

  ice: svgWrap(`
    <polygon points="60,16 96,42 84,96 36,96 24,42" fill="#bce8f7" stroke="#4793b5" stroke-width="3"/>
    <path d="M60 22 L60 98 M28 50 L92 70 M92 50 L28 70" stroke="#ffffff" stroke-width="3.5" opacity="0.75" stroke-linecap="round"/>
    <path d="M46 34 L54 50 L44 64" fill="none" stroke="#53a4c7" stroke-width="2.5"/>
  `, '#d7f3fc'),

  trap: svgWrap(`
    <ellipse cx="60" cy="68" rx="34" ry="20" fill="#52463a" stroke="#2c241c" stroke-width="3"/>
    <path d="M30 66 Q44 46 60 66 Q76 46 90 66" fill="none" stroke="#a6b1b8" stroke-width="5"/>
    <polygon points="38,66 44,54 50,66" fill="#d9dfe3" stroke="#3a4045" stroke-width="1.5"/>
    <polygon points="54,66 60,52 66,66" fill="#d9dfe3" stroke="#3a4045" stroke-width="1.5"/>
    <polygon points="70,66 76,54 82,66" fill="#d9dfe3" stroke="#3a4045" stroke-width="1.5"/>
  `, '#dec696'),

  crocodile: svgWrap(`
    <ellipse cx="60" cy="64" rx="36" ry="22" fill="#2c7758" opacity="0.28"/>
    <path d="M22 68 Q45 48 76 52 L98 58 L76 66 L96 72 L72 78 Q42 82 22 68 Z" fill="#3a8540" stroke="#1e4a22" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="68" cy="52" r="4" fill="#f7e26b" stroke="#1e4a22" stroke-width="2"/>
    <circle cx="69" cy="52" r="1.5" fill="#111"/>
    <path d="M78 60 L82 64 L86 60 L90 64" fill="none" stroke="#fff" stroke-width="2"/>
  `, '#cfe2b3'),

  cannibal: svgWrap(`
    <circle cx="60" cy="48" r="20" fill="#7c4728" stroke="#381d0e" stroke-width="3"/>
    <path d="M40 36 L80 36" stroke="#c83728" stroke-width="5"/>
    <circle cx="52" cy="48" r="3" fill="#fff"/>
    <circle cx="68" cy="48" r="3" fill="#fff"/>
    <path d="M49 60 Q60 54 71 60" fill="none" stroke="#fff" stroke-width="3"/>
    <path d="M36 92 L84 74 M84 92 L36 74" stroke="#ede2cc" stroke-width="5" stroke-linecap="round"/>
    <circle cx="35" cy="92" r="4" fill="#ede2cc"/>
    <circle cx="85" cy="92" r="4" fill="#ede2cc"/>
  `, '#e0ba85'),

  fortress: svgWrap(`
    <rect x="26" y="42" width="68" height="52" rx="4" fill="#9a8d7e" stroke="#473f36" stroke-width="3"/>
    <rect x="26" y="30" width="14" height="14" fill="#9a8d7e" stroke="#473f36" stroke-width="3"/>
    <rect x="53" y="30" width="14" height="14" fill="#9a8d7e" stroke="#473f36" stroke-width="3"/>
    <rect x="80" y="30" width="14" height="14" fill="#9a8d7e" stroke="#473f36" stroke-width="3"/>
    <path d="M48 94 V66 A12 12 0 0 1 72 66 V94 Z" fill="#493524" stroke="#2d2015" stroke-width="2.5"/>
  `, '#dfd2b2'),

  aboriginal: svgWrap(`
    <rect x="26" y="42" width="68" height="52" rx="4" fill="#9a8d7e" stroke="#473f36" stroke-width="3"/>
    <rect x="26" y="30" width="14" height="14" fill="#9a8d7e" stroke="#473f36" stroke-width="3"/>
    <rect x="80" y="30" width="14" height="14" fill="#9a8d7e" stroke="#473f36" stroke-width="3"/>
    <circle cx="60" cy="48" r="11" fill="#8b5536" stroke="#3b2011" stroke-width="2.5"/>
    <path d="M44 88 Q60 60 76 88 Z" fill="#d44d6c" stroke="#5b1b2b" stroke-width="2.5"/>
    <circle cx="60" cy="34" r="5" fill="#f7c844"/>
  `, '#e8cb9b'),

  rum: svgWrap(`
    <ellipse cx="60" cy="62" rx="24" ry="30" fill="#8f5327" stroke="#3d210d" stroke-width="3"/>
    <path d="M37 50 H83 M37 74 H83" stroke="#525a63" stroke-width="5"/>
    <ellipse cx="60" cy="34" rx="18" ry="5" fill="#b4713c" stroke="#3d210d" stroke-width="2.5"/>
    <text x="60" y="67" text-anchor="middle" font-family="serif" font-weight="bold" font-size="14" fill="#f7e3b5">РОМ</text>
  `, '#e4c995'),

  balloon: svgWrap(`
    <circle cx="60" cy="44" r="24" fill="#d94f34" stroke="#4f1c12" stroke-width="3"/>
    <path d="M60 20 A24 24 0 0 1 60 68 A12 24 0 0 1 60 20" fill="#f5b841" opacity="0.85"/>
    <line x1="48" y1="66" x2="54" y2="82" stroke="#5a3c1f" stroke-width="2"/>
    <line x1="72" y1="66" x2="66" y2="82" stroke="#5a3c1f" stroke-width="2"/>
    <rect x="50" y="82" width="20" height="14" rx="2" fill="#96612d" stroke="#3d240d" stroke-width="2.5"/>
  `, '#e3f1f7'),

  cannon: svgWrap(`
    <path d="M52 24 L68 24 L72 74 L48 74 Z" fill="#3a3f47" stroke="#181b1f" stroke-width="3"/>
    <ellipse cx="60" cy="24" rx="8" ry="3" fill="#181b1f"/>
    <circle cx="60" cy="74" r="14" fill="#7c4b23" stroke="#3b220d" stroke-width="3"/>
    <circle cx="60" cy="74" r="5" fill="#2b2f36"/>
    <polygon points="60,12 54,22 66,22" fill="#d14228"/>
  `, '#e4cc97'),

  plane: svgWrap(`
    <rect x="53" y="24" width="14" height="66" rx="7" fill="#c7432c" stroke="#47180f" stroke-width="2.5"/>
    <rect x="18" y="42" width="84" height="18" rx="6" fill="#e6b64c" stroke="#5e4110" stroke-width="3"/>
    <rect x="42" y="76" width="36" height="10" rx="4" fill="#e6b64c" stroke="#5e4110" stroke-width="2.5"/>
    <line x1="48" y1="22" x2="72" y2="22" stroke="#333" stroke-width="4" stroke-linecap="round"/>
  `, '#dceef7'),

  coin: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
    <circle cx="32" cy="32" r="26" fill="#f2ba32" stroke="#8c5a08" stroke-width="4"/>
    <circle cx="32" cy="32" r="19" fill="none" stroke="#ffe587" stroke-width="2.5"/>
    <text x="32" y="40" text-anchor="middle" font-family="serif" font-weight="bold" font-size="24" fill="#7d4f04">₽</text>
  </svg>`,
};

for (const n of [2, 3, 4, 5]) {
  tiles[`whirlpool_${n}`] = svgWrap(`
    <circle cx="60" cy="60" r="38" fill="none" stroke="#2c6f8a" stroke-width="4" stroke-dasharray="10 5"/>
    <path d="M60 60 m-26,0 a26,26 0 1,1 52,0 a20,20 0 1,1 -40,0 a13,13 0 1,1 26,0" fill="none" stroke="#1f5369" stroke-width="4" stroke-linecap="round"/>
    <circle cx="60" cy="60" r="14" fill="#f7e8c4" stroke="#1f5369" stroke-width="2.5"/>
    <text x="60" y="66" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="18" fill="#173d4e">${n}</text>
  `, '#d7e8eb');
}

for (const n of [1, 2, 3, 4, 5]) {
  tiles[`chest_${n}`] = svgWrap(`
    <rect x="26" y="48" width="68" height="42" rx="6" fill="#8b4f21" stroke="#3a1e09" stroke-width="3"/>
    <path d="M26 56 Q60 32 94 56 Z" fill="#a8622b" stroke="#3a1e09" stroke-width="3"/>
    <rect x="54" y="54" width="12" height="14" rx="2" fill="#f2ba32" stroke="#664003" stroke-width="2"/>
    <circle cx="88" cy="30" r="14" fill="#f2ba32" stroke="#784b06" stroke-width="2.5"/>
    <text x="88" y="36" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="17" fill="#523202">${n}</text>
  `, '#ead29c');
}

const COLORS = {
  red: { fill: '#d63b2f', stroke: '#59140e', trim: '#ffd0c7' },
  yellow: { fill: '#f2b729', stroke: '#694a05', trim: '#fff1b8' },
  black: { fill: '#2a2d34', stroke: '#0c0d10', trim: '#a6aeb8' },
  white: { fill: '#f4f1ea', stroke: '#2c2924', trim: '#d2c9b8' },
};

for (const [name, c] of Object.entries(COLORS)) {
  tiles[`ship_${name}`] = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
    <path d="M18 72 L30 98 H90 L102 72 Z" fill="#6f4322" stroke="#2d190a" stroke-width="3.5" stroke-linejoin="round"/>
    <line x1="60" y1="20" x2="60" y2="72" stroke="#422610" stroke-width="5"/>
    <path d="M60 22 Q92 40 60 66 Z" fill="${c.fill}" stroke="${c.stroke}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M60 26 L36 42 L60 56 Z" fill="${c.trim}" stroke="${c.stroke}" stroke-width="2.5" stroke-linejoin="round"/>
    <polygon points="60,14 78,20 60,26" fill="${c.fill}" stroke="${c.stroke}" stroke-width="2"/>
  </svg>`;

  tiles[`pirate_${name}`] = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" width="80" height="80">
    <circle cx="40" cy="42" r="30" fill="${c.fill}" stroke="${c.stroke}" stroke-width="5"/>
    <circle cx="40" cy="42" r="22" fill="none" stroke="${c.trim}" stroke-width="2.5" opacity="0.8"/>
    <circle cx="40" cy="36" r="10" fill="${c.trim}" stroke="${c.stroke}" stroke-width="2.5"/>
    <path d="M24 58 Q40 46 56 58" fill="${c.trim}" stroke="${c.stroke}" stroke-width="2.5" stroke-linecap="round"/>
  </svg>`;
}

// Обложка 400x260 для Zarya
const coverSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 260" width="400" height="260">
  <defs>
    <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#144961"/><stop offset="100%" stop-color="#0d3142"/></linearGradient>
    <radialGradient id="sun" cx="72%" cy="28%" r="45%"><stop offset="0%" stop-color="#f7c85c" stop-opacity="0.45"/><stop offset="100%" stop-color="#f7c85c" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="400" height="260" fill="url(#sea)"/>
  <rect width="400" height="260" fill="url(#sun)"/>
  <rect x="96" y="34" width="208" height="192" rx="18" fill="#dfc48d" stroke="#6f4a24" stroke-width="5"/>
  <rect x="112" y="50" width="176" height="160" rx="10" fill="#edd7a6" stroke="#b58d4f" stroke-width="2"/>
  <rect x="152" y="102" width="96" height="60" rx="8" fill="#8b4f21" stroke="#3a1e09" stroke-width="4"/>
  <path d="M152 114 Q200 78 248 114 Z" fill="#a8622b" stroke="#3a1e09" stroke-width="4"/>
  <rect x="192" y="112" width="16" height="20" rx="3" fill="#f2ba32" stroke="#5c3a04" stroke-width="2.5"/>
  <circle cx="132" cy="186" r="16" fill="#d63b2f" stroke="#59140e" stroke-width="3.5"/>
  <circle cx="268" cy="186" r="16" fill="#f2b729" stroke="#694a05" stroke-width="3.5"/>
  <circle cx="268" cy="74" r="18" fill="#f2ba32" stroke="#784b06" stroke-width="3"/>
  <text x="268" y="81" text-anchor="middle" font-family="serif" font-weight="bold" font-size="20" fill="#523202">5</text>
  <text x="200" y="246" text-anchor="middle" font-family="serif" font-weight="bold" font-size="22" fill="#f5dfb1">ШАКАЛ</text>
</svg>`;

for (const [name, content] of Object.entries(tiles)) {
  writeFileSync(resolve(outDir, `${name}.svg`), content, 'utf8');
}
writeFileSync(resolve(outDir, 'cover.svg'), coverSvg, 'utf8');

// Манифест: если пользователь положил <name>.webp в tiles/, клиент подхватит webp
const webpFiles = existsSync(outDir)
  ? readdirSync(outDir).filter((f) => f.endsWith('.webp')).map((f) => f.replace(/\.webp$/, ''))
  : [];
writeFileSync(resolve(outDir, 'manifest.json'), JSON.stringify({ webp: webpFiles }, null, 2), 'utf8');
console.log(`Generated ${Object.keys(tiles).length + 1} SVG assets in ${outDir}`);
