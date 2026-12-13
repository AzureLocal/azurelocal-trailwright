// Regenerates docs/REGISTRY-COVERAGE.md: the registry keys Trailwright writes that no question collects. Runs the coverage test in update mode.
import { spawnSync } from 'node:child_process';
import process from 'node:process';

const result = spawnSync('npx', ['vitest', 'run', 'tests/registryCoverage.test.ts'], { env: { ...process.env, UPDATE_COVERAGE_DOC: '1' }, stdio: 'inherit', shell: true });
process.exit(result.status ?? 1);
