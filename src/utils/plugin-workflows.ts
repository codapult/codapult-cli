import type { PluginManifest } from './manifest.js';
import { patchSchemaTables, patchSchemaTablesPg } from './patchers.js';

export interface PluginSchemaUpdateResult {
  sqliteUpdated: boolean;
  postgresUpdated: boolean;
  updated: boolean;
}

export function updatePluginSchemaTables(
  root: string,
  manifest: PluginManifest,
  pluginDir: string,
): PluginSchemaUpdateResult {
  const sqliteUpdated = manifest.install.schemaTables
    ? patchSchemaTables(root, manifest.name, pluginDir, manifest.install.schemaTables, 'update')
    : false;
  const postgresUpdated = manifest.install.schemaTablesPg
    ? patchSchemaTablesPg(root, manifest.name, pluginDir, manifest.install.schemaTablesPg, 'update')
    : false;

  return {
    sqliteUpdated,
    postgresUpdated,
    updated: sqliteUpdated || postgresUpdated,
  };
}
