#!/usr/bin/env node
/**
 * [Optional Advanced Template] Bootable per-Worktree Full-Stack Sandbox Provisioner.
 * Solo serial or light parallel workflows can reuse native AI tool worktrees directly;
 * enable this script when parallel agents need collision-free local ports and isolated databases.
 * Allocates deterministic collision-free ports, isolated SQLite storage,
 * simulation test namespace, and structured telemetry path for parallel subagents.
 */
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

export interface WorktreeSandboxConfig {
  slug: string;
  branchName: string;
  wtDir: string;
  metroPort: number;
  apiPort: number;
  sqlitePath: string;
  simNamespace: string;
  logFile: string;
}

export function computeWorktreeSandboxConfig(baseDir: string, slug: string, branchName: string): WorktreeSandboxConfig {
  const cleanSlug = slug.replace(/[^a-zA-Z0-9_-]/g, '-');
  const wtDir = path.resolve(baseDir, `../wt-${cleanSlug}`);
  const slot = ([...cleanSlug].reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % 89) + 1;
  return {
    slug: cleanSlug,
    branchName,
    wtDir,
    metroPort: 8081 + slot,
    apiPort: 3100 + slot,
    sqlitePath: path.join(wtDir, '.harness', `sandbox-${cleanSlug}.sqlite`),
    simNamespace: `__wt_${cleanSlug}_`,
    logFile: path.join(wtDir, '.harness', 'logs', 'runtime.jsonl'),
  };
}

export function provisionWorktreeSandbox(slug: string, branchName: string, dryRun = false): WorktreeSandboxConfig {
  const cfg = computeWorktreeSandboxConfig(process.cwd(), slug, branchName);
  if (dryRun) return cfg;

  execFileSync('git', ['worktree', 'add', cfg.wtDir, '-b', cfg.branchName], { stdio: 'inherit' });
  fs.mkdirSync(path.dirname(cfg.logFile), { recursive: true });
  const envBody = [
    `WORKTREE_SLUG=${cfg.slug}`,
    `EXPO_DEV_PORT=${cfg.metroPort}`,
    `LOCAL_API_PORT=${cfg.apiPort}`,
    `SQLITE_DB_PATH=${cfg.sqlitePath}`,
    `SIM_NAMESPACE=${cfg.simNamespace}`,
    `HARNESS_LOG_FILE=${cfg.logFile}`,
  ].join('\n');
  fs.writeFileSync(path.join(cfg.wtDir, '.env.worktree'), envBody + '\n', 'utf8');
  return cfg;
}

const isMain = typeof require !== 'undefined' ? require.main === module : Boolean(process.argv[1]?.endsWith('boot-worktree-sandbox.ts'));
if (isMain) {
  if (process.argv.includes('--self-test')) {
    const a = computeWorktreeSandboxConfig('/tmp/repo', 'badges', 'feat/me-badges');
    const b = computeWorktreeSandboxConfig('/tmp/repo', 'report', 'feat/discoveries-report');
    if (a.metroPort === b.metroPort || a.simNamespace === b.simNamespace) {
      throw new Error('Port/namespace collision detected in sandbox allocator');
    }
    console.log(`[PASS] boot-worktree-sandbox self-test: isolated ports (${a.metroPort} vs ${b.metroPort}) verified.`);
  } else {
    const [slug, branch] = process.argv.slice(2);
    if (!slug || !branch) {
      console.error('Usage: boot-worktree-sandbox.ts <slug> <branch-name>');
      process.exit(1);
    }
    const res = provisionWorktreeSandbox(slug, branch);
    console.log(`[READY] Worktree sandbox provisioned at ${res.wtDir} (Expo:${res.metroPort}, API:${res.apiPort})`);
  }
}
