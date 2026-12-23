import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as ts from 'typescript';
import { afterAll, describe, expect, it } from 'vitest';
import { writeProjectEnvSources } from '../../test-utils/project-env.mjs';
import { buildEnvContent, getPresetNames, resolvePreset, setupCommand } from './setup.js';

const projectRoot = mkdtempSync(join(tmpdir(), 'codapult-setup-env-schema-'));
writeProjectEnvSources(projectRoot);

afterAll(() => rmSync(projectRoot, { recursive: true, force: true }));

describe('setup presets', () => {
  it('exposes the built-in setup presets', () => {
    expect(getPresetNames()).toEqual(
      expect.arrayContaining([
        'saas',
        'ai-saas',
        'b2b-saas',
        'ai-chatbot',
        'marketplace',
        'internal-tool',
        'content-saas',
        'marketing',
        'demo',
      ]),
    );
  });

  it('configures the AI SaaS preset', () => {
    const config = resolvePreset('ai-saas');

    expect(config.enableAI).toBe(true);
    expect(config.enableRAG).toBe(true);
    expect(config.enableAgents).toBe(true);
  });

  it('configures the B2B SaaS preset', () => {
    const config = resolvePreset('b2b-saas');

    expect(config.enableSSO).toBe(true);
    expect(config.ssoProvider).toBe('jackson');
    expect(config.enableTeams).toBe(true);
    expect(config.enableBranding).toBe(true);
  });

  it('configures product recipes from existing setup flags', () => {
    const chatbot = resolvePreset('ai-chatbot');
    expect(chatbot.enableAI).toBe(true);
    expect(chatbot.enableAiChat).toBe(true);
    expect(chatbot.enableAgents).toBe(false);

    const marketplace = resolvePreset('marketplace');
    expect(marketplace.enableConnect).toBe(true);
    expect(marketplace.enableTeams).toBe(true);

    const internalTool = resolvePreset('internal-tool');
    expect(internalTool.enableAI).toBe(false);
    expect(internalTool.enableWorkflows).toBe(true);
    expect(internalTool.removeUnusedCode).toBe(true);

    const contentSaas = resolvePreset('content-saas');
    expect(contentSaas.enableBlog).toBe(true);
    expect(contentSaas.enableTeams).toBe(false);
    expect(contentSaas.enableBranding).toBe(false);
    expect(contentSaas.enableWorkflows).toBe(true);
  });

  it('disables organization branding when Teams are disabled', () => {
    const config = resolvePreset('enableTeams=false;enableBranding=true');

    expect(config.enableTeams).toBe(false);
    expect(config.enableBranding).toBe(false);
  });

  it('sets marketing mode for the marketing preset', () => {
    const config = resolvePreset('marketing');

    expect(config.appMode).toBe('landing');
    expect(config.authProvider).toBe('none');
    expect(config.enableAuth).toBe(false);
    expect(config.removeUnusedCode).toBe(true);
  });

  it('keeps full mode and disables in-memory jobs for the demo preset', () => {
    const config = resolvePreset('demo');

    expect(config.appMode).toBe('full');
    expect(config.authProvider).toBe('better-auth');
    expect(config.jobProvider).toBe('none');
  });

  it('keeps full mode for custom presets by default', () => {
    expect(resolvePreset('enableAI=false').appMode).toBe('full');
  });

  it.each(['authProvider=none', 'enableAuth=false'])(
    'disables auth-dependent modules when auth is unavailable (%s)',
    (preset) => {
      const config = resolvePreset(preset);

      expect(config.appMode).toBe('full');
      expect(config.enableAuth).toBe(false);
      expect(config.authProvider).toBe('none');
      expect(config.ssoProvider).toBe('none');
      expect([
        config.enableSSO,
        config.enableTeams,
        config.enableConnect,
        config.enableOnboarding,
        config.enableWorkflows,
        config.enableReferrals,
        config.enableWebhooks,
        config.enableAuditLog,
        config.enableReports,
        config.enableBranding,
        config.enableTwoFactor,
      ]).toEqual(Array.from({ length: 11 }, () => false));
    },
  );

  it('writes the selected app mode into generated env content', () => {
    const marketing = buildEnvContent(
      '# APP_MODE="full"\n',
      resolvePreset('marketing'),
      projectRoot,
    );
    const demo = buildEnvContent('# APP_MODE="full"\n', resolvePreset('demo'), projectRoot);

    expect(marketing).toContain('APP_MODE=landing');
    expect(demo).toContain('APP_MODE=full');
    expect(demo).toContain('JOB_PROVIDER=none');
  });

  it('writes promotion and SEO feature flags when setup disables them', () => {
    const env = buildEnvContent(
      '# APP_MODE="full"\n# ENABLE_PROMOTIONS="true"\n# ENABLE_SEO="true"\n',
      resolvePreset('enablePromotions=false;enableSeo=false'),
      projectRoot,
    );

    expect(env).toContain('ENABLE_PROMOTIONS=false');
    expect(env).toContain('ENABLE_SEO=false');
  });

  it('writes enabled SEO explicitly for modes where its schema default is off', () => {
    const env = buildEnvContent(
      '# APP_MODE="full"\n# ENABLE_SEO="false"\n',
      resolvePreset('enableSeo=true'),
      projectRoot,
    );

    expect(env).toContain('ENABLE_SEO=true');
  });

  it('applies the marketing preset to a project fixture', async () => {
    const previousCwd = process.cwd();
    const root = mkdtempSync(join(tmpdir(), 'codapult-setup-'));
    const reportsDir = join(root, 'src/app/[locale]/(protected)/(dashboard)/dashboard/reports');
    const authDependentApiDirs = [
      'src/app/api/account',
      'src/app/api/notifications/poll',
      'src/app/api/notifications/stream',
      'src/app/api/trpc/[trpc]',
      'src/app/api/upload',
    ];

    mkdirSync(join(root, 'src/config'), { recursive: true });
    mkdirSync(join(root, 'src/lib/db'), { recursive: true });
    mkdirSync(join(root, 'src/lib/actions'), { recursive: true });
    mkdirSync(join(root, 'src/lib/notifications'), { recursive: true });
    mkdirSync(join(root, 'src/lib/trpc'), { recursive: true });
    mkdirSync(join(root, 'src/hooks'), { recursive: true });
    mkdirSync(reportsDir, { recursive: true });
    for (const directory of authDependentApiDirs) {
      mkdirSync(join(root, directory), { recursive: true });
      writeFileSync(join(root, directory, 'route.ts'), 'export function GET() {}\n');
    }
    mkdirSync(join(root, 'src/app/api/app-session'), { recursive: true });
    writeFileSync(join(root, 'src/app/api/app-session/route.ts'), 'export function GET() {}\n');
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'codapult' }));
    writeProjectEnvSources(root);
    writeFileSync(join(root, '.env.example'), 'APP_MODE="full"\n');
    writeFileSync(join(root, 'src/lib/actions/notifications.ts'), 'export {};\n');
    writeFileSync(join(root, 'src/lib/notifications/index.ts'), 'export {};\n');
    writeFileSync(join(root, 'src/lib/trpc/index.ts'), 'export {};\n');
    writeFileSync(join(root, 'src/hooks/useRealtimeNotifications.ts'), 'export {};\n');
    writeFileSync(
      join(root, 'src/app/[locale]/layout-base.tsx'),
      [
        '// codapult:prune:start enableAuth',
        "import { TRPCQueryProvider } from '@/lib/trpc';",
        '// codapult:prune:end enableAuth',
        'export function LayoutBase({ children }) {',
        '  return (',
        '    <>',
        '      {/* codapult:prune:start enableAuth */}',
        '      <TRPCQueryProvider>{children}</TRPCQueryProvider>',
        '      {/* codapult:prune:replace */}',
        '      {/* {children} */}',
        '      {/* codapult:prune:end enableAuth */}',
        '    </>',
        '  );',
        '}',
      ].join('\n'),
    );
    writeFileSync(
      join(root, 'src/lib/db/schema.ts'),
      [
        '// codapult:prune:start enableFeatureRequests',
        'export const featureRequest = true;',
        '// codapult:prune:end enableFeatureRequests',
        '// codapult:prune:start enableExperiments',
        'export const experiment = true;',
        '// codapult:prune:end enableExperiments',
        '// codapult:prune:start enableAI',
        'export const aiPrompt = true;',
        '// codapult:prune:end enableAI',
        '',
      ].join('\n'),
    );
    writeFileSync(
      join(root, 'src/lib/db/schema-pg.ts'),
      [
        '// codapult:prune:start enableAI',
        'export const aiPrompt = true;',
        '// codapult:prune:start enableAgents',
        'export const agentId = true;',
        '// codapult:prune:end enableAgents',
        '// codapult:prune:end enableAI',
        '',
      ].join('\n'),
    );
    writeFileSync(
      join(root, 'src/config/navigation.ts'),
      [
        'export const navigation = [',
        '  // codapult:prune:start enableAI',
        "  { href: '/dashboard/ai' },",
        '  // codapult:prune:end enableAI',
        "  { href: '/dashboard' },",
        '];',
        '',
      ].join('\n'),
    );
    writeFileSync(
      join(root, 'src/proxy.ts'),
      [
        '// codapult:prune:start enableAI',
        "if (path === '/api/ai') return true;",
        '// codapult:prune:end enableAI',
        '',
      ].join('\n'),
    );
    writeFileSync(
      join(reportsDir, 'page.tsx'),
      'export default function Reports() { return null; }\n',
    );

    try {
      process.chdir(root);
      await setupCommand({ preset: 'marketing', envFile: true });

      const env = readFileSync(join(root, '.env.local'), 'utf8');
      const schema = readFileSync(join(root, 'src/lib/db/schema.ts'), 'utf8');
      const schemaPg = readFileSync(join(root, 'src/lib/db/schema-pg.ts'), 'utf8');
      const navigation = readFileSync(join(root, 'src/config/navigation.ts'), 'utf8');
      const proxy = readFileSync(join(root, 'src/proxy.ts'), 'utf8');
      const layoutBase = readFileSync(join(root, 'src/app/[locale]/layout-base.tsx'), 'utf8');
      const mcp = JSON.parse(readFileSync(join(root, '.cursor/mcp.json'), 'utf8')) as {
        mcpServers: { codapult: { args: string[] } };
      };

      expect(env).toContain('APP_MODE=landing');
      expect(env).toContain('AUTH_PROVIDER=none');
      expect(env).toContain('ENABLE_AI=false');
      expect(schema).not.toContain('featureRequest');
      expect(schema).not.toContain('experiment');
      expect(schema).not.toContain('aiPrompt');
      expect(schemaPg).not.toContain('aiPrompt');
      expect(schemaPg).not.toContain('agentId');
      expect(navigation).not.toContain('/dashboard/ai');
      expect(navigation).toContain('/dashboard');
      expect(proxy).not.toContain('/api/ai');
      expect(existsSync(reportsDir)).toBe(false);
      expect(authDependentApiDirs.every((directory) => !existsSync(join(root, directory)))).toBe(
        true,
      );
      expect(existsSync(join(root, 'src/app/api/app-session/route.ts'))).toBe(true);
      expect(layoutBase).not.toContain('TRPCQueryProvider');
      expect(existsSync(join(root, 'src/lib/trpc'))).toBe(false);
      expect(existsSync(join(root, 'src/lib/notifications'))).toBe(false);
      expect(existsSync(join(root, 'src/hooks/useRealtimeNotifications.ts'))).toBe(false);
      expect(mcp.mcpServers.codapult.args).toEqual(['-y', '@codapult/cli@latest', 'mcp-server']);
    } finally {
      process.chdir(previousCwd);
      rmSync(root, { recursive: true, force: true });
    }
  });

  it.each([
    'enableSSO=false;enableTeams=true;removeUnusedCode=true',
    'enableSSO=true;enableTeams=false;removeUnusedCode=true',
  ])('removes SCIM API code when an owning feature is disabled (%s)', async (preset) => {
    const previousCwd = process.cwd();
    const root = mkdtempSync(join(tmpdir(), 'codapult-setup-scim-'));
    const scimRoute = join(root, 'src/app/api/scim/[...path]/route.ts');

    mkdirSync(join(root, 'src/lib/scim'), { recursive: true });
    mkdirSync(join(root, 'src/app/api/scim/[...path]'), { recursive: true });
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'codapult' }));
    writeProjectEnvSources(root);
    writeFileSync(join(root, 'src/lib/scim/index.ts'), 'export {};\n');
    writeFileSync(scimRoute, 'export function GET() {}\n');

    try {
      process.chdir(root);
      await setupCommand({ preset, envFile: false });

      expect(existsSync(scimRoute)).toBe(false);
      expect(existsSync(join(root, 'src/lib/scim'))).toBe(false);
    } finally {
      process.chdir(previousCwd);
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('prunes dashboard and admin overview code for disabled features', async () => {
    const previousCwd = process.cwd();
    const root = mkdtempSync(join(tmpdir(), 'codapult-setup-overview-prune-'));
    const dashboardDir = join(root, 'src/app/[locale]/(protected)/(dashboard)/dashboard');
    const adminDir = join(root, 'src/app/[locale]/(protected)/(admin)/admin');

    mkdirSync(dashboardDir, { recursive: true });
    mkdirSync(adminDir, { recursive: true });
    mkdirSync(join(root, 'src/lib/db'), { recursive: true });
    mkdirSync(join(root, 'src/lib/organizations'), { recursive: true });
    mkdirSync(join(root, 'src/components/dashboard/overview'), { recursive: true });
    mkdirSync(join(root, 'src/components/admin'), { recursive: true });
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'codapult' }));
    writeProjectEnvSources(root);
    writeFileSync(
      join(dashboardDir, 'page.tsx'),
      [
        'import { getUsage } from "@/lib/usage";',
        '// codapult:prune:start enableTeams',
        'import { getOrganizations } from "@/lib/db/organizations";',
        '// codapult:prune:end enableTeams',
        '// codapult:prune:start enableWorkflows',
        'import { getRecentRuns } from "@/lib/workflows";',
        '// codapult:prune:end enableWorkflows',
        'const usage = getUsage();',
        '// codapult:prune:start enableWorkflows',
        'const recentRuns = getRecentRuns();',
        '// codapult:prune:end enableWorkflows',
        '// codapult:prune:start enableTeams',
        'const organizations = getOrganizations();',
        '// codapult:prune:end enableTeams',
        'const activity = Promise.resolve(usage);',
        'const usageBreakdown = Promise.resolve(usage);',
        '// codapult:prune:start enableWorkflows',
        'const recentRunsPromise = recentRuns;',
        '// codapult:prune:end enableWorkflows',
        '// codapult:prune:start enableTeams',
        'const organizationsPromise = organizations;',
        '// codapult:prune:end enableTeams',
        '// codapult:prune:start enableAnalytics',
        'const analyticsSummary = true;',
        '// codapult:prune:replace',
        '// const analyticsSummary = false;',
        '// codapult:prune:end enableAnalytics',
        'const workspaceName = mode === "solo" ? "Personal" :',
        '// codapult:prune:start enableTeams',
        'mode === "organization" ? activeOrganization : undefined;',
        '// codapult:prune:replace',
        '// undefined;',
        '// codapult:prune:end enableTeams',
        '',
      ].join('\n'),
    );
    writeFileSync(
      join(root, 'src/lib/organizations/context.ts'),
      [
        '// codapult:prune:start enableTeams',
        'import { getActiveOrgId } from "./active-org-cookie";',
        'export const getContext = getActiveOrgId;',
        '// codapult:prune:end enableTeams',
        'export const soloContext = "solo";',
        '',
      ].join('\n'),
    );
    writeFileSync(
      join(root, 'src/lib/db/dashboard.ts'),
      [
        'import { desc,',
        '// codapult:prune:start enableWorkflows',
        'workflowRun,',
        '// codapult:prune:end enableWorkflows',
        '} from "drizzle-orm";',
        'export const usageOrderBy = desc;',
        'export const usageRows = "usage";',
        '// codapult:prune:start enableWorkflows',
        'export const workflowRows = workflowRun;',
        '// codapult:prune:replace',
        '// export const workflowRows = [];',
        '// codapult:prune:end enableWorkflows',
        '',
      ].join('\n'),
    );
    writeFileSync(
      join(root, 'src/components/dashboard/overview/DashboardOverviewCharts.tsx'),
      [
        'import { Area,',
        '// codapult:prune:start enableWorkflows',
        'Bar, BarChart,',
        '// codapult:prune:end enableWorkflows',
        '} from "recharts";',
        'export const chart = <section>',
        '{/* codapult:prune:start enableWorkflows */}',
        '<Bar />',
        '{/* codapult:prune:end enableWorkflows */}',
        '</section>;',
        '',
      ].join('\n'),
    );
    writeFileSync(
      join(adminDir, 'page.tsx'),
      [
        '// codapult:prune:start enableTeams',
        'import { Building2 } from "lucide-react";',
        'export const orgMetric = Building2;',
        '// codapult:prune:end enableTeams',
        '// codapult:prune:start enableAuditLog',
        'import { getRecentLogs } from "@/lib/activity-log";',
        'const recentActivityPromise = getRecentLogs();',
        '// codapult:prune:end enableAuditLog',
        'export const adminOverview = true;',
        '',
      ].join('\n'),
    );
    writeFileSync(
      join(root, 'src/lib/db/admin.ts'),
      [
        '// codapult:prune:start enableTeams',
        'import { organization } from "./schema";',
        'export const organizationCount = organization;',
        '// codapult:prune:replace',
        '// export const organizationCount = 0;',
        '// codapult:prune:end enableTeams',
        'export const userCount = 0;',
        '',
      ].join('\n'),
    );
    writeFileSync(
      join(root, 'src/components/admin/AdminGrowthChart.tsx'),
      [
        'import { Users,',
        '// codapult:prune:start enableTeams',
        'Building2,',
        '// codapult:prune:end enableTeams',
        '} from "lucide-react";',
        'export const chart = <section>',
        '{/* codapult:prune:start enableTeams */}',
        '<Building2 />',
        '{/* codapult:prune:end enableTeams */}',
        '</section>;',
        '',
      ].join('\n'),
    );

    const removedComponents = [
      'src/components/dashboard/overview/DashboardWorkspaceChooser.tsx',
      'src/components/dashboard/overview/DashboardRecentRunsCard.tsx',
      'src/components/dashboard/OrganizationAvatar.tsx',
      'src/components/dashboard/useActiveWorkspace.ts',
      'src/components/admin/AdminRecentActivityCard.tsx',
    ];
    for (const relativePath of removedComponents) {
      const fullPath = join(root, relativePath);
      mkdirSync(fullPath.slice(0, fullPath.lastIndexOf('/')), { recursive: true });
      writeFileSync(fullPath, 'export const component = true;\n');
    }

    try {
      process.chdir(root);
      await setupCommand({
        preset:
          'enableTeams=false;enableWorkflows=false;enableAuditLog=false;removeUnusedCode=true;cleanPruneMarkers=true',
        envFile: false,
      });

      const dashboardPage = readFileSync(join(dashboardDir, 'page.tsx'), 'utf8');
      const adminPage = readFileSync(join(adminDir, 'page.tsx'), 'utf8');
      const dashboardDb = readFileSync(join(root, 'src/lib/db/dashboard.ts'), 'utf8');
      const dashboardCharts = readFileSync(
        join(root, 'src/components/dashboard/overview/DashboardOverviewCharts.tsx'),
        'utf8',
      );
      const adminDb = readFileSync(join(root, 'src/lib/db/admin.ts'), 'utf8');
      const adminGrowthChart = readFileSync(
        join(root, 'src/components/admin/AdminGrowthChart.tsx'),
        'utf8',
      );
      const context = readFileSync(join(root, 'src/lib/organizations/context.ts'), 'utf8');
      for (const [fileName, source] of [
        ['dashboard/page.tsx', dashboardPage],
        ['admin/page.tsx', adminPage],
        ['dashboard/db.ts', dashboardDb],
        ['dashboard/charts.tsx', dashboardCharts],
        ['admin/db.ts', adminDb],
        ['admin/growth-chart.tsx', adminGrowthChart],
        ['organizations/context.ts', context],
      ]) {
        const result = ts.transpileModule(source, {
          fileName,
          reportDiagnostics: true,
          compilerOptions: { jsx: ts.JsxEmit.ReactJSX },
        });
        expect(result.diagnostics?.map(({ code, messageText }) => ({ code, messageText }))).toEqual(
          [],
        );
      }

      expect(dashboardPage).not.toContain('getOrganizations');
      expect(dashboardPage).not.toContain('getRecentRuns');
      expect(dashboardPage).toContain('const analyticsSummary = true;');
      expect(dashboardPage).not.toContain('const analyticsSummary = false;');
      expect(dashboardPage).toContain('undefined;');
      expect(dashboardDb).not.toContain('workflowRun');
      expect(dashboardDb).toContain('workflowRows = [];');
      expect(dashboardDb).toContain('usageOrderBy = desc');
      expect(dashboardCharts).not.toContain('Bar');
      expect(context).not.toContain('getActiveOrgId');
      expect(adminPage).not.toContain('getRecentLogs');
      expect(adminPage).not.toContain('Building2');
      expect(adminDb).not.toContain('import { organization }');
      expect(adminGrowthChart).not.toContain('Building2');
      expect(adminDb).toContain('userCount');
      for (const source of [
        dashboardPage,
        adminPage,
        dashboardDb,
        dashboardCharts,
        adminGrowthChart,
      ]) {
        expect(source).not.toContain('codapult:prune:');
      }
      for (const relativePath of removedComponents) {
        expect(existsSync(join(root, relativePath))).toBe(false);
      }
    } finally {
      process.chdir(previousCwd);
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('removes admin-only shared contracts when authentication is disabled', async () => {
    const previousCwd = process.cwd();
    const root = mkdtempSync(join(tmpdir(), 'codapult-setup-auth-contract-prune-'));
    const removableFiles = ['src/lib/jobs/contracts.ts', 'src/lib/perf/thresholds.ts'];
    const authFacadePath = join(root, 'src/lib/auth/index.ts');

    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'codapult' }));
    writeProjectEnvSources(root);
    for (const relativePath of removableFiles) {
      const fullPath = join(root, relativePath);
      mkdirSync(fullPath.slice(0, fullPath.lastIndexOf('/')), { recursive: true });
      writeFileSync(fullPath, 'export const adminContract = true;\n');
    }
    mkdirSync(join(root, 'src/lib/auth'), { recursive: true });
    writeFileSync(
      authFacadePath,
      [
        'export function createNoneAdapter() { return undefined; }',
        '// codapult:prune:start enableAuth',
        'export function createProviderAdapter() { return undefined; }',
        '// codapult:prune:end enableAuth',
        '',
      ].join('\n'),
    );

    try {
      process.chdir(root);
      await setupCommand({
        preset: 'enableAuth=false;removeUnusedCode=true;cleanPruneMarkers=true',
        envFile: false,
      });

      for (const relativePath of removableFiles) {
        expect(existsSync(join(root, relativePath))).toBe(false);
      }
      expect(existsSync(authFacadePath)).toBe(true);
      const authFacade = readFileSync(authFacadePath, 'utf8');
      expect(authFacade).toContain('createNoneAdapter');
      expect(authFacade).not.toContain('createProviderAdapter');
      expect(authFacade).not.toContain('codapult:prune:');
    } finally {
      process.chdir(previousCwd);
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('prunes retained integrations and removes playground-only files', async () => {
    const previousCwd = process.cwd();
    const root = mkdtempSync(join(tmpdir(), 'codapult-setup-feature-integration-prune-'));
    const files = [
      {
        path: 'src/lib/dashboard/overview.ts',
        content: [
          '// codapult:prune:start enableTeams',
          'import { getUserOrganizations } from "@/lib/db/organizations";',
          '// codapult:prune:end enableTeams',
          '// codapult:prune:start enableWorkflows',
          'import { getDashboardRecentRuns } from "@/lib/db/dashboard";',
          '// codapult:prune:end enableWorkflows',
          '',
        ].join('\n'),
      },
      {
        path: 'src/lib/db/schema-pg.ts',
        content: [
          'import {',
          '  pgTable,',
          '  // codapult:prune:start enableEventStore',
          '  serial,',
          '  // codapult:prune:end enableEventStore',
          "} from 'drizzle-orm/pg-core';",
          '',
        ].join('\n'),
      },
      {
        path: 'src/lib/proxy/referrals.ts',
        content: [
          '// codapult:prune:start enableReferrals',
          "import { REFERRAL_COOKIE_NAME } from '@/lib/referrals/constants';",
          '// codapult:prune:end enableReferrals',
          '',
        ].join('\n'),
      },
      {
        path: 'src/hooks/ai/index.ts',
        content: [
          '// codapult:prune:start enablePlayground',
          "export { usePlaygroundSessions } from './usePlayground';",
          '// codapult:prune:end enablePlayground',
          '',
        ].join('\n'),
      },
      {
        path: 'src/lib/auth/adapters/better-auth-client.ts',
        content: [
          'function getResult(result: boolean): boolean {',
          '  return (',
          '    // codapult:prune:start enableTwoFactor',
          '    (result as Awaited<ReturnType<(value: boolean) => boolean>>)',
          '    // codapult:prune:replace',
          '    // result',
          '    // codapult:prune:end enableTwoFactor',
          '  );',
          '}',
          '',
        ].join('\n'),
      },
    ] as const;
    const removedPaths = [
      'src/hooks/ai/usePlayground.ts',
      'src/lib/ai/tests/batch-playground.integration.test.ts',
    ];

    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'codapult' }));
    writeProjectEnvSources(root);
    for (const { path, content } of files) {
      const fullPath = join(root, path);
      mkdirSync(fullPath.slice(0, fullPath.lastIndexOf('/')), { recursive: true });
      writeFileSync(fullPath, content);
    }
    for (const path of removedPaths) {
      const fullPath = join(root, path);
      mkdirSync(fullPath.slice(0, fullPath.lastIndexOf('/')), { recursive: true });
      writeFileSync(fullPath, 'export const removedFeature = true;\n');
    }

    try {
      process.chdir(root);
      await setupCommand({
        preset:
          'enableTeams=false;enableWorkflows=false;enableEventStore=false;enableReferrals=false;enableTwoFactor=false;enablePlayground=false;removeUnusedCode=true;cleanPruneMarkers=true',
        envFile: false,
      });

      for (const path of removedPaths) {
        expect(existsSync(join(root, path))).toBe(false);
      }

      const prunedSources = files.map(({ path }) => readFileSync(join(root, path), 'utf8'));
      for (const source of prunedSources) {
        expect(source).not.toContain('codapult:prune:');
      }
      expect(prunedSources[0]).not.toContain('getUserOrganizations');
      expect(prunedSources[0]).not.toContain('getDashboardRecentRuns');
      expect(prunedSources[1]).not.toContain('serial');
      expect(prunedSources[2]).not.toContain('REFERRAL_COOKIE_NAME');
      expect(prunedSources[3]).not.toContain('usePlaygroundSessions');
      expect(prunedSources[4]).not.toContain('Awaited<ReturnType');
      const authClient = ts.transpileModule(prunedSources[4], {
        fileName: files[4].path,
        reportDiagnostics: true,
      });
      expect(authClient.diagnostics).toEqual([]);
    } finally {
      process.chdir(previousCwd);
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('removes shared payment webhook normalization when promotions and referrals are disabled', async () => {
    const previousCwd = process.cwd();
    const root = mkdtempSync(join(tmpdir(), 'codapult-setup-payment-normalizer-prune-'));
    const normalizerPath = join(root, 'src/lib/payments/payment-webhook-data.ts');

    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'codapult' }));
    writeProjectEnvSources(root);
    mkdirSync(join(root, 'src/lib/payments'), { recursive: true });
    writeFileSync(normalizerPath, 'export const normalizeWebhook = true;\n');

    try {
      process.chdir(root);
      await setupCommand({
        preset: 'enablePromotions=false;enableReferrals=false;removeUnusedCode=true',
        envFile: false,
      });

      expect(existsSync(normalizerPath)).toBe(false);
    } finally {
      process.chdir(previousCwd);
      rmSync(root, { recursive: true, force: true });
    }
  });
});
