import { describe, expect, it } from 'vitest';
import { schemaEnum } from '../src/infra/enums';
import { catalog } from '../src/questions/catalog';
import { optionsFromSchema } from '../src/questions/options';
import { ask } from '../src/questions/engine';
import type { Draft } from '../src/infra/types';
import type { Option } from '../src/questions/types';

// Issue 35, step 1: the lists of choices come from the schema's enums. This is the drift test: a value the schema adds, renames or removes
// shows up here, and the catalog follows without a hand edit (the catalog only words the values).
// Steps 2 and 3 are not done: the types and the allowed values of the project model (src/model/schema.ts, zod) and the intent rule and
// its test against the toolkit's rule. See docs/QUESTION-CATALOG.md, "Where choices come from".
type Slot = { where: string; path: string; options: Option[]; notOffered?: Record<string, string> };
const slots: Slot[] = catalog.flatMap((q) => [
  ...(q.options ? [{ where: q.id, path: q.path, options: q.options, notOffered: q.notOffered }] : []),
  ...(q.columns ?? []).filter((c) => c.options).map((c) => ({ where: `${q.id}.${c.key}`, path: `${q.path}[].${c.key}`, options: c.options!, notOffered: c.notOffered })),
]);

// Choices the schema does not list as an enum, so they stay in the catalog.
const noEnum = ['networking.storage.tor_switches', 'storage.san.iscsi.targets.fabric'];

describe('option lists follow the schema enums', () => {
  it('finds the choices of the catalog', () => {
    expect(slots.length).toBeGreaterThan(40);
  });

  for (const s of slots.filter((x) => !noEnum.includes(x.where))) {
    it(`${s.where} offers exactly the values of ${s.path}`, () => {
      const values = schemaEnum(s.path);
      expect(values, `${s.path} has no enum in the schema`).toBeDefined();
      expect(s.options.map((o) => o.value)).toEqual(values!.filter((v) => !(String(v) in (s.notOffered ?? {}))));
    });

    it(`${s.where} leaves out only values the schema has`, () => {
      const values = (schemaEnum(s.path) ?? []).map(String);
      for (const v of Object.keys(s.notOffered ?? {})) expect(values, `${v} is not an enum value of ${s.path}`).toContain(v);
    });
  }

  it('lists the choices that have no enum in the schema', () => {
    for (const w of noEnum) {
      const s = slots.find((x) => x.where === w)!;
      expect(schemaEnum(s.path)).toBeUndefined();
    }
  });

  it('every select or choice with an enum in the schema has its choices', () => {
    const without = catalog.filter((q) => (q.kind === 'select' || q.kind === 'choice') && !q.options && schemaEnum(q.path)).map((q) => q.id);
    expect(without).toEqual([]);
  });

  it('a value the catalog has no wording for is offered with a plain label', () => {
    const offered = optionsFromSchema('network_devices[].type', [{ value: 'switch', label: 'Switch (as worded)' }])!;
    expect(offered.map((o) => o.value)).toEqual(schemaEnum('network_devices[].type'));
    expect(offered[0]).toEqual({ value: 'switch', label: 'Switch (as worded)' });
    expect(offered.find((o) => o.value === 'console_server')?.label).toBe('Console server');
    expect(offered.some((o) => o.value === 'wireless_controller')).toBe(true);
  });

  it('keeps a value the schema no longer has, so the lists above fail instead of the page', () => {
    const offered = optionsFromSchema('network_devices[].role', [{ value: 'retired', label: 'Retired' }])!;
    expect(offered.at(-1)?.value).toBe('retired');
  });

  it('a value outside the choices of a table column is a problem', () => {
    const q = catalog.find((x) => x.id === 'network_devices')!;
    const bad: Draft = { network_devices: [{ hostname: 'sw1', type: 'toaster' }] } as unknown as Draft;
    expect(ask(q, bad)[0].problem).toMatch(/isn't one of the choices/);
    const good: Draft = { network_devices: [{ hostname: 'sw1', type: 'wireless_controller' }] } as unknown as Draft;
    expect(ask(q, good)[0].problem).toBeUndefined();
  });
});
