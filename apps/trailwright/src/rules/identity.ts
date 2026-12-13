import type { Finding, Rule } from './types';

const RELEASES = ['2607', '2608', '2609', '2610', '2611'];

const KV_URL = 'https://learn.microsoft.com/azure/azure-local/deploy/deployment-local-identity-with-key-vault?view=azloc-2611';
const PREREQ_URL = 'https://learn.microsoft.com/azure/azure-local/deploy/deployment-prerequisites?view=azloc-2611';
const OVERVIEW_URL = 'https://learn.microsoft.com/azure/azure-local/deploy/deployment-local-identity-with-key-vault-overview?view=azloc-2611#tool-compatibility-in-azure-local-environments-configured-with-azure-key-vault';

export const identityRules: Rule[] = [
  {
    id: 'ID-001',
    release: RELEASES,
    learnUrl: KV_URL,
    check: (p) =>
      p.identity.mode === 'local-identity-key-vault' && !p.identity.keyVaultName?.trim()
        ? [{ id: 'ID-001', severity: 'error', field: 'identity.keyVaultName', message: 'Local identity mode requires a Key Vault name (one Key Vault per cluster).', learnUrl: KV_URL }]
        : [],
  },
  {
    id: 'ID-002',
    release: RELEASES,
    learnUrl: PREREQ_URL,
    check: (p) =>
      p.identity.mode === 'active-directory' && !p.identity.domain?.trim()
        ? [{ id: 'ID-002', severity: 'error', field: 'identity.domain', message: 'Active Directory mode requires a domain name.', learnUrl: PREREQ_URL }]
        : [],
  },
  {
    id: 'ID-003',
    release: RELEASES,
    learnUrl: OVERVIEW_URL,
    check: (p) =>
      p.identity.mode === 'local-identity-key-vault'
        ? [{ id: 'ID-003', severity: 'info', field: 'identity.mode', message: 'With local identity and Key Vault, Windows Admin Center is not supported; use PowerShell, Azure Monitor and the Azure portal.', learnUrl: OVERVIEW_URL }]
        : [],
  },
  {
    id: 'ID-007',
    release: RELEASES,
    learnUrl: PREREQ_URL,
    check: (p) => {
      const out: Finding[] = [];
      const i = p.identity;
      const f = (field: string, message: string): Finding => ({ id: 'ID-007', severity: 'error', field, message, learnUrl: PREREQ_URL });
      if (i.mode === 'active-directory') {
        const domain = (i.domain ?? '').trim();
        if (domain && !/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i.test(domain)) out.push(f('identity.domain', `"${domain}" is not a fully qualified domain name, for example contoso.com.`));
        const ou = i.ouPath.trim();
        if (ou && !/^OU=[^,]+(,(OU|DC)=[^,]+)*,DC=[^,]+$/i.test(ou)) out.push(f('identity.ouPath', `"${ou}" is not a distinguished name of an organizational unit, for example OU=Local001,DC=contoso,DC=com.`));
        else if (ou && !/^OU=/i.test(ou)) out.push(f('identity.ouPath', 'The OU path must start with OU=: use a dedicated OU, not the top level of the domain.'));
        const lcm = i.lcmUsername.trim();
        if (lcm && !/^[A-Za-z_][A-Za-z0-9_-]{0,19}$/.test(lcm)) out.push(f('identity.lcmUsername', `"${lcm}" is not a valid deployment user name: name only, no domain, 1 to 20 characters, letters, numbers, hyphens and underscores, not starting with a hyphen or a number.`));
      } else {
        const kv = (i.keyVaultName ?? '').trim();
        if (kv && !/^[A-Za-z][A-Za-z0-9-]{1,22}[A-Za-z0-9]$/.test(kv)) out.push(f('identity.keyVaultName', `"${kv}" is not a Key Vault name: 3 to 24 characters, letters, numbers and hyphens, starting with a letter and ending with a letter or number.`));
      }
      return out;
    },
  },
];
