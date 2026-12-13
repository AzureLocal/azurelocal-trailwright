import type { Rule } from './types';

const SMP = 'https://learn.microsoft.com/azure/azure-local/deploy/simplified-machine-provisioning?view=azloc-2611';
const PORTAL = 'https://learn.microsoft.com/azure/azure-local/deploy/deploy-via-portal?view=azloc-2611';
const DA_OS = 'https://learn.microsoft.com/azure/azure-local/deploy/deployment-install-os-disaggregated?view=azloc-2611#prerequisites';
const CUSTOM_IP = 'https://learn.microsoft.com/azure/azure-local/plan/cloud-deployment-network-considerations?view=azloc-2611#custom-ips-for-storage';

const usesGateway = (path: string): boolean => path === 'arc-gateway' || path === 'proxy-arc-gateway' || path === 'private-path';

export const provisioningRules: Rule[] = [
  {
    id: 'PRV-001',
    learnUrl: SMP,
    check: (p) =>
      p.provisioning.osInstall === 'simplified' && usesGateway(p.connectivity.path)
        ? [{ id: 'PRV-001', severity: 'info', field: 'provisioning.osInstall', message: 'Simplified machine provisioning supports the Azure Arc gateway: the machines register through it. The gateway resource must exist, in the same subscription, before the provisioning starts, and the provisioning site must reach it.', learnUrl: SMP }]
        : [],
  },
  {
    id: 'PRV-002',
    learnUrl: SMP,
    check: (p) =>
      p.provisioning.osInstall === 'simplified' && (p.provisioning.hardwareSku === '' || p.provisioning.hardwareSku === 'other')
        ? [{ id: 'PRV-002', severity: 'warning', field: 'provisioning.hardwareSku', message: 'The simplified machine provisioning preview lists Lenovo ThinkAgile MX650 V3 and V4, HPE ProLiant DL360 Gen11, and Dell AX-750 and AX-650. Other hardware is outside the documented list.', learnUrl: SMP }]
        : [],
  },
  {
    id: 'PRV-003',
    learnUrl: SMP,
    check: (p) =>
      p.provisioning.osInstall === 'simplified'
        ? [{ id: 'PRV-003', severity: 'info', field: 'provisioning.osInstall', message: 'This feature is in preview. In the preview only the East US region supports the provisioning resource; the resource group can be in your preferred region.', learnUrl: SMP }]
        : [],
  },
  {
    id: 'PRV-004',
    learnUrl: SMP,
    check: (p) =>
      p.provisioning.osInstall === 'simplified' && (!p.provisioning.timeZone.trim() || !p.provisioning.timeServer.trim())
        ? [{ id: 'PRV-004', severity: 'warning', field: 'provisioning.timeZone', message: 'The site configuration sets the time zone and the time server for every new machine in the site.', learnUrl: SMP }]
        : [],
  },
  {
    id: 'PRV-005',
    learnUrl: PORTAL,
    check: (p) =>
      p.provisioning.deployMethod === 'portal' && p.networking.storage === 'switchless' && (p.hardware.nodes.length === 3 || p.hardware.nodes.length === 4) && p.deployment.architecture !== 'disaggregated'
        ? [{ id: 'PRV-005', severity: 'error', field: 'provisioning.deployMethod', message: 'Three- and four-node storage switchless clusters can be deployed only with ARM templates.', learnUrl: CUSTOM_IP }]
        : [],
  },
  {
    id: 'PRV-006',
    learnUrl: CUSTOM_IP,
    check: (p) =>
      p.provisioning.deployMethod === 'portal' && !p.networking.storageAutoIp && p.deployment.architecture !== 'disaggregated'
        ? [{ id: 'PRV-006', severity: 'error', field: 'provisioning.deployMethod', message: 'The portal deployment does not let you specify your own storage IP addresses; custom storage IPs need an ARM template.', learnUrl: CUSTOM_IP }]
        : [],
  },
  {
    id: 'PRV-007',
    learnUrl: DA_OS,
    check: (p) => {
      if (p.deployment.architecture !== 'disaggregated') return [];
      const sizes = p.storage.sanLuns.map((l) => l.sizeGiB).sort((a, b) => b - a);
      return sizes[0] >= 250 && sizes[1] >= 20
        ? []
        : [{ id: 'PRV-007', severity: 'warning', field: 'storage.sanLuns', message: 'A disaggregated deployment needs a LUN of at least 250 GB for the infrastructure volume and a LUN of at least 20 GB for performance history.', learnUrl: DA_OS }];
    },
  },
  {
    id: 'PRV-008',
    learnUrl: SMP,
    check: (p) =>
      p.provisioning.osInstall === 'simplified' && (!p.provisioning.siteName.trim() || !p.provisioning.siteResourceGroup.trim())
        ? [{ id: 'PRV-008', severity: 'warning', field: 'provisioning.siteName', message: 'Create the site in the portal first and note its resource group: the machines are provisioned into that resource group.', learnUrl: SMP }]
        : [],
  },
  {
    id: 'PRV-009',
    learnUrl: SMP,
    check: (p) =>
      p.provisioning.osInstall === 'simplified'
        ? p.hardware.nodes
            .filter((n) => !(n.serial ?? '').trim())
            .map((n) => ({ id: 'PRV-009', severity: 'error' as const, field: 'provisioning.machines', message: `${n.name || 'A machine'} needs its serial number: the ownership voucher is a .pem file named after it, and the Configurator app connects to <serial number>.local.`, learnUrl: SMP }))
        : [],
  },
  {
    id: 'PRV-010',
    learnUrl: SMP,
    check: (p) =>
      p.provisioning.osInstall === 'simplified' && !p.provisioning.adminKeyVaultName.trim()
        ? [{ id: 'PRV-010', severity: 'warning', field: 'provisioning.adminKeyVaultName', message: 'The site configuration includes a Key Vault for the administrator credentials.', learnUrl: SMP }]
        : [],
  },
  {
    id: 'PRV-011',
    learnUrl: SMP,
    check: (p) => {
      const url = p.provisioning.proxyServer.trim().toLowerCase();
      if (p.provisioning.osInstall !== 'simplified' || !url) return [];
      const host = /\/\/([^:/]+)/.exec(url)?.[1] ?? url;
      return url.endsWith('.pac') || host.endsWith('.local')
        ? [{ id: 'PRV-011', severity: 'error', field: 'provisioning.proxyServer', message: 'Only non-authenticated proxies are supported; PAC files and proxy addresses on a .local domain are not.', learnUrl: SMP }]
        : [];
    },
  },
  {
    id: 'PRV-012',
    learnUrl: SMP,
    check: (p) =>
      p.provisioning.osInstall === 'simplified' && !p.provisioning.osVersion.trim()
        ? [{ id: 'PRV-012', severity: 'warning', field: 'provisioning.osVersion', message: 'Choose the software version the machines are provisioned with.', learnUrl: SMP }]
        : [],
  },];