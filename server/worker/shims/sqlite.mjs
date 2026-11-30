// node:sqlite DatabaseSync shim over a Durable Object's synchronous SQLite API (ctx.storage.sql).
function sql() {
  const s = globalThis.__RM_SQL;
  if (!s) throw new Error("SQL storage not initialised");
  return s;
}
function clean(params) {
  return params.map((p) => (p === undefined ? null : typeof p === "boolean" ? (p ? 1 : 0) : p));
}
function skip(q) {
  return /^\s*PRAGMA\s+(journal_mode|foreign_keys)\b/i.test(q);
}
class Statement {
  constructor(q) { this.q = q; }
  all(...params) { return skip(this.q) ? [] : sql().exec(this.q, ...clean(params)).toArray(); }
  get(...params) {
    if (skip(this.q)) return undefined;
    const rows = sql().exec(this.q, ...clean(params)).toArray();
    return rows[0];
  }
  run(...params) {
    if (skip(this.q)) return { changes: 0, lastInsertRowid: 0 };
    const cur = sql().exec(this.q, ...clean(params));
    cur.toArray();
    return { changes: cur.rowsWritten, lastInsertRowid: 0 };
  }
}
export class DatabaseSync {
  constructor() {}
  exec(q) { if (!skip(q)) sql().exec(q).toArray(); }
  prepare(q) { return new Statement(q); }
  close() {}
}
export default { DatabaseSync };
