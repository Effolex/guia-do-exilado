// Usage: npm run test:map-timer
// Time in the current map: how it counts across portals (map-clock.ts) and when its capsule is on screen (widgets.cjs).
import { collector, installTsHarness, requireMain } from './fixtures/test-harness.mjs';
installTsHarness();
const { enterArea, followGame, isRunning, leaveMap } = await import('../renderer/src/web/map-check/map-clock.ts');

const { ok, same, done } = collector('tempo do mapa');
const T0 = 1_800_000_000_000;
const at = (s) => T0 + s * 1000;
const go = (c, areaId, seed, s, live = true) => enterArea(c, { areaId, seed, at: at(s), live });
const shown = (c, s) => (isRunning(c) ? c.secs + (at(s) - c.since) / 1000 : null);

// ---------- Portals ----------
{
  let c = go(null, 'mapsteppe', '1', 0);
  same(shown(c, 90), 90, 'conta desde a entrada');
  c = go(c, 'hideoutfelled', '9', 100);
  same(shown(c, 130), null, 'esconderijo: some');
  c = go(c, 'mapsteppe', '1', 160);
  same(shown(c, 170), 110, 'mesmo mapa pelo portal: continua de onde parou');
  c = go(c, 'g_endgame_town', '3', 200);
  c = go(c, 'mapsteppe', '2', 210);
  same(shown(c, 215), 5, 'mesmo nome em outra instância: começa do zero');
  c = go(c, 'mapmire', '4', 220);
  same(shown(c, 221), 1, 'outro mapa: começa do zero');
  same(shown(go(null, 'maphideoutcanal', '1', 0), 5), null, 'esconderijo com prefixo de mapa não conta');
  same(shown(go(null, 'mapvoidreliquary', '1', 0), 5), 5, 'mapa fora da lista também conta');
  same(shown(go(null, 'conquerors_noblecemetery_endgame', '1', 0), 5), 5, 'mapa da liga Conquerors conta');
  same(shown(go(null, 'conquerors_castle_maraketh', '1', 0), 5), 5, 'castelo da liga conta');
  same(shown(go(null, 'conquerors_noblecemetery', '1', 0), 5), null, 'o mesmo lugar na campanha não');
  same(shown(go(null, 'mapsteppe', '1', 0), 4000), 4000, 'mais de uma hora no mapa não zera');
}
{
  let c = go(null, 'mapsteppe', '1', 0);
  c = go(c, 'abyss_depths1', '7', 50);
  same(shown(c, 60), 60, 'abismo: segue no tempo do mapa');
  c = go(c, 'mapsteppe', '1', 80);
  same(shown(c, 90), 90, 'volta do abismo: nada se perde');
  same(leaveMap(c, at(100)).secs, 100, 'tela de login guarda o tempo');
}

// ---------- Game closed ----------
{
  const on = { missing: false, focused: true };
  let c = go(null, 'mapsteppe', '1', 0);
  c = followGame(c, { missing: true, focused: false }, at(60));
  same(shown(c, 500), null, 'jogo fechado: some');
  c = leaveMap(c, at(600));
  c = go(c, 'mapsteppe', '1', 700);
  same(shown(c, 710), 70, 'tempo com o jogo fechado não entra');
  c = followGame(followGame(c, { missing: true, focused: false }, at(720)), on, at(730));
  same(shown(c, 735), 85, 'janela do jogo de volta sem linha nova no log: segue contando');
  ok(followGame(c, on, at(740)) === c, 'nada mudou: mesmo objeto, sem redesenhar');
}

// ---------- App opened in the middle of a map ----------
{
  let c = go(null, 'mapsteppe', '1', 0, false);
  same(shown(c, 300), null, 'área antiga do log: espera ver o jogo');
  same(followGame(c, { missing: true, focused: false }, at(300)), null, 'jogo fechado: a área antiga é descartada');
  c = followGame(c, { missing: false, focused: true }, at(300));
  same(shown(c, 300), 300, 'jogo aberto: conta desde a entrada registrada no log');
  same(shown(go(c, 'mapsteppe', '1', 0, false), 310), 310, 'log lido de novo não reinicia');
  same(leaveMap(go(null, 'mapsteppe', '1', 0, false), at(9000)), null, 'login depois da área: descartada');
}

// ---------- The window ----------
{
  const wins = [];
  const ipc = {};
  class BrowserWindow {
    constructor(o) {
      this.o = o;
      this.dead = false;
      this.webContents = { on() {}, sendInputEvent() {} };
      wins.push(this);
    }
    static getFocusedWindow() {
      return null;
    }
    setAlwaysOnTop() {}
    loadURL() {}
    on() {}
    setBounds() {}
    isDestroyed() {
      return this.dead;
    }
    destroy() {
      this.dead = true;
    }
  }
  const area = { x: 0, y: 0, width: 1920, height: 1080 };
  const screen = { getPrimaryDisplay: () => ({ bounds: area }), getDisplayMatching: () => ({ bounds: area }) };
  const shared = { quitting: false, widgetWins: {}, lastFg: { available: true, poeFocused: true } };
  const calls = [];
  const widgets = requireMain('windowing/widgets.cjs', {
    electron: { BrowserWindow, screen, ipcMain: { on: (ch, fn) => (ipc[ch] = fn) } },
    real: ['windowing/widget-place.cjs'],
    stubs: {
      'app/shared.cjs': shared,
      'windowing/zoom.cjs': { kindZoom: () => 1, applyZoom() {} },
      'windowing/game-place.cjs': { uiArea: (b) => b },
      'windowing/overlays.cjs': { overlayUrl: (h) => h, send() {} },
      'windowing/overlay-show.cjs': { showOverlay: () => calls.push('show'), hideOverlay: () => calls.push('hide') },
    },
  });
  widgets.registerWidgetIpc();
  const state = (mapTimer) => ipc['widgets:state']({}, { alarmOverlay: true, alarms: [], notes: [], mapTimer });
  const run = { name: 'Steppe', secs: 0, since: T0 };
  state({ run: null });
  same([wins.length, widgets.widgetHasContent('maptimer')], [0, false], 'fora de mapa: nenhuma janela');
  state({ run });
  same([wins.length, calls.splice(0)], [1, ['show']], 'entrou no mapa: aparece');
  ok(wins[0].o.focusable === false, 'não tira o foco do jogo');
  ok(wins[0].o.x >= 0 && wins[0].o.x + wins[0].o.width <= 1920, 'posição inicial dentro da tela');
  widgets.evalWidgets({ available: true, poeFocused: false });
  same(calls.splice(0), ['hide'], 'outro programa na frente: some');
  widgets.evalWidgets({ available: true, poeFocused: true });
  state({ run: null });
  same([calls.splice(0), wins[0].dead], [['show', 'hide'], false], 'saiu do mapa: some, com a janela pronta para o próximo');
  state({ run });
  same([calls.splice(0), wins.length], [['show'], 1], 'próximo mapa: a mesma janela');
  state({ run: null, haul: { on: true } });
  same([calls.splice(0), wins.length], [[], 1], 'contando currency no esconderijo: continua na tela');
  state(null);
  ok(wins[0].dead, 'desligado: a janela fecha');
}
done();
