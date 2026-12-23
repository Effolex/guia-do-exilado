import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { bridge } from '../background/bridge';
import { ConfigService } from '../background/config.service';
import { DataService } from '../background/data.service';
import { IconsService } from '../background/icons.service';
import { PobService } from '../background/pob.service';
import { I18n, TPipe } from '../i18n/i18n';
import { IconComponent } from '../ui/icon.component';
import { SelectComponent, type SelectOption } from '../ui/select.component';
import {
  EMOTION_ITEMS,
  type AnointData,
  type AnointResult,
  type WordPicks,
  anointSearch,
  buildDictionary,
  keywordChips,
  keywordFilter,
  matchesKeywords,
  matchesText,
  normalizeStock,
  passiveImage,
  rankAnoints,
  stockTotal,
} from './anoint-logic';
import { ANOINT_SAMPLES } from './anoint-samples';
import { AnointStockComponent } from './anoint-stock.component';
import { AnointWordsComponent } from './anoint-words.component';

type Scope = 'can' | 'all';

const PAGE = 40;
const TOAST_MS = 2600;

@Component({
  selector: 'app-anoints',
  imports: [FormsModule, TPipe, IconComponent, SelectComponent, AnointStockComponent, AnointWordsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './anoints.component.html',
  styleUrl: './anoints.component.scss',
})
export class AnointsComponent {
  private cfg = inject(ConfigService);
  private pob = inject(PobService);
  private i18n = inject(I18n);
  private data = inject(DataService);
  private icons = inject(IconsService);

  protected readonly loading = signal(true);
  protected readonly error = signal('');
  protected readonly preview = signal(false);
  private readonly recipes = signal<readonly AnointData[]>([]);

  private readonly stock = computed(() => normalizeStock(this.cfg.config().anoints?.stock));
  protected readonly total = computed(() => stockTotal(this.stock()));
  private readonly reforge = computed(() => this.cfg.config().anoints?.reforge === true);
  protected readonly sortDesc = computed(() => this.cfg.config().anoints?.sortDesc === true);
  protected readonly namesPt = computed(() => this.data.namesMode() === 'pt');
  protected readonly sortOptions = computed<SelectOption[]>(() => [
    { value: 'asc', label: this.i18n.t('anoints.sortAsc') },
    { value: 'desc', label: this.i18n.t('anoints.sortDesc') },
  ]);

  protected readonly search = signal('');
  protected readonly picks = signal<WordPicks>({ want: [], avoid: [] });
  protected readonly needAll = signal(true);
  protected readonly hidden = signal<ReadonlySet<number>>(new Set());
  protected readonly shown = signal(PAGE);
  protected readonly toast = signal('');
  private readonly pickedScope = signal<Scope | null>(null);
  private readonly brokenPictures = signal<ReadonlySet<string>>(new Set());
  private readonly rows = viewChild<ElementRef<HTMLElement>>('rows');
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly dictionary = computed(() => buildDictionary(this.recipes()));
  private readonly ranked = computed(() => rankAnoints(this.recipes(), this.stock(), this.reforge(), this.sortDesc()));
  private readonly anyPayable = computed(() => this.ranked().some((r) => r.ok));
  // Until the player picks, the list opens on what there is to show.
  protected readonly scope = computed<Scope>(() => this.pickedScope() ?? (this.anyPayable() ? 'can' : 'all'));
  private readonly filter = computed(() => keywordFilter(this.picks().want, this.picks().avoid, this.needAll()));

  protected readonly matched = computed(() => {
    const f = this.filter();
    const q = this.search();
    const hide = this.hidden();
    return this.ranked().filter((r) => !hide.has(r.anoint.id) && matchesKeywords(r.anoint.stats, f) && matchesText(r.anoint.name, r.anoint.stats, q));
  });
  private readonly payable = computed(() => this.matched().filter((r) => r.ok));
  protected readonly canCount = computed(() => this.payable().length);
  protected readonly results = computed(() => (this.scope() === 'can' ? this.payable() : this.matched()));
  protected readonly visible = computed(() => this.results().slice(0, this.shown()));

  // Text search and "any" do not change the words.
  protected readonly chips = computed(() => {
    const f = this.filter();
    const base = { ...f, any: [] };
    const hide = this.hidden();
    const onlyPayable = this.scope() === 'can';
    const stats = this.ranked()
      .filter((r) => (r.ok || !onlyPayable) && !hide.has(r.anoint.id) && matchesKeywords(r.anoint.stats, base))
      .map((r) => r.anoint.stats);
    return keywordChips(stats, this.dictionary(), f);
  });

  protected readonly emptyKey = computed(() => {
    if (this.scope() === 'all' || this.anyPayable()) return 'anoints.noMatch';
    if (!this.total()) return 'anoints.noStock';
    return this.reforge() ? 'anoints.noneAffordable' : 'anoints.noneTryReforge';
  });

  constructor() {
    void this.icons.load();
    void this.data.load();
    void this.loadRecipes();
    inject(DestroyRef).onDestroy(() => {
      if (this.toastTimer) clearTimeout(this.toastTimer);
    });
  }

  private async loadRecipes(): Promise<void> {
    this.loading.set(true);
    try {
      const res = await this.pob.anointRecipes();
      if (res.ok && res.data) {
        this.recipes.set(res.data.recipes);
        this.error.set('');
      } else if ((res as { code?: string }).code === 'APP_ONLY') {
        this.recipes.set(ANOINT_SAMPLES);
        this.preview.set(true);
      } else this.error.set(this.pob.pob2ErrorText(res as { code?: string }));
    } catch {
      this.error.set(this.i18n.t('pob2.readFailed'));
    } finally {
      this.loading.set(false);
    }
  }

  protected emotionName(e: string): string {
    return this.data.gameName(EMOTION_ITEMS[e] ?? e, 'items');
  }

  protected emotionIcon(e: string): string {
    return this.icons.get(EMOTION_ITEMS[e] ?? e);
  }

  protected picture(r: AnointResult): string {
    const src = passiveImage(r.anoint.icon);
    return this.brokenPictures().has(src) ? '' : src;
  }

  protected noPicture(src: string): void {
    this.brokenPictures.set(new Set([...this.brokenPictures(), src]));
  }

  protected partTitle(r: AnointResult, i: number): string {
    const name = this.emotionName(r.anoint.recipe[i]);
    return this.total() && r.lack[i] ? this.i18n.t('anoints.lackOf', { name }) : name;
  }

  // Nothing counted yet: every part would be missing, so the row says nothing.
  protected status(r: AnointResult): { kind: string; text: string } | null {
    if (!this.total()) return null;
    if (!r.ok) {
      const n = r.lack.filter(Boolean).length;
      return { kind: 'missing', text: this.i18n.t(n === 1 ? 'anoints.lackOne' : 'anoints.lackMany', { n }) };
    }
    if (r.reforges) return { kind: 'reforge', text: this.i18n.t(r.reforges === 1 ? 'anoints.reforgeOne' : 'anoints.reforgeMany', { n: r.reforges }) };
    return this.scope() === 'all' ? { kind: 'have', text: this.i18n.t('anoints.haveAll') } : null;
  }

  protected setScope(scope: Scope): void {
    this.pickedScope.set(scope);
    this.restart();
  }

  protected setSort(desc: boolean): void {
    this.cfg.patch('anoints', { sortDesc: desc });
    this.restart();
  }

  protected setPicks(picks: WordPicks): void {
    this.picks.set(picks);
    this.restart();
  }

  protected setNeedAll(on: boolean): void {
    this.needAll.set(on);
    this.restart();
  }

  protected setSearch(q: string): void {
    this.search.set(q);
    this.restart();
  }

  // A new list starts from its top.
  private restart(): void {
    this.shown.set(PAGE);
    this.rows()?.nativeElement.scrollTo({ top: 0 });
  }

  protected hide(id: number, ev: Event): void {
    // The row goes away with the focus, so the keyboard moves on to its neighbour.
    const row = (ev.currentTarget as HTMLElement).closest('li');
    const near = row?.nextElementSibling?.querySelector<HTMLElement>('.icon-btn') ?? row?.previousElementSibling?.querySelector<HTMLElement>('.icon-btn');
    near?.focus({ preventScroll: true });
    this.hidden.set(new Set([...this.hidden(), id]));
  }

  protected unhideAll(): void {
    this.hidden.set(new Set());
  }

  protected more(): void {
    this.shown.set(this.shown() + PAGE);
  }

  protected async searchInGame(r: AnointResult): Promise<void> {
    const text = anointSearch(r.anoint.name);
    if (!text) return;
    const res = await bridge.anoints.searchInGame(text);
    if (res.ok) return this.say(this.i18n.t('anoints.pasted', { name: r.anoint.name }));
    if (res.reason === 'busy') return;
    if (res.reason === 'no-game') return this.say(this.i18n.t('anoints.noGame'));
    this.say(this.i18n.t(res.reason === 'app-only' ? 'pob2.appOnly' : 'anoints.searchFailed'));
  }

  private say(text: string): void {
    this.toast.set(text);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(''), TOAST_MS);
  }
}
