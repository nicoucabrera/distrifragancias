import mysql from 'mysql2/promise';
import { runMigrationsOnce } from './migrations';

const mysqlPort = Number(process.env.MYSQL_PORT ?? 3306);
const mysqlDatabase = process.env.MYSQL_DATABASE ?? 'defaultdb';
const useSSL = String(process.env.MYSQL_SSL ?? '').toLowerCase() === 'true';

const pool = mysql.createPool({
  host: process.env.MYSQL_HOST,
  port: mysqlPort,
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: mysqlDatabase,
  ssl: useSSL ? { rejectUnauthorized: false } : undefined,
  waitForConnections: true,
  connectionLimit: 2,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  idleTimeout: 30000,
  connectTimeout: 20000,
});

// The free MySQL host aggressively closes idle connections, which surfaces as
// PROTOCOL_CONNECTION_LOST / ECONNRESET errors. Retry those transient failures.
const RETRYABLE_CODES = new Set(['PROTOCOL_CONNECTION_LOST', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE']);

export async function queryWithRetry<T = any>(
  sql: string,
  params: Array<string | number> = [],
  retries = 2,
): Promise<[T, any]> {
  let lastError: any;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return (await pool.query(sql, params)) as unknown as [T, any];
    } catch (error: any) {
      lastError = error;
      if (!RETRYABLE_CODES.has(error?.code)) throw error;
      // brief backoff before retrying a dropped connection
      await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
    }
  }
  throw lastError;
}

let schemaReady: Promise<void> | null = null;

/**
 * Bring the database up to date with `lib/migrations.ts` (the single source
 * of truth for the schema). Runs once per process: concurrent callers share
 * the same run, and a failure clears the cache so the next request retries.
 */
export function ensureSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = runMigrationsOnce(pool).catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

export { pool };
