import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';
import { resolveDbConnectionConfig } from './config.ts';

dotenv.config();

const conn = resolveDbConnectionConfig({ preferAdmin: true });
const hasDbCredentials = Boolean(conn.host && conn.database && conn.user && conn.password);

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  ...(hasDbCredentials
    ? {
        dbCredentials: {
          host: conn.host!,
          port: conn.port,
          user: conn.user!,
          password: conn.password!,
          database: conn.database!,
          ssl: conn.ssl === false ? false : 'require',
        },
      }
    : {}),
  verbose: true,
});
