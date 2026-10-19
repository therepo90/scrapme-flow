/**
 * Dotted paths into the flow state: `page.html`, `report.periods`. Only plain property access — no indexes or
 * expressions; anything smarter belongs in a command.
 */
export class StatePath {
  public static readonly SEPARATOR = '.';

  /** "a.b.c" → ["a","b","c"]; null when a segment is empty ("a..b", ".a", ""). */
  public static split(path: string): string[] | null {
    const segments = path.split(StatePath.SEPARATOR);
    return segments.every((s) => s.trim() !== '' && s === s.trim()) ? segments : null;
  }

  /** The value at `path`, or `{ found: false }` when some part of it is missing. */
  public static get(root: unknown, path: string): { found: true; value: unknown } | { found: false } {
    let current: unknown = root;
    for (const segment of StatePath.split(path) ?? []) {
      if (current === null || typeof current !== 'object' || !Object.hasOwn(current, segment)) return { found: false };
      current = (current as Record<string, unknown>)[segment];
    }
    return { found: true, value: current };
  }

  /**
   * A copy of `root` with `value` at `path`; objects on the way are copied (never mutated) or created.
   * A non-object in the way is replaced by an object.
   */
  public static set(root: Record<string, unknown>, path: string, value: unknown): Record<string, unknown> {
    const [head, ...rest] = StatePath.split(path) ?? [];
    if (head === undefined) return root;
    if (rest.length === 0) return { ...root, [head]: value };
    const child = root[head];
    const base = child !== null && typeof child === 'object' && !Array.isArray(child) ? (child as Record<string, unknown>) : {};
    return { ...root, [head]: StatePath.set(base, rest.join(StatePath.SEPARATOR), value) };
  }
}
