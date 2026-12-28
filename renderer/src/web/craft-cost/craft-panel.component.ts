import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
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
  host: { '[class.mini]': 'view().mini' },
})
export class CraftPanelComponent {
  readonly view = input.required<CraftCostView>();
  // Local picture of a currency, by its English name.
  readonly icon = input.required<(key: string) => string>();
  readonly command = output<CraftCostCommand>();

  protected readonly unitIcon = UNIT_ICON;
  // Discarding asks once more.
  protected readonly sure = signal(false);

  // The overlay never takes the keyboard from the game: the amount is typed on these keys.
  protected readonly KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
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
  protected readonly field = signal<'had' | 'now'>('had');
  protected readonly had = signal('');
  // '' = not copied yet.
  protected readonly now = signal('');
  // The first key replaces the number that was there.
  private fresh = true;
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
      this.resized.emit();
    });
    effect(() => {
      this.asked();
      this.typed.set('');
      this.payer.set('');
    });
    effect(() => {
      this.view();
      this.sure.set(false);
    });
  }

  protected press(key: string): void {
    this.typed.update((v) => (v + key).replace(/^0+/, '').slice(0, 6));
  }

  protected edit(r: CraftCostView['rows'][number]): void {
    if (this.edited()?.id === r.id) return this.editing.set(null);
    this.editing.set({ id: r.id, had: r.had, now: r.now });
    this.had.set(String(r.had));
    this.now.set(r.now === null ? '' : String(r.now));
    this.pick(r.now === null ? 'had' : 'now');
  }

  protected pick(field: 'had' | 'now'): void {
    this.field.set(field);
    this.fresh = true;
  }

  protected write(key: string): void {
    const target = this.field() === 'had' ? this.had : this.now;
    const before = this.fresh ? '' : target();
    this.fresh = false;
    target.set(key && String(Number((before + key).slice(0, 6))));
  }

  protected save(): void {
    const r = this.edited();
    if (r && !this.editError()) this.cmd({ type: 'edit', id: r.id, had: Number(this.had()), now: this.now() === '' ? null : Number(this.now()) });
    this.editing.set(null);
  }

  protected cancel(): void {
    this.editing.set(null);
  }

  protected cmd(c: CraftCostCommand): void {
    this.command.emit(c);
  }
}
