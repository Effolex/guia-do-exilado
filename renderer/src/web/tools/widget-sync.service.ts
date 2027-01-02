import { Injectable, computed, effect, inject } from '@angular/core';
import { bridge } from '../background/bridge';
import { ConfigService } from '../background/config.service';
import { DataService } from '../background/data.service';
import { I18n } from '../i18n/i18n';
import { isRunning } from '../map-check/map-clock';
import { MapClockService } from '../map-check/map-clock.service';
import { MapHaulService } from '../map-check/map-haul.service';
import { MapTrackerService } from '../map-check/map-tracker.service';
import type { WidgetSnapshot } from '../background/models';
import { ToolsService, clock, hhmm } from './tools.service';

// The main window owns the alarms, the notes and the map time; this publishes what the overlays show and runs their buttons.
@Injectable({ providedIn: 'root' })
export class WidgetSyncService {
  private tools = inject(ToolsService);
  private i18n = inject(I18n);
  private cfg = inject(ConfigService);
  private data = inject(DataService);
  private maps = inject(MapTrackerService);
  private mapClock = inject(MapClockService);
  private haul = inject(MapHaulService);

  private readonly mapTimer = computed<WidgetSnapshot['mapTimer']>(() => {
    const haul = this.haul.view();
    const split = this.haul.split();
    // Counting currency shows the capsule even with the map time turned off.
    if (this.cfg.config().sessions?.mapTimer === false) return haul?.on ? { run: null, haul, split } : null;
    const c = this.mapClock.clock();
    if (!isRunning(c)) return { run: null, haul, split };
    // Some endgame areas are not in the map list.
    const map = this.maps.mapOf(c.areaId);
    return { run: { name: map ? this.data.gameName(map.name, 'areas') : this.i18n.t('widget.currentMap'), secs: c.secs, since: c.since }, haul, split };
  });

  // Only changes when the text changes (the clock ticks 4x per second).
  private readonly snapshot = computed<WidgetSnapshot>(
    () => ({
      alarmOverlay: this.tools.overlay() && !this.tools.overlayClosed(),
      alarms: this.tools.alarms().map((a) => {
        const left = this.tools.leftOf(a);
        return {
          id: a.id,
          label: a.label || clock(a.total),
          time: a.state === 'ringing' ? this.i18n.t('tools.done') : a.at && a.endsAt !== null ? hhmm(a.endsAt) : clock(left),
          state: a.state,
          pct: Math.round(this.tools.pctOf(a)),
          at: !!a.at,
          detail: a.state !== 'ringing' ? '' : this.tools.ringDetail(a),
        };
      }),
      notes: this.tools
        .notes()
        .filter((n) => n.pinned)
        .map((n) => ({ id: n.id, title: n.title.trim(), text: n.text, icon: n.icon || 'edit', open: !!n.open, tasks: n.tasks ?? [] })),
      mapTimer: this.mapTimer(),
    }),
    { equal: (x, y) => JSON.stringify(x) === JSON.stringify(y) },
  );

  constructor() {
    effect(() => bridge.widgets.sendState(this.snapshot()));
    bridge.widgets.onRequestState(() => bridge.widgets.sendState(this.snapshot()));
    bridge.widgets.onCommand((cmd) => {
      switch (cmd.type) {
        case 'alarm-pause':
          this.tools.pauseAlarm(cmd.id);
          break;
        case 'alarm-resume':
          this.tools.resumeAlarm(cmd.id);
          break;
        case 'alarm-restart':
          this.tools.restartAlarm(cmd.id);
          break;
        case 'alarm-snooze':
          this.tools.snoozeAlarm(cmd.id);
          break;
        case 'alarm-remove':
          this.tools.removeAlarm(cmd.id);
          break;
        case 'alarm-close':
          this.tools.overlayClosed.set(true);
          break;
        case 'map-timer-close':
          void this.cfg.patch('sessions', { mapTimer: false });
          break;
        case 'haul-undo':
          this.haul.undo();
          break;
        case 'haul-start':
          this.haul.start();
          break;
        case 'haul-read':
          this.haul.read(false);
          break;
        case 'haul-own':
          this.haul.read(true);
          break;
        case 'haul-split':
          this.haul.toggleSplit();
          break;
        case 'haul-stop':
          this.haul.stop();
          break;
        case 'note-open':
          this.tools.toggleOpen(cmd.id);
          break;
        case 'note-unpin':
          this.tools.togglePin(cmd.id);
          break;
        case 'note-task':
          this.tools.toggleTask(cmd.id, cmd.taskId);
          break;
      }
    });
  }
}
