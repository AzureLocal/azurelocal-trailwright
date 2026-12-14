# Azure Local Trailwright User Guide

## What it is

Azure Local Trailwright is a guided design tool for Azure Local. You answer questions in order, and each answer decides which questions come next. At the end it produces files you can use directly in your automation: the ARM and Bicep parameters for the Microsoft deployment templates, the Azure Local Toolkit `infrastructure.yml`, Terraform variables for the deploy automation, a machine provisioning manifest, schedules, a topology diagram and a design document.

Surveyor answers "does it fit" for sizing. Trailwright answers "how is it built." Neither tool deploys anything.

Every question and every rule comes from Microsoft Learn and follows the current Azure Local release, 12.2611 (latest). There is no release to choose. If you know the full build you will deploy (for example 12.2609.x.y), you can enter it on the Project step; exports carry it as written and never guess it. The rules are listed in [RULES.md](RULES.md).

## Before you start

Trailwright runs in your browser. It saves the project in the browser's local storage, and nothing is sent to a server.

The app opens on a landing page that explains the tool and links this documentation. From there you can start a clean design, open a saved Trailwright project or a Surveyor plan, or load the bundled example. If the browser already holds a design, **Continue** takes you back to the step you last had open. Select **Trailwright** at the top of the sidebar to return to the landing page.

## Prerequisites

| Need | Detail |
|---|---|
| To use the hosted app | A current Edge, Chrome or Firefox. Nothing to install, no Azure sign-in, no PowerShell. |
| To run it yourself | Node.js 22.13 or later with npm; `npm install`, then `npm run dev` (see the [README](../README.md)). |
| To check the exported `infrastructure.yml` | PowerShell 7, the `powershell-yaml` module and a checkout of the Azure Local Toolkit, which holds the validator (`Test-InfrastructureFile.ps1`). |
| To fill the machine values a design cannot know | The toolkit's hardware discovery (`Invoke-HardwareDiscovery.ps1`, then `Update-InfrastructureYml-FromDiscovery.ps1 -Apply`); see [WHAT-TO-COLLECT.md](WHAT-TO-COLLECT.md). |

## Standalone use and the end-to-end flow

**On its own,** Trailwright is a design and review tool: answer the steps, clear the findings, and export the handoff document, schedules, switch port plan and topology for the people who build and cable the cluster. It needs no input from any other tool and changes nothing in Azure.

**In the Azure Local tool chain,** it sits in the middle:

1. Before: Surveyor's **Sizing handoff for Trailwright** (a `azure-local-sizing-handoff-*.json` file) gives the sized machines, drive layout and volumes. Import it on the Project or Review step ([Importing a Surveyor plan](#importing-a-surveyor-plan)). Skipping Surveyor is fine; you enter the same values by hand.
2. Here: complete the steps and export `infrastructure.yml` (planning scope, schema 5), the ARM or Bicep parameters and the Terraform variables.
3. After: run the toolkit's validator on `infrastructure.yml`, run hardware discovery to add serial numbers and port MAC addresses, then the provisioning and deployment tools read the file (the toolkit, azurelocal-ztp, the deploy automation). After deployment, Ranger can produce an as-built manifest that you load on the **As-built compare** step ([AS-BUILT.md](AS-BUILT.md)).

Trailwright reads no key from an existing `infrastructure.yml`; it reads only a Trailwright project JSON, a Surveyor handoff or a Surveyor project or plan. To change a design later, reopen the project JSON and export again.

## The steps

The steps appear in the left sidebar in groups. A step is shown only when your earlier answers need it, and a badge on each step shows its open findings. **Back** and **Next** move between the visible steps. Network design, Intents, VLANs and IP plan, and Management network end with an **I have checked this step** box; a tick appears beside the step in the sidebar once you confirm it.

| Step | What you decide |
|---|---|
| Project | Name, customer, owner, the site name and site code, the environment type, optional release build and notes. Start clean, import a Surveyor plan or a saved project, or load the example. Notes are exported as typed: never type passwords, keys or other secrets into them. |
| Connectivity mode and architecture | Connected or disconnected operations; hyperconverged, hybrid (Storage Spaces Direct plus a SAN attached on day 2) or disaggregated (Fibre Channel or iSCSI SAN); the cloud and the Azure region. Only regions where Azure Local is supported are listed. |
| Hardware and topology | Standard or rack-aware topology, the vendor and model of the machines, the nodes (name, serial number, cores, memory, management IP), racks and uplinks for rack-aware, and the witness (cloud witness for connected deployments, file share only for disconnected operations; two-node and rack-aware clusters need one). It also asks about the hardware vendor's Solution Builder Extension (SBE) package, which is a requirement: where it is (a share path), whether the requirement applies (required, or not applicable with a reason), the account that reads the share (its password is a Key Vault secret name, never typed) and whether to install it during the build (default no). |
| Storage | For Storage Spaces Direct: the drive layout (capacity and cache media, count and size), the capacity summary, resiliency (limited by node count), volumes and the volume creation mode. For a SAN: the LUNs. The questions follow the architecture you chose, so a SAN design gets no Storage Spaces Direct questions. |
| Network design | Storage connectivity (switched or switchless), ToR switches, storage layout, ports per node, and the physical cards and ports. Name each port as the operating system shows it, give it a speed and RDMA type, then assign a role by dragging or from the list, or ask for a proposal across the cards. The intents are derived from the roles. Disaggregated designs add the standalone cluster and iSCSI ports and the Fibre Channel HBA ports. |
| Intents, VLANs and IP plan | The Network ATC intents, VLANs, storage subnets and storage Auto IP. |
| Management network | The infrastructure IP pool (at least six consecutive addresses), gateway, DNS servers and VLAN. Reserved ranges are checked. |
| Disconnected operations | Shown only for a disconnected design: the management or workload role, the ingress and management endpoints, the AD FS and LDAP identity, and the operator subscription. The export is a PowerShell script of the documented steps; passwords are asked for when it runs. |
| Software defined networking | Optional. Hyperconverged: SDN enabled by Azure Arc (logical networks and network security groups only), with its prefix, DNS records and the logical networks and their VLANs. Disaggregated: the logical networks on the fabric. |
| Outbound connectivity | Direct, proxy, Arc gateway, proxy and Arc gateway, or private path. Each choice asks for the values it needs. |
| Identity | Active Directory (domain, OU path, deployment user, DNS) or local identity (Key Vault, DNS zone and forwarders). |
| Security | Security level and the individual protections (drift control, Credential Guard, SMB signing and cluster encryption, BitLocker, WDAC, data streaming, EU location, episodic data). |
| Provisioning and deployment method | Operating system install from ISO or simplified machine provisioning (USB drive, ownership voucher, site settings, and for azurelocal-ztp the provisioning image, the SMB share for the images and each machine's BMC address and management port MAC), and the portal wizard or ARM template. The ARM template is required for three- and four-node switchless clusters and custom storage IPs. |
| Azure resources | Subscription, tenant, resource group, naming prefix, Key Vault, diagnostic storage, retention, resource provider object ID, custom location. |
| Operations | The update method (Azure portal or PowerShell), monitoring with Insights (workspace, data collection rule, alerts), backup and disaster recovery. |
| Review and export | All findings grouped by step, what `infrastructure.yml` still needs (grouped by who usually knows it), and the exports. |
| As-built compare | Load an as-built snapshot (`as-built-snapshot.v1`, for example made from an Azure Local Ranger manifest) and see what matches, drifts or is missing against the design. See [AS-BUILT.md](AS-BUILT.md). |

Under its own fields, a step can show **More for infrastructure.yml**: the questions the automation's file asks that the step's fields do not, for example each machine's rack position, the time servers or the BMC login. Only the questions that apply to your design are shown, and only their answers are exported: choose local identity and the Active Directory questions go away, choose simplified provisioning and the BMC login appears. Items that hardware discovery (`Invoke-HardwareDiscovery.ps1`) can collect say so. The Azure resources step turns the optional Azure foundation and CI/CD questions on. See [INFRASTRUCTURE-YML.md](INFRASTRUCTURE-YML.md).

## Reading findings

A finding names the field it concerns, gives a message, and links to the Microsoft Learn page it comes from. Its severity is error, warning, or information. Errors mean the design cannot be deployed as entered. Warnings mean Microsoft recommends otherwise. Information explains a consequence of a choice.

## Importing a Surveyor plan

On the Project step or the Review step, choose a file:

- **Trailwright project JSON:** Trailwright asks before replacing the current design.
- **Surveyor sizing handoff:** the file Surveyor's **Sizing handoff for Trailwright** (Reports) downloads. Trailwright takes the machines, single rack or rack aware, cores and memory per machine, the drive layout and the volumes (with thin or fixed provisioning, `provisioning_type` of handoff 1.1 or `provisioning` of 1.0), and puts the sizing results in the notes: the hyperthreading setting, the default resiliency (a volume you add afterwards starts with it) and the infrastructure volume Surveyor reserved. A plan has 1 to 16 machines. Imported into a design that already has data, the sizing is merged by machine position: each machine keeps its name, address, serial number, BMC, MAC, zone and storage addresses, machines beyond the plan's count are removed, and the preview lists the drive layout, each volume and the identity a machine would lose.
- **Surveyor project or plan JSON:** both Surveyor formats are accepted. Trailwright maps the nodes, volumes, plan name, drive layout and notes, and shows a preview of conflicts with the current design. Nothing changes until you choose **Apply import**.

A file that is neither format is refused, and Trailwright gives the reason.

## Exporting

Each export has its own button on the Review step.

| Export | Use |
|---|---|
| Design handoff (Markdown, PDF) | Every answer and the deployment commands, for the people who build the cluster. |
| infrastructure.yml | The file the Azure Local Toolkit and azurelocal-ztp read, in the toolkit's schema 5 layout. It holds only what the design knows; see [INFRASTRUCTURE-YML.md](INFRASTRUCTURE-YML.md) for where each value goes and what you add by hand. |
| Terraform variables | `terraform.tfvars.json` for the deploy automation's cluster-deploy Terraform root (local identity with a cloud witness). |
| ARM parameters, validate | Parameter file for Microsoft's template with `deploymentMode` set to `Validate`. |
| ARM parameters, deploy | The same file with `deploymentMode` set to `Deploy`. |
| Bicep parameters | A `.bicepparam` file; secrets are read from environment variables. |
| Machine provisioning manifest | The values for simplified machine provisioning. |
| Disconnected operations script | A PowerShell script of the documented steps (shown only for a disconnected design); passwords are asked for when it runs. |
| Switch port plan | CSV: for each node port, the switch (ToR1 and ToR2, or Leaf A and Leaf B for disaggregated), port mode, VLANs, MTU and QoS, for the network team. |
| Switch inventory, as found | CSV, offered only when the Network devices table has a row: each device with its serial number, firmware, MTU, management address, the ports to the machines, uplinks, peer link and the HA pair. The rules DEV-001 to DEV-004 check it against the design (switch count, MTU below 9216, repeated names or addresses, missing firmware version). |
| Nodes, VLAN and IP plan schedules | CSV files, and one Excel workbook. |
| Topology | A draw.io diagram. |
| Project | The Trailwright project as JSON, to reopen later. |

The ARM parameter files carry every parameter of the Microsoft template that fits the design: `create-cluster` (Active Directory) or `create-adless-cluster-external-dns-public-preview` (local identity); `create-cluster-san` or `create-cluster-adless-san` for disaggregated designs (infrastructure LUN IDs and cluster networks); `create-cluster-rac-enabled` or `create-rack-aware-adless-cluster-external-dns` for rack-aware clusters (the two local availability zones); and `create-cluster-rac-enabled-disconnected` for rack-aware clusters in disconnected operations (file share witness). Secret values are `null` in the JSON file and environment variable reads in the Bicep file; Trailwright never writes a secret.

## Saving and reopening

Trailwright autosaves the project in your browser's local storage. You can also export the project as JSON and open it again in Trailwright.

## What it does not do

Trailwright does not deploy anything. It does not hold secrets. The page footer states: "Design record only: nothing here deploys anything."

## Troubleshooting

- **Findings will not clear:** Check the fields named in the finding and read the linked Microsoft Learn page.
- **A machine model is not in the provisioning list:** The list for simplified machine provisioning is the one Microsoft Learn names for the preview (checked 12 December 2026: Lenovo ThinkAgile MX650 V3 and V4, HPE ProLiant DL360 Gen11, Dell AX-750 and AX-650). A newer model is not on Learn's list either; choose Other hardware and the design says the model is outside the documented list (PRV-002).
- **A step is missing:** Steps appear only when earlier answers need them. For example, SAN questions appear only for hybrid and disaggregated architectures.
- **An import is refused:** Check that the file is a Trailwright project JSON, a Surveyor sizing handoff, or a Surveyor project or plan JSON. Trailwright shows the reason for refusing a file.
- **The Terraform variables export is missing:** it is offered only for designs the deploy automation's cluster-deploy root supports (local identity with a cloud witness). Other designs use the ARM, Bicep and `infrastructure.yml` exports.
- **The toolkit validator reports missing keys in `infrastructure.yml`:** expected for a planning-scope file. Machine MAC addresses and values no question collects come from hardware discovery or by hand; see [INFRASTRUCTURE-YML.md](INFRASTRUCTURE-YML.md). Anything the design does not hold is left out, never guessed.
- **Work disappeared after clearing browser data:** the autosave lives in the browser's local storage. Export the project JSON to keep a copy.
- **A download does not start:** Select the export button again. If it still does not start, check your browser's download settings.
