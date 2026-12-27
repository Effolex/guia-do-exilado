'use strict';
// Name of the account signed in on the trade site, read from its own account page and saved in the settings when none is there.
// Only the name is read: no cookie, token or password. A Cloudflare check is never solved here: the read gives up and tries later.
const shared = require('../app/shared.cjs');
const { dlog, logUrl } = require('../app/debug-log.cjs');
const { SITE, SITE_HOST_RE } = require('./trade-site.cjs');

const ACCOUNT_URL = `${SITE}/my-account`;
const LOAD_TIMEOUT_MS = 20 * 1000;
const POLL_MS = 1000;
// A page that did not show the name is not asked again soon (a new sign-in asks at once).
const RETRY_MS = 30 * 60 * 1000;
const NAME_RE = /^[^\s#/\\<>"']{2,40}#\d{4}$/u;
const MAX_FOUND = 50;

// Links to profiles and short texts written like "Name#1234", from the page itself.
const FIND_JS = `(() => {
  const links = [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).filter((h) => /\\/(view-)?profile\\/[^/?#]+/i.test(h));
  const texts = [];
  const walk = document.createTreeWalker(document.body || document, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n && texts.length < ${MAX_FOUND}; n = walk.nextNode()) {
    // Name and number may be separate elements side by side.
    for (const t of [n.data, n.parentElement?.parentElement?.textContent]) if (t && t.length <= 60 && /#\\d{4}\\s*$/.test(t)) texts.push(t);
  }
  const apis = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(location.origin) && /\\/api\\//.test(u));
  return { links: links.slice(0, ${MAX_FOUND}), texts, apis: apis.slice(0, 20) };
})()`;

// Two different names on the page: no way to tell which one is the player's, so none is used.
function pickAccount(found) {
  const names = new Map();
  const add = (raw) => {
    const name = String(raw).trim().replace(/\s+#/, '#');
    if (NAME_RE.test(name)) names.set(name.toLowerCase(), name);
  };
  for (const t of Array.isArray(found?.texts) ? found.texts : []) add(t);
  for (const href of Array.isArray(found?.links) ? found.links : []) {
    const m = /\/(?:view-)?profile\/([^/?#]+)/i.exec(String(href));
    if (!m) continue;
    try {
      // Links write "Name-1234" (or "Name%231234").
      const name = decodeURIComponent(m[1]).replace(/-(\d{4})$/, '#$1');
      if (!names.has(name.toLowerCase())) add(name);
    } catch {
      /* broken link */
    }
  }
  return names.size === 1 ? [...names.values()][0] : '';
}

function isSitePage(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && SITE_HOST_RE.test(u.hostname);
  } catch {
    return false;
  }
}

let win = null;
const isAccountContents = (wc) => !!win && !win.isDestroyed() && win.webContents === wc;

async function readName(session) {
  const { BrowserWindow } = require('electron');
  const w = new BrowserWindow({
    show: false,
    width: 1000,
    height: 760,
    webPreferences: { session, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  win = w;
  const wc = w.webContents;
  wc.setAudioMuted(true);
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  const guard = (ev, url) => {
    if (!isSitePage(url)) ev.preventDefault();
  };
  wc.on('will-navigate', guard);
  wc.on('will-redirect', guard);
  let last = null;
  let page = '';
  try {
    void w.loadURL(ACCOUNT_URL).catch(() => {});
    const until = Date.now() + LOAD_TIMEOUT_MS;
    while (Date.now() < until) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      if (w.isDestroyed()) break;
      page = wc.getURL();
      if (!isSitePage(page) || wc.isLoadingMainFrame()) continue;
      // A page stuck on the site must not hold the read past its time.
      last = (await Promise.race([wc.executeJavaScript(FIND_JS, true).catch(() => null), new Promise((r) => setTimeout(r, POLL_MS * 3, null))])) ?? last;
      const name = pickAccount(last);
      if (name) return name;
    }
  } finally {
    if (!w.isDestroyed()) w.destroy();
    if (win === w) win = null;
  }
  // Counts and addresses only, never a name: enough to fix the read when the site changes.
  const safeUrl = (u) => logUrl(u).replace(/[^/]+(?:-|#|%23)\d{4}$/i, '~');
  dlog('trade login: nome da conta não encontrado', { page: safeUrl(page), links: last?.links?.length ?? -1, texts: last?.texts?.length ?? -1, apis: [...new Set((last?.apis ?? []).map(safeUrl))] });
  return '';
}

const savedName = () => String(shared.config?.price?.accountName || '').trim();

// A name typed by the player is never replaced.
function saveName(name) {
  if (!shared.config || savedName()) return false;
  shared.config = { ...shared.config, price: { ...(shared.config.price || {}), accountName: name } };
  shared.configStore?.write(shared.config);
  require('../windowing/overlays.cjs').broadcastConfig();
  dlog('trade login: nome da conta preenchido nas configurações');
  return true;
}

let running = null;
let triedAt = 0;

function forgetTry() {
  triedAt = 0;
}

// One hidden page load, only while the settings have no name; `stillSignedIn` is asked again before saving.
function fillAccount(session, stillSignedIn, read = readName) {
  if (running) return running;
  if (savedName() || (triedAt && Date.now() - triedAt < RETRY_MS)) return Promise.resolve(false);
  // Shares the login check's limit and waits out a block of the site.
  if (shared.trade && !shared.trade.beginAuthCheck()) return Promise.resolve(false);
  triedAt = Date.now();
  running = Promise.resolve()
    .then(() => read(session))
    .then((name) => !!name && stillSignedIn() && saveName(name))
    .catch((err) => {
      dlog('trade login: nome da conta sem resposta', { msg: String(err?.message || err).slice(0, 80) });
      return false;
    })
    .finally(() => (running = null));
  return running;
}

Object.assign(exports, { fillAccount, forgetTry, pickAccount, isAccountContents });
