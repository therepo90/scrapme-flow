/** "http://couch:5984//" → "http://couch:5984" (base URLs are joined with "/" later). */
export function withoutTrailingSlash(url: string): string {
  let out = url;
  while (out.endsWith('/')) out = out.slice(0, -1);
  return out;
}
