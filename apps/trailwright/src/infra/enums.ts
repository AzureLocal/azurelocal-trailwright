// The allowed values of a key, read from the vendored schema (infrastructure.schema.json) so a list of choices is never typed twice.
// A path is the question path with [] for the entries of a list: 'network_devices[].type'. A numeric segment counts as [].
import schema from './infrastructure.schema.json';

type Node = Record<string, unknown>;

const resolve = (n: unknown): Node | undefined => {
  if (!n || typeof n !== 'object') return undefined;
  const node = n as Node;
  if (typeof node.$ref === 'string') return resolve((schema as Node & { $defs?: Record<string, unknown> }).$defs?.[node.$ref.split('/').pop()!]);
  return node;
};

// The schema node at a path, or undefined when the schema has no such key.
export function schemaNodeAt(path: string): Node | undefined {
  let node: Node | undefined = schema as Node;
  for (const raw of path.replace(/\[\]/g, '.[]').split('.')) {
    node = resolve(node);
    if (!node) return undefined;
    node = raw === '[]' || /^\d+$/.test(raw) ? resolve(node.items) : resolve((node.properties as Node | undefined)?.[raw]);
  }
  return resolve(node);
}

// The values the schema allows at a path, in the schema's order; undefined when the key has no list of values.
export function schemaEnum(path: string): (string | number | boolean)[] | undefined {
  const node = schemaNodeAt(path);
  const list = (node?.enum ?? resolve(node?.items)?.enum) as unknown;
  return Array.isArray(list) ? (list as (string | number | boolean)[]) : undefined;
}

// 'console_server' -> 'Console server': the label of a value the catalog has no wording for.
export const humanize = (value: string | number | boolean): string => {
  const s = String(value).replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};
