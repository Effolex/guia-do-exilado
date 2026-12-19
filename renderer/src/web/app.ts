import { Component, effect, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ConfigService } from './background/config.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: '<router-outlet />',
})
export class App {
  constructor() {
    // Light mode in every window (app and overlays): styles.scss stops the continuous effects.
    const cfg = inject(ConfigService);
    effect(() => document.documentElement.classList.toggle('lite', cfg.config().ui.lite === true));
  }
}
