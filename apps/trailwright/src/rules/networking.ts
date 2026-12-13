import type { Finding, Rule } from './types';

const RELEASES = ['2607', '2608', '2609', '2610', '2611'];

const FOUR_NODE_SW_URL = 'https://learn.microsoft.com/azure/azure-local/plan/four-node-switchless-two-switches-two-links?view=azloc-2611';
const THREE_NODE_SW_URL = 'https://learn.microsoft.com/azure/azure-local/plan/three-node-switchless-two-switches-two-links?view=azloc-2611#logical-networks';
const DISCONNECTED_URL = 'https://learn.microsoft.com/azure/azure-local/manage/disconnected-operations-deploy?view=azloc-2611#deploy-workload-clusters';
const TWO_NODE_SW_URL = 'https://learn.microsoft.com/azure/azure-local/plan/two-node-switchless-two-switches?view=azloc-2611#logical-connectivity-components';
const ATC_URL = 'https://learn.microsoft.com/azure/azure-local/concepts/network-atc-overview?view=azloc-2611';

export const networkingRules: Rule[] = [
  {
    id: 'NET-001',
    requires: 's2d',
    release: RELEASES,
    learnUrl: FOUR_NODE_SW_URL,
    check: (p) =>
      p.networking.storage === 'switchless' && p.hardware.nodes.length > 4
        ? [{ id: 'NET-001', severity: 'error', field: 'networking.storage', message: 'Switchless storage reference patterns are documented only for 2, 3 and 4 nodes.', learnUrl: FOUR_NODE_SW_URL }]
        : [],
  },
  {
    id: 'NET-002',
    requires: 's2d',
    release: RELEASES,
    learnUrl: THREE_NODE_SW_URL,
    check: (p) =>
      p.networking.storage === 'switchless' && (p.hardware.nodes.length === 3 || p.hardware.nodes.length === 4)
        ? [{ id: 'NET-002', severity: 'warning', field: 'networking.storage', message: 'Three- or four-node switchless clusters can only be deployed with an ARM template and cannot be scaled out later.', learnUrl: THREE_NODE_SW_URL }]
        : [],
  },
  {
    id: 'NET-003',
    requires: 's2d',
    release: RELEASES,
    learnUrl: DISCONNECTED_URL,
    check: (p) => {
      if (p.hardware.topology !== 'rack-aware') return [];
      const hasStorage = p.networking.intents.some((i) => i.traffic.includes('storage'));
      const combined = p.networking.intents.some(
        (i) => i.traffic.includes('storage') && (i.traffic.includes('management') || i.traffic.includes('compute'))
      );
      return combined || !hasStorage
        ? [{ id: 'NET-003', severity: 'error', field: 'networking.intents', message: 'Rack-aware clusters require a dedicated storage intent that is separate from management and compute.', learnUrl: DISCONNECTED_URL }]
        : [];
    },
  },
  {
    id: 'NET-004',
    requires: 's2d',
    release: RELEASES,
    learnUrl: TWO_NODE_SW_URL,
    check: (p) =>
      p.networking.storageVlans.every((v) => v === 711 || v === 712)
        ? []
        : [{ id: 'NET-004', severity: 'warning', field: 'networking.vlans', message: 'The default storage VLANs are 711 and 712; confirm that custom storage VLAN ids are intentional.', learnUrl: TWO_NODE_SW_URL }],
  },
  {
    id: 'NET-005',
    release: RELEASES,
    learnUrl: ATC_URL,
    check: (p) => {
      if (p.hardware.nodes.length === 0) return [];
      const traffic = p.networking.intents.flatMap((i) => i.traffic);
      // With a SAN only, storage runs on Fibre Channel and Network ATC manages the management and compute intent only.
      const needed = p.storage.architecture === 'san' ? (['management'] as const) : (['management', 'storage'] as const);
      const missing = needed.filter((t) => !traffic.includes(t));
      return missing.length === 0
        ? []
        : [{ id: 'NET-005', severity: 'error', field: 'networking.intents', message: `Required traffic must appear in at least one intent (); missing: ${missing.join(', ')}.`, learnUrl: ATC_URL }];
    },
  },
  {
    id: 'NET-006',
    release: RELEASES,
    learnUrl: ATC_URL,
    check: (p) => {
      const out: Finding[] = [];
      const f = (severity: Finding['severity'], message: string): Finding => ({ id: 'NET-006', severity, field: 'networking.vlans', message, learnUrl: ATC_URL });
      const named = p.networking.vlans.filter((v) => v.name.trim());
      named.forEach((v) => {
        if (v.id < 1 || v.id > 4094) out.push(f('error', `VLAN "${v.name}" needs an ID from 1 to 4094.`));
      });
      const dupName = named.find((v, k) => named.findIndex((x) => x.name.trim().toLowerCase() === v.name.trim().toLowerCase()) !== k);
      if (dupName) out.push(f('error', `Two VLANs are named "${dupName.name}". Give each its own name.`));
      const dupId = named.find((v, k) => v.id > 0 && named.findIndex((x) => x.id === v.id) !== k);
      if (dupId) out.push(f('error', `VLAN ID ${dupId.id} is used by more than one VLAN.`));
      return out;
    },
  },
];
