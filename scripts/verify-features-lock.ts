#!/usr/bin/env node
/**
 * [Optional High-Compliance Gate] Tamper-Proof Feature Acceptance Lock & Gate.
 * Useful for long-running multi-session or high-compliance modules; routine iterations can rely
 * on Markdown specs, prd-acceptance, and automated test suites.
 * Canonicalizes feature items (recursively sorting object keys), strips the
 * mutable `passes` boolean, verifies SHA-256 against `.features.sha256`,
 * and blocks merges when any feature still has `passes: false`.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type FeatureItem = { id: string; passes: boolean; [key: string]: unknown };

export function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalize(item));
  }
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = canonicalize((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

export function computeDigest(items: FeatureItem[]): string {
  const core = items.map(({ passes: _passes, ...rest }) => canonicalize(rest));
  return createHash('sha256').update(JSON.stringify(core)).digest('hex');
}

export function verifyFeaturesLock(
  items: FeatureItem[],
  lockPath: string,
  args: string[],
): { passedCount: number; totalCount: number } {
  if (!existsSync(lockPath)) {
    throw new Error(`[BLOCKED] Missing lock file: ${lockPath}. Run with --lock first.`);
  }

  const digest = computeDigest(items);
  const expected = readFileSync(lockPath, 'utf8').trim();
  if (digest !== expected) {
    throw new Error('[BLOCKED] Acceptance criteria fingerprint mismatch; tampering with criteria is forbidden.');
  }

  if (args.includes('--require-all-pass')) {
    const pending = items.filter((item) => item.passes !== true).map((item) => item.id);
    if (pending.length > 0) {
      throw new Error(`[BLOCKED] Unpassed acceptance criteria remain (passes=false): ${pending.join(', ')}`);
    }
  }

  const passedCount = items.filter((item) => item.passes === true).length;
  return { passedCount, totalCount: items.length };
}

function runSelfTest(): void {
  const dir = mkdtempSync(join(tmpdir(), 'verify-lock-test-'));
  try {
    const fPath = join(dir, 'features.json');
    const lPath = join(dir, '.features.sha256');
    const initial: FeatureItem[] = [
      { id: 'EXP-01', category: 'contracts', description: 'Distance strictly below 5000 meters', passes: false },
      { id: 'EXP-04', category: 'mobile-sync', description: 'Fetch once per cold launch', passes: false },
    ];
    writeFileSync(fPath, JSON.stringify(initial, null, 2), 'utf8');
    const lockHash = computeDigest(initial);
    writeFileSync(lPath, `${lockHash}\n`, 'utf8');

    const reorderedPass: FeatureItem[] = [
      { passes: true, description: 'Distance strictly below 5000 meters', category: 'contracts', id: 'EXP-01' },
      { passes: true, description: 'Fetch once per cold launch', category: 'mobile-sync', id: 'EXP-04' },
    ];
    const verified = verifyFeaturesLock(reorderedPass, lPath, ['--require-all-pass']);
    if (verified.passedCount !== 2 || verified.totalCount !== 2) {
      throw new Error('verifyFeaturesLock failed to verify all-pass reordered items');
    }
    const tampered: FeatureItem[] = [
      { ...reorderedPass[0], description: 'Distance below 10000 meters' },
      reorderedPass[1],
    ];
    let blocked = false;
    try {
      verifyFeaturesLock(tampered, lPath, []);
    } catch {
      blocked = true;
    }
    if (!blocked) {
      throw new Error('Tampered description failed to trigger verifyFeaturesLock block');
    }
    console.log('[PASS] verify-features-lock self-test: lock, key-reorder, passes-flip, and tamper-block verified.');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function main(): void {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    runSelfTest();
    return;
  }

  const dir = args.find((arg) => !arg.startsWith('--'));
  if (!dir) {
    console.error('Usage: verify-features-lock.ts <change-dir> [--lock] [--require-all-pass] | --self-test');
    process.exit(1);
  }

  const featuresPath = join(dir, 'features.json');
  const lockPath = join(dir, '.features.sha256');
  if (!existsSync(featuresPath)) {
    console.error(`[BLOCKED] Acceptance manifest not found: ${featuresPath}`);
    process.exit(1);
  }

  const parsed: unknown = JSON.parse(readFileSync(featuresPath, 'utf8'));
  if (!Array.isArray(parsed)) {
    console.error(`[BLOCKED] Invalid acceptance manifest format (expected JSON array): ${featuresPath}`);
    process.exit(1);
  }
  const items = parsed as FeatureItem[];
  const digest = computeDigest(items);

  if (args.includes('--lock')) {
    writeFileSync(lockPath, `${digest}\n`, 'utf8');
    console.log(`[VERIFY-LOCK] Locked ${items.length} feature(s) -> ${lockPath}`);
    return;
  }

  console.log(`[VERIFY-LOCK] Checking ${featuresPath}...`);
  try {
    const { passedCount, totalCount } = verifyFeaturesLock(items, lockPath, args);
    console.log(`[VERIFY-LOCK] OK (${passedCount}/${totalCount} passed, hash matched)`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

const isMain = typeof require !== 'undefined'
  ? require.main === module
  : Boolean(process.argv[1]?.endsWith('verify-features-lock.ts'));
if (isMain) main();
