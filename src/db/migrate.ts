import 'dotenv/config';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { resolveDbConnectionConfig } from './config.ts';

/**
 * Executes pending Drizzle SQL migrations from ./drizzle against PostgreSQL.
 * Safe for clean databases. For pre-existing databases provisioned before
 * Drizzle migrations were added, use the baseline instructions in README.md.
 */
async function runMigrations() {
  const conn = resolveDbConnectionConfig({ preferAdmin: true });

  if (!conn.host || !conn.database || !conn.user || !conn.password) {
    throw new Error(
      'Database credentials missing. Set SQL_HOST, SQL_DB_NAME, and SQL_ADMIN_USER/SQL_ADMIN_PASSWORD (or SQL_USER/SQL_PASSWORD).'
    );
  }

  const pool = new Pool({
    host: conn.host,
    port: conn.port,
    database: conn.database,
    user: conn.user,
    password: conn.password,
    ssl: conn.ssl,
    max: 1,
    connectionTimeoutMillis: 15000,
    keepAlive: true,
  });

  try {
    const db = drizzle(pool);
    const migrationsFolder = path.resolve(process.cwd(), 'drizzle');
    console.log(
      `Applying Drizzle migrations from ${migrationsFolder} (ssl=${conn.ssl ? 'enabled' : 'disabled'})...`
    );
    await migrate(db, { migrationsFolder });
    console.log('Migrations applied successfully.');
  } finally {
    await pool.end();
  }
}

runMigrations().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
