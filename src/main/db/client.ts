import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import type { DbInfo } from "@shared/types";
import { seedDefaults } from "./seed";

export type AppDatabase = BetterSQLite3Database;

let sqliteInstance: Database.Database | null = null;
let dbInstance: AppDatabase | null = null;
let currentDbPath = "";

export interface InitDatabaseOptions {
  dbPath?: string;
  migrationsFolder?: string;
}

function resolveDefaultMigrationsFolder(): string {
  const localPath = path.resolve(__dirname, "../../drizzle");
  if (fs.existsSync(localPath)) {
    return localPath;
  }
  const resourcesPath =
    typeof process.resourcesPath === "string"
      ? path.join(process.resourcesPath, "drizzle")
      : "";
  if (resourcesPath && fs.existsSync(resourcesPath)) {
    return resourcesPath;
  }
  return localPath;
}

export function initDatabase(options: InitDatabaseOptions = {}): AppDatabase {
  if (dbInstance) {
    return dbInstance;
  }

  const dbPath = options.dbPath;
  if (!dbPath) {
    throw new Error("Database path must be provided to initDatabase.");
  }

  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");

  const db = drizzle({ client: sqlite });
  const migrationsFolder = options.migrationsFolder ?? resolveDefaultMigrationsFolder();

  const migrationResult = migrate(db, { migrationsFolder });
  if (migrationResult && "exitCode" in migrationResult) {
    throw new Error(`Database migration failed: ${JSON.stringify(migrationResult)}`);
  }
  seedDefaults(db);

  sqliteInstance = sqlite;
  dbInstance = db;
  currentDbPath = dbPath;

  return db;
}

export function getDb(): AppDatabase {
  if (!dbInstance) {
    throw new Error("Database not initialized. Call initDatabase() first.");
  }
  return dbInstance;
}

export function getSqlite(): Database.Database {
  if (!sqliteInstance) {
    throw new Error("Database not initialized. Call initDatabase() first.");
  }
  return sqliteInstance;
}

export function getDbInfo(): DbInfo {
  const sqlite = getSqlite();
  const journalMode = String(sqlite.pragma("journal_mode", { simple: true }));
  const foreignKeys = Number(sqlite.pragma("foreign_keys", { simple: true })) === 1;
  return {
    path: currentDbPath,
    journalMode,
    foreignKeys,
  };
}

export function closeDatabase(): void {
  if (sqliteInstance) {
    sqliteInstance.close();
    sqliteInstance = null;
  }
  dbInstance = null;
  currentDbPath = "";
}
