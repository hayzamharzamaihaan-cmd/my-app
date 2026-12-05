import pg from 'pg';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const MIGRATION_DIRS = [
  'netlify/database/migrations',
  'server/migrations',
];

// Recursively collect .sql files so both flat files (server/migrations/0001_xxx.sql)
// and nested Netlify-style migrations (netlify/.../20261203110051_xxx/migration.sql)
// are discovered and applied in the correct order.
async function findSqlFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...await findSqlFiles(fullPath));
    } else if (entry.name.endsWith('.sql')) {
      results.push(fullPath);
    }
  }
  return results;
}

async function migrate() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }

  const client = new pg.Client({ connectionString });
  await client.connect();

  await client.query(`
    CREATE TABLE IF NOT EXISTS lootlet_migrations (
      id text PRIMARY KEY,
      run_at timestamp with time zone DEFAULT now() NOT NULL
    )
  `);

  for (const dir of MIGRATION_DIRS) {
    let sqlFiles;
    try { sqlFiles = await findSqlFiles(dir); } catch { continue; }
    sqlFiles.sort();

    for (const file of sqlFiles) {
      const migrationId = file;
      const done = await client.query('SELECT 1 FROM lootlet_migrations WHERE id = $1', [migrationId]);
      if (done.rows.length) { console.log(`  skip ${migrationId}`); continue; }

      const sql = await readFile(file, 'utf8');
      const statements = sql.split('--> statement-breakpoint').map(s => s.trim()).filter(Boolean);
      for (const stmt of statements) {
        await client.query(stmt);
      }

      await client.query('INSERT INTO lootlet_migrations (id) VALUES ($1)', [migrationId]);
      console.log(`  applied ${migrationId}`);
    }
  }

  await client.end();
  console.log('Migrations complete.');
}

migrate().catch(err => { console.error('Migration failed:', err.message); process.exit(1); });
