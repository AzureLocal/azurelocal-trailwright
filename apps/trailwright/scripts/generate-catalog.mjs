// Regenerates public/catalog/question-catalog.json from the question catalog: runs the catalog export test in update mode.
import { spawnSync } from 'node:child_process';
import process from 'node:process';

const result = spawnSync('npx', ['vitest', 'run', 'tests/catalogExport.test.ts'], { env: { ...process.env, UPDATE_CATALOG_JSON: '1' }, stdio: 'inherit', shell: true });
process.exit(result.status ?? 1);
