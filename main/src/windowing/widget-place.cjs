'use strict';

// Alarm and note capsules grow under the mouse: the anchor is the edge that never moves (the one nearest to the screen's side).
function anchorFrom(bounds, area) {
  const right = bounds.x + bounds.width / 2 > area.x + area.width / 2;
  return { x: right ? bounds.x + bounds.width : bounds.x, y: bounds.y, right };
}

function boundsFrom(anchor, size) {
  return { x: anchor.right ? anchor.x - size.width : anchor.x, y: anchor.y, width: size.width, height: size.height };
}

const within = (v, min, max) => Math.max(min, Math.min(v, Math.max(min, max)));

function clampRect(b, area) {
  return { ...b, x: Math.round(within(b.x, area.x, area.x + area.width - b.width)), y: Math.round(within(b.y, area.y, area.y + area.height - b.height)) };
}

// A capsule that closes as the drag starts gets smaller: it moves to stay under the mouse.
function keepUnder(anchor, size, point) {
  const b = boundsFrom(anchor, size);
  const dx = point.x - within(point.x, b.x, b.x + b.width - 1);
  const dy = point.y - within(point.y, b.y, b.y + b.height - 1);
  return { ...anchor, x: anchor.x + dx, y: anchor.y + dy };
}

// Positions saved before the capsules are the top left corner of a fixed-width window.
function readAnchor(saved, oldWidth, areaOf) {
  if (!saved || !Number.isFinite(saved.x) || !Number.isFinite(saved.y)) return null;
  if (typeof saved.right === 'boolean') return { x: saved.x, y: saved.y, right: saved.right };
  const old = { x: saved.x, y: saved.y, width: oldWidth, height: 1 };
  return anchorFrom(old, areaOf(old));
}

function cleanSize(width, height) {
  const fit = (v, min, max, fallback) => Math.max(min, Math.min(max, Math.round(Number(v)) || fallback));
  return { width: fit(width, 40, 700, 160), height: fit(height, 40, 900, 58) };
}

module.exports = { anchorFrom, boundsFrom, clampRect, keepUnder, readAnchor, cleanSize };
