// The question catalog as data, for the documentation site: the Site Assessment page is generated from this file, so the page and the
// tool ask the same questions. Written to public/catalog/question-catalog.json by `npm run docs:catalog`; a test fails when the file is
// out of date. The format is described in docs/QUESTION-CATALOG.md.
import { SCHEMA_VERSION } from '../infra/types';
import { CURRENT_RELEASE } from '../model/release';
import { catalog, stepOrder } from './catalog';
import { ownerLabels } from './types';
import type { Column, Option, Question } from './types';

// Bump when a field of the file is renamed, removed or changes meaning; adding a field does not change it.
export const CATALOG_FORMAT = 1;

const option = (o: Option) => ({ value: o.value, label: o.label, ...(o.description ? { description: o.description } : {}) });
const column = (c: Column) => ({ key: c.key, label: c.label, kind: c.kind, ...(c.required ? { required: true } : {}), ...(c.options ? { options: c.options.map(option) } : {}) });

function entry(q: Question) {
  return {
    id: q.id,
    path: q.path,
    step: q.step,
    ...(q.group ? { group: q.group } : {}),
    label: q.label,
    ...(q.help ? { help: q.help } : {}),
    ...(q.learnUrl ? { learn_url: q.learnUrl } : {}),
    owner: q.owner,
    kind: q.kind,
    // Per node: the question is asked once for each machine.
    ...(q.path.includes('[]') ? { per_node: true } : {}),
    // Hardware discovery (the toolkit's Invoke-HardwareDiscovery.ps1) can read the value: you type it only when discovery cannot.
    collected: q.discovery ? 'discoverable' : 'manual',
    // The conditions are code; the file says only whether the question depends on the design (applies_conditionally) and whether it is
    // required whenever it applies (required: when_applies) or its need depends on the design or it is optional (required: conditional).
    applies_conditionally: !!q.appliesWhen,
    required: q.requiredWhen ? 'conditional' : 'when_applies',
    ...(q.options ? { options: q.options.map(option) } : {}),
    ...(q.columns ? { columns: q.columns.map(column) } : {}),
  };
}

export function buildCatalogJson(): string {
  const doc = {
    format: CATALOG_FORMAT,
    generated_by: 'azurelocal-trailwright',
    schema_version: SCHEMA_VERSION,
    release: CURRENT_RELEASE,
    owners: ownerLabels,
    steps: stepOrder.map((s, i) => ({ id: s.id, title: s.title, order: i + 1, ...(s.optional ? { optional: true } : {}) })),
    questions: catalog.map((q, i) => ({ order: i + 1, ...entry(q) })),
  };
  return `${JSON.stringify(doc, null, 2)}\n`;
}
