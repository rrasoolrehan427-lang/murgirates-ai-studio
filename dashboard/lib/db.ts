import "server-only";
import { Pool, type QueryResultRow } from "pg";

// Two separate database logins, so each one can do only what it needs:
//  - reader: DB_USER / DB_PASSWORD           -> can only read the view studio_rates
//  - writer: DB_WRITE_USER / DB_WRITE_PASSWORD -> can only touch the studio_* tables
const globalForPg = globalThis as unknown as {
  studioReader?: Pool;
  studioWriter?: Pool;
};

function makePool(userVar: string, passwordVar: string): Pool {
  const user = process.env[userVar];
  const password = process.env[passwordVar];
  if (!process.env.DB_HOST || !user || !password) {
    throw new Error(
      `Database settings missing: DB_HOST, ${userVar} and ${passwordVar} must be set.`,
    );
  }
  return new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 5432),
    database: process.env.DB_NAME ?? "postgres",
    user,
    password,
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    // Supabase requires SSL. Set DB_SSL=false only for a local test database.
    ssl: process.env.DB_SSL === "false" ? false : { rejectUnauthorized: false },
  });
}

function reader(): Pool {
  globalForPg.studioReader ??= makePool("DB_USER", "DB_PASSWORD");
  return globalForPg.studioReader;
}

function writer(): Pool {
  globalForPg.studioWriter ??= makePool("DB_WRITE_USER", "DB_WRITE_PASSWORD");
  return globalForPg.studioWriter;
}

export async function readRates<T extends QueryResultRow>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result = await reader().query<T>(sql, params);
  return result.rows;
}

export async function queryStudio<T extends QueryResultRow>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result = await writer().query<T>(sql, params);
  return result.rows;
}
