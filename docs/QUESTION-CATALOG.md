# The question catalog as data

Trailwright publishes the questions it asks as a versioned JSON file, so the documentation site can generate its Site Assessment tables from the tool and the two never drift apart.

| | |
|---|---|
| File | `apps/trailwright/public/catalog/question-catalog.json`, published with the site next to the schema (`<site>/catalog/question-catalog.json`) |
| Generated from | `apps/trailwright/src/questions/catalog` (the questions) by `apps/trailwright/src/questions/exportCatalog.ts` |
| Regenerate | `npm run docs:catalog` (from the repository root or `apps/trailwright`), then commit the file |
| Guard | `tests/catalogExport.test.ts` fails when the file and the catalog differ; `npm run build` runs it with the other contract tests |

## Format (version 1)

```json
{
  "format": 1,
  "generated_by": "azurelocal-trailwright",
  "schema_version": "5.6.35",
  "release": "2611",
  "owners": { "architect": "Solution architect" },
  "steps": [{ "id": "scenario", "title": "Design decisions", "order": 1 }],
  "questions": [ { "order": 1, "id": "...", "path": "...", "step": "scenario", "label": "...", "owner": "architect", "kind": "choice", "collected": "manual", "applies_conditionally": false, "required": "when_applies" } ]
}
```

- `format` changes only when a field is renamed, removed or changes meaning. A new field does not change it: ignore fields you do not know.
- `schema_version` is the toolkit schema the `path` of every question is a key of; `release` is the Azure Local release the tool plans against.
- `steps` are in the order Trailwright asks them. A step is shown only when one of its questions applies; `optional` marks the Azure foundation and CI/CD steps.
- `questions` are in the order Trailwright asks them (`order`). Each has:

| Field | Meaning |
|---|---|
| `id` | Stable identifier. |
| `path` | The `infrastructure.yml` key the answer is written to; `[]` marks a question asked once for each machine (`per_node` is then true). |
| `step`, `group` | The step and the group of questions on that step. |
| `label`, `help` | The question and why it is asked. Render these as the table text. |
| `learn_url` | The Microsoft Learn page behind the question, when there is one. |
| `owner` | Who usually has the answer (a key of `owners`). |
| `kind` | `choice`, `select`, `text`, `number`, `boolean`, `ipv4`, `cidr`, `mac`, `guid`, `kvref` (a Key Vault reference), `list`, `ipv4-list`, `table`, `count` or `map`. |
| `options` | For a choice or select: `value`, `label` and an optional `description`. |
| `columns` | For a table: `key`, `label`, `kind`, `required` and `options` of each column. |
| `collected` | `manual` (you type it) or `discoverable` (hardware discovery, the toolkit's `Invoke-HardwareDiscovery.ps1`, can read it from the BMC). |
| `applies_conditionally` | True when the question is asked only for some designs (for example SAN only, or simplified provisioning only). The conditions are code and are not in the file. |
| `required` | `when_applies`: required whenever it is asked. `conditional`: required only for some designs, or optional. |

## Where choices come from

The values of every choice, select and table column come from the schema's enums (`src/infra/infrastructure.schema.json`, read by `src/infra/enums.ts`). The catalog words them: a question's `options` give the label, the description and when a value can be picked, and `src/questions/options.ts` takes the values and their order from the enum at the question's key. A value the schema adds appears with a plain label (for example `wireless_controller` as "Wireless controller") with no change to the catalog; a value the catalog does not offer says so in `notOffered`, with the reason (a cache tier is never hard disks). `tests/schemaOptions.test.ts` fails when a list and its enum differ, when `notOffered` names a value the schema does not have, and when a choice has no enum to follow. Two lists have no enum in the schema and stay in the catalog: the number of top-of-rack switches and the fabric of an iSCSI target.

This is step 1 of the split in issue 35 (option lists from the schema enums). Not done yet (step 3, and generating step 2):

- Step 2 (checked, not generated): the project model (`src/model/schema.ts`, zod) still names its own enums. `tests/modelEnums.test.ts` compares the 16 that map to a schema key (ignoring case, `-` and `_`) and fails when the model offers a value the schema does not allow, or the schema allows a value the model cannot express (the exceptions are listed in the test with their reasons). Enums with no schema key (for example the connectivity path, the architecture and the hardware SKU) are not covered.
- Step 3: the intent rule is to match the toolkit's rule, with a test that compares both, and the remaining hard-coded allowed values in the rules (`src/rules`) are to come from the schema.
