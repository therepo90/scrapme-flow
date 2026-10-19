/** URL helpers. */
export class Urls {
  /** "http://couch:5984//" → "http://couch:5984" (base URLs are joined with "/" later). */
  public static withoutTrailingSlash(url: string): string {
    let out = url;
    while (out.endsWith('/')) out = out.slice(0, -1);
    return out;
  }
}
