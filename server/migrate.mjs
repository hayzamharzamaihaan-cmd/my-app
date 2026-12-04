import pg from 'pg';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const MIGRATION_DIRS = [
  'netlify/database/migrations',
  'server/migrations',
];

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
    let files;
    try { files = await readdir(dir); } catch { continue; }
    const sqlFiles = files.filter(f => f.endsWith('.sql')).sort();

    for (const file of sqlFiles) {
      const migrationId = `${dir}/${file}`;
      const done = await client.query('SELECT 1 FROM lootlet_migrations WHERE id = $1', [migrationId]);
      if (done.rows.length) { console.log(`  skip ${migrationId}`); continue; }

      const sql = await readFile(join(dir, file), 'utf8');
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
