import { configDefaults, defineConfig } from 'vitest/config';

// Other sessions keep git worktrees under .claude/worktrees (see .git/info/exclude): never test them from here.
export default defineConfig({ test: { exclude: [...configDefaults.exclude, '.claude/**'] } });
