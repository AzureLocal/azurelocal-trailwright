// Operations, network devices, and the two optional parts: the Azure foundation and CI/CD.
import { isCidr, isIpv4 } from '../../infra/ip';
import { getAt } from '../../infra/path';
import type { Question } from '../types';
import { backupOn, drOn, learn, monitoringOn, wantsDevops, wantsLandingZone } from '../when';

// Every virtual network needs at least one address range (landing_zone.networks[].address_space, in CIDR form).
const checkNetworks = (v: unknown): string | undefined => {
  if (!Array.isArray(v)) return undefined;
  for (const [i, row] of (v as Record<string, unknown>[]).entries()) {
    const name = typeof row?.name === 'string' && row.name.trim() ? row.name.trim() : `Network ${i + 1}`;
    const space = Array.isArray(row?.address_space) ? (row.address_space as unknown[]) : [];
    if (space.length === 0) return `${name} needs at least one address range, for example 10.0.0.0/16.`;
    const bad = space.find((c) => !isCidr(c));
    if (bad !== undefined) return `${name}: "${String(bad)}" is not an address range in CIDR form, for example 10.0.0.0/16.`;
  }
  return undefined;
};

// The switch and firewall rows: addresses, ranges the schema sets (network_devices[] in infrastructure.schema.json), and a port is listed once.
const whole = (v: unknown, min: number, max: number): boolean => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const portList = (row: unknown, key: string): string[] => {
  const v = getAt(row, `ports.${key}`);
  return Array.isArray(v) ? v.map(String) : [];
};
export const checkDevices = (v: unknown): string | undefined => {
  if (!Array.isArray(v)) return undefined;
  for (const [i, row] of (v as Record<string, unknown>[]).entries()) {
    const host = getAt(row, 'hostname');
    const name = typeof host === 'string' && host.trim() ? host.trim() : `Device ${i + 1}`;
    const mgmtIp = getAt(row, 'management.ip_address');
    if (mgmtIp !== undefined && mgmtIp !== 'dhcp' && !isIpv4(mgmtIp)) return `${name}: the management address must be an IPv4 address or dhcp.`;
    const ranges: [string, number, number, string][] = [
      ['mtu', 1500, 9216, 'The MTU is a whole number from 1500 to 9216.'],
      ['management.vlan_id', 0, 4094, 'The management VLAN ID is from 0 to 4094.'],
      ['ports.native_vlan_id', 1, 4094, 'The native VLAN ID is from 1 to 4094.'],
      ['ha.domain_id', 1, 255, 'The HA domain ID is from 1 to 255.'],
      ['ha.priority', 1, 65535, 'The HA priority is from 1 to 65535.'],
    ];
    for (const [key, min, max, why] of ranges) {
      const value = getAt(row, key);
      if (value !== undefined && !whole(value, min, max)) return `${name}: ${why}`;
    }
    const peer = getAt(row, 'ha.peer_address');
    if (peer !== undefined && !isIpv4(peer)) return `${name}: the HA peer address must be an IPv4 address.`;
    const listed = (['uplinks', 'node_ports', 'peer_link'] as const).flatMap((k) => portList(row, k));
    const twice = listed.find((p, n) => listed.indexOf(p) !== n);
    if (twice) return `${name}: port ${twice} is listed more than once (uplinks, machine ports and peer link are different ports).`;
    if (getAt(row, 'ha.enabled') === true && getAt(row, 'type') === 'switch' && portList(row, 'peer_link').length === 0) return `${name}: a switch in an HA pair needs its peer link ports (the ISL, VLT or MLAG ports).`;
  }
  return undefined;
};

export const operationsQuestions: Question[] = [
  { id: 'sdn.enabled', path: 'sdn.enabled', step: 'operations', group: 'Software defined networking', label: 'Enable SDN enabled by Azure Arc?', help: 'Logical networks and network security groups for Azure Local VMs, managed from Azure.', learnUrl: learn.decision11, owner: 'network', kind: 'boolean', requiredWhen: () => false },
  { id: 'operations.update_method', path: 'operations.update_method', step: 'operations', group: 'Updates', label: 'How are updates applied?', owner: 'operations', kind: 'select', requiredWhen: () => false, options: [{ value: 'portal', label: 'Azure Update Manager in the portal' }, { value: 'powershell', label: 'PowerShell' }] },
  { id: 'operations.monitoring.enabled', path: 'operations.monitoring.enabled', step: 'operations', group: 'Monitoring', label: 'Turn on Insights (Azure Monitor)?', learnUrl: learn.insights, owner: 'operations', kind: 'boolean', requiredWhen: () => false },
  { id: 'operations.monitoring.log_analytics_workspace', path: 'operations.monitoring.log_analytics_workspace', step: 'operations', group: 'Monitoring', label: 'Log Analytics workspace', owner: 'operations', kind: 'text', appliesWhen: monitoringOn },
  { id: 'operations.monitoring.workspace_resource_group', path: 'operations.monitoring.workspace_resource_group', step: 'operations', group: 'Monitoring', label: 'Workspace resource group', owner: 'operations', kind: 'text', appliesWhen: monitoringOn },
  { id: 'operations.notifications.emails', path: 'operations.notifications.emails', step: 'operations', group: 'Monitoring', label: 'Who gets the alerts', owner: 'operations', kind: 'list', appliesWhen: monitoringOn, requiredWhen: () => false },
  { id: 'operations.backup.enabled', path: 'operations.backup.enabled', step: 'operations', group: 'Backup', label: 'Back up the VMs?', owner: 'operations', kind: 'boolean', requiredWhen: () => false },
  { id: 'operations.backup.approach', path: 'operations.backup.approach', step: 'operations', group: 'Backup', label: 'Backup approach', owner: 'operations', kind: 'select', appliesWhen: backupOn, options: [{ value: 'host', label: 'Host level' }, { value: 'guest', label: 'Inside the guest' }, { value: 'both', label: 'Both' }] },
  { id: 'operations.backup.solution', path: 'operations.backup.solution', step: 'operations', group: 'Backup', label: 'Backup product', owner: 'operations', kind: 'text', appliesWhen: backupOn },
  { id: 'operations.disaster_recovery.method', path: 'operations.disaster_recovery.method', step: 'operations', group: 'Disaster recovery', label: 'How are VMs protected from a site failure?', learnUrl: learn.asr, owner: 'operations', kind: 'select', requiredWhen: () => false, options: [{ value: 'none', label: 'Not protected' }, { value: 'asr', label: 'Azure Site Recovery' }, { value: 'hyper_v_replica', label: 'Hyper-V Replica' }] },
  { id: 'operations.disaster_recovery.recovery_vault', path: 'operations.disaster_recovery.recovery_vault', step: 'operations', group: 'Disaster recovery', label: 'Recovery Services vault', owner: 'operations', kind: 'text', appliesWhen: (d) => d.operations?.disaster_recovery?.method === 'asr' },
  { id: 'operations.disaster_recovery.target_rpo_minutes', path: 'operations.disaster_recovery.target_rpo_minutes', step: 'operations', group: 'Disaster recovery', label: 'Recovery point objective (minutes)', owner: 'operations', kind: 'number', appliesWhen: drOn, requiredWhen: () => false },
  { id: 'operations.disaster_recovery.target_rto_minutes', path: 'operations.disaster_recovery.target_rto_minutes', step: 'operations', group: 'Disaster recovery', label: 'Recovery time objective (minutes)', owner: 'operations', kind: 'number', appliesWhen: drOn, requiredWhen: () => false },
  { id: 'operations.licensing.azure_hybrid_benefit', path: 'operations.licensing.azure_hybrid_benefit', step: 'operations', group: 'Licensing', label: 'Use Azure Hybrid Benefit?', owner: 'architect', kind: 'boolean', requiredWhen: () => false },

  {
    id: 'network_devices',
    path: 'network_devices',
    step: 'devices',
    group: 'Network devices',
    label: 'Switches, firewalls and console servers',
    help: 'The switches and firewalls the site assessment looks at, as found: firmware, MTU, the ports each machine and uplink uses, and whether a switch is half of an HA pair. The ports are names as the switch spells them (for example Eth1/1), one entry per port, comma separated. Node uplinks do not use LACP. Credentials are not collected here.',
    owner: 'network',
    kind: 'table',
    requiredWhen: () => false,
    check: checkDevices,
    columns: [
      { key: 'hostname', label: 'Host name', kind: 'text', required: true },
      { key: 'type', label: 'Type', kind: 'select', required: true, options: [] },
      { key: 'role', label: 'Role', kind: 'select', options: [] },
      { key: 'vendor', label: 'Vendor', kind: 'text' },
      { key: 'model', label: 'Model', kind: 'text' },
      { key: 'serial_number', label: 'Serial number', kind: 'text' },
      { key: 'firmware_version', label: 'Firmware version, as found', kind: 'text' },
      { key: 'mtu', label: 'MTU (jumbo frames: 9216)', kind: 'number' },
      { key: 'management.ip_address', label: 'Management address', kind: 'text', placeholder: '10.0.0.2 or dhcp' },
      { key: 'management.vlan_id', label: 'Management VLAN ID', kind: 'number' },
      { key: 'management.protocol', label: 'Management protocol', kind: 'select', options: [] },
      { key: 'ports.node_ports', label: 'Ports to the machines', kind: 'list', placeholder: 'Eth1/1, Eth1/2' },
      { key: 'ports.uplinks', label: 'Uplink ports', kind: 'list' },
      { key: 'ports.peer_link', label: 'Peer link ports (ISL, VLT, MLAG)', kind: 'list' },
      { key: 'ports.native_vlan_id', label: 'Native VLAN ID', kind: 'number' },
      { key: 'ha.enabled', label: 'In an HA pair', kind: 'boolean' },
      { key: 'ha.mode', label: 'HA mode (for example VLT or MLAG)', kind: 'text' },
      { key: 'ha.domain_id', label: 'HA domain ID', kind: 'number' },
      { key: 'ha.peer_address', label: 'HA peer address', kind: 'ipv4' },
      { key: 'ha.priority', label: 'HA priority', kind: 'number' },
    ],
  },

  // Optional: the Azure foundation (Part 2 of the implementation steps).
  { id: 'landing_zone.subscriptions', path: 'landing_zone.subscriptions', step: 'landing-zone', group: 'Subscriptions', label: 'Subscriptions by role', owner: 'azure', kind: 'table', appliesWhen: wantsLandingZone, requiredWhen: () => false, columns: [{ key: 'name', label: 'Name', kind: 'text', required: true }, { key: 'id', label: 'Subscription ID', kind: 'guid' }, { key: 'role', label: 'Role', kind: 'select', required: true, options: ['connectivity', 'identity', 'management', 'security', 'devops', 'workload', 'azure_local'].map((v) => ({ value: v, label: v.replace('_', ' ') })) }] },
  { id: 'landing_zone.resource_groups', path: 'landing_zone.resource_groups', step: 'landing-zone', group: 'Resource groups', label: 'Resource groups', owner: 'azure', kind: 'table', appliesWhen: wantsLandingZone, requiredWhen: () => false, columns: [{ key: 'name', label: 'Name', kind: 'text', required: true }, { key: 'subscription', label: 'Subscription', kind: 'text' }, { key: 'location', label: 'Region', kind: 'text' }, { key: 'purpose', label: 'Purpose', kind: 'text' }] },
  { id: 'landing_zone.networks', path: 'landing_zone.networks', step: 'landing-zone', group: 'Networks', label: 'Azure virtual networks', owner: 'network', kind: 'table', appliesWhen: wantsLandingZone, requiredWhen: () => false, check: checkNetworks, columns: [{ key: 'name', label: 'Name', kind: 'text', required: true }, { key: 'address_space', label: 'Address space (CIDR, comma separated)', kind: 'list', required: true, placeholder: '10.0.0.0/16' }, { key: 'role', label: 'Role', kind: 'select', options: [{ value: 'hub', label: 'Hub' }, { value: 'spoke', label: 'Spoke' }] }, { key: 'resource_group', label: 'Resource group', kind: 'text' }] },
  { id: 'landing_zone.virtual_machines', path: 'landing_zone.virtual_machines', step: 'landing-zone', group: 'Management VMs', label: 'Domain controllers, jump box, WAC, syslog', owner: 'azure', kind: 'table', appliesWhen: wantsLandingZone, requiredWhen: () => false, columns: [{ key: 'name', label: 'Name', kind: 'text', required: true }, { key: 'role', label: 'Role', kind: 'select', required: true, options: ['domain_controller', 'jumpbox', 'windows_admin_center', 'syslog', 'management', 'other'].map((v) => ({ value: v, label: v.replace(/_/g, ' ') })) }, { key: 'private_ip', label: 'Address', kind: 'ipv4' }, { key: 'size', label: 'Size', kind: 'text' }] },
  { id: 'landing_zone.log_analytics.name', path: 'landing_zone.log_analytics.name', step: 'landing-zone', group: 'Log Analytics', label: 'Log Analytics workspace', owner: 'operations', kind: 'text', appliesWhen: wantsLandingZone, requiredWhen: () => false },

  // Optional: CI/CD (Part 1).
  { id: 'devops.platform', path: 'devops.platform', step: 'devops', group: 'Pipelines', label: 'Pipeline platform', owner: 'operations', kind: 'choice', appliesWhen: wantsDevops, options: [{ value: 'github', label: 'GitHub Actions' }, { value: 'gitlab', label: 'GitLab CI' }, { value: 'azure_devops', label: 'Azure DevOps' }] },
  { id: 'devops.organization', path: 'devops.organization', step: 'devops', group: 'Pipelines', label: 'Organization or group', owner: 'operations', kind: 'text', appliesWhen: wantsDevops, requiredWhen: () => false },
  { id: 'devops.runner.name', path: 'devops.runner.name', step: 'devops', group: 'Runner', label: 'Runner name', owner: 'operations', kind: 'text', appliesWhen: wantsDevops, requiredWhen: () => false },
  { id: 'devops.runner.type', path: 'devops.runner.type', step: 'devops', group: 'Runner', label: 'Runner type', owner: 'operations', kind: 'select', appliesWhen: (d) => wantsDevops(d) && !!d.devops?.runner?.name, options: [{ value: 'vm', label: 'Virtual machine' }, { value: 'container_app', label: 'Container app' }, { value: 'existing', label: 'An existing runner' }] },
];
