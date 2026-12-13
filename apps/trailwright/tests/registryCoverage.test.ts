import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildCoverageDoc, coverage } from './registryCoverage';

// docs/REGISTRY-COVERAGE.md lists the registry keys Trailwright does not collect yet. Regenerate with: npm run docs:coverage
const file = resolve(__dirname, '..', '..', '..', 'docs', 'REGISTRY-COVERAGE.md');

describe('registry coverage', () => {
  if (process.env.UPDATE_COVERAGE_DOC) writeFileSync(file, buildCoverageDoc());

  it('every question writes to a key the registry (its schema) has', () => {
    expect(coverage().questionsWithoutKey).toEqual([]);
  });

  it('the list of keys without a question is current: regenerate with npm run docs:coverage', () => {
    expect(readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).toBe(buildCoverageDoc());
  });
});
