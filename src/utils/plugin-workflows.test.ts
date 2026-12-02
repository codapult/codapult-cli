import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PluginManifest } from './manifest.js';

vi.mock('node:child_process', () => ({
  execFileSync: vi.fn(),
  spawnSync: vi.fn(),
}));
vi.mock('./project.js', () => ({
  checkProjectRoot: vi.fn(),
}));
vi.mock('./manifest.js', () => ({
  getPluginCompatibilityIssues: vi.fn(),
  resolveManifest: vi.fn(),
}));
vi.mock('./patchers.js', () => ({
  patchSchemaImports: vi.fn(),
  patchSchemaImportsPg: vi.fn(),
  patchSchemaTables: vi.fn(),
  patchSchemaTablesPg: vi.fn(),
  patchDbReExports: vi.fn(),
  patchNextConfig: vi.fn(),
  createPluginRegistration: vi.fn(),
  patchPages: vi.fn(),
  findPageConflicts: vi.fn(),
  patchEnvFile: vi.fn(),
  patchPackageJson: vi.fn(),
}));
vi.mock('./ui.js', () => ({
  heading: vi.fn(),
  success: vi.fn(),
  fail: vi.fn(),
  warn: vi.fn(),
  info: vi.fn(),
  dim: vi.fn(),
  confirm: vi.fn(),
}));

import { execFileSync } from 'node:child_process';
import { checkProjectRoot } from './project.js';
import { resolveManifest } from './manifest.js';
import {
  patchSchemaImports,
  patchSchemaImportsPg,
  patchSchemaTables,
  patchSchemaTablesPg,
} from './patchers.js';
import { confirm } from './ui.js';
import { pluginsMigrateCommand } from '../commands/plugins.js';
import { registerPluginTools } from '../mcp/tools/plugins.js';

const manifest: PluginManifest = {
  name: 'crm',
  package: '@codapult/plugin-crm',
  version: '1.0.0',
  description: 'CRM plugin',
  install: {
    schemaTables: 'src/schema.ts',
    schemaTablesPg: 'src/schema-pg.ts',
    schemaImports: ['sqliteTable'],
    schemaImportsPg: ['pgTable'],
  },
};

const mockedCheckProjectRoot = vi.mocked(checkProjectRoot);
const mockedResolveManifest = vi.mocked(resolveManifest);
const mockedPatchSchemaTables = vi.mocked(patchSchemaTables);
const mockedPatchSchemaTablesPg = vi.mocked(patchSchemaTablesPg);
const mockedPatchSchemaImports = vi.mocked(patchSchemaImports);
const mockedPatchSchemaImportsPg = vi.mocked(patchSchemaImportsPg);
const mockedExecFileSync = vi.mocked(execFileSync);
const mockedConfirm = vi.mocked(confirm);

interface RegisteredTool {
  name: string;
  handler: (args: { name?: string }) => { content: { text: string }[] };
}

function createMockServer(): { registerTool: ReturnType<typeof vi.fn>; tools: RegisteredTool[] } {
  const tools: RegisteredTool[] = [];
  const registerTool = vi.fn(
    (name: string, _options: unknown, handler: RegisteredTool['handler']) => {
      tools.push({ name, handler });
    },
  );
  return { registerTool, tools };
}

beforeEach(() => {
  vi.resetAllMocks();
  mockedCheckProjectRoot.mockReturnValue('/project');
  mockedResolveManifest.mockReturnValue({ manifest, pluginDir: '/plugins/crm' });
  mockedPatchSchemaTables.mockReturnValue(true);
  mockedPatchSchemaTablesPg.mockReturnValue(true);
  mockedConfirm.mockResolvedValue(false);
});

describe('plugin schema update workflows', () => {
  it('keeps the CLI migration flow and updates both database schemas', async () => {
    await pluginsMigrateCommand('crm', {});

    expect(mockedPatchSchemaTables).toHaveBeenCalledWith(
      '/project',
      'crm',
      '/plugins/crm',
      'src/schema.ts',
      'update',
    );
    expect(mockedPatchSchemaTablesPg).toHaveBeenCalledWith(
      '/project',
      'crm',
      '/plugins/crm',
      'src/schema-pg.ts',
      'update',
    );
    expect(mockedPatchSchemaImports).toHaveBeenCalledWith(
      '/project',
      'crm',
      ['sqliteTable'],
      'add',
    );
    expect(mockedPatchSchemaImportsPg).toHaveBeenCalledWith('/project', 'crm', ['pgTable'], 'add');
    expect(mockedExecFileSync).toHaveBeenCalledWith('pnpm', ['db:generate'], {
      cwd: '/project',
      stdio: 'inherit',
    });
    expect(mockedConfirm).toHaveBeenCalled();
  });

  it('still refreshes CLI imports when schemas are unchanged', async () => {
    mockedPatchSchemaTables.mockReturnValue(false);
    mockedPatchSchemaTablesPg.mockReturnValue(false);

    await pluginsMigrateCommand('crm', {});

    expect(mockedPatchSchemaImports).toHaveBeenCalledWith(
      '/project',
      'crm',
      ['sqliteTable'],
      'add',
    );
    expect(mockedPatchSchemaImportsPg).toHaveBeenCalledWith('/project', 'crm', ['pgTable'], 'add');
    expect(mockedExecFileSync).not.toHaveBeenCalled();
  });

  it('keeps the MCP migration result and next steps', () => {
    const server = createMockServer();

    registerPluginTools(server as never);
    const result = server.tools
      .find((tool) => tool.name === 'codapult_plugins_migrate')!
      .handler({
        name: 'crm',
      });
    const parsed = JSON.parse(result.content[0].text) as {
      results: { plugin: string; updated: boolean }[];
      schemaChanged: boolean;
      nextSteps: string[];
    };

    expect(parsed).toEqual({
      results: [{ plugin: 'crm', updated: true }],
      schemaChanged: true,
      nextSteps: [
        'Run: pnpm db:generate (create migration file)',
        'Run: pnpm db:migrate (apply migration)',
        'Or for development: pnpm db:push',
      ],
    });
    expect(mockedPatchSchemaTables).toHaveBeenCalledWith(
      '/project',
      'crm',
      '/plugins/crm',
      'src/schema.ts',
      'update',
    );
    expect(mockedPatchSchemaTablesPg).toHaveBeenCalledWith(
      '/project',
      'crm',
      '/plugins/crm',
      'src/schema-pg.ts',
      'update',
    );
    expect(mockedPatchSchemaImports).toHaveBeenCalledWith(
      '/project',
      'crm',
      ['sqliteTable'],
      'add',
    );
    expect(mockedPatchSchemaImportsPg).toHaveBeenCalledWith('/project', 'crm', ['pgTable'], 'add');
  });

  it('does not refresh MCP imports when schemas are unchanged', () => {
    mockedPatchSchemaTables.mockReturnValue(false);
    mockedPatchSchemaTablesPg.mockReturnValue(false);
    const server = createMockServer();

    registerPluginTools(server as never);
    const result = server.tools
      .find((tool) => tool.name === 'codapult_plugins_migrate')!
      .handler({
        name: 'crm',
      });
    const parsed = JSON.parse(result.content[0].text) as {
      results: { plugin: string; updated: boolean }[];
      schemaChanged: boolean;
      nextSteps: string[];
    };

    expect(parsed).toEqual({
      results: [{ plugin: 'crm', updated: false }],
      schemaChanged: false,
      nextSteps: [],
    });
    expect(mockedPatchSchemaImports).not.toHaveBeenCalled();
    expect(mockedPatchSchemaImportsPg).not.toHaveBeenCalled();
  });
});
