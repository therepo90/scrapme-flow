/** Values that are safe and small enough to store with a run. */
export class Preview {
  private static readonly MAX_DEPTH = 6;
  private static readonly MAX_ITEMS = 50;

  /**
   * A copy of a value that is safe and small enough to store with a run: long strings (HTML!) are cut, deep or
   * huge structures are summarised, functions/symbols dropped, Dates as ISO strings.
   */
  public static of(value: unknown, maxChars: number, depth = 0): unknown {
    if (value === null || value === undefined) return value ?? null;
    if (typeof value === 'string') return value.length > maxChars ? `${value.slice(0, maxChars)}… (+${value.length - maxChars} chars)` : value;
    if (typeof value === 'number' || typeof value === 'boolean') return value;
    if (typeof value === 'bigint') return value.toString();
    if (typeof value === 'function' || typeof value === 'symbol') return undefined;
    if (value instanceof Date) return value.toISOString();
    if (value instanceof Error) return { name: value.name, message: value.message };
    if (value instanceof Uint8Array) return `<${value.byteLength} bytes>`;
    if (depth >= Preview.MAX_DEPTH) return Array.isArray(value) ? `[${value.length} items]` : '{…}';
    if (Array.isArray(value)) {
      const items = value.slice(0, Preview.MAX_ITEMS).map((v) => Preview.of(v, maxChars, depth + 1));
      return value.length > Preview.MAX_ITEMS ? [...items, `… (+${value.length - Preview.MAX_ITEMS} items)`] : items;
    }
    const out: Record<string, unknown> = {};
    const entries = Object.entries(value as Record<string, unknown>);
    for (const [k, v] of entries.slice(0, Preview.MAX_ITEMS)) {
      const p = Preview.of(v, maxChars, depth + 1);
      if (p !== undefined) out[k] = p;
    }
    if (entries.length > Preview.MAX_ITEMS) out['…'] = `+${entries.length - Preview.MAX_ITEMS} keys`;
    return out;
  }
}
