/** LightyErrors DSN: `http(s)://<project-key>@<host>[:port]/<project>` — checked with URL, not a pattern. */
export class DsnCheck {
  private static readonly PROTOCOLS = new Set(['http:', 'https:']);

  public static isValid(dsn: string): boolean {
    if (!URL.canParse(dsn)) return false;
    const url = new URL(dsn);
    const project = url.pathname.split('/').filter(Boolean);
    return DsnCheck.PROTOCOLS.has(url.protocol) && url.username !== '' && url.password === '' && project.length > 0;
  }
}
