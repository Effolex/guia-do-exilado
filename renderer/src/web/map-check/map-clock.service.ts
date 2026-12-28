import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { LogWatcherService } from '../background/log-watcher.service';
import { type MapClock, enterArea, followGame, leaveMap } from './map-clock';

// Time in the current map, for the capsule over the game. Only from Client.txt and whether the game window exists.
@Injectable({ providedIn: 'root' })
export class MapClockService {
  private log = inject(LogWatcherService);

  readonly clock = signal<MapClock | null>(null);

  constructor() {
    this.log.area$.subscribe((ev) => {
      const now = Date.now();
      // App opened in the middle of a map: the log says when the player went in.
      const logged = ev.initial && ev.time ? Date.parse(ev.time) : now;
      const at = logged <= now ? logged : now;
      this.clock.update((c) => enterArea(c, { areaId: ev.areaId, seed: ev.seed, at, live: !ev.initial }));
      this.followGame();
    });
    this.log.login$.subscribe(() => this.clock.update((c) => leaveMap(c, Date.now())));
    effect(() => {
      this.log.env();
      untracked(() => this.followGame());
    });
  }

  private followGame(): void {
    const env = this.log.env();
    // The placeholder status before the main process answers says nothing about the game.
    if (env.gameMissing === undefined) return;
    this.clock.update((c) => followGame(c, { missing: !!env.gameMissing, focused: env.focusDetection && env.poeFocused }, Date.now()));
  }
}
