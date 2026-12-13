import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { catalog, stepOrder } from '../src/questions/catalog';
import { buildCatalogJson, CATALOG_FORMAT } from '../src/questions/exportCatalog';
import { SCHEMA_VERSION } from '../src/infra/types';

// public/catalog/question-catalog.json is generated from the catalog and published with the site; the docs Site Assessment page reads it.
// Regenerate with: npm run docs:catalog --workspace apps/trailwright
const file = resolve(__dirname, '..', 'public', 'catalog', 'question-catalog.json');

describe('the published question catalog', () => {
  if (process.env.UPDATE_CATALOG_JSON) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, buildCatalogJson());
  }
  const published = (): string => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

  it('is current: regenerate with npm run docs:catalog when a question changes', () => {
    expect(published()).toBe(buildCatalogJson());
  });

  it('has every question once, in the catalog order, with its step, label and help', () => {
    const doc = JSON.parse(published());
    expect(doc.format).toBe(CATALOG_FORMAT);
    expect(doc.schema_version).toBe(SCHEMA_VERSION);
    expect(doc.questions.map((q: { id: string }) => q.id)).toEqual(catalog.map((q) => q.id));
    expect(doc.questions.map((q: { order: number }) => q.order)).toEqual(catalog.map((_, i) => i + 1));
    expect(doc.steps.map((s: { id: string }) => s.id)).toEqual(stepOrder.map((s) => s.id));
    for (const q of doc.questions) {
      expect(q.label, q.id).toBeTruthy();
      expect(doc.steps.some((s: { id: string }) => s.id === q.step), q.id).toBe(true);
      expect(['manual', 'discoverable']).toContain(q.collected);
    }
    const help = catalog.find((q) => q.help)!;
    expect(doc.questions.find((q: { id: string }) => q.id === help.id).help).toBe(help.help);
  });

  it('carries the options of a choice and the columns of a table', () => {
    const doc = JSON.parse(published());
    const byId = (id: string) => doc.questions.find((q: { id: string }) => q.id === id);
    expect(byId('scenario.outbound_path').options.map((o: { value: string }) => o.value)).toContain('arc_gateway');
    expect(byId('network_devices').columns.map((c: { key: string }) => c.key)).toContain('hostname');
  });
});
