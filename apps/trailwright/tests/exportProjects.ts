import { createExampleProject } from '../src/examples/exampleLab';
import type { Project } from '../src/model/schema';

// The designs every export is tested against: each one exercises a different branch of the exporters.
const ad = (): Project => {
  const p = createExampleProject();
  p.identity = { ...p.identity, mode: 'active-directory', domain: 'lab.example.com', ouPath: 'OU=azl01,DC=lab,DC=example,DC=com', lcmUsername: 'lcmuser01', localAdminUsername: 'azladmin' };
  return p;
};

// The BMC login simplified provisioning needs: a user name and a Key Vault reference to the password's secret (names only), in the example's platform vault.
const bmcLogin = { username: 'bmc-admin', password: 'keyvault://kv-example-azl-001/bmc-password' };
// How the provisioning image gets its address: DHCP on the provisioning network, with the range recorded (the toolkit warns AZL-078 without it).
const provisioningDhcp = { provisioning_network: 'dhcp', provisioning_dhcp_range: { start: '192.0.2.150', end: '192.0.2.170' } };

const san = (base: Project): Project => {
  // The iSCSI array's targets and each machine's initiator name (placeholder IQNs).
  base.answers = {
    storage: { san: { iscsi: { targets: [{ iqn: 'iqn.2000-01.com.example:array-a', portals: ['192.0.2.200', '192.0.2.201:3260'], fabric: 'A' }] } } },
    nodes: base.hardware.nodes.map((_, i) => ({ san: { initiator_iqn: `iqn.2000-01.com.example:node${i + 1}` } })),
  } as Project['answers'];
  base.deployment = { ...base.deployment, architecture: 'disaggregated', sanType: 'iscsi' };
  base.storage = { ...base.storage, architecture: 'san', infraVolLunId: 'LUN-INFRA-0001', infraPerfLunId: 'LUN-PERF-0002' };
  // The ports of a disaggregated machine: two for management and compute, and the two standalone cluster ports.
  const port = (osName: string, role: string) => ({ osName, speedGbps: 25, rdma: 'none' as const, role });
  base.networking = {
    ...base.networking,
    clusterSubnets: ['198.51.100.0/25', '198.51.100.128/25'],
    intents: base.networking.intents.filter((i) => !i.traffic.includes('storage')),
    cards: [
      { label: 'NIC 1', make: '', model: '', ports: [port('pNIC01', 'intent:Management_Compute'), port('pNIC03', 'cluster:1')] },
      { label: 'NIC 2', make: '', model: '', ports: [port('pNIC02', 'intent:Management_Compute'), port('pNIC04', 'cluster:2')] },
    ],
  };
  return base;
};

const racks = (p: Project): Project => {
  p.hardware = { ...p.hardware, topology: 'rack-aware', witness: 'cloud', nodes: ['n1', 'n2', 'n3', 'n4'].map((name, i) => ({ name, ip: `192.0.2.${11 + i}`, cores: 16, memoryGiB: 256, drives: 4 })) };
  return p;
};

export const exportProjects: Array<[string, () => Project]> = [
  ['example (local identity)', () => createExampleProject()],
  ['Active Directory', ad],
  ['disaggregated SAN', () => san(ad())],
  ['rack-aware', () => racks(ad())],
  ['US Government', () => {
    const p = ad();
    p.deployment = { ...p.deployment, cloud: 'government' };
    p.landingZone = { ...p.landingZone, region: 'usgovvirginia' };
    return p;
  }],
  ['private path with SDN, simplified provisioning, no monitoring', () => {
    const p = createExampleProject();
    p.connectivity = { ...p.connectivity, path: 'private-path', privatePath: { ...p.connectivity.privatePath, transport: 'expressroute', virtualNetwork: 'vnet-example', workloadSubnet: 'snet-workload', firewallSubnet: 'AzureFirewallSubnet', firewallPrivateIp: '192.0.2.4', firewallPort: '8443', proxyBypass: 'localhost' } };
    p.sdn = { ...p.sdn, enabled: true, prefix: 'sdn01', dnsRecords: 'dynamic', defaultAccessPolicy: false, logicalNetworks: [{ name: 'lnet-compute', vlan: 110, addressPrefix: '192.0.2.128/25', gateway: '192.0.2.129', dnsServers: ['192.0.2.10'], poolStart: '192.0.2.140', poolEnd: '192.0.2.200', vmSwitchName: 'vswitch-compute' }] };
    p.provisioning = { ...p.provisioning, osInstall: 'simplified', hardwareSku: 'dell-ax-750', timeZone: 'UTC', timeServer: 'time.example.com', siteName: 'iic-site-01', siteResourceGroup: 'rg-iic-azl-01', adminKeyVaultName: 'kv-iic-mgmt-01', osVersion: '12.2611.1004.9', maintenanceIso: 'latest', mediaShareName: 'ztp-virtual-usb', mediaShareHost: '198.51.100.5' };
    p.hardware = { ...p.hardware, vendor: '', model: '', nodes: p.hardware.nodes.map((n, i) => ({ ...n, bmcIp: `198.51.100.${11 + i}`, managementMac: `00:00:5E:00:53:${11 + i}` })) };
    p.operations = { ...p.operations, monitoring: false };
    p.answers = { networking: { management: provisioningDhcp }, hardware: { bmc: bmcLogin } } as Project['answers'];
    return p;
  }],
  ['nested two-way volume, switchless', () => {
    const p = createExampleProject();
    p.networking = { ...p.networking, storage: 'switchless' };
    p.storage = { ...p.storage, volumes: [{ name: 'nested', sizeGiB: 1024, resiliency: 'nested-two-way' }] };
    return p;
  }],
  ['SBE not applicable', () => {
    const p = createExampleProject();
    p.hardware = { ...p.hardware, sbe: { ...p.hardware.sbe, requirement: 'not_applicable', notApplicableReason: 'No Solution Builder Extension exists for this hardware model.', sourcePath: '' } };
    return p;
  }],
  ['SBE on a share with a reader account and a build-time side-load', () => {
    const p = ad();
    p.landingZone = { ...p.landingZone, keyVaultName: 'kv-example' };
    p.hardware = { ...p.hardware, sbe: { requirement: 'required', notApplicableReason: '', sourcePath: '\\\\files.example.invalid\\sbe\\vendor', sourceUsername: 'EXAMPLE\\svc-sbe-read', sourcePasswordSecret: 'sbe-share-reader', delivery: 'winrm_copy' } };
    return p;
  }],
  ['Azure foundation: subscriptions, networks with their address space, management VMs', () => {
    const p = ad();
    p.answers = {
      landing_zone: {
        subscriptions: [{ name: 'sub-example-connectivity', role: 'connectivity' }, { name: 'sub-example-azurelocal', role: 'azure_local' }],
        resource_groups: [{ name: 'rg-example-network', subscription: 'sub-example-connectivity', location: 'eastus', purpose: 'Hub network' }],
        networks: [
          { name: 'vnet-example-hub', role: 'hub', resource_group: 'rg-example-network', address_space: ['10.0.0.0/16'] },
          { name: 'vnet-example-spoke', role: 'spoke', resource_group: 'rg-example-network', address_space: ['10.1.0.0/16', '10.2.0.0/24'] },
        ],
        virtual_machines: [{ name: 'example-dc-01', role: 'domain_controller', private_ip: '10.0.1.4', size: 'Standard_D2s_v5' }],
        log_analytics: { name: 'law-example-azl' },
      },
    } as Project['answers'];
    return p;
  }],
  ['ports on every machine: cards, the management port with its MAC, simplified provisioning, a DHCP reservation', () => {
    const p = createExampleProject();
    const port = (osName: string, role: string) => ({ osName, speedGbps: 25, rdma: 'RoCEv2' as const, role });
    p.networking = {
      ...p.networking,
      cards: [
        { label: 'Integrated NIC', make: 'Mellanox', model: 'ConnectX-6 Lx', ports: [port('pNIC01', 'intent:Management_Compute'), port('pNIC02', 'intent:Management_Compute')] },
        { label: 'Slot 3 NIC', make: 'Mellanox', model: 'ConnectX-6 Lx', ports: [port('pNIC03', 'intent:Storage'), port('pNIC04', 'intent:Storage')] },
      ],
    };
    p.provisioning = { ...p.provisioning, osInstall: 'simplified', hardwareSku: 'dell-ax-750', timeZone: 'UTC', timeServer: 'time.example.com', siteName: 'iic-site-01', siteResourceGroup: 'rg-iic-azl-01', adminKeyVaultName: 'kv-iic-mgmt-01', osVersion: '12.2611.1004.9', maintenanceIso: 'latest', mediaShareName: 'ztp-virtual-usb', mediaShareHost: '198.51.100.5' };
    p.hardware = { ...p.hardware, nodes: p.hardware.nodes.map((n, i) => ({ ...n, bmcIp: `198.51.100.${11 + i}`, managementMac: `00:00:5E:00:53:${11 + i}` })) };
    p.answers = { networking: { management: { ip_assignment: 'dhcp', ...provisioningDhcp } }, hardware: { bmc: bmcLogin } } as Project['answers'];
    return p;
  }],
  ['simplified provisioning with an Arc gateway (the gateway resource group is written)', () => {
    const p = createExampleProject();
    p.connectivity = { ...p.connectivity, path: 'arc-gateway', arcGatewayName: 'arcgw-example-001', arcGatewayResourceGroup: 'rg-example-gateway' };
    p.provisioning = { ...p.provisioning, osInstall: 'simplified', hardwareSku: 'dell-ax-750', timeZone: 'UTC', timeServer: 'time.example.com', siteName: 'iic-site-01', siteResourceGroup: 'rg-iic-azl-01', adminKeyVaultName: 'kv-iic-mgmt-01', osVersion: '12.2611.1004.9', maintenanceIso: 'latest', mediaShareName: 'ztp-virtual-usb', mediaShareHost: '198.51.100.5' };
    p.hardware = { ...p.hardware, nodes: p.hardware.nodes.map((n, i) => ({ ...n, bmcIp: `198.51.100.${11 + i}`, managementMac: `00:00:5E:00:53:${11 + i}` })) };
    p.answers = { networking: { management: provisioningDhcp }, hardware: { bmc: bmcLogin } } as Project['answers'];
    return p;
  }],
  ['disconnected operations', () => {
    const p = ad();
    p.deployment = { ...p.deployment, mode: 'disconnected' };
    p.hardware = { ...p.hardware, witness: 'file-share', witnessPath: '\\\\files.example.invalid\\witness' };
    p.disconnected = { ...p.disconnected, domainSuffix: 'autonomous.cloud.private', ingressIp: '192.0.2.115', ingressGateway: '192.0.2.1', dnsServer: '192.0.2.10', managementIp: '192.0.2.100', timeServers: 'ntp.lab.example.com', authority: 'https://adfs.lab.example.com/adfs', clientId: 'client-1', rootOperatorUpn: 'operator@lab.example.com', ldapServer: 'dc01.lab.example.com', syncGroupIdentifier: 'CN=ops,DC=lab,DC=example,DC=com' };
    return p;
  }],
  ['release build, monitoring with an existing data collection rule and private links', () => {
    const p = ad();
    p.release = { ...p.release, build: '12.2611.1004.9' };
    p.operations = { ...p.operations, monitoring: true, useExistingDcr: true, dcrName: 'dcr-example', agentPrivateLinks: true, dceName: 'dce-example' };
    return p;
  }],
  ['empty design', () => {
    const p = createExampleProject();
    p.hardware = { ...p.hardware, nodes: [] };
    return p;
  }],
];
