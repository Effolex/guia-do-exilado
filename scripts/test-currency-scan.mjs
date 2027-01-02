// Usage: npm run test:currency-scan
// Currency read from a picture of the game (main/src/currency-scan): icons, quantities, empty and covered boxes, and the rules of the key.
// The pictures are drawn here with the app's own icons; no capture of the game is kept in the repository.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ROOT, collector, requireMain } from './fixtures/test-harness.mjs';

const require = createRequire(import.meta.url);
const { ok, same, done } = collector('leitura de currency');
const { decodePng } = require('../main/src/rewards-scan/icon-png.cjs');
const { DIGITS } = require('../main/src/currency-scan/digit-shapes.cjs');
const { templateOf, readInventory, readStash } = require('../main/src/currency-scan/screen-read.cjs');

const pub = path.join(ROOT, 'renderer/public');
const icons = JSON.parse(fs.readFileSync(path.join(pub, 'data/icons.json'), 'utf8')).names;
const art = new Map(
  Object.entries(icons)
    .filter(([, rel]) => rel.startsWith('icons/ninja/') && !rel.includes('/lineagesupportgems'))
    .map(([name, rel]) => [name, { rel, ...decodePng(fs.readFileSync(path.join(pub, rel))) }])
    .filter(([, a]) => a.bgra),
);
const templates = [...art].map(([name, a]) => templateOf({ name, icon: a.rel, ...a })).filter(Boolean);

const W = 1920;
const H = 1080;
const CELL = (52.6 / 1079) * H;
const GX = Math.round(W - (647 / 1079) * H);
const GY = Math.round((590 / 1079) * H);

const blank = () => {
  const px = new Uint8Array(W * H * 4);
  for (let i = 3; i < px.length; i += 4) px[i] = 255;
  return px;
};
const put = (px, x, y, [b, g, r]) => px.set([b, g, r], (y * W + x) * 4);
const fill = (px, x, y, w, h, c) => {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(px, x + i, y + j, c);
};
function drawArt(px, x, y, size, name, light = 1) {
  const a = art.get(name);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const u = Math.min(a.w - 1, Math.floor(((i + 0.5) / size) * a.w));
      const v = Math.min(a.h - 1, Math.floor(((j + 0.5) / size) * a.h));
      const k = (v * a.w + u) * 4;
      const al = a.bgra[k + 3] / 255;
      const at = ((y + j) * W + x + i) * 4;
      for (let c = 0; c < 3; c++) px[at + c] = Math.round(a.bgra[k + c] * light * al + px[at + c] * (1 - al));
    }
}
function drawNumber(px, x, y, n, gap = 1) {
  let at = x + 5;
  const dots = [];
  for (const ch of String(n)) {
    const d = DIGITS[ch];
    const h = 11;
    const w = Math.max(2, Math.round(d.aspect * h));
    const lo = Math.min(...d.v);
    const hi = Math.max(...d.v);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const u = Math.min(7, Math.floor(((i + 0.5) / w) * 8));
        const v = Math.min(11, Math.floor(((j + 0.5) / h) * 12));
        dots.push([at + i, y + 5 + j, Math.round(((d.v[v * 8 + u] - lo) / (hi - lo)) * 250)]);
      }
    at += w + gap;
  }
  // Black outline, as in the game.
  for (const [i, j, s] of dots) if (s > 60) fill(px, i - 1, j - 1, 3, 3, [0, 0, 0]);
  for (const [i, j, s] of dots) put(px, i, j, [s, s, s]);
}
const size = Math.round(CELL);
const cellAt = (r, c) => [Math.round(GX + c * CELL), Math.round(GY + r * CELL)];
function inventory(list) {
  const px = blank();
  for (let c = 0; c <= 12; c++) fill(px, Math.round(GX + c * CELL), GY, 1, Math.round(CELL * 5), [60, 70, 80]);
  for (let r = 0; r <= 5; r++) fill(px, GX, Math.round(GY + r * CELL), Math.round(CELL * 12), 1, [60, 70, 80]);
  for (const { r, c, name, n, gap, over, hover } of list) {
    const [x, y] = cellAt(r, c);
    fill(px, x + 1, y + 1, size - 2, size - 2, over ? [120, 160, 200] : hover ? [1, 29, 1] : [29, 3, 3]);
    if (over) continue;
    if (name) drawArt(px, x, y, size, name);
    if (n) drawNumber(px, x, y, n, gap);
  }
  return px;
}

// ---------- Inventory ----------
{
  const px = inventory([
    { r: 0, c: 0, name: 'divine orb', n: 7 },
    { r: 0, c: 3, name: 'orb of alchemy', n: 20 },
    { r: 2, c: 5, name: 'vaal orb', n: 13 },
    { r: 4, c: 11, name: 'orb of chance', n: 6 },
  ]);
  const got = readInventory(px, W, H, 0, templates);
  same(got.items?.map((i) => [i.name, i.n]), [['divine orb', 7], ['orb of alchemy', 20], ['vaal orb', 13], ['orb of chance', 6]], 'ícones e quantidades do inventário');
  same([got.doubts, got.hidden], [[], 0], 'espaço vazio não é dúvida');
  ok(got.items?.every((i) => i.icon.startsWith('icons/ninja/')), 'cada leitura leva o ícone do app para conferir');
}
{
  const got = readInventory(inventory([{ r: 0, c: 0, name: 'divine orb' }, { r: 1, c: 1, over: true }, { r: 1, c: 2, name: 'vaal orb', n: 4 }]), W, H, 0, templates);
  same([got.items?.map((i) => i.n), got.doubts?.map((d) => [d.name, d.n]), got.hidden], [[4], [['divine orb', null]], 1], 'sem número legível vira dúvida, nunca 1; espaço coberto é avisado');
}
{
  // Real case of 02/01/2027: its picture is too thin to be compared like the others.
  const list = [{ r: 0, c: 0, name: 'breach splinter', n: 23 }, { r: 0, c: 1, name: 'breach splinter', n: 23, hover: true }, { r: 0, c: 2, name: 'vaal orb', n: 13, hover: true }];
  const got = readInventory(inventory(list), W, H, 0, templates);
  same([got.items?.map((i) => [i.name, i.n]), got.hidden], [[['breach splinter', 23], ['breach splinter', 23], ['vaal orb', 13]], 0], 'Breach Splinter, e item com o mouse em cima');
  const known = new Set(templates.map((t) => t.name));
  same([...art.keys()].filter((n) => !known.has(n)), [], 'todo ícone do app pode ser comparado');
  same(['breach splinter', 'runic splinter', 'petition splinter', 'simulacrum splinter', 'verisium', 'auric gold', 'preserved vertebrae'].filter((n) => !known.has(n)), [], 'splinters e itens da liga têm imagem');
}
{
  const got = readInventory(inventory([{ r: 0, c: 0, name: 'orb of alchemy', n: 20, gap: 2 }]), W, H, 0, templates);
  same([got.items?.length, got.doubts?.length], [0, 1], 'algarismo fora do lugar: dúvida, e não 2 no lugar de 20');
}
same(readInventory(blank(), W, H, 0, templates), { ok: false, error: 'closed' }, 'inventário fechado');
same(readInventory(new Uint8Array(1280 * 720 * 4), 1280, 720, 0, templates), { ok: false, error: 'size' }, 'outra resolução: avisa em vez de arriscar');

// ---------- Stash tab ----------
{
  const names = ['Divine Orb', 'Orb of Alchemy', 'Vaal Orb', 'Orb of Chance', 'Chaos Orb', 'Orb of Annulment'];
  const slots = names.map((name, i) => ({ name, x: 100 + i * 70, y: 200, size: 53 }));
  const px = blank();
  const have = [45, 64, 0, 5, 847, 15];
  slots.forEach((s, i) => {
    drawArt(px, s.x, s.y, s.size, s.name.toLowerCase(), have[i] ? 1 : 0.25);
    if (have[i]) drawNumber(px, s.x, s.y, have[i]);
  });
  const got = readStash(px, W, H, slots, templates);
  same(got.items?.map((i) => [i.name, i.n]), names.map((n, i) => [n, have[i]]), 'aba: quantidades, e 0 só com a imagem apagada');
  fill(px, slots[1].x, slots[1].y, 53, 53, [90, 90, 90]);
  const over = readStash(px, W, H, slots, templates);
  same([over.items?.length, over.doubts?.map((d) => d.name)], [5, ['Orb of Alchemy']], 'espaço coberto: dúvida, e não zero');
  same(readStash(blank(), W, H, slots, templates), { ok: false, error: 'closed' }, 'outra aba ou baú fechado');
}

// ---------- The key ----------
{
  const st = { focused: true, craft: false, on: false, shots: 0, fail: false };
  const sent = [];
  const ipc = {};
  const scan = requireMain('currency-scan/currency-scan.cjs', {
    electron: { ipcMain: { on: (ch, cb) => (ipc[ch] = cb) } },
    real: ['app/shared.cjs'],
    stubs: {
      'app/win32.cjs': { foregroundInfo: () => ({ poeFocused: st.focused }) },
      'app/game-picture.cjs': { captureGameOnly: async () => (st.shots++, null) },
      'app/constants.cjs': { RENDERER_DIR: pub },
      'app/debug-log.cjs': { dlog() {} },
      'rewards-scan/icon-search.cjs': { readIcons: async () => [] },
      'shortcuts/craft-cost.cjs': { takes: () => st.craft },
      'shortcuts/currency-count.cjs': { isOn: () => st.on, toggle: () => (st.on = !st.on) },
      'windowing/overlays.cjs': { send: (_w, ch, v) => sent.push([ch, v]) },
      'windowing/stash-window.cjs': { stashSlots: () => [] },
      'windowing/ultrawide.cjs': { sideBand: () => 0, ultrawideMode: () => 'off' },
    },
    calls: [],
  });
  st.focused = false;
  await scan.scanOnce();
  same([st.shots, sent.length], [0, 0], 'jogo sem foco: nada é lido');
  st.focused = true;
  await Promise.all([scan.scanOnce(), scan.scanOnce()]);
  same([st.shots, st.on, sent.splice(0)], [1, true, [['currency:scan', { ok: false, error: 'capture' }]]], 'uma foto por tecla; liga a contagem do mapa');
  await scan.scanOnce();
  same(st.on, true, 'a segunda tecla não desliga a contagem');
  st.craft = true;
  sent.splice(0);
  await scan.scanOnce();
  same(sent.splice(0).map(([ch]) => ch), ['craft:scan'], 'craft em andamento no F7: a leitura vai para ele');
  scan.registerCurrencyScanIpc();
  const click = async (own) => (ipc['currency:read'](null, own), await new Promise((r) => setTimeout(r, 5)));
  st.shots = 0;
  await click(false);
  await click(true);
  same([st.shots, sent.splice(0)], [2, [['currency:scan', { ok: false, error: 'capture' }], ['currency:scan', { ok: false, error: 'capture', own: true }]]], 'botões da cápsula: uma foto por clique, sempre para o mapa');
  ipc['currency:read'](null, false);
  await click(false);
  same(st.shots, 3, 'clique duplo: uma foto só');
  st.focused = false;
  await click(true);
  same(st.shots, 3, 'clique com o jogo sem foco: nada é lido');
}
{
  // Regression: the second reading got no answer from the worker and stopped after 20 s.
  const px = Buffer.from(inventory([{ r: 0, c: 0, name: 'divine orb', n: 7 }]).buffer);
  // A fresh copy: the one above keeps its own stubs.
  delete require.cache[path.join(ROOT, 'main/src/currency-scan/currency-scan.cjs')];
  const sent = [];
  const scan = requireMain('currency-scan/currency-scan.cjs', {
    electron: {},
    real: ['app/shared.cjs', 'rewards-scan/icon-search.cjs'],
    stubs: {
      'app/win32.cjs': { foregroundInfo: () => ({ poeFocused: true }) },
      'app/game-picture.cjs': { captureGameOnly: async () => ({ getSize: () => ({ width: W, height: H }), toBitmap: () => px }) },
      'app/constants.cjs': { RENDERER_DIR: pub },
      'app/debug-log.cjs': { dlog() {} },
      'shortcuts/craft-cost.cjs': { takes: () => false },
      'shortcuts/currency-count.cjs': { isOn: () => true, toggle() {} },
      'windowing/overlays.cjs': { send: (_w, _ch, v) => sent.push(v.items?.map((i) => i.n) ?? v.error) },
      'windowing/stash-window.cjs': { stashSlots: () => [] },
      'windowing/ultrawide.cjs': { sideBand: () => 0, ultrawideMode: () => 'off' },
    },
    calls: [],
  });
  // The worker does not hold the process open.
  const alive = setInterval(() => {}, 1000);
  for (let i = 0; i < 3; i++) await scan.scanOnce();
  clearInterval(alive);
  scan.stopCurrencyScan();
  same(sent, [[7], [7], [7]], 'três leituras seguidas respondem');
}
const dir = path.join(ROOT, 'main/src/currency-scan');
const src = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
ok(!/setInterval\s*\(/.test(src), 'nada de leitura repetida');
ok(!/\b(keybd_event|sendInput|SendInput|sendItemCopy|mouse_event)\b/.test(src), 'nenhuma tecla ou clique mandado ao jogo');
ok(!/writeFile|toPNG/.test(src), 'a foto não é salva');
done();
