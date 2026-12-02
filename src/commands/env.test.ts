import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs');
vi.mock('../utils/project.js', () => ({
  checkProjectRoot: vi.fn(),
}));
vi.mock('../utils/ui.js', () => ({
  confirm: vi.fn(),
  dim: vi.fn(),
  fail: vi.fn(),
  heading: vi.fn(),
  info: vi.fn(),
  success: vi.fn(),
  warn: vi.fn(),
}));

const { existsSync, readFileSync, writeFileSync } = await import('node:fs');
const { checkProjectRoot } = await import('../utils/project.js');
const { confirm } = await import('../utils/ui.js');
const { envSyncCommand } = await import('./env.js');

const mockedExists = vi.mocked(existsSync);
const mockedRead = vi.mocked(readFileSync);
const mockedWrite = vi.mocked(writeFileSync);
const mockedCheckRoot = vi.mocked(checkProjectRoot);
const mockedConfirm = vi.mocked(confirm);

beforeEach(() => {
  vi.resetAllMocks();
  mockedCheckRoot.mockReturnValue('/project');
});

describe('envSyncCommand', () => {
  it('does not add commented optional variables', async () => {
    mockedExists.mockReturnValue(true);
    mockedRead.mockImplementation((path) =>
      String(path).endsWith('.env.example')
        ? '# Optional database URL\n# DATABASE_URL=postgres://localhost/app\n'
        : '',
    );
    mockedConfirm.mockResolvedValue(true);

    await envSyncCommand();

    expect(mockedConfirm).not.toHaveBeenCalled();
    expect(mockedWrite).not.toHaveBeenCalled();
  });
});
