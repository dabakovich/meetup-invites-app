import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Database from "better-sqlite3";
import { openDatabase } from "../app/server/db.server.ts";

test("an existing deployment refuses missing, empty and unrelated databases", t => {
  const directory = mkdtempSync(join(tmpdir(), "meetup-mount-"));
  const previous = process.env.DATABASE_MUST_EXIST;
  t.after(() => {
    if (previous === undefined) delete process.env.DATABASE_MUST_EXIST;
    else process.env.DATABASE_MUST_EXIST = previous;
    rmSync(directory, { recursive: true, force: true });
  });
  const path = join(directory, "party.sqlite");
  process.env.DATABASE_MUST_EXIST = "0";
  const original = openDatabase(path);
  original.prepare("INSERT INTO app_settings VALUES ('marker', 'preserved')").run();
  original.close();

  process.env.DATABASE_MUST_EXIST = "1";
  const missing = join(directory, "wrong.sqlite");
  assert.throws(() => openDatabase(missing));
  assert.equal(existsSync(missing), false);
  writeFileSync(missing, "");
  assert.throws(() => openDatabase(missing), /existing meetup database/);
  const other = new Database(missing);
  other.exec("CREATE TABLE events (id TEXT, host_id TEXT)");
  assert.throws(() => openDatabase(missing), /existing meetup database/);
  assert.equal(other.prepare("SELECT name FROM sqlite_schema WHERE name = 'migrations'").get(), undefined);
  other.close();

  const reopened = openDatabase(path);
  assert.equal(reopened.prepare("SELECT value FROM app_settings WHERE key = 'marker'").pluck().get(), "preserved");
  reopened.close();
});
