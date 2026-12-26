/** Pure parts of the database scripts, so that they can be tested without a server. */

/** Migration files that still have to run, in order. Released files are never edited. */
export function pendingMigrations(
  files: readonly string[],
  applied: ReadonlySet<string>,
): string[] {
  return files.filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name) && !applied.has(name)).sort();
}

/**
 * Appwrite runs a pooler next to every managed database. Functions start many short connections,
 * so they use it; migrations need the direct port. Other hosts are left alone.
 */
export function pooledUrl(url: string): string {
  const parsed = new URL(url);
  if (parsed.hostname.endsWith(".appwrite.center")) parsed.port = "6432";
  return parsed.toString();
}
