'use strict';
// Reads the picture off Electron's main thread; the icons stay ready here between readings.
const { parentPort } = require('node:worker_threads');
const { decodePng } = require('../rewards-scan/icon-png.cjs');
const { templateOf, readInventory, readStash, readTab } = require('./screen-read.cjs');

let templates = [];

function prepare(icons) {
  templates = icons.flatMap((i) => {
    const png = decodePng(Buffer.from(i.png.buffer, i.png.byteOffset, i.png.byteLength));
    return (png && templateOf({ name: i.name, icon: i.rel, ...png })) ?? [];
  });
}

parentPort.on('message', (msg) => {
  try {
    if (msg.icons) prepare(msg.icons);
    if (!templates.length) throw new Error('no icons');
    const px = new Uint8Array(msg.bgra);
    // An ordinary tab is known by its grid; without it, the special tab chosen in the overlay.
    const result = msg.slots ? (readTab(px, msg.w, msg.h, msg.bandX, templates) ?? readStash(px, msg.w, msg.h, msg.slots, templates)) : readInventory(px, msg.w, msg.h, msg.bandX, templates);
    parentPort.postMessage({ id: msg.id, result });
  } catch (err) {
    parentPort.postMessage({ id: msg.id, error: String(err?.message || err) });
  }
});
