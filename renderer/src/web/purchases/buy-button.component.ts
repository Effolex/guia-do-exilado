import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { bridge } from '../background/bridge';
import { DataService } from '../background/data.service';
import { IconsService } from '../background/icons.service';
import { I18n, TPipe } from '../i18n/i18n';
import { ItemInfoState } from '../item-check/item-info.state';
import { IconComponent } from '../ui/icon.component';
import { askingPrice, payPicture, sameCopy } from './purchase';

// Only on items whose copied text has the seller's price.
@Component({
  selector: 'app-buy-button',
  imports: [TPipe, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './buy-button.component.html',
  styleUrl: './buy-button.component.scss',
})
export class BuyButtonComponent {
  private icons = inject(IconsService);
  private data = inject(DataService);
  private i18n = inject(I18n);
  protected readonly state = inject(ItemInfoState);

  protected readonly price = computed(() => {
    const p = askingPrice(this.state.raw());
    if (!p) return null;
    const { icon, name } = payPicture(p.currency, (n) => this.icons.get(n));
    return { ...p, icon, name: this.data.gameName(name), n: p.amount.toLocaleString(this.i18n.locale()) };
  });

  // Purchase made on this card: a second click takes it back.
  protected readonly added = signal('');
  // The same text was added from an earlier copy.
  protected readonly before = signal(false);
  protected readonly failed = signal(false);
  private busy = false;
  private turn = 0;

  constructor() {
    effect(() => {
      this.state.shown();
      void this.start(this.state.raw());
    });
  }

  private async start(text: string): Promise<void> {
    const turn = ++this.turn;
    this.busy = false;
    this.added.set('');
    this.before.set(false);
    this.failed.set(false);
    if (!askingPrice(text)) return;
    const list = await bridge.purchases.list().catch(() => []);
    if (turn === this.turn && !this.added()) this.before.set(list.some((p) => sameCopy(p.text, text)));
  }

  protected async toggle(): Promise<void> {
    const price = askingPrice(this.state.raw());
    if (!price || this.busy) return;
    const turn = this.turn;
    this.busy = true;
    const id = this.added();
    const saved = id ? await bridge.purchases.remove(id).catch(() => false) : await bridge.purchases.add({ text: this.state.raw(), ...price }).catch(() => '');
    // Another item was copied meanwhile.
    if (turn !== this.turn) return;
    this.busy = false;
    this.failed.set(!saved);
    if (saved) this.added.set(typeof saved === 'string' ? saved : '');
  }
}
