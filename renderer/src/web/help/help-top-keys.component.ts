import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ConfigService } from '../background/config.service';
import { TPipe } from '../i18n/i18n';
import { HotkeyFieldComponent } from '../ui/hotkey-field.component';
import type { HotkeyId } from '../ui/hotkey-state';
import { IconComponent } from '../ui/icon.component';
import { TOP_HOTKEYS } from './help-hotkeys';
import { HelpKeysService } from './help-keys.service';

@Component({
  selector: 'app-help-top-keys',
  imports: [TPipe, IconComponent, HotkeyFieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (id of top; track id) {
      <div class="card tcard" [attr.data-hk]="id">
        @if (keys.changed([id])) {
          <button type="button" class="reset" (click)="keys.restore([id])" [title]="'help.resetOne' | t" [attr.aria-label]="'help.resetOne' | t"><app-icon name="undo" [size]="15" /></button>
        }
        @if (id === 'omnikey') {
          <input type="checkbox" class="toggle" [checked]="omnikeyOn()" (change)="toggleOmnikey($event)" [attr.aria-label]="'settings.omnikeyEnabled' | t" />
        }
        <b [class.off]="keys.state(id) === 'off'">{{ 'help.hk.' + id | t }}</b>
        @let note = noteOf(id);
        <small [class.warn]="note.warn">{{ note.text | t }}</small>
        <app-hotkey-field [name]="id" [label]="'help.hk.' + id | t" />
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(10.6rem, 1fr));
      gap: 0.6rem;
    }
    .tcard {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      margin: 0;
      padding: 0.65rem 0.4rem 0.75rem;
      text-align: center;
    }
    b {
      font-size: var(--fs-md);
      font-weight: 600;
      color: var(--title);
      &.off {
        color: var(--muted);
      }
    }
    small {
      margin-bottom: 5px;
      font-size: var(--fs-xs);
      color: var(--muted);
      &.warn {
        color: var(--danger);
      }
    }
    .toggle,
    .reset {
      position: absolute;
      top: 0.6rem;
    }
    .toggle {
      right: 0.6rem;
    }
    .reset {
      left: 0.6rem;
      padding: 2px;
      border: 0;
      background: none;
      color: var(--muted);
      line-height: 0;
      cursor: pointer;
      &:hover {
        color: var(--copper-2);
      }
    }
  `,
})
export class HelpTopKeysComponent {
  private cfg = inject(ConfigService);
  protected readonly keys = inject(HelpKeysService);
  protected readonly top = TOP_HOTKEYS;
  protected readonly omnikeyOn = computed(() => this.cfg.config().itemInfo.omnikey);

  protected noteOf(id: HotkeyId): { text: string; warn: boolean } {
    if (this.keys.state(id) === 'off') return { text: 'help.off', warn: false };
    const problem = this.keys.problem([id]);
    return problem ? { text: problem, warn: true } : { text: 'help.top.' + id, warn: false };
  }

  protected toggleOmnikey(ev: Event): void {
    this.cfg.patch('itemInfo', { omnikey: (ev.target as HTMLInputElement).checked });
  }
}
