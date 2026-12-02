import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export type ProjectEnvSource = 'file' | 'process';

export interface ProjectEnvOptions {
  envFile?: boolean;
}

export interface LoadedProjectEnv {
  source: ProjectEnvSource;
  content: string;
  filePath: string;
  fileExists: boolean;
}

export interface EnvEntry {
  key: string;
  value: string;
  comment?: string;
  required: boolean;
}

export const ENV_EXAMPLE_FILE_NAME = '.env.example';
export const ENV_FILE_NAME = '.env.local';

export function parseEnvFile(content: string): EnvEntry[] {
  const entries: EnvEntry[] = [];
  let lastComment = '';

  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    const match = /^(#\s*)?([A-Z_][A-Z0-9_]*)\s*=\s*"?(.*?)"?\s*$/.exec(trimmed);

    if (match) {
      entries.push({
        key: match[2],
        value: match[3],
        comment: lastComment || undefined,
        required: match[1] === undefined,
      });
      lastComment = '';
      continue;
    }

    if (trimmed.startsWith('#') && !trimmed.startsWith('# ---') && !trimmed.startsWith('# ===')) {
      lastComment = trimmed.slice(1).trim();
      continue;
    }

    lastComment = '';
  }

  return entries;
}

export function getProjectEnvFilePath(projectRoot: string): string {
  return resolve(projectRoot, ENV_FILE_NAME);
}

export function getProjectEnvSource(options?: ProjectEnvOptions): ProjectEnvSource {
  return options?.envFile === false ? 'process' : 'file';
}

export function getProjectEnvOptions(envSource?: ProjectEnvSource): ProjectEnvOptions {
  return envSource === 'process' ? { envFile: false } : { envFile: true };
}

function serializeProcessEnv(env: NodeJS.ProcessEnv): string {
  return Object.entries(env)
    .filter(([, value]) => value != null)
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
}

export function loadProjectEnv(projectRoot: string, options?: ProjectEnvOptions): LoadedProjectEnv {
  const source = getProjectEnvSource(options);
  const filePath = getProjectEnvFilePath(projectRoot);
  const fileExists = existsSync(filePath);

  if (source === 'process') {
    return {
      source,
      content: serializeProcessEnv(process.env),
      filePath,
      fileExists,
    };
  }

  return {
    source,
    content: fileExists ? readFileSync(filePath, 'utf-8') : '',
    filePath,
    fileExists,
  };
}
