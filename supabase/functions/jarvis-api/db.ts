/** D1-style statement facade backed by the PRIVATE jarvis schema in Supabase PostgreSQL.
 * Only the Edge Function holds the database connection. Never ship this into the browser.
 */
import postgres from "npm:postgres@3.4.3";
import { toPostgresQuery } from "./sql-compat.ts";

type Query = { unsafe: (query: string, parameters?: readonly unknown[]) => Promise<any> };
type Client = ReturnType<typeof postgres>;

class Statement {
  private parameters: unknown[] = [];
  constructor(private raw: string, private connection: Query) {}
  bind(...values: unknown[]): Statement { this.parameters = values; return this; }
  private execute(): Promise<any> { return this.connection.unsafe(toPostgresQuery(this.raw), this.parameters); }
  async first<T>(): Promise<T | null> { const rows = await this.execute(); return (rows[0] as T) ?? null; }
  async all<T>(): Promise<{ results: T[] }> { return { results: await this.execute() as T[] }; }
  async run(): Promise<{ meta: { changes: number } }> {
    const rows = await this.execute();
    return { meta: { changes: Number(rows.count ?? rows.length ?? 0) } };
  }
  async executeWith(connection: Query): Promise<void> { await connection.unsafe(toPostgresQuery(this.raw), this.parameters); }
}

export function createDb(url: string) {
  if (!url) throw new Error("Supabase backend missing SUPABASE_DB_URL");
  const sql: Client = postgres(url, {
    max: 1,
    prepare: false,
    idle_timeout: 20,
    connect_timeout: 10,
  });
  return {
    prepare: (query: string) => new Statement(query, sql),
    batch: async (statements: Statement[]) => sql.begin(async (tx: any) => {
      for (const statement of statements) await statement.executeWith(tx);
    }),
  };
}
