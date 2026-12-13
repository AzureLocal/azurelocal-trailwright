# Terraform variables, and the retired environment file

> **Removed.** The environment file export (`environment.yml`) is gone: `infrastructure.yml` (the Azure Local Toolkit's schema 5, see [INFRASTRUCTURE-YML.md](INFRASTRUCTURE-YML.md)) is the one file every tool of the chain reads, from planning to day 2. It was deprecated for one release and is removed now (issue 35). The Terraform variables export is unchanged.

## Migration

Export `infrastructure.yml` from the same design and give that file to the tools that read the environment file. Where each part of the environment file went:

| Environment file | `infrastructure.yml` |
|---|---|
| `release.azure_local_version` | `deployment.solution_version` (the full build, when the Project step has it) |
| `cluster_name` | `cluster.name` |
| `subscription_id`, `azl_rp_app_object_id` | `azure.subscription_id`, `azure.hci_resource_provider_object_id` |
| `kv_azl_name`, `kv_soft_delete_days` | `cluster.key_vault.name`, `cluster.key_vault.soft_delete_retention_days`, and the vault in `key_vaults[]` |
| `identity.*` | `scenario.identity` and `identity.*` (secrets are `keyvault://` references) |
| `witness` | `cluster.witness` |
| `nodes[]` | `nodes[]` (with `network_adapters[]` for the ports) |
| `vlans`, `intents`, `ip_plan` | `networking.vlans[]`, `networking.intents[]`, `networking.management` |
| `sdn`, `logical_networks` | `sdn`, `networking.logical_networks[]` |
| `storage.volumes` | `storage.volumes[]` |
| `vm_management` | `azure.custom_location` |

The environment file schema needed placeholders (`CHANGE-ME`) for what a design cannot know; `infrastructure.yml` leaves the key out instead, and the readiness list on the Review step says what is still missing.

## Terraform variables

`terraform.tfvars.json` uses the variable names and shapes of the root's `variables.tf` (tenant, subscription, location, `token` as the naming prefix, tags, identity, witness, nodes, intents, `ip_plan`, `vlans`, `qos`, `release`, security settings, observability, storage configuration mode and the `names` map). The `_comment` key lists the placeholders. Pass `-var deployment_mode=Validate` or `Deploy` as the automation does. The root's own checks still apply: local identity, a cloud witness, a naming prefix of at most 8 characters.

## How it is tested

`tests/terraformVars.test.ts` checks the variable names against the root's declared names (`tests/fixtures/cluster-deploy.variables.names.txt`) and the shapes of the nodes, identity and intents.
