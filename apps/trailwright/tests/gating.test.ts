import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { buildInfrastructureYml } from '../src/exports';
import { createExampleProject } from '../src/examples/exampleLab';
import { askAll } from '../src/questions/engine';
import type { Draft } from '../src/infra/types';
import type { Project } from '../src/model/schema';

// Which questions a design asks, and what its export carries: an answer to a question that does not apply is neither asked nor written.
const doc = (p: Project): Draft => parse(buildInfrastructureYml(p)) as Draft;
const asked = (p: Project, id: string) => askAll(doc(p)).filter((a) => a.question.id === id);
const withAnswers = (p: Project, answers: unknown): Project => ({ ...p, answers: answers as Project['answers'] });

describe('GPU questions (issue 25)', () => {
  it('asks for the count per machine only when the machines have GPUs, and writes it', () => {
    const base = createExampleProject();
    expect(asked(base, 'hardware.gpu.count_per_node').every((a) => !a.applies)).toBe(true);

    const gpu = withAnswers(base, { hardware: { gpu: { enabled: true, model: 'GPU model', count_per_node: 2 } } });
    expect(asked(gpu, 'hardware.gpu.count_per_node').some((a) => a.applies)).toBe(true);
    expect(doc(gpu).hardware?.gpu).toEqual({ enabled: true, model: 'GPU model', count_per_node: 2 });

    // Turning GPUs off leaves no stale count in the export.
    const off = withAnswers(base, { hardware: { gpu: { enabled: false, model: 'GPU model', count_per_node: 2 } } });
    expect(doc(off).hardware?.gpu?.count_per_node).toBeUndefined();
    expect(doc(off).hardware?.gpu?.model).toBeUndefined();
  });

  it('rejects a count that is not a whole number', () => {
    const bad = withAnswers(createExampleProject(), { hardware: { gpu: { enabled: true, count_per_node: -1 } } });
    expect(asked(bad, 'hardware.gpu.count_per_node').some((a) => a.problem)).toBe(true);
  });
});

describe('the provisioning network question (issue 25)', () => {
  const simplified = (answers: unknown): Project => {
    const p = createExampleProject();
    p.provisioning = { ...p.provisioning, osInstall: 'simplified' };
    return withAnswers(p, answers);
  };

  it('is asked for simplified provisioning with static addresses, and not for an ISO install', () => {
    const q = asked(simplified({}), 'networking.management.provisioning_network')[0];
    expect(q.applies && q.required).toBe(true);
    expect(asked(createExampleProject(), 'networking.management.provisioning_network')[0].applies).toBe(false);
  });

  it('is answered by a range or by static, and the answer is written', () => {
    const ranged = simplified({ networking: { management: { provisioning_network: 'dhcp', provisioning_dhcp_range: { start: '192.0.2.150', end: '192.0.2.170' } } } });
    expect(doc(ranged).networking?.management).toMatchObject({ provisioning_network: 'dhcp', provisioning_dhcp_range: { start: '192.0.2.150', end: '192.0.2.170' } });
    const none = simplified({ networking: { management: { provisioning_network: 'static' } } });
    expect(asked(none, 'networking.management.provisioning_dhcp_range.start')[0].applies).toBe(false);
  });
});
