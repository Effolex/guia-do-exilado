import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { CraftDataService } from '../craft/craft-data.service';
import { MacrosComponent } from '../macros/macros.component';
import { AlarmsComponent } from '../alarms/alarms.component';
import { CraftComponent } from '../craft/craft.component';
import { NotesComponent } from '../notes/notes.component';
// --- slot: anoints --- (import the Anoints tab component here and add it to `imports`)
import { AnointsComponent } from '../anoints/anoints.component';
// --- slot: live ---
import { LiveSearchComponent } from '../live-search/live-search.component';
import { ClassWheelComponent } from '../class-wheel/class-wheel.component';

// --- slot: anoints --- (add 'anoints' to Tab and TAB_IDS)
type Tab = 'alarm' | 'notes' | 'macros' | 'craft' | 'anoints' | 'live' | 'wheel';
const TAB_IDS: Tab[] = ['macros', 'craft', 'anoints', 'live', 'alarm', 'notes', 'wheel'];

@Component({
  selector: 'app-tools',
  imports: [AlarmsComponent, CraftComponent, NotesComponent, MacrosComponent, AnointsComponent, LiveSearchComponent, ClassWheelComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tools.component.html',
  styleUrl: './tools.component.scss',
})
export class ToolsComponent {
  protected readonly tab = signal<Tab>('macros');

  constructor() {
    const router = inject(Router);
    // Craft icons and prices start loading here (Craft is usually the next tab).
    inject(CraftDataService).loadPrices();
    inject(ActivatedRoute)
      .queryParamMap.pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((p) => {
        const t = p.get('tab');
        // Old ?tab=pob links go to the Upgrader tab, keeping ?sub=.
        if (t === 'pob') {
          const sub = p.get('sub');
          void router.navigate(['/upgrader'], { queryParams: sub ? { sub } : {}, replaceUrl: true });
          return;
        }
        // No ?tab= is Macros, the same screen the side menu marks.
        this.tab.set(t && TAB_IDS.includes(t as Tab) ? (t as Tab) : 'macros');
      });
  }
}
