import { useState, type ChangeEvent, type FC } from 'react';
import { useProjectStore } from '../model/store';
import type { Project } from '../model/schema';
import { readFileText } from '../imports/download';
import { parseProjectFile } from '../imports/projectFile';
import { parseInfrastructureYml, projectFromInfrastructure, type InfrastructureImport } from '../imports/infrastructureYml';
import { applyPatch, parseSurveyorPlan, previewConflicts, type ImportPatch } from '../imports/surveyor';

type Pending = { mode: 'project'; project: Project } | { mode: 'surveyor'; patch: ImportPatch } | { mode: 'infrastructure'; imported: InfrastructureImport };

const button = 'action-secondary';

// Open a Surveyor plan or a saved Trailwright project. Nothing is applied until the person confirms.
// onApplied runs after an import is applied; the landing page uses it to open the project.
export const ImportPanel: FC<{ onApplied?: () => void }> = ({ onApplied }) => {
  const { project, replaceProject } = useProjectStore();
  const [pending, setPending] = useState<Pending | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setPending(null);
    setImportError(null);
    try {
      // Read the file before the input is reset: clearing the value first can leave the File unreadable on some browsers.
      const text = await readFileText(file);
      if (/\.ya?ml$/i.test(file.name)) {
        const asYaml = parseInfrastructureYml(text);
        if (asYaml.ok) return setPending({ mode: 'infrastructure', imported: asYaml });
        return setImportError(asYaml.error);
      }
      const asProject = parseProjectFile(text);
      if (asProject.ok) return setPending({ mode: 'project', project: asProject.project });
      const asSurveyor = parseSurveyorPlan(text);
      if (asSurveyor.ok) return setPending({ mode: 'surveyor', patch: asSurveyor.patch });
      setImportError(`Not a Trailwright project (${asProject.error}) and not a Surveyor plan (${asSurveyor.error}).`);
    } catch (e) {
      setImportError(e instanceof Error ? e.message : String(e));
    } finally {
      // Allow the same file to be chosen again.
      input.value = '';
    }
  };

  const conflicts = pending?.mode === 'surveyor' ? previewConflicts(project, pending.patch) : [];

  return (
    <div className="space-y-3">
      <label htmlFor="import-file" className="block text-sm font-medium text-gray-700">
        Open a Surveyor sizing handoff or plan, a Trailwright project (JSON), or an infrastructure.yml
      </label>
      <input id="import-file" type="file" accept=".json,.yml,.yaml,application/json" onChange={(e) => void onFile(e)} />

      {pending?.mode === 'project' && (
        <div className="space-y-2 rounded-md border border-gray-200 p-4">
          <p className="text-sm">Replace the current design with &ldquo;{pending.project.meta.name}&rdquo;?</p>
          <div className="flex gap-2">
            <button type="button" className={button} onClick={() => { replaceProject(pending.project); setPending(null); onApplied?.(); }}>
              Replace design
            </button>
            <button type="button" className={button} onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {pending?.mode === 'infrastructure' && (
        <div className="space-y-2 rounded-md border border-gray-200 p-4">
          <p className="text-sm">Open this infrastructure.yml as a new design? What the screens do not edit is kept and written back on export.</p>
          {pending.imported.dropped.length > 0 && <p className="text-sm">Not kept (a secret in clear text, use a Key Vault reference): {pending.imported.dropped.join(', ')}</p>}
          <div className="flex gap-2">
            <button type="button" className={button} onClick={() => { replaceProject(projectFromInfrastructure(pending.imported, 'imported')); setPending(null); onApplied?.(); }}>
              Open design
            </button>
            <button type="button" className={button} onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {pending?.mode === 'surveyor' && (
        <div className="space-y-2 rounded-md border border-gray-200 p-4">
          {conflicts.length === 0 ? (
            <p className="text-sm">No conflicts</p>
          ) : (
            <>
              <p className="text-sm font-medium">Conflicts</p>
              <ul className="list-disc pl-5 text-sm">
                {conflicts.map((c) => (
                  <li key={c.field}>{`${c.field}: ${c.current} -> ${c.incoming}`}</li>
                ))}
              </ul>
            </>
          )}
          <div className="flex gap-2">
            <button type="button" className={button} onClick={() => { replaceProject(applyPatch(project, pending.patch)); setPending(null); onApplied?.(); }}>
              Apply import
            </button>
            <button type="button" className={button} onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {importError && <p role="alert" className="text-sm text-red-700">{importError}</p>}
    </div>
  );
};