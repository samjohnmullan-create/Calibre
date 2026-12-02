import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export function sparkJobDatabasePath(filename: string) {
  const instance = createHash("sha256").update(process.cwd()).digest("hex").slice(0, 16);
  return join(homedir(), ".calibre-spark", instance, filename);
}

export function openSparkJobDatabase(path: string) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA busy_timeout = 3000; PRAGMA journal_mode = WAL;");
  return db;
}
