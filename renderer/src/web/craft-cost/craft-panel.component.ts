import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { bridge } from '../background/bridge';
import type { CraftCostCommand, CraftCostView } from '../background/models';
import { TPipe } from '../i18n/i18n';
import { UNIT_ICON } from '../stash-prices/stash-art';
import { IconComponent } from '../ui/icon.component';

type Row = CraftCostView['rows'][number];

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
  // What was bought, as copied until the player corrects it.
  protected readonly amount = signal('');
  protected readonly purchase = computed(() => {
    const p = this.view().purchase;
    const row = p && this.view().rows.find((r) => r.id === p.id);
    return p && row ? { row, n: p.n } : null;
  });
  // Less than what already left this stack.
  protected readonly badAmount = computed(() => {
    const p = this.purchase();
    return !!p && (Number(this.amount()) <= 0 || p.row.had - p.n + Number(this.amount()) < p.row.paid);
  });
  private readonly asked = computed(() => [...this.view().paying, this.purchase()?.row.id, this.purchase()?.n, this.purchase()?.row.had].join());
  // Everything recorded: what the reading of the tabs saved and what was copied by hand. Once saved, only what was counted.
  protected readonly entries = computed<Row[]>(() => {
    const { rows, shelf, phase } = this.view();
    if (phase === 'done') return rows;
    const read = shelf.map(({ n, ...s }) => rows.find((r) => r.id === s.id) ?? { ...s, had: n, bought: 0, paid: 0, now: null, spent: null, wait: false });
    return [...read, ...rows.filter((r) => !shelf.some((s) => s.id === r.id))];
  });
  protected readonly payers = computed(() => this.view().paying.flatMap((id) => this.entries().find((r) => r.id === id) ?? []));
  protected readonly left = computed(() => {
    const r = this.payers().find((p) => p.id === this.payer());
    return r ? r.had - r.paid : null;
  });
  protected readonly tooMuch = computed(() => this.left() !== null && Number(this.typed()) > this.left()!);
  protected readonly canPay = computed(() => this.left() !== null && Number(this.typed()) > 0 && !this.tooMuch() && !this.badAmount());

  // The currency clicked in the list: the only one shown in full, to be corrected by hand. It closes by itself when a copy changes it.
  private readonly editing = signal<{ id: string; had: number; bought: number; now: number | null } | null>(null);
  protected readonly edited = computed(() => {
    const e = this.editing();
    return (e && !this.payers().length && this.entries().find((r) => r.id === e.id && r.had === e.had && r.bought === e.bought && r.now === e.now)) || null;
  });
  // At the start, without the purchases.
  protected readonly start = signal('');
  protected readonly bought = signal('');
  // '' = not copied yet.
  protected readonly now = signal('');
  protected readonly editError = computed(() => {
    const r = this.edited();
    if (!r) return '';
    if (this.start() === '' || (this.now() === '' && this.view().phase === 'done')) return 'craftcost.edit.missing';
    const left = Number(this.start()) + Number(this.bought()) - r.paid;
    return left < 0 || Number(this.now()) > left ? 'craftcost.edit.max' : '';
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
      this.amount.set(untracked(() => String(this.purchase()?.n ?? '')));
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
  protected async type(field: 'pay' | 'amount' | 'start' | 'bought' | 'now'): Promise<void> {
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
    if (this.canPay()) this.cmd({ type: 'pay', id: this.payer(), n: Number(this.typed()), ...this.fixed() });
    // Enter on what was bought goes on to the payment.
    else if (this.payer() && !this.badAmount()) void this.type('pay');
  }

  protected skip(): void {
    this.cmd({ type: 'pay-skip', ...this.fixed() });
  }

  private readonly fixed = (): { bought?: number } => (this.purchase() ? { bought: Number(this.amount()) } : {});

  // The keyboard stays in the game until a field is clicked.
  protected open(r: Row): void {
    this.stop();
    if (this.edited()?.id === r.id) return this.editing.set(null);
    this.editing.set({ id: r.id, had: r.had, bought: r.bought, now: r.now });
    this.start.set(String(r.had - r.bought));
    this.bought.set(String(r.bought));
    this.now.set(r.now === null ? '' : String(r.now));
  }

  protected save(): void {
    const r = this.edited();
    if (!r || this.editError()) return;
    this.cmd({ type: 'edit', id: r.id, start: Number(this.start()), bought: Number(this.bought()), now: this.now() === '' ? null : Number(this.now()) });
    this.editing.set(null);
  }

  protected cancel(): void {
    this.editing.set(null);
  }

  protected cmd(c: CraftCostCommand): void {
    this.command.emit(c);
  }
}
