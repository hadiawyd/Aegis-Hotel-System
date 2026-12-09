// Rebuilds the database from schema.sql + constraints.sql + seed.sql. Usage: npm run db:reset
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { pool } from '../src/config/db.js';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to reset a production database.');
  process.exit(1);
}

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../database');
// Order matters: constraints.sql runs before seed.sql so the seed is validated by every rule.
for (const file of ['schema.sql', 'constraints.sql', 'seed.sql']) {
  await pool.query(readFileSync(path.join(dir, file), 'utf8'));
  console.log(`applied ${file}`);
}
await pool.end();
