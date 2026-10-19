/** A piece of a parsed Template: literal text or a `{path}` placeholder. */
export type TemplatePart = { readonly text: string } | { readonly path: string };
