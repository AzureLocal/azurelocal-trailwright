// Volumes for Storage Spaces Direct, LUNs for a SAN. A SAN design never sees the S2D questions and the reverse.
import type { Draft } from '../../infra/types';
import type { Question } from '../types';
import { isRackAware, learn, nodeCount, usesS2d, usesSan } from '../when';

const step = 'storage' as const;

// The resiliency a volume can use, from the machine count and topology (Storage Spaces Direct).
export function allowedResiliency(d: Draft): string[] {
  const n = nodeCount(d);
  if (isRackAware(d)) return n === 2 ? ['two_way'] : ['two_way', 'four_way'];
  if (n <= 1) return ['two_way'];
  if (n === 2) return ['two_way', 'nested_two_way'];
  if (n === 3) return ['two_way', 'three_way'];
  return ['two_way', 'three_way', 'parity'];
}

const resiliencyLabels: Record<string, string> = { two_way: 'Two-way mirror', three_way: 'Three-way mirror', four_way: 'Four-way mirror', parity: 'Dual parity', nested_two_way: 'Nested two-way mirror' };

export const storageQuestions: Question[] = [
  {
    id: 'storage.configuration_mode',
    path: 'storage.configuration_mode',
    step,
    group: 'Volumes the deployment creates',
    label: 'Which volumes does the deployment create?',
    help: 'Express creates the infrastructure volume and a workload volume per machine. Infrastructure only leaves the workload volumes for later.',
    learnUrl: learn.arm,
    owner: 'architect',
    kind: 'select',
    appliesWhen: usesS2d,
    requiredWhen: () => false,
    options: [
      { value: 'express', label: 'Infrastructure and workload volumes (recommended)' },
      { value: 'infra_only', label: 'Infrastructure volume only' },
      { value: 'keep_storage', label: 'Keep the existing data drives', available: (d: Draft) => (nodeCount(d) === 1 ? true : 'Only for a single machine that already has a storage pool.') },
    ],
    recommended: () => ({ value: 'express', reason: 'The deployment creates volumes sized to the pool.' }),
  },
  {
    id: 'storage.volumes',
    path: 'storage.volumes',
    step,
    group: 'Storage Spaces Direct volumes',
    label: 'Workload volumes',
    help: 'Volumes to create after deployment, beyond what the deployment creates.',
    learnUrl: learn.planVolumes,
    owner: 'architect',
    kind: 'table',
    appliesWhen: usesS2d,
    requiredWhen: () => false,
    columns: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'size_gib', label: 'Size (GiB)', kind: 'number', required: true },
      { key: 'resiliency', label: 'Resiliency', kind: 'select', options: Object.entries(resiliencyLabels).map(([value, label]) => ({ value, label })) },
    ],
    newRow: (d, i) => ({ name: `volume${i + 1}`, size_gib: 1024, resiliency: allowedResiliency(d).includes('three_way') ? 'three_way' : 'two_way' }),
    check: (value, d) => {
      const allowed = allowedResiliency(d);
      const bad = (Array.isArray(value) ? value : []).filter((v) => v && typeof v === 'object' && 'resiliency' in v && v.resiliency && !allowed.includes(String(v.resiliency)));
      return bad.length ? `With this design, volumes can be ${allowed.map((a) => resiliencyLabels[a].toLowerCase()).join(' or ')}.` : undefined;
    },
  },
  {
    id: 'storage.san.type',
    path: 'storage.san.type',
    step,
    group: 'SAN',
    label: 'How do the machines reach the SAN?',
    learnUrl: learn.disaggregated,
    owner: 'architect',
    kind: 'choice',
    appliesWhen: usesSan,
    options: [
      { value: 'fibre_channel', label: 'Fibre Channel', description: 'Dual-port HBAs to fabrics A and B.' },
      { value: 'iscsi', label: 'iSCSI', description: 'Over Ethernet ports dedicated to iSCSI.' },
    ],
  },
  { id: 'storage.san.infra_volume_lun_id', path: 'storage.san.infra_volume_lun_id', step, group: 'SAN', label: 'Infrastructure volume LUN ID', help: 'The LUN the deployment uses for the infrastructure volume, at least 250 GB. From the storage team.', owner: 'architect', kind: 'text', appliesWhen: usesSan },
  { id: 'storage.san.performance_history_lun_id', path: 'storage.san.performance_history_lun_id', step, group: 'SAN', label: 'Performance history LUN ID', help: 'At least 20 GB.', owner: 'architect', kind: 'text', appliesWhen: usesSan },
  {
    id: 'storage.san.luns',
    path: 'storage.san.luns',
    step,
    group: 'SAN',
    label: 'Workload LUNs',
    owner: 'architect',
    kind: 'table',
    appliesWhen: usesSan,
    requiredWhen: () => false,
    columns: [
      { key: 'name', label: 'Name', kind: 'text', required: true },
      { key: 'size_gib', label: 'Size (GiB)', kind: 'number', required: true },
      { key: 'lun_id', label: 'LUN ID', kind: 'text' },
    ],
    newRow: (_d, i) => ({ name: `lun${i + 1}`, size_gib: 1024 }),
  },

  // The SAN inventory (schema 5.3): the array, its targets or fabrics, and each machine's initiator name. The toolkit's check AZL-028 stops on an iSCSI
  // SAN without targets and initiator names, and on a Fibre Channel SAN without fabrics and target WWPNs.
  { id: 'storage.san.array.name', path: 'storage.san.array.name', step, group: 'SAN array', label: 'Array name', help: 'For example its host name in the array manager. Documentation only.', owner: 'architect', kind: 'text', appliesWhen: usesSan, requiredWhen: () => false },
  { id: 'storage.san.array.vendor', path: 'storage.san.array.vendor', step, group: 'SAN array', label: 'Array vendor', help: 'The OS configuration matches it with the array’s MPIO vendor and product ID when it claims the array.', owner: 'architect', kind: 'text', appliesWhen: usesSan, requiredWhen: () => false },
  { id: 'storage.san.array.model', path: 'storage.san.array.model', step, group: 'SAN array', label: 'Array model', owner: 'architect', kind: 'text', appliesWhen: usesSan, requiredWhen: () => false },
  {
    id: 'storage.san.iscsi.targets',
    path: 'storage.san.iscsi.targets',
    step,
    group: 'SAN array',
    label: 'iSCSI targets',
    help: 'Each target’s IQN and its portals (an address, optionally with a port: 3260 by default). Without them the OS configuration makes no portals or sessions.',
    learnUrl: learn.disaggregated,
    owner: 'architect',
    kind: 'table',
    appliesWhen: (d) => usesSan(d) && d.storage?.san?.type === 'iscsi',
    requiredWhen: () => false,
    columns: [
      { key: 'iqn', label: 'Target IQN', kind: 'text', required: true },
      { key: 'portals', label: 'Portals (comma separated)', kind: 'list', required: true },
      { key: 'fabric', label: 'Network (A or B)', kind: 'select', options: [{ value: 'A', label: 'A' }, { value: 'B', label: 'B' }] },
    ],
  },
  {
    id: 'storage.san.fibre_channel.fabrics',
    path: 'storage.san.fibre_channel.fabrics',
    step,
    group: 'SAN array',
    label: 'Fibre Channel fabrics',
    help: 'For example A and B. Zoning is done on the SAN switch, not by the toolkit.',
    learnUrl: learn.disaggregated,
    owner: 'network',
    kind: 'table',
    appliesWhen: (d) => usesSan(d) && d.storage?.san?.type === 'fibre_channel',
    requiredWhen: () => false,
    columns: [
      { key: 'name', label: 'Fabric name', kind: 'text', required: true },
      { key: 'switch', label: 'Switch', kind: 'text' },
      { key: 'zone_set', label: 'Active zone set', kind: 'text' },
    ],
    newRow: (_d, i) => ({ name: ['A', 'B'][i] ?? `F${i + 1}` }),
  },
  {
    id: 'storage.san.fibre_channel.target_wwpns',
    path: 'storage.san.fibre_channel.target_wwpns',
    step,
    group: 'SAN array',
    label: 'Array target ports (WWPNs)',
    help: 'The array’s target ports and the fabric each is cabled to. Zoning lets each machine’s HBA ports see them. Do not zone the HBAs until after the Azure Local deployment.',
    learnUrl: learn.disaggregated,
    owner: 'network',
    kind: 'table',
    appliesWhen: (d) => usesSan(d) && d.storage?.san?.type === 'fibre_channel',
    requiredWhen: () => false,
    columns: [
      { key: 'wwpn', label: 'WWPN', kind: 'text', required: true },
      { key: 'fabric', label: 'Fabric', kind: 'text', required: true },
    ],
  },
  {
    id: 'nodes.san.hbas',
    path: 'nodes[].san.hbas',
    step,
    group: 'SAN array',
    label: 'Host bus adapters',
    help: 'The Fibre Channel or iSCSI offload adapters of the machine, as found. The ports (WWPNs) and their fabrics are what hardware discovery reads.',
    learnUrl: learn.disaggregated,
    owner: 'datacenter',
    kind: 'table',
    appliesWhen: usesSan,
    requiredWhen: () => false,
    columns: [
      { key: 'slot', label: 'Slot', kind: 'text', required: true },
      { key: 'type', label: 'Type', kind: 'select', required: true, options: [] },
      { key: 'model', label: 'Model', kind: 'text' },
    ],
  },
  {
    id: 'nodes.san.initiator_iqn',
    path: 'nodes[].san.initiator_iqn',
    step,
    group: 'SAN array',
    label: 'iSCSI initiator name (IQN)',
    help: 'The machine’s iSCSI initiator name, unique in the file. Used for LUN masking on the array.',
    learnUrl: learn.disaggregated,
    owner: 'datacenter',
    discovery: false,
    kind: 'text',
    appliesWhen: (d) => usesSan(d) && d.storage?.san?.type === 'iscsi',
    requiredWhen: () => false,
  },];
