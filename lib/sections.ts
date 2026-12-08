// Splits a lesson body into its parts. No imports so tests can load it directly.

const PRACTICAL_RE = /<Section name="practical">\s*([\s\S]*?)\s*<\/Section>/;

/** Splits the practical-work section out of the lesson body. */
export function splitSections(body: string): { content: string; practical: string | null } {
  const m = body.match(PRACTICAL_RE);
  if (!m) return { content: body, practical: null };
  return { content: body.replace(PRACTICAL_RE, "").trim() + "\n", practical: m[1].trim() || null };
}
