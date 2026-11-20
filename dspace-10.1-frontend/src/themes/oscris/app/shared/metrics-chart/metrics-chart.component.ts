import {
  AsyncPipe,
  NgTemplateOutlet,
} from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import {
  Observable,
  shareReplay,
} from 'rxjs';
import {
  map,
  switchMap,
} from 'rxjs/operators';

import {
  AreaSeriesInput,
  BarChartModel,
  buildBarChart,
  buildSeriesAreaChart,
  ChartSize,
  MultiAreaChartModel,
} from '../charts/chart-geometry';
import {
  ChartLegendItem,
  OscrisChartLegendComponent,
} from '../charts/legend/chart-legend.component';
import { OscrisStatsService } from '../oscris-stats.service';

type ChartView = 'growth' | 'volume';

/**
 * Gráfico "Regional Research Impact" de la home, con dos vistas:
 * - growth: documentos publicados e investigadores con publicaciones por año (dos áreas)
 * - volume: temas con más documentos (barras)
 * Los datos salen del índice de discovery y se pintan con la geometría de D3.
 *
 * Se dibuja dos veces con el mismo dato: compacto en la página (cabe en una columna estrecha, con el lienzo pequeño para
 * que el texto de los ejes no se encoja) y, al pulsar ampliar, grande en una ventana flotante con el fondo oscurecido.
 */
@Component({
  selector: 'ds-oscris-metrics-chart',
  templateUrl: './metrics-chart.component.html',
  styleUrls: ['./metrics-chart.component.scss'],
  imports: [
    AsyncPipe,
    NgTemplateOutlet,
    OscrisChartLegendComponent,
    TranslateModule,
  ],
})
export class OscrisMetricsChartComponent {

  /** Configuración de discovery de la que se leen los datos */
  readonly configuration = 'publication';

  readonly view = signal<ChartView>('growth');
  /** Índice del punto del gráfico de área bajo el cursor o con el foco */
  readonly hovered = signal<number | null>(null);

  /** ¿Está abierta la ventana flotante con el gráfico ampliado? */
  readonly expanded = signal(false);
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
  private readonly document = inject(DOCUMENT);
  private readonly changeDetector = inject(ChangeDetectorRef);

  /** Lienzos del gráfico compacto (columna estrecha) y del ampliado: el texto de los ejes mide lo mismo al mostrarse */
  readonly size: ChartSize = {
    width: 360,
    height: 170,
    margin: { top: 12, right: 12, bottom: 28, left: 40 },
  };
  readonly barSize: ChartSize = {
    width: 360,
    height: 260,
    margin: { top: 8, right: 32, bottom: 24, left: 128 },
  };
  readonly largeSize: ChartSize = {
    width: 960,
    height: 420,
    margin: { top: 16, right: 24, bottom: 32, left: 48 },
  };
  readonly largeBarSize: ChartSize = {
    width: 960,
    height: 440,
    margin: { top: 8, right: 48, bottom: 28, left: 250 },
  };

  /** Leyendas de cada vista, con el mismo color que sus series */
  readonly growthLegend: ChartLegendItem[] = [
    { labelKey: 'oscris.chart.documents', color: 'var(--oscris-color-documents)' },
    { labelKey: 'oscris.chart.researchers', color: 'var(--oscris-color-institutions)' },
  ];
  readonly volumeLegend: ChartLegendItem[] = [
    { labelKey: 'oscris.chart.documents', color: 'var(--oscris-color-institutions)' },
  ];

  readonly growth$: Observable<MultiAreaChartModel>;
  readonly growthLarge$: Observable<MultiAreaChartModel>;
  readonly volume$: Observable<BarChartModel>;
  readonly volumeLarge$: Observable<BarChartModel>;

  constructor(protected stats: OscrisStatsService) {
    // Cada vista solo se consulta cuando se muestra (el pipe async se suscribe dentro del @if de la plantilla)
    // Investigadores con publicaciones ese año, en los mismos años que los documentos
    const growthData$: Observable<AreaSeriesInput[]> = this.stats.documentsPerYear(this.configuration, 10).pipe(
      switchMap((documents) => this.stats.peoplePerYear('person', documents.map((year) => year.year)).pipe(
        map((researchers) => [
          { key: 'documents', data: documents },
          { key: 'researchers', data: researchers },
        ]),
      )),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.growth$ = growthData$.pipe(map((series) => buildSeriesAreaChart(series, this.size)));
    this.growthLarge$ = growthData$.pipe(map((series) => buildSeriesAreaChart(series, this.largeSize)));
    const volumeData$ = this.stats.topFacetValues(this.configuration, 'subject', 8).pipe(
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    // Las etiquetas del eje se acortan más en el gráfico compacto, que deja menos sitio a la izquierda
    this.volume$ = volumeData$.pipe(map((data) => buildBarChart(data, this.barSize, 18)));
    this.volumeLarge$ = volumeData$.pipe(map((data) => buildBarChart(data, this.largeBarSize, 34)));
    // Si la página cambia con la ventana abierta, no se debe dejar la página sin desplazamiento
    inject(DestroyRef).onDestroy(() => this.unlockScroll());
  }

  /** Abre el gráfico ampliado en una ventana flotante con el fondo oscurecido */
  expand(): void {
    const dialog = this.dialog()?.nativeElement;
    if (!dialog || dialog.open) {
      return;
    }
    this.expanded.set(true);
    // El contenido tiene que estar dibujado antes de abrir, para que el foco inicial caiga en el botón de cerrar
    this.changeDetector.detectChanges();
    dialog.showModal();
    this.document.body.style.overflow = 'hidden';
  }

  close(): void {
    this.dialog()?.nativeElement.close();
  }

  /** La ventana se cerró (botón, tecla Esc o clic fuera): se quita el gráfico ampliado y se devuelve el desplazamiento */
  onClosed(): void {
    this.expanded.set(false);
    this.hovered.set(null);
    this.unlockScroll();
  }

  /** Un clic en la ventana misma (no en su contenido) es un clic en el fondo oscuro */
  onDialogClick(event: MouseEvent): void {
    if (event.target === this.dialog()?.nativeElement) {
      this.close();
    }
  }

  /** Identificador del degradado de una serie: distinto en la página y en la ventana, que conviven en el documento */
  gradientId(key: string, inDialog: boolean): string {
    return `oscris-gradient-${key}${inDialog ? '-large' : ''}`;
  }

  private unlockScroll(): void {
    this.document.body.style.overflow = '';
  }

  /** Altura (en el lienzo del SVG) del punto más alto de un año, donde se ancla el tooltip */
  tooltipY(model: MultiAreaChartModel, index: number): number {
    return Math.min(...model.series.map((series) => series.points[index].y));
  }

  /** Posición relativa (en %) de un punto, para colocar el tooltip HTML sobre el SVG */
  percent(value: number, total: number): number {
    return (value / total) * 100;
  }
}
