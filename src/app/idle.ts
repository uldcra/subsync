import { DestroyRef, inject, signal } from '@angular/core';

/** Avisa de que no ha habido actividad durante `delayMs`, salvo que `busy` lo impida. */
export function idleTimer(delayMs: number, busy: () => boolean) {
  const idle = signal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  inject(DestroyRef).onDestroy(() => clearTimeout(timer));

  return {
    idle: idle.asReadonly(),
    wake(): void {
      clearTimeout(timer);
      idle.set(false);
      timer = setTimeout(() => idle.set(!busy()), delayMs);
    },
  };
}
