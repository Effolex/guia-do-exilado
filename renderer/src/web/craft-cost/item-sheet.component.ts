import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TPipe } from '../i18n/i18n';
import { tierTone } from '../ui/mod-row';
import { itemBlocks, itemHead } from './craft-cost';

// A copied item written out: name, base and modifiers. Used by the craft history and by the purchases.
@Component({
  selector: 'app-item-sheet',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './item-sheet.component.html',
  styleUrls: ['../tools/tool-panels.scss', './item-sheet.component.scss'],
})
export class ItemSheetComponent {
  readonly text = input.required<string>();
  // The item to compare with: lines it does not have are marked.
  readonly other = input('');
  readonly label = input('');
  readonly isNew = input(false);

  protected readonly tierTone = tierTone;
  protected readonly head = computed(() => itemHead(this.text()));
  protected readonly blocks = computed(() => itemBlocks(this.text(), this.other() || this.text()));
}
