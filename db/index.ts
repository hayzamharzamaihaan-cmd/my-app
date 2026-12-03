import { getDatabase } from '@netlify/database';
import { drizzle } from 'drizzle-orm/netlify-db';
import * as schema from './schema.ts';

let connection: ReturnType<typeof createDatabase> | undefined;

function createDatabase() {
  const client = getDatabase();
  client.pool.options.idleTimeoutMillis = 25_000;
  return drizzle({ client, schema });
}

export const getDb = () => connection ??= createDatabase();
