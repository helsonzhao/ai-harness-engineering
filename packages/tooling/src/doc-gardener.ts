#!/usr/bin/env node
/**
 * Active Repository Hygiene Scanner (Doc-Gardener & Harness Lock Guard).
 * 1. [DOC-DRIFT] Scans Markdown relative links and backticked source paths in governance docs to catch broken references.
 * 2. [HARNESS-LOCK-DRIFT] Verifies SHA-256 hashes in .harness-lock.json to block unauthorized rule or gate modifications.
 * 3. [DEAD-EXPORT] Lightweight unused-export heuristic (pair with `tsc --noUnusedLocals` or `knip` in large production repos).
 */
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const MD_LINK_REGEX = /\[[^\]]+\]\(([^)#]+)(?:#[^)]+)?\)/g;
const BACKTICK_PATH_REGEX = /`((?:apps|packages|scripts|infra|docs|\.agents)\/[^`\s]+\.[a-z0-9]+)`/g;
const EXPORT_DECL_REGEX = /^\s*export\s+(?:async\s+)?(?:function|class|interface|type|const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)/gm;
const SKIP_SCAN_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.expo', '.next', 'superpowers', 'archive']);

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function sha256OfFile(absPath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(absPath)).digest('hex');
}

export function collectExportedSymbolNames(filePath: string, sourceText?: string): string[] {
  const content = sourceText ?? fs.readFileSync(filePath, 'utf8');
  const exported: string[] = [];
  let match: RegExpExecArray | null;
  EXPORT_DECL_REGEX.lastIndex = 0;
  while ((match = EXPORT_DECL_REGEX.exec(content)) !== null) {
    exported.push(match[1]);
  }
  return exported;
}

export function checkDocLinks(repoRoot: string, docFiles: string[]): string[] {
  const issues: string[] = [];
  for (const doc of docFiles) {
    const relDoc = path.relative(repoRoot, doc);
    const lines = fs.readFileSync(doc, 'utf8').split(/\r?\n/);
    let inFence = false;

    lines.forEach((lineText, idx) => {
      if (lineText.trim().startsWith('```')) {
        inFence = !inFence;
        return;
      }
      if (inFence) return;

      for (const match of lineText.matchAll(MD_LINK_REGEX)) {
        const target = match[1]?.trim();
        if (!target || /^(https?:|mailto:|file:|#)/.test(target)) continue;
        if (/[<>*{}]/.test(target)) continue;
        const resolved = path.resolve(path.dirname(doc), target);
        if (!fs.existsSync(resolved)) {
          issues.push(
            `[DOC-DRIFT] ${relDoc}:${idx + 1} broken relative link "${target}". Update doc or restore file.`,
          );
        }
      }

      for (const match of lineText.matchAll(BACKTICK_PATH_REGEX)) {
        const refPath = match[1];
        if (/[<>*{}]/.test(refPath)) continue;
        if (!fs.existsSync(path.join(repoRoot, refPath))) {
          issues.push(
            `[DOC-DRIFT] ${relDoc}:${idx + 1} references missing path "${refPath}". Update doc or restore file.`,
          );
        }
      }
    });
  }
  return issues;
}

export function buildHarnessLock(repoRoot: string, protectedPaths: string[]): Record<string, string> {
  const lock: Record<string, string> = {};
  for (const rel of [...protectedPaths].sort()) {
    const abs = path.join(repoRoot, rel);
    if (!fs.existsSync(abs)) {
      throw new Error(`[HARNESS-LOCK-ERROR] Protected file not found: ${rel}`);
    }
    lock[rel] = sha256OfFile(abs);
  }
  return lock;
}

export function verifyHarnessLock(repoRoot: string, lockFilePath: string): string[] {
  if (!fs.existsSync(lockFilePath)) {
    return [`[HARNESS-LOCK-DRIFT] Missing lock file: ${path.relative(repoRoot, lockFilePath)}`];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(lockFilePath, 'utf8'));
  } catch {
    return [`[HARNESS-LOCK-DRIFT] Corrupt JSON in lock file: ${path.relative(repoRoot, lockFilePath)}`];
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.keys(parsed).length === 0) {
    return [`[HARNESS-LOCK-DRIFT] Empty or invalid lock manifest: ${path.relative(repoRoot, lockFilePath)}`];
  }
  const expected = parsed as Record<string, string>;
  const issues: string[] = [];
  for (const [rel, expectedHash] of Object.entries(expected)) {
    const abs = path.join(repoRoot, rel);
    if (!fs.existsSync(abs)) {
      issues.push(`[HARNESS-LOCK-DRIFT] Protected file "${rel}" was deleted without authorization.`);
      continue;
    }
    const actualHash = sha256OfFile(abs);
    if (actualHash !== expectedHash) {
      issues.push(
        `[HARNESS-LOCK-DRIFT] Protected file "${rel}" hash mismatch. Revert unauthorized edits or re-lock after human approval.`,
      );
    }
  }
  return issues;
}

export function runRepositoryHygieneScan(
  repoRoot: string,
  docFiles: string[],
  srcFiles: string[],
  lockFilePath?: string,
): string[] {
  const issues: string[] = [...checkDocLinks(repoRoot, docFiles)];

  if (lockFilePath) {
    issues.push(...verifyHarnessLock(repoRoot, lockFilePath));
  }

  // Lightweight dead-export heuristic; pair with tsc / knip for full static reference graphs in large repos.
  const allCode = srcFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  for (const file of srcFiles.filter((f) => !f.endsWith('index.ts') && !f.includes('.test.'))) {
    for (const sym of collectExportedSymbolNames(file)) {
      const pattern = new RegExp(`(?<![A-Za-z0-9_$])${escapeRegExp(sym)}(?![A-Za-z0-9_$])`, 'g');
      const occurrences = (allCode.match(pattern) ?? []).length;
      if (occurrences <= 1) {
        issues.push(`[DEAD-EXPORT] ${path.relative(repoRoot, file)} exports "${sym}" with 0 external references.`);
      }
    }
  }
  return issues;
}

function walkFilesByExt(rootDir: string, exts: Set<string>): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (SKIP_SCAN_DIRS.has(entry.name)) continue;
        walk(path.join(dir, entry.name));
      } else if (exts.has(path.extname(entry.name))) {
        out.push(path.join(dir, entry.name));
      }
    }
  };
  walk(rootDir);
  return out;
}

const isMain = Boolean(
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url),
);

if (isMain) {
  if (process.argv.includes('--self-test')) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-gardener-'));
    try {
      const docsDir = path.join(tmpDir, 'docs');
      const srcDir = path.join(tmpDir, 'apps', 'mobile', 'src');
      const rulesDir = path.join(tmpDir, '.agents', 'rules');
      fs.mkdirSync(docsDir, { recursive: true });
      fs.mkdirSync(srcDir, { recursive: true });
      fs.mkdirSync(rulesDir, { recursive: true });

      const ruleFile = path.join(rulesDir, 'code-cleanliness.md');
      fs.writeFileSync(ruleFile, '# Cleanliness\n', 'utf8');
      const srcFile = path.join(srcDir, 'legacyScore.ts');
      fs.writeFileSync(srcFile, 'export function $orphanHelper() { return 1; }\n', 'utf8');
      const docFile = path.join(docsDir, 'trd.md');
      fs.writeFileSync(
        docFile,
        'See [missing](./no-such.md), `apps/mobile/src/missingHelper.ts`, and template `.agents/rules/*.md`.\n',
        'utf8',
      );

      const lockPath = path.join(tmpDir, '.harness-lock.json');
      const lockObj = buildHarnessLock(tmpDir, ['.agents/rules/code-cleanliness.md']);
      fs.writeFileSync(lockPath, JSON.stringify(lockObj, null, 2), 'utf8');

      // 1. Before tampering: expect 2 DOC-DRIFT (glob .agents/rules/*.md ignored) + 1 DEAD-EXPORT + 0 HARNESS-LOCK-DRIFT
      const issuesBefore = runRepositoryHygieneScan(tmpDir, [docFile], [srcFile], lockPath);
      const docDriftCount = issuesBefore.filter((i) => i.startsWith('[DOC-DRIFT]')).length;
      const deadExportCount = issuesBefore.filter((i) => i.startsWith('[DEAD-EXPORT]')).length;
      const lockDriftBefore = issuesBefore.filter((i) => i.startsWith('[HARNESS-LOCK-DRIFT]')).length;
      if (docDriftCount !== 2 || deadExportCount !== 1 || lockDriftBefore !== 0) {
        throw new Error(`Unexpected baseline hygiene issues: ${JSON.stringify(issuesBefore)}`);
      }

      // 2. Simulate unauthorized rule weakening: expect HARNESS-LOCK-DRIFT
      fs.writeFileSync(ruleFile, '# Weakened Rule\n', 'utf8');
      const lockDriftAfter = verifyHarnessLock(tmpDir, lockPath);
      if (lockDriftAfter.length !== 1 || !lockDriftAfter[0].startsWith('[HARNESS-LOCK-DRIFT]')) {
        throw new Error(`Expected HARNESS-LOCK-DRIFT after rule tamper, got: ${JSON.stringify(lockDriftAfter)}`);
      }

      // 3. Corrupt lock file must report HARNESS-LOCK-DRIFT cleanly instead of throwing uncaught JSON error
      fs.writeFileSync(lockPath, '{bad json', 'utf8');
      const corruptIssues = verifyHarnessLock(tmpDir, lockPath);
      if (corruptIssues.length !== 1 || !corruptIssues[0].startsWith('[HARNESS-LOCK-DRIFT]')) {
        throw new Error(`Expected HARNESS-LOCK-DRIFT on corrupt JSON, got: ${JSON.stringify(corruptIssues)}`);
      }

      console.log('[PASS] doc-gardener self-test: DOC-DRIFT (relative + backtick + glob-safe), HARNESS-LOCK-DRIFT, and DEAD-EXPORT verified.');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  } else {
    const repoRoot = process.env.HARNESS_TARGET_ROOT || process.cwd();
    const docFiles = [
      ...['AGENTS.md', 'ARCHITECTURE.md'].map((f) => path.join(repoRoot, f)).filter((f) => fs.existsSync(f)),
      ...walkFilesByExt(path.join(repoRoot, 'docs'), new Set(['.md'])),
    ];
    const srcFiles = [
      ...walkFilesByExt(path.join(repoRoot, 'apps'), new Set(['.ts', '.tsx'])),
      ...walkFilesByExt(path.join(repoRoot, 'src'), new Set(['.ts', '.tsx'])),
    ];
    const defaultLock = path.join(repoRoot, '.harness-lock.json');
    const lockFilePath = fs.existsSync(defaultLock) ? defaultLock : undefined;

    const issues = runRepositoryHygieneScan(repoRoot, docFiles, srcFiles, lockFilePath);
    if (issues.length > 0) {
      for (const issue of issues) {
        console.error(issue);
      }
      process.exit(1);
    }
    console.log(`[PASS] doc-gardener workspace scan clean (${docFiles.length} docs, ${srcFiles.length} source files).`);
  }
}
