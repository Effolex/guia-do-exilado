import { ChangeDetectionStrategy, Component, effect, inject, untracked } from '@angular/core';
import { PageHeadComponent, PageHeadTab } from '../ui/page-head.component';
import { AtlasComponent } from './atlas.component';
import { MapsCriteriaComponent } from './maps-criteria.component';
import { MapsSearchComponent } from './maps-search.component';
import { SessionsComponent } from './sessions.component';
import { SessionTrackerService } from './session-tracker.service';
import { MapsState, View, SEARCH_KEY } from './maps.state';

@Component({
  selector: 'app-maps',
  host: { '(document:pointerdown)': 'closePicker($event)', '(document:keydown.escape)': 'state.adding.set(null)' },
  imports: [PageHeadComponent, AtlasComponent, MapsCriteriaComponent, MapsSearchComponent, SessionsComponent],
  providers: [MapsState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './maps.component.html',
  styleUrl: './maps.component.scss',
})
export class MapsComponent {
  protected readonly state = inject(MapsState);

  protected readonly views: readonly (PageHeadTab & { id: View })[] = [
    { id: 'criteria', label: 'mp.tab.criteria' },
    { id: 'search', label: 'mp.tab.search' },
    { id: 'trade', label: 'mp.tab.trade' },
    { id: 'atlas', label: 'mp.tab.atlas' },
    { id: 'sessions', label: 'sess.tab' },
  ];

  protected closePicker(ev: Event): void {
    if (!this.state.adding()) return;
    const t = ev.target as HTMLElement | null;
    if (t?.closest('.picker, .add')) return;
    this.state.adding.set(null);
  }

  constructor() {
    // "See details" on the end-of-session card opens the Sessions tab.
    const sessions = inject(SessionTrackerService);
    effect(() => {
      if (sessions.openRequest()) untracked(() => this.state.view.set('sessions'));
    });
    effect(() => {
      try {
        localStorage.setItem(SEARCH_KEY, JSON.stringify(this.state.sOpt()));
      } catch {
        /* no space left */
      }
    });
  }
}
