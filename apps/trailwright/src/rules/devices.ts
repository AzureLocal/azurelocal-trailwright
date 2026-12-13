import type { Project } from '../model/schema';
import { getAt } from '../infra/path';
import type { Finding, Rule } from './types';

const NET = 'https://learn.microsoft.com/azure/azure-local/concepts/physical-network-requirements?view=azloc-2611';
const HOST = 'https://learn.microsoft.com/azure/azure-local/plan/cloud-deployment-network-considerations?view=azloc-2611';

const f = (id: string, severity: Finding['severity'], message: string, learnUrl: string): Finding => ({ id, severity, field: 'network_devices', message, learnUrl });

type Device = Record<string, unknown>;
// The switch inventory the site assessment recorded (network_devices, an answer the screens do not own).
export const devicesOf = (p: Project): Device[] => {
  const v = (p.answers as Record<string, unknown>).network_devices;
  return Array.isArray(v) ? (v as Device[]).filter((d) => d && typeof d === 'object') : [];
};
const text = (d: Device, key: string): string => {
  const v = getAt(d, key);
  return typeof v === 'string' ? v.trim() : '';
};
const label = (d: Device, i: number): string => text(d, 'hostname') || `Device ${i + 1}`;

// Site readiness of the switches: checks of the recorded inventory against the design. They run only when an inventory was recorded.
export const deviceRules: Rule[] = [
  {
    id: 'DEV-001',
    learnUrl: NET,
    check: (p) => {
      const devices = devicesOf(p);
      if (devices.length === 0 || p.networking.storage !== 'switched') return [];
      const switches = devices.filter((d) => text(d, 'type') === 'switch').length;
      return switches < p.networking.torSwitches
        ? [f('DEV-001', 'warning', `The design uses ${p.networking.torSwitches} top-of-rack switch${p.networking.torSwitches === 1 ? '' : 'es'}; the inventory lists ${switches} switch${switches === 1 ? '' : 'es'}. Record every switch the machines connect to.`, NET)]
        : [];
    },
  },
  {
    id: 'DEV-002',
    learnUrl: HOST,
    check: (p) =>
      p.networking.storage !== 'switched'
        ? []
        : devicesOf(p).flatMap((d, i) => {
            const mtu = getAt(d, 'mtu');
            const carries = (getAt(d, 'ports.node_ports') as unknown[] | undefined)?.length;
            return text(d, 'type') === 'switch' && typeof mtu === 'number' && mtu < 9216 && carries !== 0
              ? [f('DEV-002', 'warning', `${label(d, i)}: its MTU is ${mtu}. Switch ports that carry storage traffic need jumbo frames, an MTU of 9216, larger than the 9014 of the machines.`, HOST)]
              : [];
          }),
  },
  {
    id: 'DEV-003',
    learnUrl: NET,
    check: (p) => {
      const devices = devicesOf(p);
      const out: Finding[] = [];
      for (const key of ['hostname', 'management.ip_address'] as const) {
        const seen = new Map<string, number>();
        devices.forEach((d) => {
          const v = text(d, key).toLowerCase();
          if (v && v !== 'dhcp') seen.set(v, (seen.get(v) ?? 0) + 1);
        });
        for (const [v, n] of seen) if (n > 1) out.push(f('DEV-003', 'error', `${n} devices share the ${key === 'hostname' ? 'host name' : 'management address'} ${v}. Each device needs its own.`, NET));
      }
      return out;
    },
  },
  {
    id: 'DEV-004',
    learnUrl: NET,
    check: (p) => {
      const missing = devicesOf(p).flatMap((d, i) => (text(d, 'type') === 'switch' && !text(d, 'firmware_version') ? [label(d, i)] : []));
      return missing.length ? [f('DEV-004', 'info', `No firmware version is recorded for ${missing.join(', ')}. Record it as found, so the site assessment can compare it with the vendor's supported version.`, NET)] : [];
    },
  },
];
