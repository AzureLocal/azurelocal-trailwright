import { z } from 'zod';
import { projectSchema, type Project } from './schema';
import { CURRENT_RELEASE } from './release';

export function createEmptyProject(name: string): Project {
  // Schema defaults fill everything not listed (identifiers, security, infrastructure network and so on).
  const project: z.input<typeof projectSchema> = {
    meta: { schema: 1, name, createdAt: new Date().toISOString() },
    release: { version: CURRENT_RELEASE },
    deployment: { mode: 'connected', architecture: 'hyperconverged', sanType: 'fibre-channel', cloud: 'public' },
    infrastructure: { useDhcp: false, subnetMask: '', gateway: '', startIp: '', endIp: '', dnsServers: [], managementVlan: 0 },
    security: { level: 'Recommended', driftControl: true, credentialGuard: true, smbSigning: true, smbClusterEncryption: false, bitlockerBootVolume: true, bitlockerDataVolumes: true, wdac: true, backupKeyVaultName: '', streamingData: true, euLocation: false, episodicData: true },
    provisioning: { osInstall: 'iso', hardwareSku: '', timeZone: '', timeServer: '', siteName: '', siteResourceGroup: '', proxyServer: '', adminKeyVaultName: '', osVersion: '', deployMethod: 'portal' },
    confirmed: [],
    project: { customer: '', owner: '', notes: '' },
    hardware: { topology: 'standard', rackAwareUplink: 'dedicated-storage', racks: 1, nodes: [], witness: 'none', sbe: { requirement: 'vendor', notApplicableReason: '', sourcePath: '', sourceUsername: '', sourcePasswordSecret: '', delivery: 'skip' } },
    identity: { mode: 'local-identity-key-vault' },
    networking: { storage: 'switched', torSwitches: 2, storageLayout: 'dedicated', switchlessLinks: 'dual', portsPerNode: 4, intentGrouping: 'mgmt-compute', backupNetwork: false, cards: [], fcHbaPorts: 2, storageAutoIp: true, storageSubnets: [], vlans: [], intents: startingIntents(), ipPlan: [] },
    connectivity: { path: 'direct', arcGatewayName: '', arcGatewayResourceGroup: '', privatePath: { transport: '', virtualNetwork: '', workloadSubnet: '', firewallSubnet: '', firewallPrivateIp: '', firewallPort: '', arcPrivateLinkScopeOnNetwork: false, proxyBypass: '' } },
    landingZone: { subscriptionName: '', resourceGroup: '', keyVaultName: '', region: 'eastus' },
    storage: { architecture: 's2d', volumes: [], sanLuns: [], driveLayout: { capacity: { media: 'nvme', count: 0, sizeTB: 0 }, cache: { media: 'nvme', count: 0, sizeTB: 0 } } },
    operations: { monitoring: false, updateManager: true, updateMethod: 'portal', backup: false, disasterRecovery: false, backupApproach: 'both', backupSolution: '', workspaceName: '', workspaceResourceGroup: '', useExistingDcr: false, dcrName: '', agentPrivateLinks: false, dceName: '', refsDedupMonitoring: false, healthAlerts: true, alertEmail: '', drMethod: 'none' },
    findings: [],
  };

  return projectSchema.parse(project);
}

export type Intent = Project['networking']['intents'][number];

// The intents a new design starts with: the grouping the framework recommends for switched or switchless storage with four ports
// (management and compute together, storage on its own; the same as buildIntents('mgmt-compute', 4) in network/intents.ts).
export function startingIntents(): Intent[] {
  return [makeIntent({ name: 'Management_Compute', traffic: ['management', 'compute'], adapters: ['pNIC01', 'pNIC02'] }), makeIntent({ name: 'Storage', traffic: ['storage'], adapters: ['pNIC03', 'pNIC04'] })];
}

// An intent with Network ATC's own defaults for everything the person has not overridden.
export function makeIntent(partial: Pick<Intent, 'name' | 'traffic' | 'adapters'> & Partial<Intent>): Intent {
  return {
    overrideQos: false,
    qosClusterPriority: '7',
    qosSmbPriority: '3',
    qosSmbBandwidth: '50',
    overrideAdapter: false,
    jumboPacket: '9014',
    networkDirect: 'Enabled',
    networkDirectTechnology: 'RoCEv2',
    overrideVSwitch: false,
    enableIov: 'true',
    loadBalancingAlgorithm: 'Dynamic',
    ...partial,
  };
}

// A machine added to the design: it takes the hardware of the last one (the machines of a cluster are the same), the next number in its name,
// and the address after the last one's when that is an IPv4 address. A serial number is never copied.
export function nextNode(nodes: Project['hardware']['nodes']): Project['hardware']['nodes'][number] {
  const last = nodes[nodes.length - 1];
  const number = nodes.length + 1;
  const name = last ? last.name.replace(/\d+$/, (d) => String(parseInt(d, 10) + 1).padStart(d.length, '0')) : `node${number}`;
  const octets = last?.ip.split('.').map(Number) ?? [];
  const next = octets.length === 4 && octets.every((o) => Number.isInteger(o) && o >= 0 && o <= 255) && octets[3] < 254 ? [...octets.slice(0, 3), octets[3] + 1].join('.') : '';
  return { name: name === last?.name || !name ? `node${number}` : name, ip: next, serial: '', cores: last?.cores ?? 32, memoryGiB: last?.memoryGiB ?? 256, drives: last?.drives ?? 8 };
}
