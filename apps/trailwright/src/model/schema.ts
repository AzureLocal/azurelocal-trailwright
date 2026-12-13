import { z } from 'zod';
import { regionValues } from './regions';

import { CURRENT_RELEASE } from './release';

const metaSchema = z.object({
  schema: z.literal(1),
  name: z.string(),
  createdAt: z.string(),
});

const releaseSchema = z.object({
  // Recorded for the handoff; the rules always follow the current release.
  version: z.string().default(CURRENT_RELEASE),
  // Optional: the full build string of the deployed release (for example 12.2611.1004.9), when it is known. Handoff and automation files use it; Trailwright never guesses it.
  build: z.string().default(''),
});

const projectDetailsSchema = z.object({
  customer: z.string(),
  owner: z.string(),
  notes: z.string(),
  // The site the machines are in (infrastructure.yml site.name and site.code) and the kind of environment (environment.type).
  // Empty means not given: the infrastructure.yml export leaves the key out.
  siteName: z.string().default(''),
  siteCode: z.string().default(''),
  environmentType: z.enum(['', 'lab', 'demo', 'poc', 'dev', 'test', 'stg', 'prd']).default(''),
});

const nodeSchema = z.object({
  name: z.string(),
  // Management IP of the node (static assignment); the template calls it ipv4Address.
  ip: z.string().default(''),
  serial: z.string().optional(),
  cores: z.number(),
  memoryGiB: z.number(),
  drives: z.number(),
  // Rack-aware: the local availability zone (rack) the machine is in. Empty means the first half of the machines are in Zone1 and the rest in Zone2.
  zone: z.string().optional(),
  // Storage Auto IP off: this machine's address on each storage network, in storage-network order.
  storageIps: z.array(z.string()).optional(),
  // Simplified machine provisioning: the address of the machine's BMC and the MAC of its management port.
  bmcIp: z.string().optional(),
  managementMac: z.string().optional(),
});

// The hardware vendor's Solution Builder Extension (SBE) package is a requirement: it is needed to update the cluster, and the
// automation reads it from a share and checks it before the cluster is created. Installing it during the build is optional and off.
const sbeSchema = z
  .object({
    // vendor (the default, as in the toolkit's schema since 5.6.28): the automation's vendor catalog decides from hardware.vendor (src/model/sbe.ts).
    requirement: z.enum(['vendor', 'required', 'not_applicable']).default('vendor'),
    // Why no package is needed (not_applicable only), for example hardware without an SBE.
    notApplicableReason: z.string().default(''),
    // The share or folder where the downloaded package is available to the automation.
    sourcePath: z.string().default(''),
    // The account that reads the share, when the account running the automation cannot. Its password is a Key Vault secret name, never a value.
    sourceUsername: z.string().default(''),
    sourcePasswordSecret: z.string().default(''),
    // Side-load at build time: skip (the default), winrm_copy or node_pull.
    delivery: z.enum(['skip', 'winrm_copy', 'node_pull']).default('skip'),
  })
  .prefault({});

const hardwareSchema = z.object({
  // The OEM and the model of the machines (infrastructure.yml hardware.vendor and hardware.model).
  vendor: z.string().default(''),
  model: z.string().default(''),
  topology: z.enum(['standard', 'rack-aware']),
  // Rack-aware only: how storage and nodes are cabled between the two rooms (four documented options).
  rackAwareUplink: z.enum(['dedicated-storage', 'aggregated-storage', 'per-room', 'cross-room']).default('dedicated-storage'),
  // Disaggregated only: racks (1 to 8) and the nodes in each (up to 16).
  racks: z.number().int().min(1).max(8).default(1),
  nodes: z.array(nodeSchema),
  witness: z.enum(['cloud', 'file-share', 'none']),
  // Disconnected operations: the UNC path of the file share witness.
  witnessPath: z.string().default(''),
  sbe: sbeSchema,
});

const identitySchema = z.object({
  mode: z.enum(['active-directory', 'local-identity-key-vault']),
  domain: z.string().optional(),
  keyVaultName: z.string().optional(),
  // Active Directory: the dedicated OU (distinguished name) and the LCM deployment user (name only, no domain).
  ouPath: z.string().default(''),
  lcmUsername: z.string().default(''),
  // Local administrator user name for the machines (the password is a secret, never stored here).
  localAdminUsername: z.string().default(''),
  // Names of the Key Vault secrets (never values) in the platform Key Vault: the one that holds the local administrator user
  // name (identity.local_admin.username_secret), its password (local_admin.password) and the LCM user's password
  // (active_directory.lcm_user.password). Empty: the export uses the toolkit's master template names.
  localAdminUsernameSecret: z.string().default(''),
  localAdminPasswordSecret: z.string().default(''),
  lcmPasswordSecret: z.string().default(''),
  // Local identity: how DNS is configured and the DNS zone.
  dnsServerConfig: z.enum(['UseDnsServer', 'UseForwarder']).default('UseDnsServer'),
  dnsZoneName: z.string().default(''),
  dnsForwarders: z.array(z.string()).default([]),
});

const vlanSchema = z.object({
  name: z.string(),
  id: z.number().int().min(1).max(4094),
});

const intentSchema = z.object({
  name: z.string(),
  traffic: z.array(z.enum(['management', 'compute', 'storage'])),
  adapters: z.array(z.string()),
  // Network ATC overrides (defaults are Network ATC's own; only set them when you override).
  overrideQos: z.boolean().default(false),
  qosClusterPriority: z.string().default('7'),
  qosSmbPriority: z.string().default('3'),
  qosSmbBandwidth: z.string().default('50'),
  overrideAdapter: z.boolean().default(false),
  jumboPacket: z.enum(['1514', '4088', '9014']).default('9014'),
  networkDirect: z.enum(['Enabled', 'Disabled']).default('Enabled'),
  networkDirectTechnology: z.enum(['Auto', 'iWARP', 'RoCE', 'RoCEv2']).default('RoCEv2'),
  overrideVSwitch: z.boolean().default(false),
  enableIov: z.enum(['true', 'false']).default('true'),
  loadBalancingAlgorithm: z.enum(['Dynamic', 'HyperVPort']).default('Dynamic'),
});

const ipPlanSchema = z.object({
  name: z.string(),
  cidr: z.string(),
});

// The physical network cards in every node (the layout is symmetric across nodes) and what each port is used for.
// A port's role is one of: unused, intent:<intent name>, cluster:1, cluster:2, iscsi:a, iscsi:b.
const portSchema = z.object({
  osName: z.string().default(''),
  speedGbps: z.number().default(25),
  rdma: z.enum(['none', 'iWARP', 'RoCE', 'RoCEv2']).default('none'),
  role: z.string().default('unused'),
});

const cardSchema = z.object({
  label: z.string().default(''),
  make: z.string().default(''),
  model: z.string().default(''),
  ports: z.array(portSchema).default([]),
});

const networkingSchema = z.object({
  storage: z.enum(['switched', 'switchless']),
  // Top-of-rack switches for north-south traffic, how storage shares the ports, and links between switchless nodes.
  torSwitches: z.union([z.literal(1), z.literal(2)]).default(2),
  // Disaggregated deployments: the subnet of each cluster network (CIDR), one per standalone cluster port.
  clusterSubnets: z.array(z.string()).default([]),
  storageLayout: z.enum(['dedicated', 'converged']).default('dedicated'),
  switchlessLinks: z.enum(['single', 'dual']).default('dual'),
  // Physical network ports per node, and whether Network ATC assigns the storage IP addresses.
  portsPerNode: z.number().int().min(1).max(16).default(4),
  // Decision 7: how traffic is grouped into Network ATC intents.
  intentGrouping: z.enum(['all', 'mgmt-compute', 'compute-storage', 'custom']).default('mgmt-compute'),
  // Decision 9: a dedicated network for guest (VM) backup traffic.
  backupNetwork: z.boolean().default(false),
  cards: z.array(cardSchema).default([]),
  // Disaggregated Fibre Channel: host bus adapter ports to the SAN fabrics (A and B).
  fcHbaPorts: z.number().int().default(2),
  storageAutoIp: z.boolean().default(true),
  storageSubnets: z.array(z.string()).default([]),
  // Storage VLAN per storage network (Network ATC defaults are 711 and 712, and 713 for a third).
  storageVlans: z.array(z.number().int().min(1).max(4094)).default([711, 712]),
  vlans: z.array(vlanSchema),
  intents: z.array(intentSchema),
  ipPlan: z.array(ipPlanSchema),
});

const privatePathSchema = z
  .object({
    transport: z.enum(['', 'expressroute', 'site-to-site-vpn']).default(''),
    virtualNetwork: z.string().default(''),
    workloadSubnet: z.string().default(''),
    firewallSubnet: z.string().default(''),
    firewallPrivateIp: z.string().default(''),
    firewallPort: z.string().default(''),
    arcPrivateLinkScopeOnNetwork: z.boolean().default(false),
    proxyBypass: z.string().default(''),
  })
  .prefault({});

const connectivitySchema = z.object({
  path: z.enum(['direct', 'proxy', 'arc-gateway', 'proxy-arc-gateway', 'private-path']),
  proxyUrl: z.string().optional(),
  // Needed by every path that uses Arc gateway: the gateway resource, in the same subscription as the machines.
  arcGatewayName: z.string().default(''),
  // The resource group of the gateway resource. Empty: the instance's resource group (the toolkit's default).
  arcGatewayResourceGroup: z.string().default(''),
  privatePath: privatePathSchema,
});

const landingZoneSchema = z.object({
  subscriptionName: z.string(),
  resourceGroup: z.string(),
  keyVaultName: z.string(),
  witnessStorageAccount: z.string().optional(),
  customLocation: z.string().optional(),
  region: z.enum(regionValues).default('eastus'),
  // Identifiers the deployment template needs.
  subscriptionId: z.string().default(''),
  tenantId: z.string().default(''),
  instanceName: z.string().default(''),
  namingPrefix: z.string().default(''),
  keyVaultRetentionDays: z.number().int().default(30),
  diagnosticStorageAccountName: z.string().default(''),
  logsRetentionDays: z.number().int().default(30),
  hciResourceProviderObjectId: z.string().default(''),
});

const volumeSchema = z.object({
  name: z.string(),
  sizeGiB: z.number(),
  resiliency: z.enum(['two-way', 'three-way', 'four-way', 'parity', 'nested-two-way']),
  // Thin or fixed provisioning (infrastructure.yml storage.volumes[].provisioning_type). Not set leaves it to the deployment's default.
  provisioning: z.enum(['thin', 'fixed']).optional(),
});

// The drives in every node (the layout is symmetric): capacity drives and, optionally, a cache tier.
const driveGroupSchema = z.object({
  media: z.enum(['nvme', 'ssd', 'hdd']),
  count: z.number().int().min(0).default(0),
  sizeTB: z.number().min(0).default(0),
});

const driveLayoutSchema = z
  .object({
    capacity: driveGroupSchema.default({ media: 'nvme', count: 0, sizeTB: 0 }),
    cache: driveGroupSchema.default({ media: 'nvme', count: 0, sizeTB: 0 }),
  })
  .prefault({});

const sanLunSchema = z.object({
  name: z.string(),
  sizeGiB: z.number(),
});

const storageSchema = z.object({
  // s2d: Storage Spaces Direct only; san: external SAN (disaggregated) only; hybrid: both.
  architecture: z.enum(['s2d', 'san', 'hybrid']).default('s2d'),
  volumes: z.array(volumeSchema),
  // The resiliency a volume added to the design starts with. Set by a Surveyor import (its default_resiliency); not set: two-way.
  defaultResiliency: z.enum(['two-way', 'three-way', 'four-way', 'parity', 'nested-two-way']).optional(),
  sanLuns: z.array(sanLunSchema).default([]),
  // Disaggregated deployments: the LUN identifiers of the infrastructure volume (250 GB minimum) and the performance history volume (20 GB minimum).
  infraVolLunId: z.string().default(''),
  infraPerfLunId: z.string().default(''),
  driveLayout: driveLayoutSchema,
  // How the deployment creates volumes: Express (infrastructure and workload volumes), InfraOnly, or KeepStorage (existing data drives, single node).
  configurationMode: z.enum(['Express', 'InfraOnly', 'KeepStorage']).default('Express'),
});

const operationsSchema = z.object({
  monitoring: z.boolean(),
  // Updates are not optional. This is how they are applied: one of the two supported interfaces.
  updateManager: z.boolean().default(true),
  updateMethod: z.enum(['portal', 'powershell', 'powershell-limited']).default('portal'),
  backup: z.boolean(),
  disasterRecovery: z.boolean(),
  // Backup follow-ups: which approach, and the customer's chosen supported solution (named by the customer, not by this tool).
  backupApproach: z.enum(['host', 'guest', 'both']).default('both'),
  backupSolution: z.string().default(''),
  // Disaster recovery follow-up: how VMs are replicated.
  drMethod: z.enum(['none', 'asr', 'hyperv-replica']).default('none'),
  // Insights (Azure Monitor): where the data goes and what is enabled. Asked only when monitoring is on.
  workspaceName: z.string().default(''),
  workspaceResourceGroup: z.string().default(''),
  useExistingDcr: z.boolean().default(false),
  dcrName: z.string().default(''),
  agentPrivateLinks: z.boolean().default(false),
  dceName: z.string().default(''),
  refsDedupMonitoring: z.boolean().default(false),
  healthAlerts: z.boolean().default(true),
  alertEmail: z.string().default(''),
});

const deploymentSchema = z
  .object({
    // Decision 1: how the instance reaches Azure. Decision 2: the architecture.
    mode: z.enum(['connected', 'disconnected']).default('connected'),
    architecture: z.enum(['hyperconverged', 'hybrid', 'disaggregated']).default('hyperconverged'),
    // Disaggregated only: the type of external SAN.
    sanType: z.enum(['fibre-channel', 'iscsi']).default('fibre-channel'),
    cloud: z.enum(['public', 'government']).default('public'),
  })
  .prefault({});

const provisioningSchema = z
  .object({
    // Step 3A (install the OS from an ISO) or 3B (simplified machine provisioning, preview) of the deployment sequence.
    osInstall: z.enum(['iso', 'simplified']).default('iso'),
    // Simplified provisioning: the validated hardware and the site-level configuration.
    hardwareSku: z.enum(['', 'lenovo-mx650-v3', 'lenovo-mx650-v4', 'hpe-dl360-gen11', 'dell-ax-750', 'dell-ax-650', 'other']).default(''),
    timeZone: z.string().default(''),
    timeServer: z.string().default(''),
    // Simplified machine provisioning: the site (created in the portal) and its configuration; the provisioning resource is East US only in the preview.
    siteName: z.string().default(''),
    siteResourceGroup: z.string().default(''),
    proxyServer: z.string().default(''),
    adminKeyVaultName: z.string().default(''),
    // Simplified machine provisioning (azurelocal-ztp): the user name of the administrator the OS install creates on each machine
    // (provisioning.simplified.admin.username; empty uses the local administrator's), and the name of the secret in the platform
    // Key Vault that holds its password (admin.password). A name, never the password.
    adminUsername: z.string().default(''),
    adminPasswordSecret: z.string().default(''),
    // The operating system software version chosen for the machines when they are provisioned.
    osVersion: z.string().default(''),
    // Simplified machine provisioning as azurelocal-ztp runs it: the maintenance environment ISO and the SMB share the BMCs
    // mount the images from (its name, and the management host's address as the BMCs reach it).
    maintenanceIso: z.string().default(''),
    mediaShareName: z.string().default(''),
    mediaShareHost: z.string().default(''),
    // Step 6A (Azure portal) or 6B (ARM template).
    deployMethod: z.enum(['portal', 'arm']).default('portal'),
  })
  .prefault({});

// Decision 8 of the network design framework: the management IP pool and the infrastructure network.
const infrastructureSchema = z
  .object({
    useDhcp: z.boolean().default(false),
    subnetMask: z.string().default(''),
    gateway: z.string().default(''),
    startIp: z.string().default(''),
    endIp: z.string().default(''),
    dnsServers: z.array(z.string()).default([]),
    // 0 means the default (untagged) VLAN; it cannot be changed after deployment.
    managementVlan: z.number().int().min(0).max(4094).default(0),
  })
  .prefault({});

// The security level and settings of the deployment, and the telemetry choices.
const securitySchema = z
  .object({
    level: z.enum(['Recommended', 'Customized']).default('Recommended'),
    driftControl: z.boolean().default(true),
    credentialGuard: z.boolean().default(true),
    smbSigning: z.boolean().default(true),
    smbClusterEncryption: z.boolean().default(false),
    bitlockerBootVolume: z.boolean().default(true),
    bitlockerDataVolumes: z.boolean().default(true),
    wdac: z.boolean().default(true),
    backupKeyVaultName: z.string().default(''),
    streamingData: z.boolean().default(true),
    euLocation: z.boolean().default(false),
    episodicData: z.boolean().default(true),
  })
  .prefault({});

// Decision 11: software defined networking. Hyperconverged: SDN enabled by Azure Arc (logical networks and network security groups only).
// Disaggregated: logical networks on the external fabric (VXLAN EVPN), no Network Controller.
const logicalNetworkSchema = z.object({
  name: z.string().default(''),
  vlan: z.number().int().min(0).max(4094).default(0),
  addressPrefix: z.string().default(''),
  gateway: z.string().default(''),
  dnsServers: z.array(z.string()).default([]),
  poolStart: z.string().default(''),
  poolEnd: z.string().default(''),
  // The external virtual switch the logical network is created on. Empty: the toolkit reads the cluster's only external switch.
  vmSwitchName: z.string().default(''),
});

const sdnSchema = z
  .object({
    enabled: z.boolean().default(false),
    prefix: z.string().default(''),
    dnsRecords: z.enum(['dynamic', 'static']).default('dynamic'),
    defaultAccessPolicy: z.boolean().default(false),
    logicalNetworks: z.array(logicalNetworkSchema).default([]),
  })
  .prefault({});

// Disconnected operations (air-gapped): the control plane appliance, its ingress and management endpoints, identity and certificates.
const disconnectedSchema = z
  .object({
    role: z.enum(['management', 'workload']).default('management'),
    basePath: z.string().default('C:\\AzureLocalDisconnectedOperations'),
    domainSuffix: z.string().default(''),
    ingressIp: z.string().default(''),
    ingressGateway: z.string().default(''),
    ingressPrefixLength: z.number().int().min(8).max(30).default(24),
    dnsServer: z.string().default(''),
    managementIp: z.string().default(''),
    managementPrefixLength: z.number().int().min(8).max(30).default(24),
    timeServers: z.string().default(''),
    authority: z.string().default(''),
    clientId: z.string().default(''),
    rootOperatorUpn: z.string().default(''),
    ldapServer: z.string().default(''),
    ldaps: z.boolean().default(true),
    syncGroupIdentifier: z.string().default(''),
    operatorSubscriptionName: z.string().default('Operator subscription'),
    resourceGroup: z.string().default('azurelocal-management-cluster'),
    internalCa: z.boolean().default(false),
  })
  .prefault({});

const findingSchema = z.object({
  id: z.string(),
  severity: z.enum(['error', 'warning', 'info']),
  field: z.string(),
  message: z.string(),
  learnUrl: z.string(),
});

export const projectSchema = z.object({
  meta: metaSchema,
  release: releaseSchema,
  deployment: deploymentSchema,
  infrastructure: infrastructureSchema,
  security: securitySchema,
  sdn: sdnSchema,
  disconnected: disconnectedSchema,
  provisioning: provisioningSchema,
  // Steps the person has confirmed (the steps that carry a confirm gate).
  confirmed: z.array(z.string()).default([]),
  project: projectDetailsSchema,
  hardware: hardwareSchema,
  identity: identitySchema,
  networking: networkingSchema,
  connectivity: connectivitySchema,
  landingZone: landingZoneSchema,
  storage: storageSchema,
  operations: operationsSchema,
  findings: z.array(findingSchema),
  // Answers to the schema 5 questions the screens do not ask (src/questions/answers.ts), as an infrastructure.yml document.
  // The export fills them in where the screens give no value, and leaves out the ones that do not apply.
  answers: z.record(z.string(), z.unknown()).prefault({}),
  // The raw keys of an imported infrastructure.yml that no screen and no question owns (src/imports/infrastructureYml.ts), kept so the
  // export writes them back. They fill in only where the design gives no value, and never a key a screen or question owns.
  preserved: z.record(z.string(), z.unknown()).prefault({}),
});

export type Project = z.infer<typeof projectSchema>;
export type Hardware = Project['hardware'];
export type Networking = Project['networking'];
