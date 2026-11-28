/** Transform the existing parameterized D1 query dialect to PostgreSQL syntax. */
export function toPostgresQuery(raw: string): string {
  let sequential = 0;
  const table = "users|sessions|pairing_codes|devices|tasks|task_events|workflows|audit_logs|rate_limits|ai_oauth_transactions|ai_oauth_connections";
  const qualified = raw.replace(new RegExp(`\\b(FROM|JOIN|UPDATE|INTO)\\s+(${table})\\b`, "gi"),
    (_match, keyword: string, name: string) => `${keyword} jarvis.${name}`);
  // SQLite accepts unqualified references to the existing row in UPSERT
  // expressions. PostgreSQL exposes both the target and EXCLUDED rows, so
  // those source columns must be qualified to avoid an ambiguous reference.
  const compatible = /\bINSERT\s+INTO\s+jarvis\.rate_limits\b/i.test(qualified)
    ? qualified.replace(/(\bWHEN\s+)window_start\b/gi, "$1rate_limits.window_start")
      .replace(/(\bELSE\s+)count\b/gi, "$1rate_limits.count")
      .replace(/(\bELSE\s+)window_start\b/gi, "$1rate_limits.window_start")
    : qualified;
  return compatible.replace(/\?(\d+)?/g, (_match, explicit: string | undefined) => `$${explicit ? Number(explicit) : ++sequential}`);
}
