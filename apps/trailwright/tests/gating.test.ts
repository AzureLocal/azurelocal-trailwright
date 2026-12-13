import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { buildInfrastructureYml } from '../src/exports';
import { createExampleProject } from '../src/examples/exampleLab';
import { askAll } from '../src/questions/engine';
import type { Draft } from '../src/infra/types';
import type { Project } from '../src/model/schema';
import { exportProjects } from './exportProjects';

// Which questions a design asks, and what its export carries: an answer to a question that does not apply is neither asked nor written.
const doc = (p: Project): Draft => parse(buildInfrastructureYml(p)) as Draft;
const asked = (p: Project, id: string) => askAll(doc(p)).filter((a) => a.question.id === id);
const withAnswers = (p: Project, answers: unknown): Project => ({ ...p, answers: answers as Project['answers'] });

describe('GPU questions (issue 25)', () => {
  it('asks for the count per machine only when the machines have GPUs, and writes it', () => {
    const base = createExampleProject();
    expect(asked(base, 'hardware.gpu.count_per_node').every((a) => !a.applies)).toBe(true);

    const gpu = withAnswers(base, { hardware: { gpu: { enabled: true, model: 'GPU model', count_per_node: 2 } } });
    expect(asked(gpu, 'hardware.gpu.count_per_node').some((a) => a.applies)).toBe(true);
    expect(doc(gpu).hardware?.gpu).toEqual({ enabled: true, model: 'GPU model', count_per_node: 2 });

    // Turning GPUs off leaves no stale count in the export.
    const off = withAnswers(base, { hardware: { gpu: { enabled: false, model: 'GPU model', count_per_node: 2 } } });
    expect(doc(off).hardware?.gpu?.count_per_node).toBeUndefined();
    expect(doc(off).hardware?.gpu?.model).toBeUndefined();
  });

  it('asks the GPU mode only when the machines have GPUs, offers the schema enum, and writes it', () => {
    const base = createExampleProject();
    expect(asked(base, 'hardware.gpu.mode').every((a) => !a.applies)).toBe(true);
    const gpu = withAnswers(base, { hardware: { gpu: { enabled: true, model: 'GPU model', count_per_node: 2, mode: 'GPU-P' } } });
    const q = asked(gpu, 'hardware.gpu.mode').find((a) => a.applies);
    expect(q?.question.options?.map((o) => o.value)).toEqual(['DDA', 'GPU-P']);
    expect(doc(gpu).hardware?.gpu).toEqual({ enabled: true, model: 'GPU model', count_per_node: 2, mode: 'GPU-P' });
    const off = withAnswers(base, { hardware: { gpu: { enabled: false, mode: 'DDA' } } });
    expect(doc(off).hardware?.gpu?.mode).toBeUndefined();
  });

  it('rejects a count that is not a whole number', () => {
    const bad = withAnswers(createExampleProject(), { hardware: { gpu: { enabled: true, count_per_node: -1 } } });
    expect(asked(bad, 'hardware.gpu.count_per_node').some((a) => a.problem)).toBe(true);
  });
});

describe('the provisioning network question (issue 25)', () => {
  const simplified = (answers: unknown): Project => {
    const p = createExampleProject();
    p.provisioning = { ...p.provisioning, osInstall: 'simplified' };
    return withAnswers(p, answers);
  };

  it('is asked for simplified provisioning with static addresses, and not for an ISO install', () => {
    const q = asked(simplified({}), 'networking.management.provisioning_network')[0];
    expect(q.applies && q.required).toBe(true);
    expect(asked(createExampleProject(), 'networking.management.provisioning_network')[0].applies).toBe(false);
  });

  it('is answered by a range or by static, and the answer is written', () => {
    const ranged = simplified({ networking: { management: { provisioning_network: 'dhcp', provisioning_dhcp_range: { start: '192.0.2.150', end: '192.0.2.170' } } } });
    expect(doc(ranged).networking?.management).toMatchObject({ provisioning_network: 'dhcp', provisioning_dhcp_range: { start: '192.0.2.150', end: '192.0.2.170' } });
    const none = simplified({ networking: { management: { provisioning_network: 'static' } } });
    expect(asked(none, 'networking.management.provisioning_dhcp_range.start')[0].applies).toBe(false);
  });
});

// Switching a scenario choice (issue 34): the answers kept for the earlier choice are neither asked nor exported.
const sample = (label: string): Project => exportProjects.find(([l]) => l.startsWith(label))![1]();

describe('switching a scenario choice leaves no stale answers', () => {
  it('SAN to Storage Spaces Direct: no SAN section, no initiator names, and the S2D questions return', () => {
    const san = sample('disaggregated SAN');
    expect(doc(san).storage?.san?.iscsi?.targets).toHaveLength(1);
    expect(doc(san).nodes?.[0].san?.initiator_iqn).toBeTruthy();
    expect(asked(san, 'storage.volumes').every((a) => !a.applies)).toBe(true);

    const s2d: Project = { ...san, deployment: { ...san.deployment, architecture: 'hyperconverged' }, storage: { ...san.storage, architecture: 's2d' } };
    const out = doc(s2d);
    expect(out.storage?.san).toBeUndefined();
    expect(out.nodes?.every((n) => n.san === undefined)).toBe(true);
    expect(asked(s2d, 'storage.volumes').some((a) => a.applies)).toBe(true);
  });

  it('iSCSI to Fibre Channel: the iSCSI targets and initiator names go, the fabric questions apply', () => {
    const san = sample('disaggregated SAN');
    const fc: Project = { ...san, deployment: { ...san.deployment, sanType: 'fibre-channel' } };
    const out = doc(fc);
    expect(out.storage?.san?.type).toBe('fibre_channel');
    expect(out.storage?.san?.iscsi).toBeUndefined();
    expect(out.nodes?.every((n) => n.san?.initiator_iqn === undefined)).toBe(true);
    expect(asked(fc, 'storage.san.fibre_channel.fabrics').some((a) => a.applies)).toBe(true);
    expect(asked(san, 'storage.san.fibre_channel.fabrics').every((a) => !a.applies)).toBe(true);
  });

  it('simplified provisioning to an ISO install: the BMC login and the provisioning network go', () => {
    const ztp = sample('ports on every machine');
    expect(doc(ztp).hardware?.bmc?.username).toBe('bmc-admin');
    const iso: Project = { ...ztp, provisioning: { ...ztp.provisioning, osInstall: 'iso' } };
    const out = doc(iso);
    expect(out.hardware?.bmc?.username).toBeUndefined();
    expect(out.hardware?.bmc?.password).toBeUndefined();
    expect(out.networking?.management?.provisioning_network).toBeUndefined();
    expect(out.networking?.management?.provisioning_dhcp_range).toBeUndefined();
  });

  it('Active Directory to local identity: the Active Directory answers go', () => {
    const p = withAnswers(sample('Active Directory'), { identity: { active_directory: { netbios_name: 'EXAMPLE' } } });
    expect(doc(p).identity?.active_directory?.netbios_name).toBe('EXAMPLE');
    const local: Project = { ...p, identity: { ...p.identity, mode: 'local-identity-key-vault' } };
    expect(doc(local).identity?.active_directory).toBeUndefined();
  });

  it('a proxy path to direct: the proxy answers go', () => {
    const p = withAnswers(sample('Active Directory'), { networking: { outbound: { proxy: { bypass: 'localhost,127.0.0.1' } } } });
    const proxy: Project = { ...p, connectivity: { ...p.connectivity, path: 'proxy', proxyUrl: 'http://proxy.example.com:3128' } };
    expect(doc(proxy).networking?.outbound?.proxy).toMatchObject({ url: 'http://proxy.example.com:3128', bypass: 'localhost,127.0.0.1' });
    const direct: Project = { ...proxy, connectivity: { ...proxy.connectivity, path: 'direct' } };
    expect(doc(direct).networking?.outbound?.proxy).toBeUndefined();
  });

  it('rack aware to standard: no zones', () => {
    const rack = sample('rack-aware');
    expect(doc(rack).nodes?.map((n) => n.zone)).toEqual(['Zone1', 'Zone1', 'Zone2', 'Zone2']);
    const standard: Project = { ...rack, hardware: { ...rack.hardware, topology: 'standard' } };
    expect(doc(standard).nodes?.every((n) => n.zone === undefined)).toBe(true);
  });

  it('connected to disconnected operations and back: the disconnected section follows', () => {
    const dop = sample('disconnected operations');
    expect(doc(dop).disconnected).toBeDefined();
    const connected: Project = { ...dop, deployment: { ...dop.deployment, mode: 'connected' } };
    expect(doc(connected).disconnected).toBeUndefined();
  });
});

describe('defaults and layout (issue 27)', () => {
  it('a new design starts with the management and compute intent and a storage intent', async () => {
    const { createEmptyProject } = await import('../src/model/defaults');
    const p = createEmptyProject('new');
    expect(p.networking.intents.map((i) => [i.name, i.traffic])).toEqual([['Management_Compute', ['management', 'compute']], ['Storage', ['storage']]]);
    expect(p.networking.vlans).toEqual([]);
  });

  it('suggests one intent when there is no storage network, and two with one', async () => {
    const { catalog } = await import('../src/questions/catalog');
    const q = catalog.find((x) => x.id === 'networking.intents')!;
    const one = createExampleProject();
    one.hardware = { ...one.hardware, nodes: one.hardware.nodes.slice(0, 1) };
    expect((q.suggest!(doc(one)) as unknown[]).length).toBe(1);
    expect((q.suggest!(doc(createExampleProject())) as unknown[]).length).toBe(2);
  });

  it('asks for the identity that runs the automation on the instance step, with the deployment', async () => {
    const { catalog } = await import('../src/questions/catalog');
    expect(catalog.find((q) => q.id === 'azure.automation_identity.type')!.step).toBe('cluster');
  });

  it('leaves a VLAN without a name out of infrastructure.yml', () => {
    const p = createExampleProject();
    p.networking = { ...p.networking, vlans: [...p.networking.vlans, { name: '', id: 0 }] };
    expect(doc(p).networking?.vlans?.every((v) => !!v.name)).toBe(true);
  });
});

describe('switch inventory (issue 28)', () => {
  it('writes the firmware, serial number and MTU of a network device', () => {
    const p = withAnswers(createExampleProject(), { network_devices: [{ hostname: 'sw-example-01', type: 'switch', vendor: 'Vendor', model: 'Model', serial_number: 'SN0001', firmware_version: '1.2.3', mtu: 9216 }] });
    expect(doc(p).network_devices?.[0]).toMatchObject({ hostname: 'sw-example-01', serial_number: 'SN0001', firmware_version: '1.2.3', mtu: 9216 });
  });

  it('asks the SAN inventory only for a SAN design', () => {
    for (const id of ['storage.san.array.vendor', 'storage.san.iscsi.targets', 'nodes.san.initiator_iqn']) {
      expect(asked(createExampleProject(), id).every((a) => !a.applies), id).toBe(true);
    }
    expect(asked(sample('disaggregated SAN'), 'storage.san.iscsi.targets').some((a) => a.applies)).toBe(true);
  });
});
