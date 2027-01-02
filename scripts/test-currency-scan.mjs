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
const { templateOf, readInventory, readStash, readTab, findGrid } = require('../main/src/currency-scan/screen-read.cjs');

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
  same(got.missed, [[0, 0], [1, 1]].map(([r, c]) => ({ x: cellAt(r, c)[0], y: cellAt(r, c)[1], size })), 'e diz onde estão, para o destaque');
}
{
  // Real case of 02/01/2027: its picture is too thin to be compared like the others.
  const list = [{ r: 0, c: 0, name: 'breach splinter', n: 23 }, { r: 0, c: 1, name: 'breach splinter', n: 23, hover: true }, { r: 0, c: 2, name: 'vaal orb', n: 13, hover: true }];
  const got = readInventory(inventory(list), W, H, 0, templates);
  same([got.items?.map((i) => [i.name, i.n]), got.hidden], [[['breach splinter', 23], ['breach splinter', 23], ['vaal orb', 13]], 0], 'Breach Splinter, e item com o mouse em cima');
  const known = new Set(templates.map((t) => t.name));
  same([...art.keys()].filter((n) => !known.has(n)), [], 'todo ícone do app pode ser comparado');
  same(['breach splinter', 'runic splinter', 'petition splinter', 'simulacrum splinter', 'verisium', 'auric gold', 'preserved vertebrae', 'cyclonic alloy', 'expansive alloy', 'sovereign alloy'].filter((n) => !known.has(n)), [], 'splinters e itens da liga têm imagem');
}
{
  const got = readInventory(inventory([{ r: 0, c: 0, name: 'orb of alchemy', n: 20, gap: 2 }]), W, H, 0, templates);
  same([got.items?.length, got.doubts?.length], [0, 1], 'algarismo fora do lugar: dúvida, e não 2 no lugar de 20');
}
{
  // Real case of 02/01/2027: the same edges in every row of a full inventory beat the lines of the grid, and it was read 6 px too low.
  const list = Array.from({ length: 60 }, (_, i) => ({ r: Math.floor(i / 12), c: i % 12 }));
  const px = inventory(list);
  const dim = [44, 42, 40];
  for (let c = 1; c < 12; c++) fill(px, Math.round(GX + c * CELL), GY, 1, Math.round(CELL * 5), dim);
  for (let r = 1; r < 5; r++) fill(px, GX, Math.round(GY + r * CELL), Math.round(CELL * 12), 1, dim);
  // A bright strip across each item, 6 px under the line.
  for (const { r, c } of list) fill(px, cellAt(r, c)[0] + 15, cellAt(r, c)[1] + 6, 22, 1, [255, 255, 255]);
  const grid = findGrid(px, W, H, 0);
  ok(grid && Math.abs(grid.x - GX) <= 1 && Math.abs(grid.y - GY) <= 1, 'inventário cheio: a grade fica no lugar');
}
same(readInventory(blank(), W, H, 0, templates), { ok: false, error: 'closed' }, 'inventário fechado');
same(readInventory(new Uint8Array(1280 * 720 * 4), 1280, 720, 0, templates), { ok: false, error: 'size' }, 'outra resolução: avisa em vez de arriscar');

// ---------- Ordinary stash tab ----------
{
  const X0 = Math.round((17 / 1079) * H);
  const Y0 = Math.round((127 / 1079) * H);
  const at = (r, c) => [Math.round(X0 + c * CELL), Math.round(Y0 + r * CELL)];
  const draw = (list, { lines = 12, open = 1 } = {}) => {
    const px = blank();
    const step = (CELL * 12) / lines;
    for (let i = 0; i < 4; i++) fill(px, X0 + 20 + i * 70, Y0 - 28, 60, 24, i === open ? [60, 90, 110] : [30, 50, 65]);
    for (let i = 0; i <= lines; i++) {
      fill(px, Math.round(X0 + i * step), Y0, 1, Math.round(CELL * 12), [60, 70, 80]);
      fill(px, X0, Math.round(Y0 + i * step), Math.round(CELL * 12), 1, [60, 70, 80]);
    }
    for (const { r, c, name, n } of list) {
      const [x, y] = at(r, c);
      fill(px, x + 1, y + 1, size - 2, size - 2, [29, 3, 3]);
      drawArt(px, x, y, size, name);
      if (n) drawNumber(px, x, y, n);
    }
    return px;
  };
  const list = [{ r: 0, c: 11, name: 'vaal orb', n: 20 }, { r: 3, c: 2, name: 'vaal orb', n: 7 }, { r: 11, c: 0, name: 'diluted liquid ire', n: 5 }, { r: 11, c: 11, name: 'diluted liquid guilt', n: 4 }];
  const got = readTab(draw(list), W, H, 0, templates);
  same(got?.items?.map((i) => [i.name, i.n]), [['vaal orb', 20], ['vaal orb', 7], ['diluted liquid ire', 5], ['diluted liquid guilt', 4]], 'aba comum: cada pilha, também as que só mudam de cor');
  same(got?.layout?.slice(0, 2), ['11,0 vaal orb', '2,3 vaal orb'], 'e onde está cada uma');
  const far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  const strip = (open) => readTab(draw(list.slice(0, 1), { open }), W, H, 0, templates).tab;
  same([far(got.tab, strip(1)), far(got.tab, strip(2)) > 6], [0, true], 'os nomes das abas dizem qual está aberta');
  same(readTab(draw([], { lines: 24 }), W, H, 0, templates), { ok: false, error: 'quad' }, 'aba quad: avisa em vez de arriscar');
  same(readTab(blank(), W, H, 0, templates), null, 'sem a grade: tenta a aba especial');
}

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
  same([got.missed, over.missed], [[], [{ x: 170, y: 200, size: 53 }]], 'aba: só o que não foi lido é destacado');
  same(readStash(blank(), W, H, slots, templates), { ok: false, error: 'closed' }, 'outra aba ou baú fechado');
}

// ---------- Squares over what was not read ----------
{
  const wins = [];
  class BrowserWindow {
    constructor(o) {
      // Windows cuts a new window to the work area.
      o = { ...o, height: Math.min(o.height, 832) };
      Object.assign(this, { o, dead: false, shown: false, js: [], webContents: { executeJavaScript: async (c) => void this.js.push(c) } });
      wins.push(this);
    }
    setAlwaysOnTop() {}
    setIgnoreMouseEvents(v) {
      this.through = v;
    }
    once(_e, cb) {
      this.ready = cb;
    }
    async loadURL(u) {
      this.html = decodeURIComponent(u);
    }
    showInactive() {
      this.shown = true;
    }
    isDestroyed() {
      return this.dead;
    }
    destroy() {
      this.dead = true;
    }
    setBounds(b) {
      Object.assign(this.o, b);
    }
    getBounds() {
      return { x: this.o.x, y: this.o.y, width: this.o.width, height: this.o.height };
    }
  }
  const st = { focused: true, mouse: { x: 0, y: 0 }, keys: new Set() };
  const sent = [];
  const marks = requireMain('windowing/scan-marks.cjs', {
    electron: { BrowserWindow, screen: { getCursorScreenPoint: () => st.mouse } },
    real: ['app/shared.cjs'],
    stubs: {
      'app/win32.cjs': { foregroundInfo: () => ({ poeFocused: st.focused }), isKeyDown: (k) => st.keys.has(k) },
      'windowing/overlays.cjs': { send: (_w, ch, v) => sent.push([ch, v]) },
      'app/debug-log.cjs': { dlog() {} },
      // 125% scale: the window is smaller than the picture.
      'windowing/game-place.cjs': { gameBounds: () => ({ x: 100, y: 0, width: 1536, height: 864 }) },
    },
    calls: [],
  });
  const list = [{ x: 1000, y: 500, size: 50 }, { x: 1050, y: 500, size: 50 }];
  marks.showMarks({}, 1920, 1080);
  same(wins.length, 0, 'tudo lido: nenhum destaque');
  marks.showMarks({ missed: list }, 1920, 1080);
  const [a] = wins;
  same([a.shown, a.through, a.o.focusable, (a.html.match(/<g id=/g) || []).length], [false, true, false, 2], 'um quadrado por item, sem pegar o mouse nem o foco');
  same(a.getBounds(), { x: 100, y: 0, width: 1536, height: 864 }, 'cobre o jogo inteiro, também onde fica a barra de tarefas');
  a.ready();
  same(a.shown, true, 'aparece quando fica pronto');
  st.mouse = { x: 10, y: 10 };
  marks.dropMark();
  same([a.js.length, a.dead], [0, false], 'Ctrl+C em outro lugar não mexe');
  st.mouse = { x: 100 + 1025 * 0.8, y: 525 * 0.8 };
  marks.dropMark();
  same([a.js.length, a.js[0]?.includes("'m0'"), a.dead], [1, true, false], 'Ctrl+C no item tira o quadrado dele');
  st.mouse = { x: 100 + 1075 * 0.8, y: 525 * 0.8 };
  marks.dropMark();
  same(a.dead, true, 'sem quadrados a janela fecha');
  marks.showMarks({ missed: list }, 1920, 1080);
  marks.showMarks({ missed: list }, 1920, 1080);
  same([wins[1].dead, wins[2].dead], [true, false], 'leitura nova troca os quadrados');
  wins[1].ready();
  same(wins[1].shown, false, 'janela trocada enquanto carregava não aparece');
  st.focused = false;
  wins[2].ready();
  same([wins[2].shown, wins[2].dead], [false, true], 'jogo sem foco: não aparece por cima de outro programa');

  // ---------- The small x on what was read ----------
  st.focused = true;
  const box = (x) => ({ x, y: 500, size: 50 });
  marks.showMarks({ id: 7, found: [box(1000), box(1050), box(1100)], missed: [box(1150)] }, 1920, 1080);
  const b = wins.at(-1);
  b.ready();
  same([(b.html.match(/#ff4fd8/g) || []).length, (b.html.match(/class="x"/g) || []).length], [1, 3], 'lido: contorno fino com x; não lido: quadrado rosa sem x');
  const put = (x, y) => {
    st.mouse = { x: 100 + x * 0.8, y: y * 0.8 };
    marks.hitTick();
  };
  const press = () => {
    st.keys.add(1);
    marks.hitTick();
    st.keys.delete(1);
    marks.hitTick();
  };
  put(1040, 510);
  same(b.through, true, 'sem nada a tirar: o x não existe e o clique é do jogo');
  marks.setRemovable(6, [0, 1]);
  marks.hitTick();
  same(b.through, true, 'resposta de outra leitura é ignorada');
  marks.setRemovable(7, [0, 1]);
  marks.hitTick();
  same(b.through, false, 'em cima do x: o clique é do app');
  st.keys.add(0x11);
  marks.hitTick();
  same(b.through, true, 'com Ctrl o clique passa para o jogo, mesmo no x');
  st.keys.delete(0x11);
  put(1020, 535);
  same(b.through, true, 'no resto do espaço o clique é do jogo');
  put(1040, 510);
  press();
  same([sent.splice(0), b.through], [[['currency:remove', { scan: 7, item: 0 }]], true], 'clique no x: pede para tirar só aquele item e devolve o mouse');
  st.keys.add(0x11);
  put(1090, 510);
  press();
  st.keys.delete(0x11);
  same([sent.length, b.js.at(-1).includes("'m1'")], [0, true], 'Ctrl + clique guarda o item: a marca sai e nada é tirado');
  put(1125, 525);
  marks.dropMark();
  same(b.dead, false, 'Ctrl+C em item já lido não tira a marca');
  marks.clearStashMarks();
  same(b.dead, false, 'fechar o F7 não mexe nas marcas do inventário');
  marks.clearMarks();
  same(b.dead, true, 'tudo some junto');
  const onStash = () => {
    marks.showMarks({ id: 8, found: [box(1000)], missed: [box(1150)], stash: true }, 1920, 1080);
    wins.at(-1).ready();
    return wins.at(-1);
  };
  const s1 = onStash();
  marks.clearStashMarks();
  same(s1.dead, true, 'fechar o F7 tira o contorno e o quadrado rosa da aba');
  const s2 = onStash();
  put(300, 90);
  press();
  same(s2.dead, true, 'clique fora dos itens (outra aba): as marcas da aba somem');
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
  const marked = [];
  const sent = [];
  const scan = requireMain('currency-scan/currency-scan.cjs', {
    electron: {},
    real: ['app/shared.cjs', 'rewards-scan/icon-search.cjs'],
    stubs: {
      'app/win32.cjs': { foregroundInfo: () => ({ poeFocused: true }) },
      'app/game-picture.cjs': { captureGameOnly: async () => ({ getSize: () => ({ width: W, height: H }), toBitmap: () => px }) },
      'app/constants.cjs': { RENDERER_DIR: pub },
      'app/debug-log.cjs': { dlog() {} },
      'windowing/scan-marks.cjs': { clearMarks: () => marked.push('limpa'), showMarks: (l, w, h) => marked.push([l.missed.length, w, h]) },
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
  same(marked.slice(0, 2), ['limpa', [0, W, H]], 'cada leitura troca os quadrados da anterior');
}
const dir = path.join(ROOT, 'main/src/currency-scan');
const src = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
ok(!/setInterval\s*\(/.test(src), 'nada de leitura repetida');
ok(!/\b(keybd_event|sendInput|SendInput|sendItemCopy|mouse_event)\b/.test(src), 'nenhuma tecla ou clique mandado ao jogo');
ok(!/writeFile|toPNG/.test(src), 'a foto não é salva');
done();
