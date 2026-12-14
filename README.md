# Azure Local Trailwright

![Azure Local Trailwright: design an Azure Local deployment, then hand it to automation](docs/assets/images/azurelocal-trailwright-banner.svg)

[![Azure Local](https://img.shields.io/badge/Azure%20Local-azurelocal.cloud-0078D4?logo=microsoft-azure)](https://azurelocal.cloud)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Design Azure Local deployments, validate the choices against the current release (12.2611, latest) and export files for automation. [Azure Local Surveyor](https://github.com/AzureLocal/azurelocal-surveyor) answers "does it fit"; Trailwright answers "how is it built". Neither tool deploys anything, and Trailwright never stores a secret.

**Use it now:** https://azurelocal.cloud/azurelocal-trailwright/ (runs in your browser; nothing is sent to a server).

## What you get

A guided flow (hardware, storage, network design, intents and VLANs, management network, outbound connectivity, identity, security, provisioning, Azure resources, operations) with a Microsoft Learn source for every rule, then:

| Output | For |
|---|---|
| ARM parameters (validate, deploy) and Bicep parameters | Microsoft's eight quickstart templates, contract-tested |
| `infrastructure.yml` (published [schema](apps/trailwright/public/schema/infrastructure.schema.json)) | The Azure Local Toolkit and the tools that read its schema 5 file ([field reference](docs/INFRASTRUCTURE-YML.md)) |
| Terraform variables | The Azure Local deploy automation; the environment file was replaced by infrastructure.yml and is removed ([migration](docs/ENVIRONMENT-FILE.md)) |
| Schedules (CSV, Excel), switch port plan, switch inventory as found (CSV), topology (draw.io), handoff (Markdown, PDF), project JSON | Teams and records |
| As-built compare | Design versus what Ranger or your own script found ([format](docs/AS-BUILT.md)) |

## Where Trailwright fits in the Azure Local tool chain

Trailwright is the **author of `infrastructure.yml`**: the one tool that writes it from a design. Every other tool reads it (the toolkit's hardware discovery adds serial numbers and MAC addresses to it later).

```text
Surveyor (sizing handoff) -> Trailwright (infrastructure.yml) -> Draftsman / hardware discovery -> Beacon -> ZTP -> toolkit OS configuration, gate, ARM deploy -> Ranger / Sonar
```

| Direction | What | Name |
|---|---|---|
| In (sizing) | The sized cluster from Surveyor | `azure-local-sizing-handoff-*.json`, any schema 1.x, 1.0 to 1.3 today (Review and export, **Import**): machines, drive layout, volumes with `provisioning_type`, and the sizing results as notes. What the import leaves out is in the [user guide](docs/USER-GUIDE.md#importing-a-surveyor-plan) |
| In (design) | A saved design | The Trailwright project JSON |
| Out | The design file | `infrastructure.yml`, schema 5 (`_metadata.schema_version` 5.6.35, `_metadata.scope: trailwright`: a planning scope, so the port MACs may be missing until discovery fills them) |
| Out | Deployment inputs | ARM and Bicep parameters, Terraform variables; the older environment file (`environment/azure-local/environment.yml`) is **removed**, use `infrastructure.yml` |
| Out | Records | Schedules (CSV, Excel), switch port plan, switch inventory as found, topology (draw.io), handoff (Markdown, PDF) |

Check the file with the toolkit's `Test-InfrastructureFile.ps1` before you pass it on. The schema is the toolkit's; Trailwright holds a copy and `npm run schema:sync` (with `AZL_TOOLKIT_ROOT` set) refreshes it ([how](docs/INFRASTRUCTURE-YML.md)).

## Prerequisites

| Need | Detail |
|---|---|
| Node.js | 22.13 or later, with npm. React 19 and Tailwind CSS 4 (@tailwindcss/postcss) come with `npm install`. |
| Browser | A current Edge, Chrome or Firefox. The app runs entirely in the browser; nothing is sent to a server and no secret is stored. |
| Tests | `npm test` needs no browser. `npm run test:browser` uses Playwright, which downloads a browser the first time. |
| Azure, PowerShell, credentials | None for Trailwright itself. To fill hardware values from the machines, run the toolkit's hardware discovery (Dell iDRAC only in this phase): PowerShell 7, the powershell-yaml module and TCP 443 to each BMC, with the BMC login as a Key Vault reference. See [docs/WHAT-TO-COLLECT.md](docs/WHAT-TO-COLLECT.md). |
| Solution Builder Extension (SBE) package | Download your hardware vendor's Solution Builder Extension package for your model and the Azure Local version you deploy. It is a requirement: you need it to update the cluster, and the automation reads it from a share and checks it before the cluster is created. Installing it during the build is optional (off by default). Trailwright asks where the package is (a share path), whether the requirement applies (required, or not applicable with a reason, for example hardware without an SBE) and whether to side-load it at build time (default no). The share credential is a Key Vault reference, never typed. Downloads differ by vendor and are not checked here; Dell AX and MC need a login-gated download. See [Solution Builder Extension updates for your Azure Local](https://learn.microsoft.com/azure/azure-local/update/solution-builder-extension?view=azloc-2611). Hardware discovery does not read the package: it is not on the machines' BMC. |

## Quick start

You need Node.js 22.13 or later. The application uses React 19 and Tailwind CSS 4 with the dedicated `@tailwindcss/postcss` plugin; the JavaScript Tailwind configuration is loaded explicitly from the main stylesheet.

```powershell
git clone https://github.com/AzureLocal/azurelocal-trailwright.git
cd azurelocal-trailwright
npm install
npm run dev            # http://localhost:5173
```

Open the app, choose **Explore the example** on the landing page, and walk through the steps. Or import a plan from [Surveyor](https://github.com/AzureLocal/azurelocal-surveyor).

```powershell
npm run check          # type check
npm run lint           # ESLint
npm test               # unit and contract tests
npm run build          # contract tests, type check, production build
npm run test:browser   # Playwright journeys (builds and previews the app)
```

## Documentation

- [User guide](docs/USER-GUIDE.md)
- [What an Azure Local deployment needs, what Trailwright asks, and what hardware discovery can fill in](docs/WHAT-TO-COLLECT.md)
- [Validation rules](docs/RULES.md) (generated from the code)
- [How questions are gated](docs/QUESTION-GATING.md): what each design choice asks and drops
- [The question catalog as data](docs/QUESTION-CATALOG.md): the versioned JSON file the docs Site Assessment page is generated from
- [infrastructure.yml field reference](docs/INFRASTRUCTURE-YML.md)
- [Terraform variables, and the retired environment file](docs/ENVIRONMENT-FILE.md)
- [As-built compare](docs/AS-BUILT.md)
- [History of the rebuild](docs/HISTORY.md), [Changelog](CHANGELOG.md), [Contributing](CONTRIBUTING.md)

MIT licensed.
