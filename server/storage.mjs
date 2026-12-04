import { mkdirSync } from 'node:fs';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

const DATA_DIR = process.env.BLOB_STORAGE_DIR || join(process.cwd(), 'data', 'blobs');

export function getStore({ name }) {
  const storeDir = join(DATA_DIR, name);
  mkdirSync(storeDir, { recursive: true });

  return {
    async set(id, blob) {
      const buffer = blob instanceof Blob ? Buffer.from(await blob.arrayBuffer()) : Buffer.from(blob);
      await writeFile(join(storeDir, id), buffer);
    },
    async get(id, { type } = {}) {
      try {
        const data = await readFile(join(storeDir, id));
        if (type === 'blob') return new Blob([data]);
        return data;
      } catch {
        return null;
      }
    },
    async delete(id) {
      try { await rm(join(storeDir, id)); } catch { /* ignore */ }
    },
  };
}
