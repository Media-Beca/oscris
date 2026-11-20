import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  PLATFORM_ID,
  signal,
  untracked,
} from '@angular/core';

/** Duración de la cuenta, en milisegundos */
export const COUNT_UP_DURATION = 1000;

/**
 * Valor de la cuenta cuando ha transcurrido `progress` (0 a 1) de la animación: sube de `from` a `to` frenando al final
 * (ease-out cúbico) y siempre devuelve enteros, para que nunca se vea un decimal.
 */
export function countAt(from: number, to: number, progress: number): number {
  if (progress >= 1) {
    return to;
  }
  const eased = 1 - Math.pow(1 - Math.max(progress, 0), 3);
  return Math.round(from + (to - from) * eased);
}

/**
 * Número que cuenta desde 0 hasta su valor cada vez que se muestra (al cargar la página) y, si el valor cambia después,
 * desde donde estaba hasta el nuevo. Sin animación (valor directo) en el servidor y con "reducir movimiento" activado.
 * Para lectores de pantalla el número animado se oculta y se lee solo el valor final, sin los intermedios.
 */
@Component({
  selector: 'ds-oscris-count-up',
  template: `<span aria-hidden="true">{{ shown() }}</span><span class="visually-hidden">{{ value() }}</span>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OscrisCountUpComponent {

  /** Valor final; null o undefined no muestran nada (quien lo usa pone su propio marcador) */
  readonly value = input<number | null | undefined>();

  protected readonly shown = signal<number | null>(null);

  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private frame: number | null = null;

  constructor() {
    effect(() => {
      const target = this.value();
      untracked(() => this.animateTo(target));
    });
    inject(DestroyRef).onDestroy(() => this.cancel());
  }

  private animateTo(target: number | null | undefined): void {
    this.cancel();
    if (target === null || target === undefined) {
      this.shown.set(null);
      return;
    }
    const from = this.shown() ?? 0;
    if (!this.browser || from === target || this.reducedMotion()) {
      this.shown.set(target);
      return;
    }
    let start: number | null = null;
    const step = (now: number) => {
      start ??= now;
      const progress = (now - start) / COUNT_UP_DURATION;
      this.shown.set(countAt(from, target, progress));
      this.frame = progress < 1 ? requestAnimationFrame(step) : null;
    };
    this.shown.set(from);
    this.frame = requestAnimationFrame(step);
  }

  private cancel(): void {
    if (this.frame !== null && this.browser) {
      cancelAnimationFrame(this.frame);
    }
    this.frame = null;
  }

  private reducedMotion(): boolean {
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
}
