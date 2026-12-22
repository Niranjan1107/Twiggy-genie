import 'dotenv/config';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

/**
 * Executes pending Drizzle SQL migrations from ./drizzle against PostgreSQL.
 * Safe for clean databases. For pre-existing databases provisioned before
 * Drizzle migrations were added, use the baseline instructions in README.md.
 */
async function runMigrations() {
  const host = process.env['SQL_HOST'];
  const database = process.env['SQL_DB_NAME'];
  const user = process.env['SQL_ADMIN_USER'] ?? process.env['SQL_USER'];
  const password = process.env['SQL_ADMIN_PASSWORD'] ?? process.env['SQL_PASSWORD'];

  if (!host || !database || !user || !password) {
    throw new Error(
      'Database credentials missing. Set SQL_HOST, SQL_DB_NAME, and SQL_ADMIN_USER/SQL_ADMIN_PASSWORD (or SQL_USER/SQL_PASSWORD).'
    );
  }

  const pool = new Pool({
    host,
    database,
    user,
    password,
    max: 1,
    connectionTimeoutMillis: 15000,
  });

  try {
    const db = drizzle(pool);
    const migrationsFolder = path.resolve(process.cwd(), 'drizzle');
    console.log(`Applying Drizzle migrations from ${migrationsFolder}...`);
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
