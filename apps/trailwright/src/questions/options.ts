// Option lists come from the schema. A question's own options say how a value reads (label, description, when it can be picked);
// which values exist, and in what order, is the schema's enum (src/infra/enums.ts). A value the schema adds shows up as an option
// with a plain label without a change here; a value the catalog does not offer says so in notOffered, with the reason.
import { humanize, schemaEnum } from '../infra/enums';
import type { Column, Option, Question } from './types';

export function optionsFromSchema(path: string, written: Option[] | undefined, notOffered?: Record<string, string>): Option[] | undefined {
  const values = schemaEnum(path);
  if (!written || !values) return written;
  const by = new Map(written.map((o) => [o.value, o]));
  const offered = values.filter((v) => !(String(v) in (notOffered ?? {})));
  // A value the catalog words but the schema does not have stays, so a retired value is a test failure (tests/schemaOptions.test.ts), not a crash.
  const extra = written.filter((o) => !values.includes(o.value));
  return [...offered.map((v) => by.get(v) ?? { value: v, label: humanize(v) }), ...extra];
}

export function bindSchemaOptions(questions: Question[]): Question[] {
  return questions.map((q) => {
    const columns = q.columns?.map((c: Column) => (c.options ? { ...c, options: optionsFromSchema(`${q.path}[].${c.key}`, c.options, c.notOffered) } : c));
    return { ...q, ...(q.options ? { options: optionsFromSchema(q.path, q.options, q.notOffered) } : {}), ...(columns ? { columns } : {}) };
  });
}
