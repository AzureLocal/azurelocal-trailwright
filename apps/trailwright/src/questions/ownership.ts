// Which keys of an infrastructure.yml a screen or a question owns, and which Trailwright only carries (project.preserved).
//
// A key is owned when the question catalog has a question for it (the catalog asks every key the screens write and the extra
// questions): a table, map or list question owns everything under its path. _metadata is the export's own. Every other key is
// carried as it was imported and written back on export, where the design gives no value for it.
import { catalog } from './catalog';

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const isIndex = (s: string): boolean => /^\d+$/.test(s);
const WHOLE: ReadonlySet<string> = new Set(['table', 'map', 'list', 'ipv4-list']);

const owners = catalog.map((q) => ({ parts: q.path.split('[]').join('.#').split('.'), whole: WHOLE.has(q.kind) }));

// Whether a path (segments, array positions as numbers) is owned by a question or by the export.
export function isOwned(path: readonly string[]): boolean {
  if (path[0] === '_metadata') return true;
  return owners.some(({ parts, whole }) => {
    if (path.length < parts.length) return false;
    for (let i = 0; i < parts.length; i++) if (parts[i] === '#' ? !isIndex(path[i]) : parts[i] !== path[i]) return false;
    return whole || path.length === parts.length;
  });
}

// A value under a key that holds a credential must be a Key Vault reference; the import never stores a secret it was handed in clear.
const SECRET_KEY = /(password|passwd|secret|token|private_key|access_key|connection_string)$/i;
const VAULT_REF = /^keyvault:\/\//i;
export const isClearSecret = (key: string, value: unknown): boolean => SECRET_KEY.test(key) && typeof value === 'string' && value.trim() !== '' && !VAULT_REF.test(value.trim());

export type Split = { owned: Json; preserved: Json; dropped: string[] };

// Splits a document by ownership, leaf by leaf. A credential in clear text is dropped and named in dropped.
export function splitByOwnership(doc: unknown): Split {
  const owned: Json = {};
  const preserved: Json = {};
  const dropped: string[] = [];
  const put = (root: Json, path: readonly string[], value: unknown): void => {
    let node: unknown = root;
    path.forEach((seg, i) => {
      const last = i === path.length - 1;
      const next = last ? value : isIndex(path[i + 1]) ? [] : {};
      if (Array.isArray(node)) {
        const k = Number(seg);
        node[k] = last ? value : (node[k] ?? next);
        node = node[k];
      } else {
        const o = node as Json;
        o[seg] = last ? value : (o[seg] ?? next);
        node = o[seg];
      }
    });
  };
  const walk = (v: unknown, path: string[]): void => {
    if (Array.isArray(v) && v.length > 0) return v.forEach((x, i) => walk(x, [...path, String(i)]));
    if (isObject(v) && Object.keys(v).length > 0) return Object.entries(v).forEach(([k, x]) => walk(x, [...path, k]));
    if (path.length === 0) return;
    if (isClearSecret(path[path.length - 1], v)) return void dropped.push(path.join('.'));
    put(isOwned(path) ? owned : preserved, path, v);
  };
  walk(doc, []);
  return { owned, preserved, dropped };
}

// The part of a stored preserved document that is still unowned: a key that has since become owned is left to its screen or question.
export function unownedPart(preserved: unknown): Json {
  return splitByOwnership(preserved).preserved;
}
