import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildInfrastructureYml } from '../src/exports';
import { exportProjects } from './exportProjects';

// The toolkit's own validator (Test-AzlInfrastructure, the function behind Test-InfrastructureFile.ps1) run over the export of
// every design in exportProjects.ts. The schema test catches a wrong shape; this catches what only the toolkit's rules know
// (Key Vault references, required keys of the chosen scenario, the findings AZL-nnn). It needs PowerShell 7, the powershell-yaml
// module and an azurelocal-toolkit checkout (AZL_TOOLKIT_ROOT, or the sibling folder); without them it is skipped, and CI, which
// has all three, runs it. The toolkit version CI uses is pinned in .github/workflows/deploy.yml (TOOLKIT_REF), see docs/INFRASTRUCTURE-YML.md.
const defaultToolkit = new URL('../../../../azurelocal/azurelocal-toolkit', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const toolkit = [process.env.AZL_TOOLKIT_ROOT, defaultToolkit].find((r) => !!r && existsSync(resolve(r, 'scripts', 'common', 'infrastructure', 'AzlInfrastructure.psm1')));

const pwsh = (...args: string[]): { ok: boolean; out: string } => {
  const r = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', ...args], { encoding: 'utf8' });
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};
const hasYamlModule = (): boolean => !!toolkit && pwsh('-Command', "if (Get-Module -ListAvailable powershell-yaml) { exit 0 } else { exit 1 }").ok;
const available = !!toolkit && hasYamlModule();
if (!available) console.warn('Skipping the toolkit validator test: it needs PowerShell 7 (pwsh), the powershell-yaml module and AZL_TOOLKIT_ROOT (an azurelocal-toolkit checkout).');

type Finding = { id: string; severity: string; path: string; message: string };

describe('the toolkit validator accepts the infrastructure.yml export', () => {
  // CI sets CI=true and checks the toolkit out: there the test must run, not skip.
  it.skipIf(!process.env.CI)('runs in CI (PowerShell 7, powershell-yaml and the toolkit checkout are present)', () => {
    expect(available).toBe(true);
  });

  it.skipIf(!available)('reports no error for any design, and not AZL-078', () => {
    const dir = mkdtempSync(join(tmpdir(), 'trailwright-validate-'));
    try {
      const names = exportProjects.map(([label], i) => `${String(i).padStart(2, '0')}-${label.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 40)}.yml`);
      exportProjects.forEach(([label, make], i) => {
        if (label === 'empty design') return;
        writeFileSync(join(dir, names[i]), buildInfrastructureYml(make()));
      });
      const script = resolve(__dirname, '..', 'scripts', 'validate-exports.ps1');
      const r = spawnSync('pwsh', ['-NoProfile', '-NonInteractive', '-File', script, '-ToolkitRoot', toolkit!, '-Folder', dir], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      const results = JSON.parse(r.stdout.trim().split('\n').pop() ?? '[]') as { file: string; findings: Finding[] }[];
      expect(results.length).toBe(exportProjects.filter(([l]) => l !== 'empty design').length);
      const errors = results.flatMap((x) => x.findings.filter((f) => f.severity === 'error').map((f) => `${x.file}: ${f.id} ${f.path}: ${f.message}`));
      expect(errors).toEqual([]);
      expect(results.flatMap((x) => x.findings.filter((f) => f.id === 'AZL-078').map((f) => `${x.file}: ${f.path}`))).toEqual([]);
      expect(r.status).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 180_000);
});
