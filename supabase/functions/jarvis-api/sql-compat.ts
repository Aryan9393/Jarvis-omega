/** Transform the existing parameterized D1 query dialect to PostgreSQL syntax. */
export function toPostgresQuery(raw: string): string {
  let sequential = 0;
  const table = "users|sessions|pairing_codes|devices|tasks|task_events|workflows|audit_logs|rate_limits|ai_oauth_transactions|ai_oauth_connections";
  const qualified = raw.replace(new RegExp(`\\b(FROM|JOIN|UPDATE|INTO)\\s+(${table})\\b`, "gi"),
    (_match, keyword: string, name: string) => `${keyword} jarvis.${name}`);
  return qualified.replace(/\?(\d+)?/g, (_match, explicit: string | undefined) => `$${explicit ? Number(explicit) : ++sequential}`);
}
