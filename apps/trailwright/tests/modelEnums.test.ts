import { describe, expect, it } from 'vitest';
import { schemaEnum } from '../src/infra/enums';
import { projectSchema } from '../src/model/schema';

// Issue 35, step 2: the project model (zod) names some choices itself. Each of them must still be a value the toolkit's schema allows at
// the key the export writes it to, so a value the schema retires or renames fails here instead of failing the toolkit's validator. The
// model spells a value its own way (RoCEv2, hyper-v-port, 'true'); the comparison ignores case, '-', '_' and the number-or-text difference.
// Unmapped: model values that have no schema key (listed with the reason), and schema values the model does not offer (listed in `notInModel`).
type Z = { def?: { innerType?: Z; element?: Z }; shape?: Record<string, Z>; options?: string[]; element?: Z; unwrap?: () => Z };
const dig = (root: Z, path: string[]): Z => {
  let z = root;
  for (const key of path) {
    for (let i = 0; i < 6 && !z.shape; i++) z = (z.def?.innerType ?? z.def?.element ?? z.element ?? z) as Z;
    z = z.shape![key];
  }
  for (let i = 0; i < 6 && !z.options; i++) z = (z.def?.innerType ?? z.def?.element ?? z.element ?? z) as Z;
  return z;
};
const norm = (v: unknown): string => String(v).toLowerCase().replace(/[-_]/g, '');

type Case = { model: string[]; schema: string; modelOnly?: Record<string, string>; notInModel?: Record<string, string> };
const cases: Case[] = [
  { model: ['hardware', 'sbe', 'requirement'], schema: 'hardware.sbe.requirement' },
  { model: ['hardware', 'sbe', 'delivery'], schema: 'hardware.sbe.delivery' },
  { model: ['hardware', 'witness'], schema: 'cluster.witness.type' },
  { model: ['networking', 'intents', 'traffic'], schema: 'networking.intents[].traffic' },
  { model: ['networking', 'intents', 'jumboPacket'], schema: 'networking.intents[].overrides.adapter.jumbo_packet' },
  { model: ['networking', 'intents', 'networkDirectTechnology'], schema: 'networking.intents[].overrides.adapter.network_direct_technology', modelOnly: { Auto: 'Network ATC picks the technology: the export leaves the key out' } },
  { model: ['networking', 'intents', 'loadBalancingAlgorithm'], schema: 'networking.intents[].overrides.virtual_switch.load_balancing_algorithm' },
  { model: ['identity', 'dnsServerConfig'], schema: 'identity.local_identity.dns_server_config' },
  { model: ['storage', 'configurationMode'], schema: 'storage.configuration_mode' },
  { model: ['storage', 'defaultResiliency'], schema: 'storage.volumes[].resiliency', notInModel: { mirror_accelerated_parity: 'not a design choice yet', nested_mirror_accelerated_parity: 'not a design choice yet' } },
  { model: ['operations', 'updateMethod'], schema: 'operations.update_method', modelOnly: { 'powershell-limited': 'written as powershell with a limited-scope note' } },
  { model: ['operations', 'backupApproach'], schema: 'operations.backup.approach' },
  { model: ['operations', 'drMethod'], schema: 'operations.disaster_recovery.method' },
  { model: ['sdn', 'dnsRecords'], schema: 'sdn.dns_records' },
  { model: ['deployment', 'cloud'], schema: 'scenario.cloud' },
  { model: ['provisioning', 'deployMethod'], schema: 'scenario.deploy_method' },
];

describe('project model choices against the schema enums (issue 35, step 2)', () => {
  const root = projectSchema as unknown as Z;
  for (const c of cases.filter((x) => x.schema)) {
    it(`${c.model.join('.')} matches ${c.schema}`, () => {
      const options = dig(root, c.model).options;
      expect(options, `${c.model.join('.')} is not an enum in the model`).toBeDefined();
      const allowed = (schemaEnum(c.schema) ?? []).map(norm);
      expect(allowed.length, `${c.schema} has no enum in the schema`).toBeGreaterThan(0);
      const stray = options!.filter((v) => !allowed.includes(norm(v)) && !(v in (c.modelOnly ?? {})));
      expect(stray, `model values the schema does not allow at ${c.schema}`).toEqual([]);
      const missing = (schemaEnum(c.schema) ?? []).map(String).filter((v) => !options!.some((o) => norm(o) === norm(v)) && !(v in (c.notInModel ?? {})));
      expect(missing, `schema values the model cannot express at ${c.schema}`).toEqual([]);
    });
  }
});
