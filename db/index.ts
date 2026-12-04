import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from './schema.ts';

let connection;

function createDatabase() {
  const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    idleTimeoutMillis: 25_000,
  });
  return drizzle({ client: pool, schema });
}

export const getDb = () => connection ??= createDatabase();
