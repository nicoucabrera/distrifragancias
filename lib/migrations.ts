/**
 * Schema migrations — the single source of truth for the database structure.
 *
 * Migrations run once per database and are recorded in `schema_migrations`,
 * so every environment (local, staging, production) converges on the same
 * shape. The SQL lives here instead of loose .sql files because serverless
 * deployments (e.g. Vercel) do not bundle unreferenced files: importing the
 * statements keeps them in the build output on every target.
 *
 * Rules for adding a migration:
 *   1. Append a new entry with the next version number — never edit an
 *      already-applied migration.
 *   2. Prefer plain `sql`. Use an `up()` hook only when MySQL cannot express
 *      the change as a single idempotent statement (conditional DDL).
 */

/** Anything that can run a statement (the real pool or a test fake). */
export interface Queryable {
  query(sql: string, params?: any[]): Promise<any>;
}

export interface Migration {
  version: number;
  name: string;
  /** Single idempotent SQL statement (CREATE TABLE IF NOT EXISTS, ...). */
  sql?: string;
  /** One-time conditional/legacy step that plain SQL cannot express. */
  up?: (db: Queryable) => Promise<void>;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'create_perfumes',
    sql: `
      CREATE TABLE IF NOT EXISTS PERFUMES (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        marca VARCHAR(255) NOT NULL,
        nombre VARCHAR(1024) NOT NULL,
        usdt VARCHAR(32) NOT NULL,
        pesos INT NOT NULL,
        INDEX idx_nombre (nombre(255)),
        INDEX idx_marca (marca(255))
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `,
  },
  {
    version: 2,
    name: 'create_discounted_winners',
    sql: `
      CREATE TABLE IF NOT EXISTS discounted_winners (
        id INT AUTO_INCREMENT PRIMARY KEY,
        product_id VARCHAR(255) NOT NULL,
        marca VARCHAR(255) NOT NULL,
        nombre VARCHAR(255) NOT NULL,
        usdt VARCHAR(32) NOT NULL,
        pesos INT NOT NULL,
        discount_usdt INT NOT NULL,
        discount_pesos INT NOT NULL,
        final_usdt VARCHAR(32) NOT NULL,
        final_pesos INT NOT NULL,
        quantity INT NOT NULL DEFAULT 0,
        is_manual BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `,
  },
  {
    version: 3,
    name: 'create_saved_quotes',
    sql: `
      CREATE TABLE IF NOT EXISTS saved_quotes (
        id INT AUTO_INCREMENT PRIMARY KEY,
        client_name VARCHAR(255) NOT NULL,
        items TEXT NOT NULL,
        client_tel VARCHAR(64) DEFAULT '',
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_client_name (client_name)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `,
  },
  {
    version: 4,
    name: 'create_price_update_log',
    sql: `
      CREATE TABLE IF NOT EXISTS price_update_log (
        id INT AUTO_INCREMENT PRIMARY KEY,
        factor DECIMAL(12,4) NOT NULL,
        affected_rows INT NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `,
  },
  {
    version: 5,
    name: 'normalize_legacy_columns',
    // Databases created by older versions of the app (or the old seed script)
    // may predate some columns or have a non-AUTO_INCREMENT id. Plain SQL
    // cannot do conditional DDL in MySQL, so this runs once as code.
    up: async (db: Queryable) => {
      const [idColumns] = await db.query("SHOW COLUMNS FROM PERFUMES LIKE 'id'");
      if (!Array.isArray(idColumns) || idColumns.length === 0) {
        await db.query(
          'ALTER TABLE PERFUMES ADD COLUMN id INT NOT NULL AUTO_INCREMENT PRIMARY KEY FIRST',
        );
      } else {
        // The legacy seed script created `id INT PRIMARY KEY` without
        // AUTO_INCREMENT; inserts without an explicit id require it.
        const extra = String((idColumns[0] as any)?.Extra ?? '').toLowerCase();
        if (!extra.includes('auto_increment')) {
          await db.query(
            'ALTER TABLE PERFUMES MODIFY COLUMN id INT NOT NULL AUTO_INCREMENT PRIMARY KEY',
          );
        }
      }

      const [quantityColumns] = await db.query(
        "SHOW COLUMNS FROM discounted_winners LIKE 'quantity'",
      );
      if (!Array.isArray(quantityColumns) || quantityColumns.length === 0) {
        await db.query(
          'ALTER TABLE discounted_winners ADD COLUMN quantity INT NOT NULL DEFAULT 0',
        );
      }

      const [productIdColumns] = await db.query(
        "SHOW COLUMNS FROM discounted_winners LIKE 'product_id'",
      );
      if (Array.isArray(productIdColumns) && productIdColumns.length > 0) {
        const columnType = (productIdColumns[0] as any).Type?.toString?.().toLowerCase?.();
        if (columnType?.startsWith('int')) {
          await db.query(
            'ALTER TABLE discounted_winners MODIFY COLUMN product_id VARCHAR(255) NOT NULL',
          );
        }
      }

      const [manualColumns] = await db.query(
        "SHOW COLUMNS FROM discounted_winners LIKE 'is_manual'",
      );
      if (!Array.isArray(manualColumns) || manualColumns.length === 0) {
        await db.query(
          'ALTER TABLE discounted_winners ADD COLUMN is_manual BOOLEAN NOT NULL DEFAULT FALSE',
        );
      }
    },
  },
];

/**
 * Apply every migration this database has not recorded yet, in ascending
 * version order. MySQL commits DDL implicitly, so each migration is its own
 * unit: it either succeeds (and is recorded) or the whole run stops and the
 * next request retries.
 */
export async function runMigrationsOnce(
  db: Queryable,
  migrations: Migration[] = MIGRATIONS,
): Promise<void> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INT NOT NULL PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  const [rows] = await db.query('SELECT version FROM schema_migrations');
  const applied = new Set(
    (Array.isArray(rows) ? rows : []).map((row: any) => Number(row.version)),
  );

  const ordered = [...migrations].sort((a, b) => a.version - b.version);
  for (const migration of ordered) {
    if (applied.has(migration.version)) continue;

    if (migration.sql) {
      await db.query(migration.sql);
    } else if (migration.up) {
      await migration.up(db);
    } else {
      throw new Error(
        `Migration ${migration.version} (${migration.name}) defines neither sql nor up`,
      );
    }

    // INSERT IGNORE: two cold starts may race; the first record wins and the
    // already-applied migration is a no-op for the loser.
    await db.query(
      'INSERT IGNORE INTO schema_migrations (version, name) VALUES (?, ?)',
      [migration.version, migration.name],
    );
  }
}
