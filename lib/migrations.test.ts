import { describe, it, expect } from 'vitest';
import { MIGRATIONS, runMigrationsOnce, Migration, Queryable } from './migrations';

interface FakeDb {
  db: Queryable;
  queries: Array<{ sql: string; params: any[] }>;
}

function makeDb(options: { applied?: number[]; failOn?: string } = {}): FakeDb {
  const queries: Array<{ sql: string; params: any[] }> = [];
  const applied = options.applied ?? [];
  const db: Queryable = {
    async query(sql: string, params: any[] = []) {
      queries.push({ sql, params });
      if (options.failOn && sql.includes(options.failOn)) {
        throw new Error(`migration failed: ${options.failOn}`);
      }
      if (sql.includes('SELECT version FROM schema_migrations')) {
        return [applied.map((version) => ({ version })), []];
      }
      return [{ affectedRows: 1 }, []];
    },
  };
  return { db, queries };
}

const fixture: Migration[] = [
  { version: 1, name: 'first', sql: 'CREATE TABLE first ()' },
  { version: 2, name: 'second', sql: 'CREATE TABLE second ()' },
  { version: 3, name: 'legacy', up: async () => {} },
];

describe('MIGRATIONS registry', () => {
  it('has unique, strictly ascending versions starting at 1', () => {
    const versions = MIGRATIONS.map((m) => m.version);
    expect(versions).toEqual([...versions].sort((a, b) => a - b));
    expect(new Set(versions).size).toBe(versions.length);
    expect(versions[0]).toBe(1);
  });

  it('every migration defines sql or an up() hook', () => {
    for (const migration of MIGRATIONS) {
      expect(
        Boolean(migration.sql) || typeof migration.up === 'function',
        `${migration.version}_${migration.name} has neither sql nor up`,
      ).toBe(true);
    }
  });
});

describe('runMigrationsOnce', () => {
  it('creates the schema_migrations ledger before anything else', async () => {
    const { db, queries } = makeDb();
    await runMigrationsOnce(db, fixture);
    expect(queries[0].sql).toContain('CREATE TABLE IF NOT EXISTS schema_migrations');
  });

  it('applies pending migrations in ascending order and records each one', async () => {
    const { db, queries } = makeDb();
    await runMigrationsOnce(db, fixture);

    const statements = queries.map((q) => q.sql);
    expect(statements.indexOf('CREATE TABLE first ()')).toBeLessThan(
      statements.indexOf('CREATE TABLE second ()'),
    );
    expect(statements.some((s) => s.includes('INSERT IGNORE INTO schema_migrations'))).toBe(true);

    const recorded = queries
      .filter((q) => q.sql.includes('INSERT IGNORE INTO schema_migrations'))
      .map((q) => q.params[0]);
    expect(recorded).toEqual([1, 2, 3]);
  });

  it('skips versions that are already recorded', async () => {
    const { db, queries } = makeDb({ applied: [1] });
    await runMigrationsOnce(db, fixture);

    const statements = queries.map((q) => q.sql);
    expect(statements).not.toContain('CREATE TABLE first ()');
    expect(statements).toContain('CREATE TABLE second ()');

    const recorded = queries
      .filter((q) => q.sql.includes('INSERT IGNORE INTO schema_migrations'))
      .map((q) => q.params[0]);
    expect(recorded).toEqual([2, 3]);
  });

  it('invokes up() hooks for pending legacy migrations', async () => {
    let ran = false;
    const migrations: Migration[] = [
      { version: 1, name: 'legacy', up: async () => { ran = true; } },
    ];
    const { db } = makeDb();
    await runMigrationsOnce(db, migrations);
    expect(ran).toBe(true);
  });

  it('stops and does not record a migration that fails', async () => {
    const { db, queries } = makeDb({ failOn: 'CREATE TABLE second ()' });
    await expect(runMigrationsOnce(db, fixture)).rejects.toThrow('migration failed');

    const recorded = queries
      .filter((q) => q.sql.includes('INSERT IGNORE INTO schema_migrations'))
      .map((q) => q.params[0]);
    expect(recorded).toEqual([1]);
  });
});
