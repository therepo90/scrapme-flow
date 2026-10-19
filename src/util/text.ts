/** Text helpers. */
export class Text {
  /**
   * Every run of whitespace (spaces, tabs, new lines, no-break spaces…) → one space, trimmed.
   * "  Przychody ze\n   sprzedaży " → "Przychody ze sprzedaży". `String#trim` decides what is whitespace.
   */
  public static normalizeSpace(text: string): string {
    return [...text]
      .map((ch) => (ch.trim() === '' ? ' ' : ch))
      .join('')
      .split(' ')
      .filter(Boolean)
      .join(' ');
  }
}
