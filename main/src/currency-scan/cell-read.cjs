'use strict';
// What is written on one item box of the game: the stack number (top left) and the II / III mark (bottom right). Pure: raw BGRA in.
const { DIGITS } = require('./digit-shapes.cjs');

// Shape of a digit: bilinear samples of its box.
const GW = 8;
const GH = 12;
// The game writes in white with a black outline.
const WHITE = 150;
// As light as this right before the first digit: one was lost.
const TRACE = 160;
// Fractions of the box.
const NUMBER = { left: 0.04, top: 0.03, width: 0.8, height: 0.42 };
const MARK = { left: 0.5, top: 0.55, width: 0.48, height: 0.42 };
const DIGIT_H = [0.15, 0.24];
const DIGIT_W = 0.18;
// A lost first digit must not turn 18 into 8.
const FIRST_MAX = 0.12;
const TOP_MAX = 0.14;
const GAP_MAX = 0.05;
// Bright parts of the picture beside the number are not on its line.
const OFF_LINE = 0.055;
const MARK_H = [0.16, 0.23];
const MARK_W = 0.06;
// Real capture, each digit compared with the others of it: the worst right one scored 0.83, the best wrong one 0.51.
const MIN_DIGIT = 0.78;
const MIN_LEAD = 0.04;
// Below this it is a part of the picture, not a digit.
const NOT_DIGIT = 0.55;
// A digit whose white touches the picture: found by looking where the next one would be.
const HIDDEN = 0.8;
// Width divided by height: tells a 1 from the others.
const ASPECT_COST = 0.8;

// Darkest channel of each pixel: only white stays high.
function part(bgra, stride, x, y, size, box) {
  const w = Math.round(box.width * size);
  const h = Math.round(box.height * size);
  const x0 = Math.round(x + box.left * size);
  const y0 = Math.round(y + box.top * size);
  const px = new Uint8Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = ((y0 + j) * stride + x0 + i) * 4;
      px[j * w + i] = Math.min(bgra[k], bgra[k + 1], bgra[k + 2]);
    }
  return { px, w, h };
}

// Groups of touching white pixels, left to right.
function blobs({ px, w, h }) {
  const seen = new Uint8Array(w * h);
  const out = [];
  for (let s = 0; s < px.length; s++) {
    if (seen[s] || px[s] <= WHITE) continue;
    const todo = [s];
    seen[s] = 1;
    const b = { l: w, t: h, r: 0, b: 0 };
    while (todo.length) {
      const k = todo.pop();
      const x = k % w;
      const y = (k - x) / w;
      b.l = Math.min(b.l, x);
      b.r = Math.max(b.r, x);
      b.t = Math.min(b.t, y);
      b.b = Math.max(b.b, y);
      for (let j = Math.max(0, y - 1); j <= Math.min(h - 1, y + 1); j++)
        for (let i = Math.max(0, x - 1); i <= Math.min(w - 1, x + 1); i++) {
          const n = j * w + i;
          if (!seen[n] && px[n] > WHITE) {
            seen[n] = 1;
            todo.push(n);
          }
        }
    }
    out.push({ x: b.l, y: b.t, w: b.r - b.l + 1, h: b.b - b.t + 1 });
  }
  return out.sort((a, b) => a.x - b.x);
}

// Mean 0, length 1.
function shapeOf(p, b) {
  const v = new Float64Array(GW * GH);
  for (let j = 0; j < GH; j++)
    for (let i = 0; i < GW; i++) {
      const fx = b.x + ((i + 0.5) * b.w) / GW - 0.5;
      const fy = b.y + ((j + 0.5) * b.h) / GH - 0.5;
      const at = (x, y) => p.px[Math.max(0, Math.min(p.h - 1, y)) * p.w + Math.max(0, Math.min(p.w - 1, x))];
      const x = Math.floor(fx);
      const y = Math.floor(fy);
      const dx = fx - x;
      const dy = fy - y;
      v[j * GW + i] = (at(x, y) * (1 - dx) + at(x + 1, y) * dx) * (1 - dy) + (at(x, y + 1) * (1 - dx) + at(x + 1, y + 1) * dx) * dy;
    }
  const mean = v.reduce((s, n) => s + n, 0) / v.length;
  const len = Math.hypot(...v.map((n) => n - mean)) || 1;
  return { v: v.map((n) => (n - mean) / len), aspect: b.w / b.h };
}

const likeness = (shape, d) => d.v.reduce((sum, x, i) => sum + x * shape.v[i], 0) - ASPECT_COST * Math.abs(d.aspect - shape.aspect);

function bestDigit(shape, digits) {
  const scores = digits.map((d, n) => ({ n, s: likeness(shape, d) })).sort((a, b) => b.s - a.s);
  return { n: scores[0].n, score: scores[0].s, lead: scores[0].s - scores[1].s };
}

// The blobs that can be the digits of the stack number.
function digitBoxes(p, size) {
  const out = [];
  for (const b of blobs(p)) {
    if (b.h < DIGIT_H[0] * size || b.h > DIGIT_H[1] * size || b.w > DIGIT_W * size || b.y > TOP_MAX * size) continue;
    const last = out.at(-1);
    const middle = (q) => q.y + q.h / 2;
    if (!last ? b.x > FIRST_MAX * size : b.x - (last.x + last.w) > GAP_MAX * size || Math.abs(middle(b) - middle(out[0])) > OFF_LINE * size) break;
    out.push(b);
  }
  return out;
}

// True when a digit joined to the picture follows the last one: the number would come out short.
function hiddenDigit(p, last, size, digits) {
  const top = last ? last.y : Math.round(0.06 * size);
  const from = last ? last.x + last.w + 1 : Math.round(0.1 * size);
  const wiggle = Math.max(1, Math.round(0.02 * size));
  const reach = Math.round(GAP_MAX * size);
  for (const d of digits)
    for (let h = Math.round(0.17 * size); h <= Math.round(0.21 * size); h++) {
      const w = Math.round(d.aspect * h);
      for (let y = Math.max(0, top - wiggle); y <= top + wiggle; y++)
        for (let x = from; x <= from + reach; x++) {
          if (x + w > p.w || y + h > p.h) continue;
          if (likeness(shapeOf(p, { x, y, w, h }), d) >= HIDDEN) return true;
        }
    }
  return false;
}

// Something light on the line of the number, just before its first digit.
function lostDigit(p, first) {
  for (let y = first.y + 1; y < first.y + first.h - 1; y++) for (let x = Math.max(0, first.x - 5); x < first.x - 2; x++) if (p.px[y * p.w + x] > TRACE) return true;
  return false;
}

// n null = no number on the box. ok false = there is one, but it is not certain.
function readNumber(bgra, stride, x, y, size, digits = DIGITS) {
  const p = part(bgra, stride, x, y, size, NUMBER);
  const boxes = digitBoxes(p, size);
  const found = boxes.map((b) => bestDigit(shapeOf(p, b), digits));
  const end = found.findIndex((d) => d.score < NOT_DIGIT);
  const read = end < 0 ? found : found.slice(0, end);
  const hidden = hiddenDigit(p, boxes[read.length - 1], size, digits);
  if (!read.length) return { n: null, ok: !hidden, score: 0 };
  const sure = !hidden && !lostDigit(p, boxes[0]) && read[0].n !== 0 && read.every((d) => d.score >= MIN_DIGIT && d.lead >= MIN_LEAD);
  return { n: Number(read.map((d) => d.n).join('')), ok: sure, score: Math.min(...read.map((d) => d.score)) };
}

// 1 = no mark, 2 = II, 3 = III.
function readMark(bgra, stride, x, y, size) {
  const bars = blobs(part(bgra, stride, x, y, size, MARK)).filter((b) => b.h >= MARK_H[0] * size && b.h <= MARK_H[1] * size && b.w <= MARK_W * size);
  const row = bars.filter((b) => Math.abs(b.y - bars[0].y) <= 1);
  return row.length === 2 || row.length === 3 ? row.length : 1;
}

// Level written the same way on uncut gems: I to V. 0 = something else.
function readLevel(bgra, stride, x, y, size) {
  const tall = blobs(part(bgra, stride, x, y, size, MARK)).filter((b) => b.h >= MARK_H[0] * size && b.h <= MARK_H[1] * size);
  const row = tall.filter((b) => Math.abs(b.y - tall.at(-1).y) <= 1);
  const marks = row.map((b) => (b.w <= MARK_W * size ? 'I' : b.w >= 0.13 * size && b.w <= 0.25 * size ? 'V' : '?')).join('');
  return ['', 'I', 'II', 'III', 'IV', 'V'].indexOf(marks);
}

module.exports = { readNumber, readMark, readLevel, digitBoxes, shapeOf, part, blobs, NUMBER };
