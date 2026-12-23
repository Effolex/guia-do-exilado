import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TPipe } from '../i18n/i18n';
import { IconComponent } from '../ui/icon.component';
import { FIX_FLOWS } from './help-fix';
import { HelpNavService } from './help-nav.service';
import { HelpReportComponent } from './help-report.component';
import { HelpTopKeysComponent } from './help-top-keys.component';
import { GAME_TOPICS } from './help-topics';
import type { HelpSection } from './help-types';

@Component({
  selector: 'app-help-home',
  imports: [TPipe, IconComponent, HelpTopKeysComponent, HelpReportComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './help-home.component.html',
  styleUrls: ['./shared.scss', './help-home.component.scss'],
})
export class HelpHomeComponent {
  protected readonly nav = inject(HelpNavService);
  readonly sections = input.required<readonly HelpSection[]>();
  protected readonly game = GAME_TOPICS;
  protected readonly problems = FIX_FLOWS;
}
