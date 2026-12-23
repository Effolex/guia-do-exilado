import { Injectable, computed, inject, signal } from '@angular/core';
import { bridge } from '../background/bridge';
import { ConfigService, defaultHotkeys } from '../background/config.service';
import { LogWatcherService } from '../background/log-watcher.service';
import { isLayoutKey } from '../ui/key-label';
import { assignHotkeys } from '../ui/hotkey-swap';
import { hotkeyState, type HotkeyId, type HotkeyState } from '../ui/hotkey-state';
import { hasConflict, hotkeyColumns } from './help-hotkeys';

@Injectable()
export class HelpKeysService {
  private cfg = inject(ConfigService);
  private log = inject(LogWatcherService);
  private readonly defaults = defaultHotkeys();
  private readonly experimental = signal(false);
  private readonly conflicts = computed(() => this.log.env().hotkeyConflicts ?? []);

  readonly columns = computed(() => hotkeyColumns(this.experimental()));

  constructor() {
    void bridge.rewardsScan.available().then((on) => this.experimental.set(on === true), () => undefined);
  }

  state(id: HotkeyId): HotkeyState {
    return hotkeyState(this.cfg.config(), id).state;
  }

  // Why the key does not work, as an i18n key ('' = it works).
  problem(ids: readonly HotkeyId[]): string {
    const bad = ids.find((id) => this.refused(id));
    if (!bad) return '';
    return isLayoutKey(this.cfg.config().hotkeys[bad]) ? 'help.hk.symbol' : 'help.hk.refused';
  }

  changed(ids: readonly HotkeyId[]): boolean {
    const hotkeys = this.cfg.config().hotkeys;
    return ids.some((id) => (hotkeys[id] ?? '').toLowerCase() !== (this.defaults[id] ?? '').toLowerCase());
  }

  restore(ids: readonly HotkeyId[]): void {
    const hotkeys = this.cfg.config().hotkeys as unknown as Record<string, string>;
    this.cfg.patch('hotkeys', assignHotkeys(hotkeys, ids.map((id) => [id, this.defaults[id] ?? ''])) as never);
  }

  restoreAll(): void {
    this.cfg.patch('hotkeys', defaultHotkeys());
  }

  firstRefused(): HotkeyId | undefined {
    return (Object.keys(this.cfg.config().hotkeys) as HotkeyId[]).find((id) => this.refused(id));
  }

  private refused(id: HotkeyId): boolean {
    return hasConflict(this.cfg.config().hotkeys[id] ?? '', this.conflicts());
  }
}
