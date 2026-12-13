// The infrastructure.yml document, schema 5. The types come from the vendored schema (infrastructure.schema.json,
// azurelocal-toolkit config/variables) through npm run schema:types; nothing here restates the schema.
// Trailwright edits a Draft (every key optional) and exports an Infrastructure; tests validate every exported
// document against the full schema, including the rules that make a section required.
import type { AzureLocalInfrastructureYml, Intent as GenIntent, Node as GenNode, NetworkDevice as GenNetworkDevice } from './schema.gen';
import vendoredSchema from './infrastructure.schema.json';
import registry from './registry.json';

export type Infrastructure = AzureLocalInfrastructureYml;
export type Scenario = Infrastructure['scenario'];
export type Node = GenNode;
export type Intent = GenIntent;
export type NetworkDevice = GenNetworkDevice;
export type Networking = Infrastructure['networking'];
export type Identity = Infrastructure['identity'];
export type Storage = NonNullable<Infrastructure['storage']>;
export type Provisioning = NonNullable<Infrastructure['provisioning']>;

type DeepPartial<T> = T extends (infer U)[] ? DeepPartial<U>[] : T extends object ? { [K in keyof T]?: DeepPartial<T[K]> } : T;

// What the app edits: any key can still be missing.
export type Draft = DeepPartial<Infrastructure>;

export const SCHEMA_MAJOR = 5;
// The version of the vendored schema. The infrastructure.yml export writes it as _metadata.schema_version.
// It is read from the vendored schema (the version its _metadata.schema_version description names as current), so syncing the
// schema is all it takes to move it.
// The version of the toolkit's master variables registry the vendored schema was generated from (npm run schema:sync writes registry.json).
export const REGISTRY_VERSION: string = registry.version;
export const SCHEMA_VERSION: string = /The current version is (\d+\.\d+\.\d+)\./.exec(vendoredSchema.properties._metadata.properties.schema_version.description)?.[1] ?? '';
