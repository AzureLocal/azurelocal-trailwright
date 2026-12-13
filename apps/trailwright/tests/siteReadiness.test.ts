import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { buildInfrastructureYml } from '../src/exports';
import { createExampleProject } from '../src/examples/exampleLab';
import { askAll } from '../src/questions/engine';
import type { Draft } from '../src/infra/types';
import type { Project } from '../src/model/schema';
import { exportProjects } from './exportProjects';

// The site-readiness questions (issue 28): directory functional levels and forwarders, and the switch rows (management, ports, HA).
// Every one is a key the schema has; the answers are checked as they are typed and the export validates against the schema.
const schema = JSON.parse(readFileSync(resolve(__dirname, '..', 'src', 'infra', 'infrastructure.schema.json'), 'utf8')) as Record<string, unknown>;
const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema);
const doc = (p: Project): Draft => parse(buildInfrastructureYml(p)) as Draft;
const asked = (p: Project, id: string) => askAll(doc(p)).filter((a) => a.question.id === id);
const withAnswers = (p: Project, answers: unknown): Project => ({ ...p, answers: answers as Project['answers'] });
const sample = (label: string): Project => exportProjects.find(([l]) => l.startsWith(label))![1]();
const adProject = () => sample('Active Directory');
const problemsOf = (d: unknown): string[] => (validate(d) ? [] : (validate.errors ?? []).filter((e) => e.keyword !== 'if').map((e) => `${e.instancePath} ${e.message}`));

describe('directory functional levels and DNS forwarders', () => {
  const ad = (extra: Record<string, unknown>) => withAnswers(adProject(), { identity: { active_directory: extra } });

  it('are asked for Active Directory only, and are optional', () => {
    for (const id of ['identity.active_directory.forest_functional_level', 'identity.active_directory.domain_functional_level', 'identity.active_directory.dns_forwarders']) {
      const a = asked(adProject(), id)[0];
      expect(a.applies && !a.required).toBe(true);
      expect(asked(createExampleProject(), id)[0].applies).toBe(false);
    }
  });

  it('are written, and the export validates against the schema', () => {
    const p = ad({ forest_functional_level: 'WinThreshold', domain_functional_level: 'Win2025', dns_forwarders: ['192.0.2.53', '192.0.2.54'] });
    expect(doc(p).identity?.active_directory).toMatchObject({ forest_functional_level: 'WinThreshold', domain_functional_level: 'Win2025', dns_forwarders: ['192.0.2.53', '192.0.2.54'] });
    expect(problemsOf(parse(buildInfrastructureYml(p)))).toEqual([]);
  });

  it('rejects a domain level below the forest level, and accepts it above', () => {
    expect(asked(ad({ forest_functional_level: 'Win2025', domain_functional_level: 'WinThreshold' }), 'identity.active_directory.domain_functional_level')[0].problem).toMatch(/lower than the forest/);
    expect(asked(ad({ forest_functional_level: 'WinThreshold', domain_functional_level: 'Win2025' }), 'identity.active_directory.domain_functional_level')[0].problem).toBeUndefined();
  });

  it('rejects a level the schema does not have', () => {
    expect(asked(ad({ forest_functional_level: 'Win2012' }), 'identity.active_directory.forest_functional_level')[0].problem).toMatch(/isn't one of the choices/);
  });

  it('rejects a forwarder that is not an address, or is listed twice', () => {
    expect(asked(ad({ dns_forwarders: ['dns.example.com'] }), 'identity.active_directory.dns_forwarders')[0].problem).toMatch(/isn't an IPv4/);
    expect(asked(ad({ dns_forwarders: ['192.0.2.53', '192.0.2.53'] }), 'identity.active_directory.dns_forwarders')[0].problem).toMatch(/twice/);
  });
});

describe('DNS zone, DNS servers and time servers', () => {
  const local = (answers: unknown) => withAnswers(createExampleProject(), answers);
  const zone = (name: string): Project => {
    const p = createExampleProject();
    return { ...p, identity: { ...p.identity, mode: 'local-identity-key-vault', dnsZoneName: name } };
  };

  it('check the DNS zone of local identity', () => {
    expect(asked(zone('azl'), 'identity.local_identity.dns_zone')[0].problem).toBeDefined();
    expect(asked(zone('azl.example.com'), 'identity.local_identity.dns_zone')[0].problem).toBeUndefined();
  });

  it('check the time servers', () => {
    expect(asked(local({ networking: { ntp_servers: ['not a host'] } }), 'networking.ntp_servers')[0].problem).toMatch(/not a host name/);
    expect(asked(local({ networking: { ntp_servers: ['time.example.com', '192.0.2.10'] } }), 'networking.ntp_servers')[0].problem).toBeUndefined();
  });
});

describe('network device rows: management, ports and HA', () => {
  const device = (row: Record<string, unknown>) => withAnswers(createExampleProject(), { network_devices: [{ hostname: 'sw-a', type: 'switch', ...row }] });
  const problem = (row: Record<string, unknown>) => asked(device(row), 'network_devices')[0].problem;

  it('write the ports and the HA pair as nested keys, and validate against the schema', () => {
    const row = {
      management: { ip_address: '192.0.2.2', vlan_id: 10, protocol: 'ssh' },
      ports: { node_ports: ['Eth1/1', 'Eth1/2'], uplinks: ['Eth1/49'], peer_link: ['Eth1/53', 'Eth1/54'], native_vlan_id: 1 },
      ha: { enabled: true, mode: 'VLT', domain_id: 1, peer_address: '192.0.2.3', priority: 100 },
    };
    const p = device(row);
    expect(doc(p).network_devices?.[0]).toMatchObject(row);
    expect(problem(row)).toBeUndefined();
    expect(problemsOf(parse(buildInfrastructureYml(p)))).toEqual([]);
  });

  it('offers every type the schema has, including a wireless controller', () => {
    expect(problem({ type: 'wireless_controller' })).toBeUndefined();
    expect(problem({ type: 'toaster' })).toMatch(/isn't one of the choices/);
  });

  it('rejects a management address that is not an address or dhcp, and accepts dhcp', () => {
    expect(problem({ management: { ip_address: 'sw-a.example.com' } })).toMatch(/management address/);
    expect(problem({ management: { ip_address: 'dhcp' } })).toBeUndefined();
  });

  it('rejects numbers outside the schema ranges', () => {
    expect(problem({ mtu: 1400 })).toMatch(/MTU/);
    expect(problem({ mtu: 9216 })).toBeUndefined();
    expect(problem({ ports: { native_vlan_id: 4095 } })).toMatch(/native VLAN/);
    expect(problem({ ha: { domain_id: 256 } })).toMatch(/domain ID/);
    expect(problem({ ha: { priority: 0 } })).toMatch(/priority/);
    expect(problem({ management: { vlan_id: 5000 } })).toMatch(/management VLAN/);
  });

  it('rejects a port used for two jobs', () => {
    expect(problem({ ports: { node_ports: ['Eth1/1'], uplinks: ['Eth1/1'] } })).toMatch(/Eth1\/1 is listed more than once/);
  });

  it('asks a switch in an HA pair for its peer link ports', () => {
    expect(problem({ ha: { enabled: true, mode: 'MLAG' } })).toMatch(/peer link/);
    expect(problem({ type: 'firewall', ha: { enabled: true } })).toBeUndefined();
    expect(problem({ ha: { enabled: true }, ports: { peer_link: ['Eth1/53'] } })).toBeUndefined();
  });

  it('rejects an HA peer address that is not an address', () => {
    expect(problem({ ha: { peer_address: 'peer' } })).toMatch(/peer address/);
  });
});

describe('host bus adapters of a SAN design', () => {
  it('are asked only when the design has a SAN, and the answer is written per machine', () => {
    const san = sample('disaggregated SAN');
    const q = asked(san, 'nodes.san.hbas');
    expect(q.length).toBeGreaterThan(0);
    expect(q.every((a) => a.applies && !a.required)).toBe(true);
    expect(asked(createExampleProject(), 'nodes.san.hbas').every((a) => !a.applies)).toBe(true);
    const p = withAnswers(san, { nodes: [{ san: { hbas: [{ slot: 'Slot 2', type: 'fibre_channel', model: 'HBA model' }] } }] });
    expect(doc(p).nodes?.[0].san?.hbas).toEqual([{ slot: 'Slot 2', type: 'fibre_channel', model: 'HBA model' }]);
    expect(problemsOf(parse(buildInfrastructureYml(p)))).toEqual([]);
  });

  it('rejects an adapter type the schema does not have', () => {
    const p = withAnswers(sample('disaggregated SAN'), { nodes: [{ san: { hbas: [{ slot: 'Slot 2', type: 'infiniband' }] } }] });
    expect(asked(p, 'nodes.san.hbas')[0].problem).toMatch(/isn't one of the choices/);
  });
});
