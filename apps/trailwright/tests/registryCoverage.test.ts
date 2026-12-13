import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildCoverageDoc, coverage, needsToolkitKey, schemaLeaves } from './registryCoverage';
import full from '../src/infra/infrastructure.schema.json';

// docs/REGISTRY-COVERAGE.md lists the registry keys Trailwright does not collect yet. Regenerate with: npm run docs:coverage
const file = resolve(__dirname, '..', '..', '..', 'docs', 'REGISTRY-COVERAGE.md');

describe('registry coverage', () => {
  if (process.env.UPDATE_COVERAGE_DOC) writeFileSync(file, buildCoverageDoc());

  it('every question writes to a key the registry (its schema) has', () => {
    expect(coverage().questionsWithoutKey).toEqual([]);
  });

  it('the site-readiness items that need a toolkit key still have no key in the schema', () => {
    const keys = schemaLeaves(full as Record<string, unknown>);
    for (const m of needsToolkitKey) expect(keys.filter((k) => m.found.test(k)), `${m.item}: the schema has a key now; ask for it and remove the item`).toEqual([]);
  });

  it('the list of keys without a question is current: regenerate with npm run docs:coverage', () => {
    expect(readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).toBe(buildCoverageDoc());
  });
});
