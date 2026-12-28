import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { FollowPageComponent } from '../builds/follow/follow-page.component';
import { FollowService } from '../builds/follow/follow.service';
import { TPipe } from '../i18n/i18n';
import { IconComponent } from '../ui/icon.component';
import { MarketComponent } from './market/market.component';

type Sub = 'build' | 'market';
const SUBS: { id: Sub; icon: string }[] = [
  { id: 'build', icon: 'route' },
  { id: 'market', icon: 'coins' },
];

@Component({
  selector: 'app-my-build',
  imports: [FollowPageComponent, MarketComponent, TPipe, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (follow.build()) {
      <nav class="subs" role="tablist">
        @for (s of subs; track s.id) {
          <button type="button" role="tab" [attr.aria-selected]="sub() === s.id" [class.on]="sub() === s.id" (click)="go(s.id)">
            <app-icon [name]="s.icon" [size]="16" /> {{ 'mybuild.sub.' + s.id | t }}
          </button>
        }
      </nav>
    }
    @if (sub() === 'market' && follow.build()) {
      <app-market />
    } @else {
      <app-follow-page (openLibrary)="openLibrary()" />
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    /* The follow page fills the height left under the tabs; the market grows and the shell scrolls it. */
    app-follow-page {
      flex: 1;
      min-height: 0;
    }
    app-market {
      flex: none;
      padding: 0 var(--page-x) var(--space-xl);
    }
    .subs {
      display: flex;
      flex: none;
      gap: var(--space-xs);
      margin: 0 var(--page-x) var(--space-md);
      border-bottom: 1px solid var(--line);
    }
    .subs button {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 14px;
      border: 0;
      border-bottom: 2px solid transparent;
      background: transparent;
      color: var(--muted);
      font: inherit;
      cursor: pointer;
      margin-bottom: -1px;
    }
    .subs button:hover {
      color: var(--text);
    }
    .subs button.on {
      color: var(--title);
      border-bottom-color: var(--copper);
    }
  `,
})
export class MyBuildComponent {
  private readonly router = inject(Router);
  protected readonly follow = inject(FollowService);
  protected readonly subs = SUBS;
  protected readonly sub = signal<Sub>('build');

  constructor() {
    inject(ActivatedRoute)
      .queryParamMap.pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((p) => this.sub.set(p.get('sub') === 'market' ? 'market' : 'build'));
  }

  protected go(id: Sub): void {
    this.sub.set(id);
    void this.router.navigate([], { queryParams: id === 'build' ? {} : { sub: id }, replaceUrl: true });
  }

  protected openLibrary(): void {
    void this.router.navigateByUrl('/builds');
  }
}
