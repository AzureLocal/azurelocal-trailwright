import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildTerraformVars } from '../src/exports';
import { PLACEHOLDER } from '../src/exports/clusterFacts';
import { project } from './helpers';

type Doc = Record<string, any>;

describe('Terraform variables export', () => {
  const vars = (over = {}) => JSON.parse(buildTerraformVars(project({ identity: { mode: 'local-identity-key-vault', dnsZoneName: 'lab.example.com' }, ...over } as never))) as Doc;
  // The variable names declared by variables.tf of the deploy automation's cluster-deploy Terraform root (copied 15 Oct 2026).
  const declared = readFileSync(resolve(__dirname, 'fixtures', 'cluster-deploy.variables.names.txt'), 'utf8').split(/\s+/).filter(Boolean);

  it('writes only variable names the cluster-deploy Terraform root declares', () => {
    for (const key of Object.keys(vars())) expect([...declared, '_comment']).toContain(key);
  });
  it('writes every variable the root requires (no default)', () => {
    const required = ['tenant_id', 'subscription_id', 'location', 'token', 'tags', 'cluster_name', 'identity', 'kv_azl_name', 'witness', 'azl_rp_app_object_id', 'nodes', 'intents', 'ip_plan', 'vlans', 'qos', 'release', 'names'];
    const v = vars();
    for (const key of required) expect(v, key).toHaveProperty(key);
    for (const key of ['rg_azl', 'rg_sec', 'kv_azl', 'st_witness', 'st_diag', 'cl_azl']) expect(v.names, key).toHaveProperty(key);
  });
  it('shapes nodes, identity and the intents as the variables declare them', () => {
    const v = vars();
    expect(v.identity.model).toBe('local-identity-keyvault');
    expect(Object.keys(v.nodes[0]).sort()).toEqual(['lom1_mac', 'management_ip', 'name', 'storage_ips']);
    expect(v.intents[0].adapters.every((a: unknown) => typeof a === 'string')).toBe(true);
    expect(v.tags).toMatchObject({ 'managed-by': 'azurelocal-trailwright' });
    expect(v.names.rg_sec).toBe(PLACEHOLDER);
  });
  it('flags a naming prefix longer than eight characters (the root rejects it)', () => {
    expect((JSON.parse(buildTerraformVars(project({ landingZone: { namingPrefix: 'ninechars' } } as never))) as Doc)._comment).toContain('longer than 8');
  });
});
