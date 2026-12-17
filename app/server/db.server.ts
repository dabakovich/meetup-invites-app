import Database from "better-sqlite3";
import { closeSync, mkdirSync, openSync, readdirSync, readFileSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";

export function openDatabase(filename = process.env.DATABASE_PATH || "data/tusovka.sqlite") {
  const fileMustExist = process.env.DATABASE_MUST_EXIST === "1";
  if (filename !== ":memory:") {
    const path = resolve(filename);
    if (["public", "build/client"].some(root => path.startsWith(resolve(root) + sep))) {
      throw new Error("DATABASE_PATH must be outside the public asset directories.");
    }
    if (!fileMustExist) {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
      closeSync(openSync(path, "a", 0o600));
    }
  }
  const connection = new Database(filename, { fileMustExist });
  if (fileMustExist) {
    // Check the mounted database before changing its journal mode or applying migrations.
    try {
      connection.prepare("SELECT id, host_id FROM events LIMIT 0").get();
      if (!connection.prepare("SELECT 1 FROM migrations WHERE name = '001-initial.sql'").get()) {
        throw new Error("Missing initial migration");
      }
    } catch (cause) {
      connection.close();
      throw new Error("DATABASE_PATH must point to an existing meetup database. Check the mount.", { cause });
    }
  }
  connection.pragma("busy_timeout = 5000");
  connection.pragma("foreign_keys = ON");
  connection.pragma("journal_mode = WAL");
  connection.exec("CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY)");
  connection
    .transaction(() => {
      const applied = connection.prepare("SELECT name FROM migrations WHERE name = ?");
      for (const name of readdirSync("migrations")
        .filter((name) => name.endsWith(".sql"))
        .sort()) {
        if (applied.get(name)) continue;
        connection.exec(readFileSync(resolve("migrations", name), "utf8"));
        connection.prepare("INSERT INTO migrations (name) VALUES (?)").run(name);
      }
    })
    .immediate();
  connection.function("fold", { deterministic: true }, (value: string) => value.toLocaleLowerCase("uk-UA"));
  return connection;
}

let connection: Database.Database | undefined;
export function db() {
  return (connection ??= openDatabase());
}
