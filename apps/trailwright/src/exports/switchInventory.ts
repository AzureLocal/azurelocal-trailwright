import type { Project } from '../model/schema';
import { getAt } from '../infra/path';
import { devicesOf } from '../rules/devices';
import { guard } from './schedules';

// The switch inventory of the site assessment (network_devices): one row per switch, firewall or other device, as found, with the
// ports the machines use and the HA pair. It is what the answers hold; nothing is added. Empty when no device was recorded.
const COLUMNS: [string, string][] = [
  ['Host name', 'hostname'],
  ['Type', 'type'],
  ['Role', 'role'],
  ['Vendor', 'vendor'],
  ['Model', 'model'],
  ['Serial number', 'serial_number'],
  ['Firmware version', 'firmware_version'],
  ['MTU', 'mtu'],
  ['Management address', 'management.ip_address'],
  ['Management VLAN', 'management.vlan_id'],
  ['Management protocol', 'management.protocol'],
  ['Ports to the machines', 'ports.node_ports'],
  ['Uplink ports', 'ports.uplinks'],
  ['Peer link ports', 'ports.peer_link'],
  ['Native VLAN', 'ports.native_vlan_id'],
  ['In an HA pair', 'ha.enabled'],
  ['HA mode', 'ha.mode'],
  ['HA domain ID', 'ha.domain_id'],
  ['HA peer address', 'ha.peer_address'],
  ['HA priority', 'ha.priority'],
];

const cell = (v: unknown): string => {
  const s = Array.isArray(v) ? v.map(String).join('; ') : v === undefined || v === null ? '' : String(v);
  const safe = String(guard(s));
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export const hasSwitchInventory = (p: Project): boolean => devicesOf(p).length > 0;

export function buildSwitchInventoryCsv(p: Project): string {
  const rows = devicesOf(p).map((d) => COLUMNS.map(([, key]) => cell(getAt(d, key))));
  return `${[COLUMNS.map(([h]) => cell(h)), ...rows].map((r) => r.join(',')).join('\r\n')}\r\n`;
}
