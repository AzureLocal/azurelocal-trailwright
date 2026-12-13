import { describe, expect, it } from 'vitest';
import { exportKinds } from '../src/exports';
import { buildSwitchInventoryCsv, hasSwitchInventory } from '../src/exports/switchInventory';
import { runRules } from '../src/rules';
import { createExampleProject } from '../src/examples/exampleLab';
import type { Project } from '../src/model/schema';

// Issue 28: the switch inventory export and the readiness checks of the recorded switches (fictional names, documentation addresses).
const withDevices = (devices: unknown[], over: Partial<Project['networking']> = {}): Project => {
  const p = createExampleProject();
  p.networking = { ...p.networking, storage: 'switched', torSwitches: 2, ...over };
  p.answers = { ...p.answers, network_devices: devices } as Project['answers'];
  return p;
};
const sw = (extra: Record<string, unknown> = {}) => ({ hostname: 'sw-a', type: 'switch', firmware_version: '1.0', mtu: 9216, ...extra });
const findings = (p: Project, id: string) => runRules(p).filter((f) => f.id === id);

describe('switch inventory export', () => {
  it('is offered only when a device was recorded', () => {
    expect(hasSwitchInventory(createExampleProject())).toBe(false);
    const kind = exportKinds.find((k) => k.id === 'switch-inventory-csv')!;
    expect(kind.available!(createExampleProject())).toBe(false);
    expect(kind.available!(withDevices([sw()]))).toBe(true);
  });

  it('writes a header and one row per device with the nested keys flattened', () => {
    const csv = buildSwitchInventoryCsv(withDevices([sw({ vendor: 'Example', serial_number: 'SN0001', management: { ip_address: '192.0.2.10', vlan_id: 10 }, ports: { node_ports: ['Eth1/1', 'Eth1/2'], peer_link: ['Eth1/49'] }, ha: { enabled: true, peer_address: '192.0.2.11' } })]));
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[0].split(',')[0]).toBe('Host name');
    const row = lines[1].split(',');
    expect(row.slice(0, 8)).toEqual(['sw-a', 'switch', '', 'Example', '', 'SN0001', '1.0', '9216']);
    expect(lines[1]).toContain('192.0.2.10,10,,Eth1/1; Eth1/2,,Eth1/49,,true');
  });

  it('quotes a cell with a comma and neutralises a formula', () => {
    const csv = buildSwitchInventoryCsv(withDevices([sw({ model: 'A, B', hostname: '=cmd()' })]));
    expect(csv).toContain('"A, B"');
    expect(csv).toContain("'=cmd()");
  });
});

describe('switch readiness rules', () => {
  it('stay quiet when no inventory was recorded and when it is complete', () => {
    const none = createExampleProject();
    expect(runRules(none).filter((f) => f.id.startsWith('DEV-'))).toEqual([]);
    const ok = withDevices([sw(), sw({ hostname: 'sw-b', management: { ip_address: '192.0.2.11' } })]);
    expect(runRules(ok).filter((f) => f.id.startsWith('DEV-'))).toEqual([]);
  });

  it('DEV-001 counts the switches against the top-of-rack switches of the design', () => {
    expect(findings(withDevices([sw()]), 'DEV-001')).toHaveLength(1);
    expect(findings(withDevices([sw()], { torSwitches: 1 }), 'DEV-001')).toHaveLength(0);
    expect(findings(withDevices([{ hostname: 'fw-a', type: 'firewall' }, sw(), sw({ hostname: 'sw-b' })]), 'DEV-001')).toHaveLength(0);
  });

  it('DEV-002 flags a switch MTU below jumbo frames, and not a firewall or an unrecorded MTU', () => {
    const p = withDevices([sw({ mtu: 1500 }), sw({ hostname: 'sw-b', mtu: undefined }), { hostname: 'fw-a', type: 'firewall', mtu: 1500 }]);
    const found = findings(p, 'DEV-002');
    expect(found).toHaveLength(1);
    expect(found[0].message).toContain('sw-a');
  });

  it('DEV-003 flags a repeated host name or management address', () => {
    const p = withDevices([sw({ management: { ip_address: '192.0.2.10' } }), sw({ hostname: 'SW-A', management: { ip_address: '192.0.2.10' } })]);
    expect(findings(p, 'DEV-003')).toHaveLength(2);
    expect(findings(p, 'DEV-003').every((f) => f.severity === 'error')).toBe(true);
    expect(findings(withDevices([sw({ management: { ip_address: 'dhcp' } }), sw({ hostname: 'sw-b', management: { ip_address: 'dhcp' } })]), 'DEV-003')).toHaveLength(0);
  });

  it('DEV-004 names the switches without a firmware version', () => {
    const found = findings(withDevices([sw({ firmware_version: undefined }), sw({ hostname: 'sw-b' })]), 'DEV-004');
    expect(found).toHaveLength(1);
    expect(found[0].message).toContain('sw-a');
    expect(found[0].message).not.toContain('sw-b');
  });
});
