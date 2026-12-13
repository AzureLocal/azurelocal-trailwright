import { describe, expect, it } from 'vitest';
import { nextNode } from '../src/model/defaults';
import { runRules } from '../src/rules';
import { project } from './helpers';
import type { Project } from '../src/model/schema';

// Issue 27: defaults of an added machine, and the validation messages of the identity and VLAN steps.
const node = (over: Record<string, unknown> = {}) => ({ name: 'node01', ip: '192.0.2.21', serial: 'SN1', cores: 48, memoryGiB: 512, drives: 12, ...over }) as Project['hardware']['nodes'][number];
const ids = (p: Project, id: string) => runRules(p).filter((f) => f.id === id);

describe('an added machine', () => {
  it('takes the hardware of the last machine, the next name and address, and no serial number', () => {
    expect(nextNode([node()])).toEqual({ name: 'node02', ip: '192.0.2.22', serial: '', cores: 48, memoryGiB: 512, drives: 12 });
    expect(nextNode([node({ name: 'azl-9', ip: '192.0.2.253' })]).name).toBe('azl-10');
  });
  it('starts from plain values when there is no machine, or the name or address cannot be continued', () => {
    expect(nextNode([])).toEqual({ name: 'node1', ip: '', serial: '', cores: 32, memoryGiB: 256, drives: 8 });
    const odd = nextNode([node({ name: 'alpha', ip: 'dhcp' }), node({ name: 'alpha', ip: '192.0.2.254' })]);
    expect(odd.name).toBe('node3');
    expect(odd.ip).toBe('');
  });
});

describe('identity validation messages (ID-007)', () => {
  it('stay quiet for a valid Active Directory identity and an empty one (ID-002 covers empty)', () => {
    expect(ids(project(), 'ID-007')).toEqual([]);
    expect(ids(project({ identity: { domain: '', ouPath: '', lcmUsername: '' } }), 'ID-007')).toEqual([]);
  });
  it('name each wrong Active Directory value', () => {
    const found = ids(project({ identity: { domain: 'contoso', ouPath: 'DC=contoso,DC=com', lcmUsername: 'CONTOSO\\lcm' } }), 'ID-007');
    expect(found.map((f) => f.field).sort()).toEqual(['identity.domain', 'identity.lcmUsername', 'identity.ouPath']);
  });
  it('checks the Key Vault name of local identity', () => {
    const local = (keyVaultName: string) => project({ identity: { mode: 'local-identity-key-vault', keyVaultName } });
    expect(ids(local('kv-example-01'), 'ID-007')).toEqual([]);
    expect(ids(local('1kv'), 'ID-007')).toHaveLength(1);
    expect(ids(local('kv_underscore'), 'ID-007')).toHaveLength(1);
  });
});

describe('VLAN validation messages (NET-006)', () => {
  const vlans = (list: { name: string; id: number }[]) => project({ networking: { vlans: list } });
  it('stay quiet for a valid list, and for the unnamed rows a new design starts with', () => {
    expect(ids(vlans([{ name: 'Tenant', id: 100 }]), 'NET-006')).toEqual([]);
    expect(ids(vlans([{ name: '', id: 0 }]), 'NET-006')).toEqual([]);
  });
  it('asks a named VLAN for an ID from 1 to 4094', () => {
    expect(ids(vlans([{ name: 'Tenant', id: 0 }]), 'NET-006')[0]?.message).toContain('1 to 4094');
    expect(ids(vlans([{ name: 'Tenant', id: 5000 }]), 'NET-006')).toHaveLength(1);
  });
  it('rejects a repeated name or ID, and accepts the storage VLANs listed by name', () => {
    const dup = ids(vlans([{ name: 'Tenant', id: 100 }, { name: 'tenant', id: 100 }]), 'NET-006');
    expect(dup.map((f) => f.severity)).toEqual(['error', 'error']);
    expect(ids(vlans([{ name: 'Storage 1', id: 711 }, { name: 'Storage 2', id: 712 }]), 'NET-006')).toEqual([]);
  });
});
