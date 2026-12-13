import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyPatch, parseSizingHandoff, parseSurveyorPlan, previewConflicts } from '../src/imports/surveyor';
import { createExampleProject } from '../src/examples/exampleLab';
import { parseProjectFile } from '../src/imports/projectFile';
import { buildInfrastructure } from '../src/exports/infrastructureYml';
import { createEmptyProject } from '../src/model/defaults';
import { projectSchema } from '../src/model/schema';
import { project } from './helpers';

function manifest(nodeCount: number) {
  return {
    schemaVersion: '1.0',
    provenance: { notes: 'Imported from Surveyor' },
    inputs: {
      hardware: { nodeCount, capacityDrivesPerNode: 4, cacheDrivesPerNode: 2, coresPerNode: 16, memoryPerNodeGB: 256 },
      volumes: [
        { name: 'Fast', resiliency: 'two-way-mirror', plannedSizeTB: 2 },
        { name: 'Unknown', resiliency: 'unknown-resiliency', plannedSizeTB: 1 },
        { name: 'Big', resiliency: 'dual-parity', plannedSizeTB: 5.5 },
      ],
    },
  };
}

describe('Surveyor import', () => {
  it('maps a valid manifest to nodes and volumes and skips a volume it does not know', () => {
    const result = parseSurveyorPlan(JSON.stringify(manifest(3)));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.patch.nodes).toHaveLength(3);
    expect(result.patch.nodes[0]).toMatchObject({ name: 'node1', cores: 16, memoryGiB: 256, drives: 6 });
    expect(result.patch.volumes).toEqual([
      { name: 'Fast', sizeGiB: 1862, resiliency: 'two-way' }, // 2 TB (decimal) in GiB, rounded down
      { name: 'Big', sizeGiB: 5122, resiliency: 'parity' },
    ]);
    expect(result.patch.notes).toContain('Imported from Surveyor');
  });

  it('rejects another major version and a node count outside 1 to 16', () => {
    const version = parseSurveyorPlan(JSON.stringify({ ...manifest(1), schemaVersion: '2.0' }));
    expect(version.ok).toBe(false);
    if (!version.ok) expect(version.error).toContain('2.0');
    for (const n of [0, 17, 100]) {
      const r = parseSurveyorPlan(JSON.stringify(manifest(n)));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toContain('nodeCount');
    }
  });

  it('previews no conflicts for an empty design, and the count differences for one that has data', () => {
    const parsed = parseSurveyorPlan(JSON.stringify(manifest(3)));
    if (!parsed.ok) throw new Error('manifest should parse');
    expect(previewConflicts(createEmptyProject('empty'), parsed.patch)).toEqual([]);
    const current = project({
      hardware: { nodes: [{ name: 'a', cores: 16, memoryGiB: 256, drives: 6 }, { name: 'b', cores: 16, memoryGiB: 256, drives: 6 }] },
      storage: { volumes: [{ name: 'v1', sizeGiB: 100, resiliency: 'two-way' }] },
    });
    const conflicts = previewConflicts(current, parsed.patch);
    expect(conflicts).toContainEqual({ field: 'nodes.count', current: '2', incoming: '3' });
    expect(conflicts).toContainEqual({ field: 'volumes.count', current: '1', incoming: '2' });
  });

  it('applies a patch without changing the original and returns a valid project', () => {
    const parsed = parseSurveyorPlan(JSON.stringify(manifest(3)));
    if (!parsed.ok) throw new Error('manifest should parse');
    const current = createEmptyProject('keep');
    const next = applyPatch(current, parsed.patch);
    expect(next).not.toBe(current);
    expect(current.hardware.nodes).toHaveLength(0);
    expect(next.hardware.nodes).toHaveLength(3);
    expect(next.project.notes).toContain('Imported from Surveyor');
    expect(() => projectSchema.parse(next)).not.toThrow();
  });
});

describe('project file', () => {
  it('accepts a saved project and rejects one that is not', () => {
    const ok = parseProjectFile(JSON.stringify(createEmptyProject('x')));
    expect(ok.ok).toBe(true);
    const bad = parseProjectFile('{}');
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.length).toBeGreaterThan(0);
  });

  it('keeps the secret names and the ZTP admin user name, and opens an older file without them', () => {
    const p = createEmptyProject('x');
    p.identity = { ...p.identity, localAdminUsernameSecret: 'a-user', localAdminPasswordSecret: 'a-pass', lcmPasswordSecret: 'a-lcm' };
    p.provisioning = { ...p.provisioning, adminUsername: 'ztpadmin', adminPasswordSecret: 'z-pass' };
    const back = parseProjectFile(JSON.stringify(p));
    expect(back.ok && [back.project.identity.localAdminUsernameSecret, back.project.identity.localAdminPasswordSecret, back.project.identity.lcmPasswordSecret, back.project.provisioning.adminUsername, back.project.provisioning.adminPasswordSecret]).toEqual(['a-user', 'a-pass', 'a-lcm', 'ztpadmin', 'z-pass']);
    const old = JSON.parse(JSON.stringify(createEmptyProject('x')));
    for (const k of ['localAdminUsernameSecret', 'localAdminPasswordSecret', 'lcmPasswordSecret']) delete old.identity[k];
    for (const k of ['adminUsername', 'adminPasswordSecret']) delete old.provisioning[k];
    const opened = parseProjectFile(JSON.stringify(old));
    expect(opened.ok && [opened.project.identity.lcmPasswordSecret, opened.project.provisioning.adminUsername]).toEqual(['', '']);
  });
});

describe('a real Surveyor 2.8.0 project file', () => {
  const text = readFileSync(resolve(__dirname, 'fixtures', 'surveyor-project.json'), 'utf8');

  it('is accepted (kind azurelocal-surveyor-project, numeric schemaVersion 1)', () => {
    const result = parseSurveyorPlan(text);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.patch.nodes).toHaveLength(2);
    expect(result.patch.nodes[0]).toMatchObject({ cores: 64, memoryGiB: 256, drives: 4 });
    expect(result.patch.volumes).toEqual([
      { name: 'Volume1', sizeGiB: 4135, resiliency: 'two-way', provisioning: 'fixed' },
      { name: 'Volume2', sizeGiB: 4135, resiliency: 'two-way', provisioning: 'fixed' },
    ]);
    expect(result.patch.name).toBe('Azure Local plan');
    expect(result.patch.driveLayout).toEqual({ capacity: { media: 'nvme', count: 4, sizeTB: 3.84 }, cache: { media: 'nvme', count: 0, sizeTB: 0 } });
    expect(result.patch.notes).toContain('Surveyor 2.8.0');
    expect(result.patch.notes).toContain('4 capacity drives per node of 3.84 TB (nvme)');
  });

  it('applies to a clean design: the plan name, nodes, volumes and the notes with what it planned', () => {
    const result = parseSurveyorPlan(text);
    if (!result.ok) throw new Error(result.error);
    const applied = applyPatch(createEmptyProject('Untitled project'), result.patch);
    expect(applied.meta.name).toBe('Azure Local plan');
    expect(applied.hardware.nodes).toHaveLength(2);
    expect(applied.storage.volumes).toHaveLength(2);
    expect(applied.project.notes).toContain('capacity drives per node');
  });

  it('keeps the name of a design that already has one', () => {
    const result = parseSurveyorPlan(text);
    if (!result.ok) throw new Error(result.error);
    expect(applyPatch(createEmptyProject('My design'), result.patch).meta.name).toBe('My design');
  });

  it('says what it expected when the file is neither format', () => {
    const result = parseSurveyorPlan(JSON.stringify({ kind: 'something-else', schemaVersion: 1, inputs: {} }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('azurelocal-surveyor-project');
  });
});
// tests/fixtures/surveyor-sizing-handoff.json is a copy of Surveyor's docs/reference/sizing-handoff.example.json, which a
// Surveyor unit test keeps equal to what Surveyor writes.
describe('the Surveyor sizing handoff', () => {
  const text = readFileSync(resolve(__dirname, 'fixtures', 'surveyor-sizing-handoff.json'), 'utf8');

  it('brings in the sized cluster: machines, cores, memory, drives, volumes and the plan name', () => {
    const result = parseSurveyorPlan(text);
    if (!result.ok) throw new Error(result.error);
    expect(result.patch.nodes).toHaveLength(4);
    expect(result.patch.nodes[0]).toMatchObject({ name: 'node1', ip: '', cores: 32, memoryGiB: 256, drives: 6 });
    expect(result.patch.driveLayout).toEqual({ capacity: { media: 'nvme', count: 6, sizeTB: 3.84 }, cache: { media: 'nvme', count: 0, sizeTB: 0 } });
    expect(result.patch.volumes).toEqual([
      { name: 'Volume1', sizeGiB: 4135, resiliency: 'two-way', provisioning: 'fixed' },
      { name: 'Volume2', sizeGiB: 1862, resiliency: 'two-way', provisioning: 'thin' },
    ]);
    expect(result.patch.topology).toBe('standard');
    expect(result.patch.name).toBe('Example plan');
    expect(result.patch.notes).toContain('sized against Azure Local 12.2611');
    expect(result.patch.notes).toContain('effective usable capacity 25.04 TB');
    expect(result.patch.notes).toContain('the sizing health check passed');
    // The values the design has no field for are in the notes, and the default resiliency starts new volumes.
    expect(result.patch.notes).toContain('hyperthreading on');
    expect(result.patch.notes).toContain('default volume resiliency three_way');
    expect(result.patch.notes).toContain('infrastructure volume 0.25 TB');
    expect(result.patch.defaultResiliency).toBe('three-way');
  });

  it('reads provisioning_type, and provisioning from a 1.0 file', () => {
    const doc = JSON.parse(text) as Record<string, any>;
    doc.storage.volumes = [
      { name: 'New', size_gib: 100, resiliency: 'two_way', provisioning_type: 'thin' },
      { name: 'Old', size_gib: 100, resiliency: 'two_way', provisioning: 'fixed' },
      { name: 'Neither', size_gib: 100, resiliency: 'two_way' },
    ];
    const result = parseSizingHandoff(doc);
    if (!result.ok) throw new Error(result.error);
    expect(result.patch.volumes.map((v) => v.provisioning)).toEqual(['thin', 'fixed', undefined]);
  });

  it('refuses a plan of more than 16 machines', () => {
    const doc = JSON.parse(text) as Record<string, any>;
    doc.cluster.node_count = 17;
    const result = parseSizingHandoff(doc);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('1 to 16');
  });

  it('a rack-aware handoff with a four-way mirror and a cache tier', () => {
    const doc = JSON.parse(text) as Record<string, any>;
    doc.cluster = { node_count: 4, topology: 'rack_aware' };
    doc.hardware.drives.cache = { media: 'ssd', count: 2, size_tb: 1.6 };
    doc.storage.volumes = [{ name: 'Zoned', size_gib: 1024, resiliency: 'four_way', provisioning_type: 'fixed' }];
    const result = parseSurveyorPlan(JSON.stringify(doc));
    if (!result.ok) throw new Error(result.error);
    expect(result.patch.topology).toBe('rack-aware');
    expect(result.patch.volumes).toEqual([{ name: 'Zoned', sizeGiB: 1024, resiliency: 'four-way', provisioning: 'fixed' }]);
    expect(result.patch.driveLayout?.cache).toEqual({ media: 'ssd', count: 2, sizeTB: 1.6 });
    expect(result.patch.nodes[0].drives).toBe(8);
  });

  it('applies to a clean design and the export writes it in infrastructure.yml', () => {
    const result = parseSurveyorPlan(text);
    if (!result.ok) throw new Error(result.error);
    const applied = applyPatch(createEmptyProject('Untitled project'), result.patch);
    const doc = buildInfrastructure(applied);
    expect(doc.hardware?.cpu_cores).toBe(32);
    expect(doc.hardware?.memory_gib).toBe(256);
    expect(doc.hardware?.drives?.capacity).toEqual({ media: 'nvme', count: 6, size_tb: 3.84 });
    expect(doc.storage?.volumes).toEqual([
      { name: 'Volume1', size_gib: 4135, resiliency: 'two_way', provisioning_type: 'fixed' },
      { name: 'Volume2', size_gib: 1862, resiliency: 'two_way', provisioning_type: 'thin' },
    ]);
    expect(applied.storage.defaultResiliency).toBe('three-way');
  });

  it('imports into a design that has data: the machines keep their identity, and the preview lists what changes', () => {
    const result = parseSizingHandoff(JSON.parse(text));
    if (!result.ok) throw new Error(result.error);
    const before = createExampleProject();
    const identity = before.hardware.nodes.map((n) => ({ name: n.name, ip: n.ip, serial: n.serial }));
    expect(identity[0].ip).toBe('192.0.2.11');
    const conflicts = previewConflicts(before, result.patch);
    const fields = conflicts.map((c) => c.field);
    expect(fields).toContain('nodes.count');
    expect(fields).toContain('storage.driveLayout');
    expect(fields.some((f) => f.startsWith('volumes['))).toBe(true);
    const after = applyPatch(before, result.patch);
    expect(after.hardware.nodes).toHaveLength(4);
    expect(after.hardware.nodes.slice(0, identity.length).map((n) => ({ name: n.name, ip: n.ip, serial: n.serial }))).toEqual(identity);
    expect(after.hardware.nodes[0]).toMatchObject({ cores: 32, memoryGiB: 256, drives: 6 });
    expect(after.hardware.nodes[3]).toMatchObject({ name: 'node4', ip: '' });
  });

  it('lists the identity of a machine that is not in the plan as lost', () => {
    const result = parseSizingHandoff({ ...JSON.parse(text), cluster: { node_count: 1, topology: 'standard' } });
    if (!result.ok) throw new Error(result.error);
    const before = createExampleProject();
    const lost = previewConflicts(before, result.patch).find((c) => c.field.startsWith('nodes[1]'));
    expect(lost?.current).toContain('management address 192.0.2.12');
    expect(lost?.current).toContain('serial number EXAMPLE-0002');
    expect(applyPatch(before, result.patch).hardware.nodes).toHaveLength(1);
  });

  it('refuses another major version', () => {
    const doc = JSON.parse(text) as Record<string, unknown>;
    const result = parseSurveyorPlan(JSON.stringify({ ...doc, schemaVersion: '2.0' }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('not 1.x');
  });

  it('a Surveyor 2.9 four-way mirror volume in a plan manifest is no longer skipped', () => {
    const result = parseSurveyorPlan(JSON.stringify({ schemaVersion: '1.0', inputs: { hardware: { nodeCount: 4, rackAware: true }, volumes: [{ name: 'Z', plannedSizeTB: 1, resiliency: 'four-way-mirror' }] } }));
    if (!result.ok) throw new Error(result.error);
    expect(result.patch.volumes).toEqual([{ name: 'Z', sizeGiB: 931, resiliency: 'four-way' }]);
  });
});
