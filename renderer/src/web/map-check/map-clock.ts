import { areaKind, isInsideMap } from './session-core';

export interface MapClock {
  areaId: string;
  seed: string | null;
  // Time of the trips already ended to this same instance.
  secs: number;
  // Start of the current trip; null while the player is out of the map or the game is closed.
  since: number | null;
  inside: boolean;
  // False: the area was read from an old log line and the game was not seen yet.
  seen: boolean;
}

export interface AreaEntry {
  areaId: string;
  seed: string | null;
  at: number;
  // False for the line read from the log when the app opens.
  live: boolean;
}

function stop(c: MapClock, now: number): MapClock {
  return c.since === null ? c : { ...c, secs: c.secs + Math.max(0, now - c.since) / 1000, since: null };
}

// Hideout, town or login: the time waits for a portal back to the same instance.
export function leaveMap(c: MapClock | null, now: number): MapClock | null {
  if (!c?.inside) return c;
  return c.seen ? { ...stop(c, now), inside: false } : null;
}

export function enterArea(c: MapClock | null, e: AreaEntry): MapClock | null {
  if (areaKind(e.areaId) !== 'map') return leaveMap(c, e.at);
  if (c?.inside && isInsideMap(e.areaId)) return c;
  if (c && e.seed && c.seed === e.seed && c.areaId === e.areaId) {
    // Already in it: back from the depths of an Abyss, or the log was read again.
    if (c.inside) return c;
    return { ...c, since: e.at, inside: true, seen: e.live };
  }
  return { areaId: e.areaId, seed: e.seed, secs: 0, since: e.at, inside: true, seen: e.live };
}

// Closing the game inside a map logs nothing, so the game window says when to stop.
export function followGame(c: MapClock | null, game: { missing: boolean; focused: boolean }, now: number): MapClock | null {
  if (!c?.inside) return c;
  if (game.missing) return c.seen ? stop(c, now) : null;
  if (!c.seen) return game.focused ? { ...c, seen: true } : c;
  return c.since === null ? { ...c, since: now } : c;
}

export function isRunning(c: MapClock | null): c is MapClock & { since: number } {
  return !!c && c.inside && c.seen && c.since !== null;
}
