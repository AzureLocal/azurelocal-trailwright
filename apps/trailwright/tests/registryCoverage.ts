import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';
import { buildInfrastructureYml } from '../src/exports';
import { catalog } from '../src/questions/catalog';
import { SCHEMA_VERSION } from '../src/infra/types';
import { exportProjects } from './exportProjects';

// Which keys of the toolkit's master registry Trailwright collects. The registry marks the keys Trailwright writes (the
// part of the schema vendored as src/infra/trailwright.schema.json); the schema (generated from the registry) holds every key.
// A key is covered when a catalog question owns it or an export of a sample design writes it (or a key below it).
type Node = Record<string, any>;
const src = (f: string): Node => JSON.parse(readFileSync(resolve(__dirname, '..', 'src', 'infra', f), 'utf8')) as Node;
const full = src('infrastructure.schema.json');
const tw = src('trailwright.schema.json');

// The key paths of a schema at its leaves: [] for the items of a list, and an object without properties is a leaf.
export function schemaLeaves(schema: Node): string[] {
  const out: string[] = [];
  const walk = (n: Node | undefined, path: string, depth: number): void => {
    if (!n || depth > 14) return;
    const node = n.$ref ? schema.$defs?.[String(n.$ref).split('/').pop()!] : n;
    if (!node) return;
    if (node.items) return walk(node.items, `${path}[]`, depth + 1);
    if (node.properties) {
      for (const [k, v] of Object.entries(node.properties)) walk(v as Node, path ? `${path}.${k}` : k, depth + 1);
      return;
    }
    if (path) out.push(path);
  };
  walk(schema, '', 0);
  return out;
}

const keyPaths = (value: unknown, prefix = ''): string[] => {
  if (Array.isArray(value)) return value.flatMap((v) => keyPaths(v, `${prefix}[]`));
  if (!value || typeof value !== 'object') return prefix ? [prefix] : [];
  const entries = Object.entries(value);
  if (entries.length === 0) return prefix ? [prefix] : [];
  return entries.flatMap(([k, v]) => keyPaths(v, prefix ? `${prefix}.${k}` : k));
};

const within = (path: string, covered: Set<string>): boolean => {
  for (const c of covered) if (c === path || path.startsWith(`${c}.`) || path.startsWith(`${c}[]`) || c.startsWith(`${path}.`) || c.startsWith(`${path}[]`)) return true;
  return false;
};

export function coverage() {
  const asked = new Set(catalog.map((q) => q.path));
  const written = new Set<string>();
  for (const [, make] of exportProjects) for (const k of keyPaths(parse(buildInfrastructureYml(make())))) written.add(k);
  const covered = new Set([...asked, ...written]);
  const trailwrightKeys = schemaLeaves(tw);
  const fullKeys = new Set(schemaLeaves(full));
  const hasKey = (p: string): boolean => fullKeys.has(p) || [...fullKeys].some((k) => k.startsWith(`${p}.`) || k.startsWith(`${p}[]`));
  return {
    schemaVersion: SCHEMA_VERSION,
    trailwrightKeys,
    uncovered: trailwrightKeys.filter((k) => !k.startsWith('_metadata.') && !within(k, covered)),
    questionsWithoutKey: catalog.filter((q) => !hasKey(q.path)).map((q) => q.id),
  };
}

// What the site assessment records that the schema has no key for (issue 28). Trailwright does not invent keys: each item waits for a key in the
// toolkit's master registry. found is a pattern over the schema's key paths; when a key that matches appears, the item is no longer missing
// and a test fails until the question is added and the item is removed here.
export type MissingKey = { item: string; found: RegExp; needs: string };
export const needsToolkitKey: MissingKey[] = [
  { item: 'Switch speed, as found (per switch and per port)', found: /^network_devices\[\].*speed/, needs: 'network_devices[] speed, and a speed for each of ports.node_ports, uplinks and peer_link' },
  { item: 'RDMA, DCB, PFC and ETS settings of the switch', found: /^network_devices\[\].*(rdma|dcb|pfc|ets|qos)/i, needs: 'network_devices[] keys for the RDMA mode the switch expects (iWARP or RoCE), DCB, PFC priority and ETS bandwidth shares (the host side has nodes[].network_adapters[].rdma and the intent QoS overrides)' },
  { item: 'LACP or port channel on a switch port', found: /lacp|port_channel|link_aggregation/i, needs: 'a port mode on network_devices[].ports (node ports use no LACP; uplinks and the peer link can)' },
  { item: 'Firewall endpoint status (required Azure endpoints reachable or blocked)', found: /^network_devices\[\].*(endpoint|rule|allow)/i, needs: 'a list of endpoint checks (endpoint, port, result) on network_devices[] or networking.outbound' },
  { item: 'NTP and DNS reachability results (the outcome of the test, not the servers)', found: /^(networking|identity|site)\..*(reachab|probe|ntp_check|dns_check)/i, needs: 'a result for each of networking.ntp_servers and networking.management.dns_servers: tested from, when, answered or not' },
  { item: 'DNS zones of the Active Directory domain, as found', found: /^identity\.active_directory\..*(dns_zone|zones)/i, needs: 'identity.active_directory.dns_zones[] (the zone is only asked for local identity: identity.local_identity.dns_zone)' },
];

export function buildCoverageDoc(): string {
  const c = coverage();
  const lines = [
    '# Registry coverage',
    '',
    'Generated by `npm run docs:coverage`; do not edit by hand. A test fails when this file is out of date.',
    '',
    `The toolkit's master registry marks the keys Trailwright writes; the schema (version ${c.schemaVersion}, generated from the registry) carries them as the part vendored in \`src/infra/trailwright.schema.json\`. A key is **covered** when a catalog question asks for it or an export of one of the sample designs (\`tests/exportProjects.ts\`) writes it.`,
    '',
    `- Registry keys Trailwright is meant to write: ${c.trailwrightKeys.length}.`,
    `- Covered: ${c.trailwrightKeys.length - c.uncovered.length}. Not collected yet: ${c.uncovered.length}.`,
    `- Questions whose key is not in the registry: ${c.questionsWithoutKey.length}${c.questionsWithoutKey.length ? ` (${c.questionsWithoutKey.join(', ')})` : ''}.`,
    '',
    '## Registry keys with no question',
    '',
    ...(c.uncovered.length ? c.uncovered.map((k) => `- \`${k}\``) : ['None.']),
    '',
    '## Site-readiness items that need a toolkit key',
    '',
    'The planning site assessment records these, and the schema has no key to write them to. Trailwright does not invent keys: each item waits for a key in the toolkit master registry (issue 28). A test fails when the schema gains a matching key.',
    '',
    ...needsToolkitKey.map((m) => `- ${m.item}. Needs: ${m.needs}.`),
    '',
  ];
  return lines.join('\n');
}
