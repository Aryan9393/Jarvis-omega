import test from "node:test";
import assert from "node:assert/strict";
import { toPostgresQuery } from "../../supabase/functions/jarvis-api/sql-compat.ts";

test("D1 bindings and private-schema table references translate correctly", () => {
  assert.equal(toPostgresQuery("SELECT * FROM users WHERE id = ?"), "SELECT * FROM jarvis.users WHERE id = $1");
  assert.equal(toPostgresQuery("UPDATE devices SET last_sync_ts = ? WHERE id = ? AND last_sync_ts < ?"),
    "UPDATE jarvis.devices SET last_sync_ts = $1 WHERE id = $2 AND last_sync_ts < $3");
  assert.equal(toPostgresQuery("INSERT INTO task_events(task_id, ts, type, data) VALUES (?,?,?,?)"),
    "INSERT INTO jarvis.task_events(task_id, ts, type, data) VALUES ($1,$2,$3,$4)");
  assert.equal(toPostgresQuery("DELETE FROM sessions WHERE expires_at < ?"), "DELETE FROM jarvis.sessions WHERE expires_at < $1");
});

test("repeated numbered bind parameters remain shared across SQL clauses", () => {
  assert.equal(toPostgresQuery("UPDATE tasks SET status = 'FAILED', finished_at = ?1 WHERE created_at < ?2 OR updated_at < ?1"),
    "UPDATE jarvis.tasks SET status = 'FAILED', finished_at = $1 WHERE created_at < $2 OR updated_at < $1");
  assert.equal(toPostgresQuery("SELECT * FROM tasks t JOIN devices d ON d.id = t.device_id WHERE t.user_id = ?"),
    "SELECT * FROM jarvis.tasks t JOIN jarvis.devices d ON d.id = t.device_id WHERE t.user_id = $1");
});
