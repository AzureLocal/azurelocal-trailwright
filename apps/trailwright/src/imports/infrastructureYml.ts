import { parse } from 'yaml';
import { splitByOwnership } from '../questions/ownership';
import type { Project } from '../model/schema';
import { createEmptyProject } from '../model/defaults';
import { applyInfrastructure } from './infrastructureModel';

// Opens an existing infrastructure.yml. The file goes into project.answers (the keys a question owns) and project.preserved (every other
// key, raw), and nothing else: the screens' model is not touched here. Credentials in clear text are never kept.
export type InfrastructureImport = { answers: Record<string, unknown>; preserved: Record<string, unknown>; dropped: string[]; document?: Record<string, unknown> };

export function parseInfrastructureYml(text: string): ({ ok: true } & InfrastructureImport) | { ok: false; error: string } {
  let doc: unknown;
  try {
    doc = parse(text);
  } catch (e) {
    return { ok: false, error: `Invalid YAML: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return { ok: false, error: 'Not an infrastructure.yml: the document is not a mapping.' };
  const meta = (doc as { _metadata?: { schema_version?: unknown } })._metadata;
  if (!meta || typeof meta.schema_version !== 'string' || !/^5\./.test(meta.schema_version)) return { ok: false, error: 'Not an infrastructure.yml of schema 5 (_metadata.schema_version).' };
  const { owned, preserved, dropped } = splitByOwnership(doc);
  return { ok: true, answers: owned, preserved, dropped, document: doc as Record<string, unknown> };
}

// The design an imported file opens as: an empty project that carries the file.
export function projectFromInfrastructure(imported: InfrastructureImport, name: string, base: Project = createEmptyProject(name)): Project {
  const mapped = imported.document ? applyInfrastructure(base, imported.document) : base;
  return { ...mapped, answers: imported.answers, preserved: imported.preserved };
}
