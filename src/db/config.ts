export type DbSslConfig = false | { rejectUnauthorized: boolean };

/**
 * Determines whether PostgreSQL connections should use TLS/SSL.
 * - Preserves non-SSL behavior for local/private/Unix-socket hosts (e.g., local Postgres or internal proxy).
 * - Automatically enables verified TLS for Neon (*.neon.tech) and other public remote hosts.
 * - Can be overridden explicitly via SQL_SSL ("true"/"require" or "false"/"disable").
 */
export function resolveDbSsl(host?: string): DbSslConfig {
  const override = process.env['SQL_SSL']?.trim().toLowerCase();
  if (override === 'false' || override === '0' || override === 'disable' || override === 'off') {
    return false;
  }
  if (override === 'true' || override === '1' || override === 'require' || override === 'on') {
    return { rejectUnauthorized: true };
  }

  const normalizedHost = (host ?? '').trim().toLowerCase();
  if (!normalizedHost) {
    return false;
  }

  // Localhost, Unix socket path, or RFC1918 private network address
  if (
    /^(localhost|127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|\/)/.test(normalizedHost)
  ) {
    return false;
  }

  // Neon and all other public remote PostgreSQL hosts use TLS
  return { rejectUnauthorized: true };
}

export interface DbConnectionConfig {
  host: string | undefined;
  port: number;
  database: string | undefined;
  user: string | undefined;
  password: string | undefined;
  ssl: DbSslConfig;
}

export function resolveDbConnectionConfig(options?: {
  preferAdmin?: boolean;
}): DbConnectionConfig {
  const host = process.env['SQL_HOST']?.trim() || undefined;
  const database = process.env['SQL_DB_NAME']?.trim() || undefined;
  const parsedPort = Number(process.env['SQL_PORT'] ?? 5432);
  const port = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 5432;

  const user = options?.preferAdmin
    ? (process.env['SQL_ADMIN_USER']?.trim() || process.env['SQL_USER']?.trim() || undefined)
    : (process.env['SQL_USER']?.trim() || undefined);

  const password = options?.preferAdmin
    ? (process.env['SQL_ADMIN_PASSWORD']?.trim() || process.env['SQL_PASSWORD']?.trim() || undefined)
    : (process.env['SQL_PASSWORD']?.trim() || undefined);

  return {
    host,
    port,
    database,
    user,
    password,
    ssl: resolveDbSsl(host),
  };
}
