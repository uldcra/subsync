/** Código de la pista como etiqueta `lang` válida: el motor da `eng` o `spa` y el HTML pide `en` o `es`. */
export function langTag(code: string | null | undefined): string | null {
  if (!code) return null;
  try {
    return Intl.getCanonicalLocales(code)[0] ?? null;
  } catch {
    return null;
  }
}
