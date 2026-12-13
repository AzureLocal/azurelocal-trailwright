import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { buildInfrastructure, buildInfrastructureYml } from '../src/exports/infrastructureYml';
import { parseInfrastructureYml, projectFromInfrastructure } from '../src/imports/infrastructureYml';
import { createEmptyProject } from '../src/model/defaults';
import { isOwned } from '../src/questions/ownership';

const DIR = resolve(__dirname, 'fixtures/infra');
const FIXTURES = readdirSync(DIR).filter((f) => f.endsWith('.yml'));
const read = (f: string): string => readFileSync(resolve(DIR, f), 'utf8');

function leaves(v: unknown, path: string[] = [], out = new Map<string, unknown>()): Map<string, unknown> {
  if (Array.isArray(v) && v.length) v.forEach((x, i) => leaves(x, [...path, String(i)], out));
  else if (v && typeof v === 'object' && Object.keys(v).length) Object.entries(v).forEach(([k, x]) => leaves(x, [...path, k], out));
  else if (!(Array.isArray(v) && !v.length) && !(v && typeof v === 'object')) out.set(path.join('.'), v);
  return out;
}

// What the export deliberately does not write back, by fixture (with the reason). _metadata is the export's own and is never compared.
const NOT_WRITTEN: Record<string, string[]> = {
  // The site-wide management address mode is written on the management port (the deprecated key would repeat it).
  '*': ['networking.management.ip_assignment'],
  // The export writes storage.configuration_mode only for a design with Storage Spaces Direct.
  'disaggregated-fibre-channel-proxy.yml': ['storage.configuration_mode'],
  // The older management form is superseded by network_adapters; the SBE family and version belong to a vendor-specific question that does not apply.
  'infrastructure.example.yml': ['nodes.0.management.ip_address', 'nodes.0.management.mac_address', 'nodes.1.management.ip_address', 'nodes.1.management.mac_address', 'hardware.sbe.family', 'hardware.sbe.version'],
};

describe('preserved: keys no screen or question owns', () => {
  it('owns the keys the catalog asks and the export writes, not the rest', () => {
    expect(isOwned(['nodes', '0', 'serial_number'])).toBe(true);
    expect(isOwned(['network_devices', '1', 'name'])).toBe(true);
    expect(isOwned(['_metadata', 'generated_by'])).toBe(true);
    expect(isOwned(['extensions', 'x'])).toBe(false);
    expect(isOwned(['hardware', 'bios', 'EmbNic1Nic2'])).toBe(false);
  });

  it('is written back on export, and is not written for a key a question owns', () => {
    const p = createEmptyProject('Round trip');
    p.preserved = { hardware: { bios: { EmbNic1Nic2: 'Disabled' } }, extensions: { owner: 'x' }, site: { datacenter: 'DC1' }, environment: { owner: 'stale' } };
    const out = buildInfrastructure(p) as Record<string, any>;
    expect(out.hardware.bios).toEqual({ EmbNic1Nic2: 'Disabled' });
    expect(out.extensions).toEqual({ owner: 'x' });
    // site.datacenter is unowned and written; environment.owner is a question's: preserved never writes it.
    expect(out.site.datacenter).toBe('DC1');
    expect(out.environment?.owner).toBeUndefined();
  });

  it('never overrides a value the design gives', () => {
    const p = createEmptyProject('Round trip');
    p.preserved = { security: { telemetry: { eu_location: true } } };
    expect((buildInfrastructure(p) as Record<string, any>).security.telemetry.eu_location).toBe(false);
  });

  it('survives a project JSON round trip', () => {
    const p = createEmptyProject('Round trip');
    p.preserved = { extensions: { a: [1, 2] } };
    const back = JSON.parse(JSON.stringify(p)) as typeof p;
    expect(buildInfrastructureYml(back)).toBe(buildInfrastructureYml(p));
  });
});

describe('import into answers and preserved', () => {
  it('splits the file by ownership and keeps no secret in clear text', () => {
    const text = [
      '_metadata: { schema_version: "5.6.0" }',
      'environment: { owner: "Ops" }',
      'site: { datacenter: "DC1" }',
      'extensions: { token: "plain-text-value", ref: "keyvault://kv-x/y" }',
    ].join('\n');
    const r = parseInfrastructureYml(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.answers).toEqual({ _metadata: { schema_version: '5.6.0' }, environment: { owner: 'Ops' } });
    expect(r.preserved).toEqual({ site: { datacenter: 'DC1' }, extensions: { ref: 'keyvault://kv-x/y' } });
    expect(r.dropped).toEqual(['extensions.token']);
  });

  it('refuses what is not an infrastructure.yml of schema 5', () => {
    expect(parseInfrastructureYml('a: [').ok).toBe(false);
    expect(parseInfrastructureYml('- a\n- b').ok).toBe(false);
    expect(parseInfrastructureYml('site: { name: x }').ok).toBe(false);
  });

  it.each(FIXTURES)('%s: every key is in answers or preserved, once', (f) => {
    const r = parseInfrastructureYml(read(f));
    if (!r.ok) throw new Error(r.error);
    const total = leaves(parse(read(f)));
    const a = leaves(r.answers);
    const b = leaves(r.preserved);
    for (const k of a.keys()) expect(b.has(k)).toBe(false);
    expect(a.size + b.size).toBe(total.size);
  });
});

describe('import, map and export', () => {
  it.each(FIXTURES)('%s: every key of the file is written back with its value', (f) => {
    const r = parseInfrastructureYml(read(f));
    if (!r.ok) throw new Error(r.error);
    const out = leaves(buildInfrastructure(projectFromInfrastructure(r, 'imported')));
    const allowed = new Set([...(NOT_WRITTEN['*'] ?? []), ...(NOT_WRITTEN[f] ?? [])]);
    const diff = [...leaves(parse(read(f)))].filter(([k, v]) => !k.startsWith('_metadata') && !allowed.has(k) && out.get(k) !== v).map(([k, v]) => `${k}: ${JSON.stringify(v)} -> ${JSON.stringify(out.get(k))}`);
    expect(diff).toEqual([]);
  });

  it.each(FIXTURES)('%s: a second import and export changes nothing', (f) => {
    const r = parseInfrastructureYml(read(f));
    if (!r.ok) throw new Error(r.error);
    const first = buildInfrastructureYml(projectFromInfrastructure(r, 'imported'));
    const again = parseInfrastructureYml(first);
    if (!again.ok) throw new Error(again.error);
    expect(buildInfrastructureYml(projectFromInfrastructure(again, 'imported'))).toBe(first);
  });
});
