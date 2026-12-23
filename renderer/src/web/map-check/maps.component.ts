import { ChangeDetectionStrategy, Component, effect, inject, untracked } from '@angular/core';
import { PageHeadComponent, PageHeadTab } from '../ui/page-head.component';
import { AtlasComponent } from './atlas.component';
import { MapsEditorComponent } from './maps-editor.component';
import { MapsHomeComponent } from './maps-home.component';
import { SessionTrackerService } from './session-tracker.service';
import { SessionsComponent } from './sessions.component';
import { MapsState, View } from './maps.state';

@Component({
  selector: 'app-maps',
  imports: [PageHeadComponent, AtlasComponent, MapsEditorComponent, MapsHomeComponent, SessionsComponent],
  providers: [MapsState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './maps.component.html',
  styleUrl: './maps.component.scss',
})
export class MapsComponent {
  protected readonly state = inject(MapsState);

  protected readonly views: readonly (PageHeadTab & { id: View })[] = [
    { id: 'search', label: 'mp.tab.search' },
    { id: 'atlas', label: 'mp.tab.atlas' },
    { id: 'sessions', label: 'sess.tab' },
  ];

  constructor() {
    // "See details" on the end-of-session card opens the Sessions tab.
    const sessions = inject(SessionTrackerService);
    effect(() => {
      if (sessions.openRequest()) untracked(() => this.state.view.set('sessions'));
    });
  }
}
