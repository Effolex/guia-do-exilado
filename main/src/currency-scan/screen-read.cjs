'use strict';
// Currency on a picture of the game: what is in the inventory, or how much there is in each box of a stash tab. Pure: raw BGRA in.
const { iconFeature, shrink, similarity } = require('../rewards-scan/icon-match.cjs');
const { readNumber, readMark, readLevel } = require('./cell-read.cjs');

// Fractions of the game height, from 1079 px high captures; the inventory hangs from the right edge, the stash from the left.
const BAG = { cell: 52.6 / 1079, right: 647 / 1079, top: 590 / 1079, cols: 12, rows: 5 };
const TAB = { cell: 52.6 / 1079, left: 17 / 1079, top: 127 / 1079, cols: 12, rows: 12 };
// The names of the tabs: the one open is lighter, which tells two tabs apart without reading them.
const STRIP = { left: 30 / 1079, top: 97 / 1079, width: 612 / 1079, height: 26 / 1079, parts: 51 };
// The digits were learnt from 1080p and blur or break at other sizes: a wrong quantity is worse than none.
const HEIGHTS = [1040, 1120];
// How far the real lines may be from there.
const SEEK = 8 / 1079;
// Real captures: 10 or more with the grid there, even in an inventory full of items, whose boxes dim the lines.
const MIN_LINES = 5;
// One line that stands out does not decide for the others.
const LINE_MAX = 20;
const MIN_KNOWN = 0.6;

// Real capture: right items 0.86 or more, a Waystone (no picture of it here) 0.74.
const MIN_ICON = 0.8;
const FIRST_LOOK = 0.6;
const TIE = 0.03;
const NUDGE = 0.04;
// Look-alikes (runes, essences) are compared again with more detail.
const FINE = 28;
const FINE_LEAD = 0.04;
// Thin pictures (Preserved Collarbone: 0.776), when the box has a stack number and nothing else comes near.
const MIN_THIN = 0.74;
const THIN_LEAD = 0.12;
// Every stack has its number: without one, a picture less alike than this is a part of some gear.
const MIN_BARE = 0.875;
// A box of the stash tab only has to look like its own item (real capture: 0.82 or more, full or empty).
const MIN_OWN = 0.7;
// Brightness against the app's picture: 0.67 or more with the item there, 0.37 or less in an empty box.
const LIT = 0.55;
const DARK = 0.45;
const MAX_WRONG = 0.2;
// The table of boxes is a few pixels to the right of the game's.
const STASH_NUDGE = 0.09;
// Keys and uncut gems do not stack: the game writes no number on them.
const SINGLE = /\bkey$|^uncut /;

// Same art for the three of them: the mark tells which.
const ORBS = ['orb of transmutation', 'orb of augmentation', 'regal orb', 'exalted orb', 'chaos orb'];
const KIND = ['', '', 'greater ', 'perfect '];

// Thin pictures (Arcanist's Etcher) have few solid pixels.
const THIN_ALPHA = 0.3;

// Even those leave too little to compare (Breach Splinter): the picture is laid over the blue of an item's box, whose shape then counts too.
const BOX_BLUE = [29, 3, 3];

function onBox(bgra) {
  const out = new Uint8Array(bgra.length);
  for (let i = 0; i < bgra.length; i += 4) {
    const a = bgra[i + 3] / 255;
    for (let c = 0; c < 3; c++) out[i + c] = Math.round(bgra[i + c] * a + BOX_BLUE[c] * (1 - a));
    out[i + 3] = 255;
  }
  return out;
}

const brightness = (px, t) => t.at.reduce((s, i) => s + px[i], 0);

const templateOf = ({ name, icon, bgra, w, h }) => {
  const solid = iconFeature(bgra, w, h) ?? iconFeature(bgra, w, h, THIN_ALPHA);
  const px = solid ? bgra : onBox(bgra);
  const f = solid ?? iconFeature(px, w, h);
  return f && { name, icon, ...f, light: brightness(shrink(px, w, 0, 0, w, h, true), f), art: { bgra: px, w, h } };
};

const middle = (list) => list.sort((a, b) => a - b)[list.length >> 1];

// The game paints the box of an item dark blue; an empty one is almost black. Read from a ring near the edge.
function boxState(bgra, stride, x, y, size) {
  const from = Math.round(0.06 * size);
  const to = Math.round(0.1 * size);
  const blue = [];
  const green = [];
  const light = [];
  for (let j = from; j < size - from; j++)
    for (let i = from; i < size - from; i++) {
      if (i >= to && i < size - to && j >= to && j < size - to) continue;
      const k = ((y + j) * stride + x + i) * 4;
      blue.push(bgra[k] - bgra[k + 2]);
      green.push(bgra[k + 1] - Math.max(bgra[k], bgra[k + 2]));
      light.push(Math.max(bgra[k], bgra[k + 1], bgra[k + 2]));
    }
  const b = middle([...blue]);
  const l = middle([...light]);
  if (b >= 15 && l <= 50) return 'item';
  if (Math.abs(b) <= 4 && l <= 12) return 'empty';
  // The mouse is on it.
  if (middle(green) >= 15 && l <= 50) return 'hover';
  // Red behind gear the character cannot use.
  if (b <= -10 && l <= 60) return 'gear';
  // Gear over several boxes: its picture crosses this one, but a side still shows the blue.
  return blueSide(bgra, stride, x, y, size, from, to) ? 'item' : 'other';
}

function blueSide(bgra, stride, x, y, size, from, to) {
  return [0, 1, 2, 3].some((side) => {
    const blue = [];
    const light = [];
    for (let p = from; p < size - from; p++)
      for (let d = from; d < to; d++) {
        const far = side % 2 ? size - 1 - d : d;
        const k = ((y + (side < 2 ? p : far)) * stride + x + (side < 2 ? far : p)) * 4;
        blue.push(bgra[k] - bgra[k + 2]);
        light.push(Math.max(bgra[k], bgra[k + 1], bgra[k + 2]));
      }
    return middle(blue) >= 15 && middle(light) <= 50;
  });
}

// The green under the mouse back to the blue of the other boxes, which thin pictures are compared with.
function unhover(bgra, stride, x, y, size) {
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const k = ((y + j) * stride + x + i) * 4;
      const g = bgra[k + 1];
      if (g < 60 && g > bgra[k] + 8 && g > bgra[k + 2] + 8) bgra.set(BOX_BLUE, k);
    }
}

// Brightness of a line against what is 4 px (at 1080p) to each side. The middle value: items and their numbers cross few points of a line,
// but are so much brighter that their edges beat it in an average (real case of 02/01/2027: the grid was read 6 px too low).
function lineContrast(bgra, stride, grid, vertical, at, off) {
  const all = [];
  const len = Math.round(grid.cell * (vertical ? grid.rows : grid.cols));
  for (let p = 2; p < len; p++) {
    const px = (d) => {
      const k = (vertical ? (grid.y + p) * stride + at + d : (at + d) * stride + grid.x + p) * 4;
      return Math.max(bgra[k], bgra[k + 1], bgra[k + 2]);
    };
    all.push(px(0) - (px(-off) + px(off)) / 2);
  }
  return Math.min(LINE_MAX, middle(all));
}

// null = the inventory (or an ordinary stash tab, with place = TAB) is not on the screen.
function findGrid(bgra, w, h, bandX, place = BAG) {
  const cell = place.cell * h;
  const { cols, rows } = place;
  const left = place.left === undefined ? w - bandX - place.right * h : bandX + place.left * h;
  const grid = { cell, cols, rows, x: Math.round(left), y: Math.round(place.top * h) };
  const seek = Math.max(2, Math.round(SEEK * h));
  const off = Math.max(3, Math.round(cell * 0.08));
  if (grid.x - seek - off - 2 < 0 || grid.y + cell * rows + seek + off + 2 >= h || grid.x + cell * cols + seek + off + 2 >= w) return null;
  const best = (vertical) => {
    const count = (vertical ? cols : rows) - 1;
    const sums = new Map();
    for (let i = 1; i <= count; i++) {
      const at = Math.round((vertical ? grid.x : grid.y) + i * cell);
      const line = new Map();
      for (let d = -seek - 1; d <= seek + 1; d++) line.set(d, lineContrast(bgra, w, grid, vertical, at + d, off));
      // The game rounds each line on its own: any of them may be 1 px off.
      for (let d = -seek; d <= seek; d++) sums.set(d, (sums.get(d) ?? 0) + (Math.max(line.get(d - 1), line.get(d), line.get(d + 1)) + line.get(d)) / 2 / count);
    }
    const [d, s] = [...sums].sort((a, b) => b[1] - a[1])[0];
    return { d, s };
  };
  const across = best(true);
  const down = best(false);
  if (across.s < MIN_LINES || down.s < MIN_LINES) return null;
  return { ...grid, x: grid.x + across.d, y: grid.y + down.d };
}

// The box as seen a few pixels to each side.
function views(bgra, w, h, x, y, size, reach = NUDGE) {
  const d = Math.max(1, Math.round(reach * size));
  const at = [-d, -Math.ceil(d / 2), 0, Math.ceil(d / 2), d];
  return at.flatMap((dy) => at.map((dx) => [x + dx, y + dy])).filter(([vx, vy]) => vx >= 0 && vy >= 0 && vx + size <= w && vy + size <= h).map(([vx, vy]) => shrink(bgra, w, vx, vy, size, size, false));
}

const bestView = (seen, t) => Math.max(...seen.map((v) => similarity(v, t)));

function sample(img, x, y) {
  const x0 = Math.max(0, Math.min(img.w - 1, Math.floor(x)));
  const y0 = Math.max(0, Math.min(img.h - 1, Math.floor(y)));
  const x1 = Math.min(img.w - 1, x0 + 1);
  const y1 = Math.min(img.h - 1, y0 + 1);
  const dx = Math.max(0, x - x0);
  const dy = Math.max(0, y - y0);
  const px = (i, j, c) => img.bgra[(j * img.w + i) * 4 + c];
  return [0, 1, 2, 3].map((c) => (px(x0, y0, c) * (1 - dx) + px(x1, y0, c) * dx) * (1 - dy) + (px(x0, y1, c) * (1 - dx) + px(x1, y1, c) * dx) * dy);
}

function fineScore(bgra, w, h, x, y, size, art) {
  const pts = [];
  for (let j = 0; j < FINE; j++)
    for (let i = 0; i < FINE; i++) {
      const u = (i + 0.5) / FINE;
      const v = (j + 0.5) / FINE;
      // Number and mark corners.
      if ((v < 0.34 && u < 0.5) || (v > 0.6 && u > 0.5)) continue;
      const c = sample(art, u * art.w - 0.5, v * art.h - 0.5);
      if (c[3] > 200) pts.push([u, v, c]);
    }
  let best = -1;
  for (const dy of [-1, 0, 1])
    for (const dx of [-1, 0, 1]) {
      const a = [];
      const b = [];
      for (const [u, v, c] of pts) {
        const s = sample({ bgra, w, h }, x + dx + u * size - 0.5, y + dy + v * size - 0.5);
        for (let k = 0; k < 3; k++) {
          a.push(c[k]);
          b.push(s[k]);
        }
      }
      const ma = a.reduce((s, n) => s + n, 0) / a.length;
      const mb = b.reduce((s, n) => s + n, 0) / b.length;
      let ab = 0;
      let aa = 0;
      let bb = 0;
      for (let i = 0; i < a.length; i++) {
        ab += (a[i] - ma) * (b[i] - mb);
        aa += (a[i] - ma) ** 2;
        bb += (b[i] - mb) ** 2;
      }
      best = Math.max(best, ab / Math.sqrt(aa * bb || 1));
    }
  return best;
}

// Colour alone, without light and dark: liquids of the same kind differ only in it.
function colourScore(bgra, w, h, x, y, size, art) {
  const pts = [];
  const chroma = (c) => {
    const grey = (c[0] + c[1] + c[2]) / 3;
    return [c[0] - grey, c[1] - grey, c[2] - grey];
  };
  for (let j = 0; j < FINE; j++)
    for (let i = 0; i < FINE; i++) {
      const u = (i + 0.5) / FINE;
      const v = (j + 0.5) / FINE;
      if (v < 0.34 && u < 0.5) continue;
      const c = sample(art, u * art.w - 0.5, v * art.h - 0.5);
      if (c[3] > 200) pts.push([u, v, chroma(c)]);
    }
  let best = -1;
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      let ab = 0;
      let aa = 0;
      let bb = 0;
      for (const [u, v, a] of pts) {
        const b = chroma(sample({ bgra, w, h }, x + dx + u * size - 0.5, y + dy + v * size - 0.5));
        for (let k = 0; k < 3; k++) {
          ab += a[k] * b[k];
          aa += a[k] ** 2;
          bb += b[k] ** 2;
        }
      }
      best = Math.max(best, ab / Math.sqrt(aa * bb || 1));
    }
  return best;
}

const LEVEL = /^(uncut support gem) \(level \d+\)$/;

// The item of a box. null = no picture of it in the app; template null = more than one could be it. num = the number on it.
function nameBox(bgra, w, h, x, y, size, templates, num) {
  const straight = shrink(bgra, w, x, y, size, size, false);
  const close = templates.filter((t) => similarity(straight, t) >= FIRST_LOOK - 0.1);
  if (!close.length) return null;
  const seen = views(bgra, w, h, x, y, size);
  const ranked = close.map((t) => ({ t, s: bestView(seen, t) })).sort((a, b) => b.s - a.s);
  const thin = num.ok && num.n !== null && ranked[0].s >= MIN_THIN && ranked[0].s - (ranked[1]?.s ?? 0) >= THIN_LEAD;
  if (ranked[0].s < MIN_ICON && !thin) return null;
  if (num.n === null && num.ok && ranked[0].s < MIN_BARE) return null;
  const tied = ranked.filter((r) => ranked[0].s - r.s < TIE).map((r) => r.t);
  if (tied.length === 1) return { template: tied[0] };
  const orb = ORBS.find((o) => tied.every((t) => t.name.replace(/^(?:greater|perfect) /, '') === o));
  if (orb) return { template: tied.find((t) => t.name === KIND[readMark(bgra, w, x, y, size)] + orb) ?? null };
  if (tied.every((t) => LEVEL.test(t.name))) return { template: tied.find((t) => t.name.endsWith(`(level ${readLevel(bgra, w, x, y, size)})`)) ?? null };
  for (const score of [fineScore, colourScore]) {
    const by = tied.map((t) => ({ t, s: score(bgra, w, h, x, y, size, t.art) })).sort((a, b) => b.s - a.s);
    if (by[0].s - by[1].s >= FINE_LEAD) return { template: by[0].t };
  }
  return { template: null };
}

const readable = (h) => h >= HEIGHTS[0] && h <= HEIGHTS[1];

// items: { name, icon, n }. doubts: { name, icon, n } with what is known ('' and null for the rest).
// missed: where the doubts and the covered boxes are, in pixels of the picture; found: the same for each of the items.
function readInventory(bgra, w, h, bandX, templates) {
  if (!readable(h)) return { ok: false, error: 'size' };
  const grid = findGrid(bgra, w, h, bandX);
  return grid ? readBoxes(bgra, w, h, grid, templates) : { ok: false, error: 'closed' };
}

// Twice as many lines each way: a quad tab, whose numbers are too small to be read safely.
function isQuad(bgra, stride, grid) {
  const off = Math.max(3, Math.round(grid.cell * 0.08));
  const half = (vertical) => {
    const count = vertical ? grid.cols : grid.rows;
    let sum = 0;
    for (let i = 0; i < count; i++) {
      const at = Math.round((vertical ? grid.x : grid.y) + (i + 0.5) * grid.cell);
      sum += Math.max(...[-1, 0, 1].map((d) => lineContrast(bgra, stride, grid, vertical, at + d, off)));
    }
    return sum / count;
  };
  return half(true) >= MIN_LINES && half(false) >= MIN_LINES;
}

// Average colour of each part of the strip with the names of the tabs: the same tab open gives the same numbers.
function tabStrip(bgra, stride, h, bandX) {
  const x0 = Math.round(bandX + STRIP.left * h);
  const y0 = Math.round(STRIP.top * h);
  const wide = (STRIP.width * h) / STRIP.parts;
  const tall = Math.round(STRIP.height * h);
  const out = [];
  for (let p = 0; p < STRIP.parts; p++) {
    const from = Math.round(x0 + p * wide);
    const to = Math.round(x0 + (p + 1) * wide);
    const sum = [0, 0, 0];
    for (let y = y0; y < y0 + tall; y++) for (let x = from; x < to; x++) for (let c = 0; c < 3; c++) sum[c] += bgra[(y * stride + x) * 4 + c];
    out.push(...sum.map((v) => Math.round(v / (tall * (to - from)))));
  }
  return out;
}

// An ordinary tab. null = not open. tab: what tells it from the others; layout: what is in each box.
function readTab(bgra, w, h, bandX, templates) {
  if (!readable(h)) return { ok: false, error: 'size' };
  const grid = findGrid(bgra, w, h, bandX, TAB);
  if (!grid) return null;
  if (isQuad(bgra, w, grid)) return { ok: false, error: 'quad' };
  const result = readBoxes(bgra, w, h, grid, templates);
  if (!result.ok) return result;
  const layout = result.items.map((t, i) => `${Math.round((result.found[i].x - grid.x) / grid.cell)},${Math.round((result.found[i].y - grid.y) / grid.cell)} ${t.name}`);
  return { ...result, tab: tabStrip(bgra, w, h, bandX), layout };
}

function readBoxes(bgra, w, h, grid, templates) {
  const size = Math.round(grid.cell);
  const items = [];
  const doubts = [];
  const missed = [];
  const found = [];
  let hidden = 0;
  for (let r = 0; r < grid.rows; r++)
    for (let c = 0; c < grid.cols; c++) {
      const x = Math.round(grid.x + c * grid.cell);
      const y = Math.round(grid.y + r * grid.cell);
      const state = boxState(bgra, w, x, y, size);
      if (state === 'other') {
        hidden++;
        missed.push({ x, y, size });
      }
      if (state === 'hover') unhover(bgra, w, x, y, size);
      else if (state !== 'item') continue;
      const num = readNumber(bgra, w, x, y, size);
      const named = nameBox(bgra, w, h, x, y, size, templates, num);
      // Waystones, gear and the like. With a number that cannot be read it is a stack.
      if (!named && num.n === null && num.ok) continue;
      const t = named?.template;
      const n = num.ok ? (num.n ?? (t && SINGLE.test(t.name) ? 1 : null)) : null;
      const sure = t && n !== null;
      (sure ? items : doubts).push({ name: t?.name ?? '', icon: t?.icon ?? '', n });
      (sure ? found : missed).push({ x, y, size });
    }
  if (hidden > grid.rows * grid.cols * (1 - MIN_KNOWN)) return { ok: false, error: 'closed' };
  return { ok: true, items, doubts, hidden, missed, found };
}

// slots = { name, x, y, size } of every box of the tab. 0 only when the item's dark picture is there: a covered box is a doubt.
function readStash(bgra, w, h, slots, templates) {
  if (!readable(h)) return { ok: false, error: 'size' };
  const byName = new Map(templates.map((t) => [t.name, t]));
  const items = [];
  const doubts = [];
  const missed = [];
  let known = 0;
  let wrong = 0;
  for (const s of slots) {
    if (s.x < 0 || s.y < 0 || s.x + s.size > w || s.y + s.size > h) return { ok: false, error: 'closed' };
    const t = byName.get(s.name.toLowerCase());
    const seen = t ? views(bgra, w, h, s.x, s.y, s.size, STASH_NUDGE) : [];
    const like = t ? bestView(seen, t) : 0;
    if (t) known++;
    if (t && like < MIN_OWN) wrong++;
    const light = t && like >= MIN_OWN ? brightness(shrink(bgra, w, s.x, s.y, s.size, s.size, false), t) / t.light : null;
    const num = readNumber(bgra, w, s.x, s.y, s.size);
    if (!t) {
      // No picture to compare with: only a number that can be read says something.
      if (num.ok && num.n !== null) items.push({ name: s.name, icon: '', n: num.n });
      continue;
    }
    const full = light !== null && light >= LIT && num.ok && num.n !== null;
    const empty = light !== null && light <= DARK && num.n === null;
    (full || empty ? items : doubts).push({ name: s.name, icon: t.icon, n: full ? num.n : empty ? 0 : null });
    if (!full && !empty) missed.push({ x: s.x, y: s.y, size: s.size });
  }
  if (!known || wrong > known * MAX_WRONG) return { ok: false, error: 'closed' };
  return { ok: true, items, doubts, hidden: 0, missed };
}

module.exports = { templateOf, readInventory, readStash, readTab, TAB, findGrid, boxState };
