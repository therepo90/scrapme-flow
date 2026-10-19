import type { TemplatePart } from './template.models.js';

/**
 * Text with `{path}` placeholders, e.g. `biznesradar:income-statement:{report.symbol}`. `{{` and `}}` are a
 * literal brace. Parsed by scanning (no regular expressions), so errors can say exactly what is wrong.
 */
export class Template {
  private static readonly OPEN = '{';
  private static readonly CLOSE = '}';

  private constructor(public readonly parts: readonly TemplatePart[]) {}

  /** Throws TypeError for an unclosed `{`, a stray `}` or an empty `{}`. */
  public static parse(text: string): Template {
    const parts: TemplatePart[] = [];
    let literal = '';
    let i = 0;
    while (i < text.length) {
      const ch = text[i]!;
      const next = text[i + 1];
      if ((ch === Template.OPEN || ch === Template.CLOSE) && next === ch) {
        literal += ch;
        i += 2;
        continue;
      }
      if (ch === Template.CLOSE) throw new TypeError(`template "${text}": "}" at ${i} without "{" (write "}}" for a literal brace)`);
      if (ch !== Template.OPEN) {
        literal += ch;
        i++;
        continue;
      }
      const end = text.indexOf(Template.CLOSE, i + 1);
      if (end === -1) throw new TypeError(`template "${text}": "{" at ${i} is never closed`);
      const path = text.slice(i + 1, end).trim();
      if (!path) throw new TypeError(`template "${text}": empty placeholder at ${i}`);
      if (literal) parts.push({ text: literal });
      literal = '';
      parts.push({ path });
      i = end + 1;
    }
    if (literal) parts.push({ text: literal });
    return new Template(parts);
  }

  /** Paths used by the placeholders, in order. */
  public get paths(): string[] {
    return this.parts.flatMap((p) => ('path' in p ? [p.path] : []));
  }

  /** Fill the placeholders; `lookup` returns the value for a path (objects become JSON). */
  public render(lookup: (path: string) => unknown): string {
    return this.parts.map((p) => ('path' in p ? Template.stringify(lookup(p.path)) : p.text)).join('');
  }

  private static stringify(value: unknown): string {
    if (value === null || value === undefined) return '';
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  }
}
