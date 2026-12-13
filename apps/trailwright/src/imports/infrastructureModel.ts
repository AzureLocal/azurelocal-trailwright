import type { Project } from '../model/schema';
import { getAt } from '../infra/path';
import { slug } from '../exports/types';
import { regionValues } from '../model/regions';

// Maps an infrastructure.yml onto the screens' model, section by section: the inverse of src/exports/infrastructureYml.ts. Only a value
// the file gives is set; a key the file does not have leaves the model as it was. The same document goes into project.answers and
// project.preserved (src/imports/infrastructureYml.ts), so what no screen holds is still written back on export.
type Doc = Record<string, unknown>;
type P = Project;

const str = (d: unknown, path: string): string | undefined => {
  const v = getAt(d, path);
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : undefined;
};
const num = (d: unknown, path: string): number | undefined => {
  const v = getAt(d, path);
  return typeof v === 'number' ? v : undefined;
};
const bool = (d: unknown, path: string): boolean | undefined => {
  const v = getAt(d, path);
  return typeof v === 'boolean' ? v : undefined;
};
const arr = (d: unknown, path: string): unknown[] | undefined => {
  const v = getAt(d, path);
  return Array.isArray(v) ? v : undefined;
};
const strs = (d: unknown, path: string): string[] | undefined => arr(d, path)?.filter((x): x is string => typeof x === 'string');
const pick = <T extends string>(v: string | undefined, map: Record<string, T>): T | undefined => (v !== undefined ? map[v] : undefined);
const set = <T extends object, K extends keyof T>(target: T, key: K, value: T[K] | undefined): void => {
  if (value !== undefined) target[key] = value;
};

const invert = <T extends string>(m: Record<string, string>): Record<string, T> => Object.fromEntries(Object.entries(m).map(([k, v]) => [v, k])) as Record<string, T>;

const IDENTITY = { active_directory: 'active-directory', local_identity: 'local-identity-key-vault' } as const;
const TOPOLOGY = { standard: 'standard', rack_aware: 'rack-aware' } as const;
const OUTBOUND = { direct: 'direct', proxy: 'proxy', arc_gateway: 'arc-gateway', proxy_arc_gateway: 'proxy-arc-gateway', private_path: 'private-path' } as const;
const STORAGE_ARCH = { s2d: 'hyperconverged', san: 'disaggregated', hybrid: 'hybrid' } as const;
const RDMA = { none: 'none', iwarp: 'iWARP', roce: 'RoCE', roce_v2: 'RoCEv2' } as const;
const RESILIENCY = { two_way: 'two-way', three_way: 'three-way', four_way: 'four-way', parity: 'parity', nested_two_way: 'nested-two-way' } as const;
const CONFIGURATION_MODE = { express: 'Express', infra_only: 'InfraOnly', keep_storage: 'KeepStorage' } as const;
const DNS_SERVER_CONFIG = { use_dns_server: 'UseDnsServer', use_forwarder: 'UseForwarder' } as const;
const SECURITY_LEVEL = { recommended: 'Recommended', customized: 'Customized' } as const;
const UPDATE_METHOD = { portal: 'portal', powershell: 'powershell' } as const;
const DR_METHOD = { none: 'none', asr: 'asr', hyper_v_replica: 'hyperv-replica' } as const;
const LOAD_BALANCING = { dynamic: 'Dynamic', hyper_v_port: 'HyperVPort' } as const;
const TRANSPORT = { expressroute: 'expressroute', site_to_site_vpn: 'site-to-site-vpn' } as const;
const SAN_TYPE = { fibre_channel: 'fibre-channel', iscsi: 'iscsi' } as const;
const WITNESS = { cloud: 'cloud', file_share: 'file-share', none: 'none' } as const;
const SKU_OF_MODEL: Record<string, P['provisioning']['hardwareSku']> = { 'Lenovo ThinkAgile MX650 V3': 'lenovo-mx650-v3', 'Lenovo ThinkAgile MX650 V4': 'lenovo-mx650-v4', 'HPE ProLiant DL360 Gen11': 'hpe-dl360-gen11', 'Dell AX-750': 'dell-ax-750', 'Dell AX-650': 'dell-ax-650' };

// The dotted mask of a CIDR's prefix length.
const maskOf = (cidr: string | undefined): string | undefined => {
  const m = /\/(\d+)$/.exec(cidr ?? '');
  if (!m) return undefined;
  const bits = Number(m[1]);
  const n = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return [24, 16, 8, 0].map((s) => (n >>> s) & 255).join('.');
};

const keyVaultSecret = (ref: string | undefined): string => (ref ?? '').replace(/^keyvault:\/\/[^/]+\//i, '');

function site(doc: Doc, p: P): void {
  set(p.project, 'customer', str(doc, 'site.customer'));
  set(p.project, 'owner', str(doc, 'site.owner'));
  set(p.project, 'siteCode', str(doc, 'site.code'));
  set(p.project, 'siteName', str(doc, 'site.name'));
  set(p.project, 'environmentType', str(doc, 'environment.type') as P['project']['environmentType'] | undefined);
  set(p.meta, 'name', str(doc, 'environment.name'));
  set(p.provisioning, 'timeZone', str(doc, 'site.time_zone'));
}

function scenario(doc: Doc, p: P): void {
  set(p.identity, 'mode', pick(str(doc, 'scenario.identity'), IDENTITY));
  set(p.hardware, 'topology', pick(str(doc, 'scenario.topology'), TOPOLOGY));
  set(p.connectivity, 'path', pick(str(doc, 'scenario.outbound_path'), OUTBOUND));
  set(p.deployment, 'mode', str(doc, 'scenario.connectivity') as P['deployment']['mode'] | undefined);
  set(p.deployment, 'cloud', str(doc, 'scenario.cloud') as P['deployment']['cloud'] | undefined);
  set(p.deployment, 'architecture', pick(str(doc, 'scenario.storage_architecture'), STORAGE_ARCH));
  set(p.storage, 'architecture', str(doc, 'scenario.storage_architecture') as P['storage']['architecture'] | undefined);
  set(p.provisioning, 'osInstall', str(doc, 'scenario.os_install') as P['provisioning']['osInstall'] | undefined);
  set(p.provisioning, 'deployMethod', str(doc, 'scenario.deploy_method') as P['provisioning']['deployMethod'] | undefined);
  const sc = str(doc, 'scenario.storage_connectivity');
  if (sc === 'switched' || sc === 'switchless') p.networking.storage = sc;
}

// Azure, the cluster instance and its Key Vault.
function azure(doc: Doc, p: P): void {
  const lz = p.landingZone;
  set(lz, 'tenantId', str(doc, 'azure.tenant_id'));
  set(lz, 'subscriptionId', str(doc, 'azure.subscription_id'));
  set(lz, 'resourceGroup', str(doc, 'azure.resource_group'));
  set(lz, 'hciResourceProviderObjectId', str(doc, 'azure.hci_resource_provider_object_id'));
  set(lz, 'customLocation', str(doc, 'azure.custom_location'));
  const region = str(doc, 'azure.location');
  if (region && (regionValues as readonly string[]).includes(region)) lz.region = region as P['landingZone']['region'];
  set(lz, 'keyVaultName', str(doc, 'cluster.key_vault.name'));
  set(lz, 'keyVaultRetentionDays', num(doc, 'cluster.key_vault.soft_delete_retention_days'));
  set(lz, 'instanceName', str(doc, 'cluster.name'));
  set(lz, 'namingPrefix', str(doc, 'cluster.naming_prefix'));
  set(lz, 'witnessStorageAccount', str(doc, 'cluster.witness.storage_account'));
  set(lz, 'diagnosticStorageAccountName', str(doc, 'cluster.diagnostics.storage_account'));
  set(lz, 'logsRetentionDays', num(doc, 'cluster.diagnostics.logs_retention_days'));
  const own = (arr(doc, 'landing_zone.subscriptions') ?? []).find((x) => str(x, 'role') === 'azure_local');
  set(lz, 'subscriptionName', str(own, 'name'));
  set(p.hardware, 'witness', pick(str(doc, 'cluster.witness.type'), WITNESS));
  set(p.hardware, 'witnessPath', str(doc, 'cluster.witness.path'));
  set(p.release, 'build', str(doc, 'deployment.solution_version'));
}

// Machines and hardware: the machines, the OEM, the SBE package, the network cards and the drives.
function machines(doc: Doc, p: P): void {
  const nodes = arr(doc, 'nodes') ?? [];
  const cores = num(doc, 'hardware.cpu_cores');
  const memory = num(doc, 'hardware.memory_gib');
  const drives = (num(doc, 'hardware.drives.capacity.count') ?? 0) + (num(doc, 'hardware.drives.cache.count') ?? 0);
  p.hardware.nodes = nodes.map((n) => {
    const adapters = (getAt(n, 'network_adapters') as unknown[] | undefined) ?? [];
    const owner = adapters.find((a) => str(a, 'ip_assignment') !== 'none' && str(a, 'ip_assignment') !== undefined);
    const mac = str(owner, 'mac_address') ?? str(n, 'management.mac_address');
    const ip = str(owner, 'ip_address') ?? str(n, 'management.ip_address');
    const sip = strs(n, 'storage_ips');
    return {
      name: str(n, 'name') ?? '',
      ip: ip ?? '',
      ...(str(n, 'serial_number') !== undefined ? { serial: str(n, 'serial_number') } : {}),
      cores: cores ?? 0,
      memoryGiB: memory ?? 0,
      drives,
      ...(str(n, 'zone') !== undefined ? { zone: str(n, 'zone') } : {}),
      ...(sip ? { storageIps: sip } : {}),
      ...(str(n, 'bmc.ip_address') !== undefined ? { bmcIp: str(n, 'bmc.ip_address') } : {}),
      ...(mac !== undefined ? { managementMac: mac } : {}),
    };
  });
  void nodes.length;
  const vendor = str(doc, 'hardware.vendor');
  const model = str(doc, 'hardware.model');
  set(p.hardware, 'vendor', vendor);
  set(p.hardware, 'model', model);
  if (p.provisioning.osInstall === 'simplified') p.provisioning.hardwareSku = SKU_OF_MODEL[`${vendor ?? ''} ${model ?? ''}`] ?? (vendor || model ? 'other' : '');
  const sbe = p.hardware.sbe;
  set(sbe, 'requirement', str(doc, 'hardware.sbe.requirement') as typeof sbe.requirement | undefined);
  set(sbe, 'notApplicableReason', str(doc, 'hardware.sbe.not_applicable_reason'));
  set(sbe, 'sourcePath', str(doc, 'hardware.sbe.source_path'));
  set(sbe, 'sourceUsername', str(doc, 'hardware.sbe.source_username'));
  set(sbe, 'sourcePasswordSecret', str(doc, 'hardware.sbe.source_password') ? keyVaultSecret(str(doc, 'hardware.sbe.source_password')) : undefined);
  set(sbe, 'delivery', str(doc, 'hardware.sbe.delivery') as typeof sbe.delivery | undefined);
  // The network cards, with the intent of every port named the way the model does (role intent:<name>).
  const intents = arr(doc, 'networking.intents') ?? [];
  const intentOfPort = (name: string): string | undefined => str(intents.find((i) => (strs(i, 'adapters') ?? []).includes(name)), 'name');
  const cards = arr(doc, 'hardware.network_cards');
  if (cards) {
    p.networking.cards = cards.map((c) => ({
      label: str(c, 'label') ?? '',
      make: str(c, 'make') ?? '',
      model: str(c, 'model') ?? '',
      ports: (arr(c, 'ports') ?? []).map((port) => {
        const name = str(port, 'name') ?? '';
        const role = str(port, 'role');
        return {
          osName: name,
          speedGbps: num(port, 'speed_gbps') ?? 25,
          rdma: pick(str(port, 'rdma'), RDMA) ?? 'none',
          role: role === 'cluster:a' ? 'cluster:1' : role === 'cluster:b' ? 'cluster:2' : role && role !== 'unused' ? role : intentOfPort(name) ? `intent:${intentOfPort(name)}` : 'unused',
        };
      }),
    }));
    p.networking.portsPerNode = Math.min(16, Math.max(1, p.networking.cards.reduce((n, c) => n + c.ports.length, 0)));
  }
  const d = p.storage.driveLayout;
  for (const tier of ['capacity', 'cache'] as const) {
    const media = str(doc, `hardware.drives.${tier}.media`);
    if (media === 'nvme' || media === 'ssd' || media === 'hdd') d[tier].media = media;
    set(d[tier], 'count', num(doc, `hardware.drives.${tier}.count`));
    set(d[tier], 'sizeTB', num(doc, `hardware.drives.${tier}.size_tb`));
  }
}

// Network: the management network, the intents, the storage and cluster networks, VLANs, the logical networks and the outbound path.
function network(doc: Doc, p: P): void {
  const inf = p.infrastructure;
  set(inf, 'gateway', str(doc, 'networking.management.gateway'));
  set(inf, 'managementVlan', num(doc, 'networking.management.vlan_id'));
  set(inf, 'dnsServers', strs(doc, 'networking.management.dns_servers'));
  set(inf, 'useDhcp', bool(doc, 'networking.management.use_dhcp'));
  set(inf, 'startIp', str(doc, 'networking.management.infrastructure_pool.start'));
  set(inf, 'endIp', str(doc, 'networking.management.infrastructure_pool.end'));
  set(inf, 'subnetMask', maskOf(str(doc, 'networking.management.subnet')));
  const intents = arr(doc, 'networking.intents');
  if (intents) {
    p.networking.intents = intents.map((i) => {
      const o = (path: string): unknown => getAt(i, `overrides.${path}`);
      const hasQos = o('qos') !== undefined;
      const hasAdapter = o('adapter') !== undefined;
      const hasSwitch = o('virtual_switch') !== undefined;
      return {
        name: str(i, 'name') ?? '',
        traffic: (strs(i, 'traffic') ?? []) as P['networking']['intents'][number]['traffic'],
        adapters: strs(i, 'adapters') ?? [],
        overrideQos: hasQos,
        qosClusterPriority: str(i, 'overrides.qos.cluster_priority') ?? '7',
        qosSmbPriority: str(i, 'overrides.qos.smb_priority') ?? '3',
        qosSmbBandwidth: str(i, 'overrides.qos.smb_bandwidth_percent') ?? '50',
        overrideAdapter: hasAdapter,
        jumboPacket: (str(i, 'overrides.adapter.jumbo_packet') ?? '9014') as P['networking']['intents'][number]['jumboPacket'],
        networkDirect: bool(i, 'overrides.adapter.network_direct') === false ? 'Disabled' : 'Enabled',
        networkDirectTechnology: ((): P['networking']['intents'][number]['networkDirectTechnology'] => { const t = pick(str(i, 'overrides.adapter.network_direct_technology'), RDMA); return t && t !== 'none' ? t : 'RoCEv2'; })(),
        overrideVSwitch: hasSwitch,
        enableIov: bool(i, 'overrides.virtual_switch.enable_iov') === false ? 'false' : 'true',
        loadBalancingAlgorithm: pick(str(i, 'overrides.virtual_switch.load_balancing_algorithm'), LOAD_BALANCING) ?? 'Dynamic',
      };
    });
    const traffic = p.networking.intents.map((i) => [...i.traffic].sort().join('+')).sort().join('|');
    p.networking.intentGrouping = traffic === 'compute+management+storage' ? 'all' : traffic === 'compute+management|storage' ? 'mgmt-compute' : traffic === 'management|compute+storage' ? 'compute-storage' : 'custom';
  }
  const st = 'networking.storage';
  set(p.networking, 'storageAutoIp', bool(doc, `${st}.auto_ip`));
  set(p.networking, 'switchlessLinks', str(doc, `${st}.switchless_links`) as P['networking']['switchlessLinks'] | undefined);
  const tor = num(doc, `${st}.tor_switches`);
  if (tor === 1 || tor === 2) p.networking.torSwitches = tor;
  set(p.networking, 'storageLayout', str(doc, `${st}.layout`) as P['networking']['storageLayout'] | undefined);
  const nets = arr(doc, `${st}.networks`);
  if (nets) {
    p.networking.storageSubnets = nets.map((n) => str(n, 'subnet') ?? '');
    const vlans = nets.map((n) => num(n, 'vlan_id')).filter((v): v is number => v !== undefined);
    if (vlans.length) p.networking.storageVlans = vlans;
  }
  const cluster = arr(doc, 'networking.cluster_networks');
  if (cluster) p.networking.clusterSubnets = cluster.map((n) => str(n, 'subnet') ?? '');
  const vlans = arr(doc, 'networking.vlans');
  if (vlans) {
    p.networking.vlans = vlans.map((v) => ({ name: str(v, 'name') ?? '', id: num(v, 'id') ?? 1 }));
    p.networking.ipPlan = vlans.filter((v) => str(v, 'subnet')).map((v) => ({ name: str(v, 'name') ?? '', cidr: str(v, 'subnet') ?? '' }));
  }
  const logical = arr(doc, 'networking.logical_networks');
  if (logical) {
    p.sdn.logicalNetworks = logical.map((l) => ({
      name: str(l, 'name') ?? '',
      vlan: num(l, 'vlan_id') ?? 0,
      addressPrefix: str(l, 'address_prefix') ?? '',
      gateway: str(l, 'gateway') ?? '',
      dnsServers: strs(l, 'dns_servers') ?? [],
      poolStart: str(l, 'ip_pool.start') ?? '',
      poolEnd: str(l, 'ip_pool.end') ?? '',
      vmSwitchName: str(l, 'vm_switch_name') ?? '',
    }));
  }
  set(p.sdn, 'enabled', bool(doc, 'sdn.enabled'));
  set(p.sdn, 'prefix', str(doc, 'sdn.prefix'));
  set(p.sdn, 'dnsRecords', str(doc, 'sdn.dns_records') as P['sdn']['dnsRecords'] | undefined);
  // Outbound.
  const c = p.connectivity;
  set(c, 'proxyUrl', str(doc, 'networking.outbound.proxy.url'));
  set(c, 'arcGatewayName', str(doc, 'networking.outbound.arc_gateway.name'));
  set(c, 'arcGatewayResourceGroup', str(doc, 'networking.outbound.arc_gateway.resource_group'));
  const pp = 'networking.outbound.private_path';
  set(c.privatePath, 'transport', pick(str(doc, `${pp}.transport`), TRANSPORT));
  set(c.privatePath, 'virtualNetwork', str(doc, `${pp}.virtual_network`));
  set(c.privatePath, 'workloadSubnet', str(doc, `${pp}.workload_subnet`));
  set(c.privatePath, 'firewallSubnet', str(doc, `${pp}.firewall_subnet`));
  set(c.privatePath, 'firewallPrivateIp', str(doc, `${pp}.firewall_private_ip`));
  set(c.privatePath, 'firewallPort', str(doc, `${pp}.firewall_port`));
  set(c.privatePath, 'arcPrivateLinkScopeOnNetwork', bool(doc, `${pp}.arc_private_link_scope`));
  const bypass = strs(doc, `${pp}.proxy_bypass`);
  if (bypass) c.privatePath.proxyBypass = bypass.join(', ');
}

function identity(doc: Doc, p: P): void {
  const id = p.identity;
  set(id, 'localAdminUsername', str(doc, 'identity.local_admin.username'));
  set(id, 'localAdminUsernameSecret', str(doc, 'identity.local_admin.username_secret') ? keyVaultSecret(str(doc, 'identity.local_admin.username_secret')) : undefined);
  set(id, 'localAdminPasswordSecret', str(doc, 'identity.local_admin.password') ? keyVaultSecret(str(doc, 'identity.local_admin.password')) : undefined);
  set(id, 'domain', str(doc, 'identity.active_directory.domain_fqdn'));
  set(id, 'ouPath', str(doc, 'identity.active_directory.ou_path'));
  set(id, 'lcmUsername', str(doc, 'identity.active_directory.lcm_user.username'));
  set(id, 'lcmPasswordSecret', str(doc, 'identity.active_directory.lcm_user.password') ? keyVaultSecret(str(doc, 'identity.active_directory.lcm_user.password')) : undefined);
  set(id, 'dnsServerConfig', pick(str(doc, 'identity.local_identity.dns_server_config'), DNS_SERVER_CONFIG));
  set(id, 'dnsZoneName', str(doc, 'identity.local_identity.dns_zone'));
  set(id, 'dnsForwarders', strs(doc, 'identity.local_identity.dns_forwarders'));
}

function storage(doc: Doc, p: P): void {
  const st = p.storage;
  set(st, 'configurationMode', pick(str(doc, 'storage.configuration_mode'), CONFIGURATION_MODE));
  const volumes = arr(doc, 'storage.volumes');
  if (volumes) {
    st.volumes = volumes.map((v) => {
      const prov = str(v, 'provisioning_type');
      return { name: str(v, 'name') ?? '', sizeGiB: num(v, 'size_gib') ?? 0, resiliency: pick(str(v, 'resiliency'), RESILIENCY) ?? 'two-way', ...(prov === 'thin' || prov === 'fixed' ? { provisioning: prov } : {}) };
    });
  }
  const san = 'storage.san';
  const type = pick(str(doc, `${san}.type`), SAN_TYPE);
  if (type) p.deployment.sanType = type;
  set(st, 'infraVolLunId', str(doc, `${san}.infra_volume_lun_id`));
  set(st, 'infraPerfLunId', str(doc, `${san}.performance_history_lun_id`));
  const luns = arr(doc, `${san}.luns`);
  if (luns) st.sanLuns = luns.map((l) => ({ name: str(l, 'name') ?? '', sizeGiB: num(l, 'size_gib') ?? 0 }));
}

// Security, operations, provisioning and disconnected operations.
function rest(doc: Doc, p: P): void {
  const s = p.security;
  set(s, 'level', pick(str(doc, 'security.level'), SECURITY_LEVEL));
  set(s, 'driftControl', bool(doc, 'security.drift_control'));
  set(s, 'credentialGuard', bool(doc, 'security.credential_guard'));
  set(s, 'smbSigning', bool(doc, 'security.smb_signing'));
  set(s, 'smbClusterEncryption', bool(doc, 'security.smb_cluster_encryption'));
  set(s, 'bitlockerBootVolume', bool(doc, 'security.bitlocker_boot_volume'));
  set(s, 'bitlockerDataVolumes', bool(doc, 'security.bitlocker_data_volumes'));
  set(s, 'wdac', bool(doc, 'security.wdac'));
  set(s, 'streamingData', bool(doc, 'security.telemetry.streaming_data'));
  set(s, 'episodicData', bool(doc, 'security.telemetry.episodic_data_upload'));
  set(s, 'euLocation', bool(doc, 'security.telemetry.eu_location'));
  const o = p.operations;
  set(o, 'updateMethod', pick(str(doc, 'operations.update_method'), UPDATE_METHOD));
  set(o, 'backup', bool(doc, 'operations.backup.enabled'));
  set(o, 'backupApproach', str(doc, 'operations.backup.approach') as P['operations']['backupApproach'] | undefined);
  set(o, 'backupSolution', str(doc, 'operations.backup.solution'));
  set(o, 'drMethod', pick(str(doc, 'operations.disaster_recovery.method'), DR_METHOD));
  o.disasterRecovery = o.drMethod !== 'none';
  set(o, 'monitoring', bool(doc, 'operations.monitoring.enabled'));
  set(o, 'workspaceName', str(doc, 'operations.monitoring.log_analytics_workspace'));
  set(o, 'workspaceResourceGroup', str(doc, 'operations.monitoring.workspace_resource_group'));
  if (str(doc, 'operations.monitoring.data_collection_rule') !== undefined) {
    o.useExistingDcr = true;
    o.dcrName = str(doc, 'operations.monitoring.data_collection_rule') ?? '';
  }
  if (str(doc, 'operations.monitoring.data_collection_endpoint') !== undefined) {
    o.agentPrivateLinks = true;
    o.dceName = str(doc, 'operations.monitoring.data_collection_endpoint') ?? '';
  }
  set(o, 'alertEmail', str(doc, 'operations.monitoring.alert_email'));
  const v = p.provisioning;
  set(v, 'osVersion', str(doc, 'provisioning.os_version'));
  const sim = 'provisioning.simplified';
  set(v, 'siteName', str(doc, `${sim}.site_name`));
  set(v, 'siteResourceGroup', str(doc, `${sim}.resource_group`));
  set(v, 'maintenanceIso', str(doc, `${sim}.maintenance_iso`));
  set(v, 'adminUsername', str(doc, `${sim}.admin.username`));
  set(v, 'adminPasswordSecret', str(doc, `${sim}.admin.password`) ? keyVaultSecret(str(doc, `${sim}.admin.password`)) : undefined);
  set(v, 'mediaShareName', str(doc, `${sim}.media_share.name`));
  set(v, 'mediaShareHost', str(doc, `${sim}.media_share.host`));
  set(v, 'timeServer', str(doc, `${sim}.ntp.server`));
  if (str(doc, 'disconnected.role') !== undefined || getAt(doc, 'disconnected') !== undefined) {
    const d = p.disconnected;
    set(d, 'role', str(doc, 'disconnected.role') as P['disconnected']['role'] | undefined);
    set(d, 'basePath', str(doc, 'disconnected.base_path'));
    set(d, 'domainSuffix', str(doc, 'disconnected.domain_suffix'));
    set(d, 'ingressIp', str(doc, 'disconnected.ingress.ip_address'));
    set(d, 'ingressGateway', str(doc, 'disconnected.ingress.gateway'));
    set(d, 'ingressPrefixLength', num(doc, 'disconnected.ingress.prefix_length'));
    set(d, 'managementIp', str(doc, 'disconnected.management.ip_address'));
    set(d, 'managementPrefixLength', num(doc, 'disconnected.management.prefix_length'));
    set(d, 'dnsServer', str(doc, 'disconnected.dns_server'));
    const ts = strs(doc, 'disconnected.time_servers');
    if (ts) d.timeServers = ts.join(', ');
    set(d, 'authority', str(doc, 'disconnected.identity.authority'));
    set(d, 'clientId', str(doc, 'disconnected.identity.client_id'));
    set(d, 'rootOperatorUpn', str(doc, 'disconnected.identity.root_operator_upn'));
    set(d, 'ldapServer', str(doc, 'disconnected.identity.ldap_server'));
    set(d, 'ldaps', bool(doc, 'disconnected.identity.ldaps'));
    set(d, 'syncGroupIdentifier', str(doc, 'disconnected.identity.sync_group_identifier'));
    set(d, 'operatorSubscriptionName', str(doc, 'disconnected.operator_subscription_name'));
    set(d, 'resourceGroup', str(doc, 'disconnected.resource_group'));
    set(d, 'internalCa', bool(doc, 'disconnected.internal_ca'));
  }
}

// The design the file describes: base with every section the file speaks to filled in.
export function applyInfrastructure(base: P, doc: Doc): P {
  const p = structuredClone(base);
  scenario(doc, p);
  site(doc, p);
  azure(doc, p);
  identity(doc, p);
  machines(doc, p);
  network(doc, p);
  storage(doc, p);
  rest(doc, p);
  // The file's own name is the environment name, which the export slugs: keep it when it already is one.
  if (p.meta.name !== slug(p.meta.name)) p.meta.name = slug(p.meta.name);
  void invert;
  return p;
}
