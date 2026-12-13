# How questions are gated

Trailwright decides, from the answers so far, which questions to ask. The same decision drives the screens, the readiness list on the Review step and the exports, so they never disagree. The questions are in `apps/trailwright/src/questions/catalog`; the engine is `apps/trailwright/src/questions/engine.ts`; the conditions are in `src/questions/when.ts`.

## The rules of a question

| Property | Meaning |
|---|---|
| `appliesWhen` | The question applies to this design. A question that does not apply is not shown, is not counted as missing, and **its answer is not written to `infrastructure.yml`**. |
| `requiredWhen` | An applicable question must be answered. Without it a question is required whenever it applies. |
| `fixedWhen` | The earlier answers leave one valid answer. It is shown as decided, with the reason, and written. |
| `options[].available` | An option the design rules out says why and cannot be picked. |
| `recommended`, `suggest` | A recommendation with its reason, and a value filled from other answers with one click. |

Every question has a `path`: the key of `infrastructure.yml` its answer is written to. A test checks that each path is a key of the toolkit's schema, and `docs/REGISTRY-COVERAGE.md` lists the registry keys no question collects.

## What each design choice changes

| Choice | Asks | Drops (not shown, not exported) |
|---|---|---|
| Storage: SAN | SAN type, LUNs, array, iSCSI targets and initiator names or Fibre Channel fabrics and target WWPNs, cluster networks | Volumes, drives, storage networks, Storage Auto IP |
| Storage: Storage Spaces Direct | Volumes, drives, storage networks | Everything about the SAN |
| Storage: hybrid | Both | |
| Identity: Active Directory | Domain, OU, LCM user, domain controllers, groups | The local identity DNS settings |
| Identity: local identity | The local identity DNS settings | The Active Directory answers |
| OS install: simplified provisioning | Site, image, share, BMC login, serial numbers, BMC addresses and MACs, the provisioning network | |
| OS install: ISO | | The provisioning section, the BMC login, the provisioning network |
| Topology: rack aware | Zones (suggested Zone1, Zone2) | |
| Topology: standard | | Zones |
| Storage network: switchless | Number of links | |
| One machine | | The storage network; the connectivity and topology are decided |
| Outbound: proxy | Proxy URL and bypass list | |
| Outbound: Arc gateway | The gateway name and resource group | |
| Outbound: private path | The private path network | |
| Connectivity: disconnected operations | The control plane questions | |
| Machines with GPUs | GPU model and count per machine | |
| Optional parts (Azure foundation, CI/CD) | Their questions, once turned on | Their answers, when turned off |

## Switching a choice

The export is built from the design as it is now: answers kept for an earlier choice stay in the project (so switching back restores them) but are not written. `tests/gating.test.ts` covers the major switches (SAN and Storage Spaces Direct, iSCSI and Fibre Channel, simplified and ISO, Active Directory and local identity, proxy and direct, rack aware and standard, connected and disconnected), and `tests/infra/catalog.test.ts` covers what each scenario asks.
