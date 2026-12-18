/** Two-letter codes that name regions or groupings, not countries. */
const NOT_COUNTRIES = new Set([
  'EU',
  'EZ',
  'UN',
  'QO',
  'XA',
  'XB',
  'ZZ',
  'AC',
  'CP',
  'DG',
  'EA',
  'IC',
  'TA',
]);

/**
 * Countries by ISO 3166-1 code with names in the browser's language, sorted
 * by name (NFR-3.7: any country). Built from `Intl.DisplayNames`, so no list
 * to keep up to date.
 */
export function countryOptions(locale?: string): { value: string; label: string }[] {
  const names = new Intl.DisplayNames(locale ? [locale] : undefined, {
    type: 'region',
    fallback: 'none',
  });
  const options: { value: string; label: string }[] = [];
  for (let a = 65; a <= 90; a += 1)
    for (let b = 65; b <= 90; b += 1) {
      const code = String.fromCharCode(a, b);
      if (NOT_COUNTRIES.has(code)) continue;
      let label: string | undefined;
      try {
        label = names.of(code);
      } catch {
        label = undefined;
      }
      if (label && label !== code) options.push({ value: code, label });
    }
  return options.sort((x, y) => x.label.localeCompare(y.label));
}

/** The country of the browser's language setting, as a first guess. */
export function browserCountry(): string {
  try {
    return new Intl.Locale(navigator.language).maximize().region ?? '';
  } catch {
    return '';
  }
}
