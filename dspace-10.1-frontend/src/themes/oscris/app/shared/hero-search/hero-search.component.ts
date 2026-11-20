import {
  Component,
  computed,
  ElementRef,
  HostListener,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import {
  of,
  Subject,
} from 'rxjs';
import {
  debounceTime,
  distinctUntilChanged,
  map,
  switchMap,
  tap,
} from 'rxjs/operators';

import {
  OscrisSearchSuggestionsService,
  Suggestion,
  SuggestionGroup,
  SuggestionType,
} from './search-suggestions.service';

/** Icono de cada tipo de sugerencia: los mismos que las tarjetas de estadísticas de la home (con el investigador en singular) */
const TYPE_ICONS: Record<SuggestionType, string> = {
  publication: 'fa-file-lines',
  person: 'fa-user',
  orgunit: 'fa-building-columns',
};

/** Espera tras la última letra antes de consultar: evita una consulta por cada tecla al escribir deprisa */
const TYPING_DELAY = 150;

/**
 * Buscador de la home con sugerencias desde la primera letra: documentos, investigadores e instituciones cuyo nombre
 * empieza por lo escrito. Elegir una sugerencia abre su ficha; Intro sin elegir ninguna lanza la búsqueda normal.
 * Sigue el patrón combobox de ARIA: el foco se queda en el campo y las flechas recorren las sugerencias.
 */
@Component({
  selector: 'ds-oscris-hero-search',
  templateUrl: './hero-search.component.html',
  styleUrls: ['./hero-search.component.scss'],
  imports: [
    TranslateModule,
  ],
})
export class OscrisHeroSearchComponent {

  private readonly router = inject(Router);
  private readonly suggestions = inject(OscrisSearchSuggestionsService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly typed$ = new Subject<string>();

  readonly icons = TYPE_ICONS;

  readonly open = signal(false);
  /** Posición de la sugerencia resaltada con las flechas o el cursor, contando todos los grupos (-1: ninguna) */
  readonly active = signal(-1);

  /** La consulta más reciente: si lo escrito cambia mientras otra consulta está en curso, esa se descarta (switchMap) */
  readonly groups = toSignal(this.typed$.pipe(
    debounceTime(TYPING_DELAY),
    map((text) => text.trim()),
    distinctUntilChanged(),
    tap(() => this.active.set(-1)),
    switchMap((text) => text ? this.suggestions.suggest(text) : of([] as SuggestionGroup[])),
  ), { initialValue: [] as SuggestionGroup[] });

  /** Las sugerencias de todos los grupos en el orden en que se ven */
  readonly flat = computed(() => this.groups().flatMap((group) => group.items));

  /** Cada grupo con la posición de su primera sugerencia en `flat`, que da el identificador de cada opción */
  readonly entries = computed(() => {
    let offset = 0;
    return this.groups().map((group) => {
      const entry = { group, offset };
      offset += group.items.length;
      return entry;
    });
  });

  readonly expanded = computed(() => this.open() && this.flat().length > 0);

  onInput(value: string): void {
    this.open.set(true);
    this.typed$.next(value);
  }

  onKeydown(event: KeyboardEvent): void {
    const count = this.flat().length;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        if (count === 0) {
          return;
        }
        event.preventDefault();
        this.open.set(true);
        const step = event.key === 'ArrowDown' ? 1 : -1;
        const current = this.active();
        this.active.set(current === -1 ? (step === 1 ? 0 : count - 1) : (current + step + count) % count);
        break;
      }
      case 'Enter':
        // Con una sugerencia resaltada se abre su ficha; si no, sigue el envío normal del formulario
        if (this.expanded() && this.active() >= 0) {
          event.preventDefault();
          this.select(this.flat()[this.active()]);
        }
        break;
      case 'Escape':
        if (this.expanded()) {
          // También evita que el navegador vacíe el campo
          event.preventDefault();
          this.close();
        }
        break;
    }
  }

  /** Envía la consulta a la página de búsqueda estándar de DSpace */
  search(query: string): void {
    this.close();
    void this.router.navigate(['/search'], { queryParams: { query: query.trim() } });
  }

  select(suggestion: Suggestion): void {
    this.close();
    void this.router.navigateByUrl(suggestion.route);
  }

  close(): void {
    this.open.set(false);
    this.active.set(-1);
  }

  /** Un clic fuera del buscador cierra las sugerencias */
  @HostListener('document:click', ['$event'])
  protected onDocumentClick(event: MouseEvent): void {
    if (!this.host.nativeElement.contains(event.target as Node)) {
      this.close();
    }
  }
}
