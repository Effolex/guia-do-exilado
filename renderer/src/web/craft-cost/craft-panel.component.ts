import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { bridge } from '../background/bridge';
import type { CraftCostCommand, CraftCostView } from '../background/models';
import { TPipe } from '../i18n/i18n';
import { UNIT_ICON } from '../stash-prices/stash-art';
import { IconComponent } from '../ui/icon.component';

// The craft being recorded, beside the stash prices (F7).
@Component({
  selector: 'app-craft-panel',
  imports: [TPipe, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './craft-panel.component.html',
  styleUrl: './craft-panel.component.scss',
  host: { '[class.mini]': 'view().mini', '(document:click)': 'clicked($event)', '(window:blur)': 'typing.set(false)' },
})
export class CraftPanelComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly view = input.required<CraftCostView>();
  // Local picture of a currency, by its English name.
  readonly icon = input.required<(key: string) => string>();
  readonly command = output<CraftCostCommand>();

  protected readonly unitIcon = UNIT_ICON;
  // Discarding asks once more.
  protected readonly sure = signal(false);

  // The panel has the keyboard. Only a click on a field, or on what leads to one, takes it from the game.
  protected readonly typing = signal(false);
  // Windows kept the keyboard in the game.
  protected readonly refused = signal(false);
  protected readonly typed = signal('');
  protected readonly payer = signal('');
  private readonly asked = computed(() => this.view().paying.join());
  protected readonly payers = computed(() => this.view().rows.filter((r) => this.view().paying.includes(r.id)));
  protected readonly left = computed(() => {
    const r = this.payers().find((p) => p.id === this.payer());
    return r ? r.had - r.paid : null;
  });
  protected readonly tooMuch = computed(() => this.left() !== null && Number(this.typed()) > this.left()!);
  protected readonly canPay = computed(() => this.left() !== null && Number(this.typed()) > 0 && !this.tooMuch());

  // Correcting a row by hand. It closes by itself when a copy changes that row.
  private readonly editing = signal<{ id: string; had: number; now: number | null } | null>(null);
  protected readonly edited = computed(() => {
    const e = this.editing();
    return (e && !this.payers().length && this.view().rows.find((r) => r.id === e.id && r.had === e.had && r.now === e.now)) || null;
  });
  protected readonly had = signal('');
  // '' = not copied yet.
  protected readonly now = signal('');
  protected readonly editError = computed(() => {
    const r = this.edited();
    if (!r) return '';
    if (this.had() === '' || (this.now() === '' && this.view().phase === 'done')) return 'craftcost.edit.missing';
    return Number(this.had()) < r.paid || Number(this.now()) > Number(this.had()) - r.paid ? 'craftcost.edit.max' : '';
  });
  // The panel changed size on its own: the overlay has to measure it again.
  readonly resized = output<void>();

  constructor() {
    effect(() => {
      this.edited();
      this.refused();
      this.resized.emit();
    });
    effect(() => {
      this.asked();
      this.typed.set('');
      // Only one: nothing to choose.
      this.payer.set(untracked(() => (this.payers().length === 1 ? this.payers()[0].id : '')));
    });
    // The fields are gone: the keyboard goes back to the game.
    effect(() => {
      if (!this.payers().length && !this.edited()) untracked(() => this.stop());
    });
    effect(() => {
      this.view();
      this.sure.set(false);
    });
  }

  protected readonly digits = (ev: Event): string => {
    const el = ev.target as HTMLInputElement;
    return (el.value = el.value.replace(/\D/g, '').slice(0, 6));
  };

  // Typing opens only once the window has the keyboard: until then the keys would go to the game.
  protected async type(field: 'pay' | 'had' | 'now'): Promise<void> {
    if (this.typing()) return this.select(field);
    const got = await bridge.stash.focus().catch(() => false);
    this.refused.set(!got);
    if (!got) return;
    if (!this.payers().length && !this.edited()) return bridge.stash.blur();
    this.typing.set(true);
    // After the field is drawn and unlocked.
    setTimeout(() => this.select(field), 0);
  }

  private select(field: string): void {
    const el = this.host.nativeElement.querySelector<HTMLInputElement>(`input[data-f="${field}"]`);
    if (!el || document.activeElement === el) return;
    el.focus();
    el.select();
  }

  protected stop(ev?: Event): void {
    ev?.preventDefault();
    this.refused.set(false);
    if (!this.typing()) return;
    this.typing.set(false);
    (document.activeElement as HTMLElement | null)?.blur();
    bridge.stash.blur();
  }

  // Any other click in the overlay ends the typing.
  protected clicked(ev: Event): void {
    if (this.typing() && !(ev.target as Element).closest?.('[data-typing]')) this.stop();
  }

  protected pick(id: string): void {
    this.payer.set(id);
    void this.type('pay');
  }

  protected pay(): void {
    if (this.canPay()) this.cmd({ type: 'pay', id: this.payer(), n: Number(this.typed()) });
  }

  protected edit(r: CraftCostView['rows'][number]): void {
    if (this.edited()?.id === r.id) return this.editing.set(null);
    this.editing.set({ id: r.id, had: r.had, now: r.now });
    this.had.set(String(r.had));
    this.now.set(r.now === null ? '' : String(r.now));
    void this.type(r.now === null ? 'had' : 'now');
  }

  protected save(): void {
    const r = this.edited();
    if (!r || this.editError()) return;
    this.cmd({ type: 'edit', id: r.id, had: Number(this.had()), now: this.now() === '' ? null : Number(this.now()) });
    this.editing.set(null);
  }

  protected cancel(): void {
    this.editing.set(null);
  }

  protected cmd(c: CraftCostCommand): void {
    this.command.emit(c);
  }
}
