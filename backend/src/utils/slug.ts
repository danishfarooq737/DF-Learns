/**
 * URL-safe slug helpers shared by courses and categories. Pure functions
 * so they are unit-testable without a database.
 */

/**
 * Turns a title into a URL slug: lowercased, non-alphanumeric runs become
 * a single hyphen, leading/trailing hyphens removed. Falls back to
 * "course" when nothing usable remains (e.g. a title of only symbols).
 */
export function slugifyTitle(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug === '' ? 'course' : slug;
}

/**
 * Appends a numeric suffix until the candidate slug is free. The caller
 * supplies the existence check so this stays database-agnostic and testable.
 */
export async function generateUniqueSlug(
  baseSlug: string,
  slugExists: (candidate: string) => Promise<boolean>,
): Promise<string> {
  let candidate = baseSlug;
  let suffix = 2;
  while (await slugExists(candidate)) {
    candidate = `${baseSlug}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}
