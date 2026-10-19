/** Small display helpers. */
export class Format {
  private static readonly SECOND = 1_000;
  private static readonly MINUTE = 60_000;
  private static readonly HOUR = 3_600_000;
  private static readonly DAY = 86_400_000;

  /** 850 ms · 4.2 s · 3 min 5 s · 2 h 10 min */
  public static duration(ms: number | null | undefined): string {
    if (ms === null || ms === undefined) return '—';
    if (ms < Format.SECOND) return ms + ' ms';
    if (ms < Format.MINUTE) return (ms / Format.SECOND).toFixed(1) + ' s';
    if (ms < Format.HOUR) return Math.floor(ms / Format.MINUTE) + ' min ' + Math.round((ms % Format.MINUTE) / Format.SECOND) + ' s';
    return Math.floor(ms / Format.HOUR) + ' h ' + Math.round((ms % Format.HOUR) / Format.MINUTE) + ' min';
  }

  /** "12 s ago", "3 min ago", "yesterday 14:02" style. */
  public static ago(iso: string | null | undefined, now = Date.now()): string {
    if (!iso) return '—';
    const ms = now - Date.parse(iso);
    if (ms < Format.MINUTE) return Math.max(0, Math.round(ms / Format.SECOND)) + ' s ago';
    if (ms < Format.HOUR) return Math.round(ms / Format.MINUTE) + ' min ago';
    if (ms < Format.DAY) return Math.round(ms / Format.HOUR) + ' h ago';
    return new Date(iso).toLocaleString();
  }

  public static time(iso: string | null | undefined): string {
    return iso ? new Date(iso).toLocaleTimeString() : '—';
  }

  public static json(value: unknown): string {
    return JSON.stringify(value, null, 2) ?? '';
  }
}
