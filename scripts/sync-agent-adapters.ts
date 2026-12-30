#!/usr/bin/env node
/**
 * scripts/sync-agent-adapters.ts — Multi-agent single-source adapter distributor & cross-project governance syncer.
 * Using root AGENTS.md and .agents/skills/ as the sole canonical source, idempotently generates:
 * 1. CLAUDE.md / GEMINI.md (@AGENTS.md unified forwarding entrypoints)
 * 2. .claude/skills/<name>/SKILL.md (lightweight reference wrappers preventing drift across copies)
 * 3. .cursor/rules/00-router.mdc (Cursor always-on routing bridge)
 * 4. Optional --from-template <dir>: incrementally syncs .agents/{rules,skills} and packages/tooling without overwriting AGENTS.md or apps/
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface SyncAdapterResult {
  readonly createdOrUpdated: string[];
  readonly templateSynced: string[];
  readonly skillCount: number;
  readonly dryRun: boolean;
}

interface SkillSummary {
  readonly dirName: string;
  readonly name: string;
  readonly description: string;
  readonly relPath: string;
}

const VALID_SKILL_ID = /^[a-z0-9][a-z0-9-_]*$/;

export function parseFrontmatter(content: string): { name?: string; description?: string } {
  const m = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const lines = m[1].split(/\r?\n/);
  const result: { name?: string; description?: string } = {};

  for (let i = 0; i < lines.length; i += 1) {
    const kv = lines[i].match(/^(name|description)\s*:\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1] as 'name' | 'description';
    let value = kv[2].trim();
    const isBlockScalar = value === '>' || value === '|' || value === '>-' || value === '|-';
    if (isBlockScalar) {
      value = '';
    }

    const parts: string[] = value ? [value] : [];
    while (i + 1 < lines.length && /^[ \t]+\S/.test(lines[i + 1])) {
      i += 1;
      parts.push(lines[i].trim());
    }
    const joined = parts.join(' ').trim().replace(/^["']|["']$/g, '');
    if (joined) {
      result[key] = joined;
    }
  }
  return result;
}

function collectSkills(repoRoot: string): SkillSummary[] {
  const skillsDir = path.join(repoRoot, '.agents', 'skills');
  if (!fs.existsSync(skillsDir)) return [];

  const skills: SkillSummary[] = [];
  for (const entry of fs.readdirSync(skillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !VALID_SKILL_ID.test(entry.name)) continue;
    const skillMd = path.join(skillsDir, entry.name, 'SKILL.md');
    if (!fs.existsSync(skillMd)) continue;
    const raw = fs.readFileSync(skillMd, 'utf8');
    const meta = parseFrontmatter(raw);
    const safeName = meta.name && VALID_SKILL_ID.test(meta.name) ? meta.name : entry.name;
    skills.push({
      dirName: entry.name,
      name: safeName,
      description: meta.description || `Run ${entry.name} workflow.`,
      relPath: `.agents/skills/${entry.name}/SKILL.md`,
    });
  }
  return skills.sort((a, b) => a.dirName.localeCompare(b.dirName));
}

function writeIfChanged(
  repoRoot: string,
  relPath: string,
  content: string,
  dryRun: boolean,
  changed: string[],
): void {
  const absPath = path.join(repoRoot, relPath);
  const existing = fs.existsSync(absPath) ? fs.readFileSync(absPath, 'utf8') : null;
  if (existing === content) return;
  changed.push(relPath);
  if (!dryRun) {
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, content, 'utf8');
  }
}

const GOVERNANCE_SYNC_DIRS = ['.agents/rules', '.agents/skills', 'packages/tooling'] as const;

function syncGovernanceDirsFromTemplate(
  templateRoot: string,
  targetRoot: string,
  dryRun: boolean,
  templateSynced: string[],
): void {
  const absTemplate = path.resolve(templateRoot);
  const absTarget = path.resolve(targetRoot);
  if (!fs.existsSync(absTemplate) || !fs.statSync(absTemplate).isDirectory()) {
    throw new Error(`[sync-agent-adapters] Template directory does not exist: ${absTemplate}`);
  }
  if (absTemplate === absTarget) return;

  const walkAndCopy = (srcDir: string, relBase: string): void => {
    const entries = fs.readdirSync(srcDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const srcPath = path.join(srcDir, entry.name);
      const relPath = `${relBase}/${entry.name}`;
      if (entry.isDirectory()) {
        walkAndCopy(srcPath, relPath);
      } else if (entry.isFile()) {
        const content = fs.readFileSync(srcPath, 'utf8');
        writeIfChanged(absTarget, relPath, content, dryRun, templateSynced);
      }
    }
  };

  for (const relDir of GOVERNANCE_SYNC_DIRS) {
    const srcDir = path.join(absTemplate, relDir);
    if (fs.existsSync(srcDir) && fs.statSync(srcDir).isDirectory()) {
      walkAndCopy(srcDir, relDir);
    }
  }
}

export function syncAgentAdapters(
  repoRoot: string,
  options: { dryRun?: boolean; fromTemplate?: string } = {},
): SyncAdapterResult {
  const dryRun = Boolean(options.dryRun);
  const agentsPath = path.join(repoRoot, 'AGENTS.md');
  if (!fs.existsSync(agentsPath)) {
    throw new Error(
      `[sync-agent-adapters] Missing canonical source file: ${agentsPath}. ` +
      'Copy templates/AGENTS.md.template to AGENTS.md at your project root or set HARNESS_TARGET_ROOT.',
    );
  }

  const templateSynced: string[] = [];
  if (options.fromTemplate) {
    syncGovernanceDirsFromTemplate(options.fromTemplate, repoRoot, dryRun, templateSynced);
  }

  const skillMap = new Map<string, SkillSummary>();
  for (const s of collectSkills(repoRoot)) {
    skillMap.set(s.dirName, s);
  }
  if (dryRun && options.fromTemplate) {
    for (const s of collectSkills(path.resolve(options.fromTemplate))) {
      skillMap.set(s.dirName, s);
    }
  }
  const skills = [...skillMap.values()].sort((a, b) => a.dirName.localeCompare(b.dirName));
  const changed: string[] = [...templateSynced];

  const skillIndexLines = skills.map((s) => `- \`/${s.name}\` -> \`${s.relPath}\`: ${s.description}`);
  const claudeMd = [
    '# Claude Project Instructions (Auto-generated by scripts/sync-agent-adapters.ts)',
    '@AGENTS.md',
    '',
    '## Available Skills (On-Demand)',
    ...(skillIndexLines.length > 0 ? skillIndexLines : ['- (No skills discovered under .agents/skills/)']),
    '',
  ].join('\n');

  const geminiMd = [
    '# Gemini Project Instructions (Auto-generated by scripts/sync-agent-adapters.ts)',
    '@AGENTS.md',
    '',
    '## Available Skills (On-Demand)',
    ...(skillIndexLines.length > 0 ? skillIndexLines : ['- (No skills discovered under .agents/skills/)']),
    '',
  ].join('\n');

  const cursorRouter = [
    '---',
    'description: Global AI Harness router pointing to canonical AGENTS.md and .agents/skills/',
    'alwaysApply: true',
    '---',
    '',
    'Read `AGENTS.md` at repository root before editing code.',
    'Load task-specific skills on demand from `.agents/skills/<name>/SKILL.md`.',
    '',
  ].join('\n');

  writeIfChanged(repoRoot, 'CLAUDE.md', claudeMd, dryRun, changed);
  writeIfChanged(repoRoot, 'GEMINI.md', geminiMd, dryRun, changed);
  writeIfChanged(repoRoot, '.cursor/rules/00-router.mdc', cursorRouter, dryRun, changed);

  for (const s of skills) {
    const adapterContent = [
      '---',
      `name: ${s.name}`,
      `description: "${s.description.replace(/"/g, "'")}"`,
      '---',
      '',
      `@../../../${s.relPath}`,
      '',
    ].join('\n');
    writeIfChanged(repoRoot, `.claude/skills/${s.dirName}/SKILL.md`, adapterContent, dryRun, changed);
  }

  return {
    createdOrUpdated: changed,
    templateSynced,
    skillCount: skills.length,
    dryRun,
  };
}

const isMain = Boolean(
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url),
);

if (isMain) {
  if (process.argv.includes('--self-test')) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-adapters-'));
    try {
      fs.writeFileSync(path.join(tmpDir, 'AGENTS.md'), '# Demo Project\n', 'utf8');
      const skillDir = path.join(tmpDir, '.agents', 'skills', 'sync-upstream');
      fs.mkdirSync(skillDir, { recursive: true });
      fs.writeFileSync(
        path.join(skillDir, 'SKILL.md'),
        '---\nname: sync-upstream\ndescription: Triggered whenever changing existing business rules,\n  before editing any application source file.\n---\n# Sync\n',
        'utf8',
      );

      const preview = syncAgentAdapters(tmpDir, { dryRun: true });
      if (preview.createdOrUpdated.length !== 4 || fs.existsSync(path.join(tmpDir, 'CLAUDE.md'))) {
        throw new Error('dryRun should report 4 planned files without writing to disk');
      }

      const applied = syncAgentAdapters(tmpDir, { dryRun: false });
      if (applied.createdOrUpdated.length !== 4 || applied.skillCount !== 1) {
        throw new Error(`Expected 4 files synced for 1 skill, got ${JSON.stringify(applied)}`);
      }
      const generatedClaude = fs.readFileSync(path.join(tmpDir, 'CLAUDE.md'), 'utf8');
      if (!generatedClaude.includes('before editing any application source file')) {
        throw new Error('Multi-line YAML description continuation line was dropped!');
      }

      const secondRun = syncAgentAdapters(tmpDir, { dryRun: false });
      if (secondRun.createdOrUpdated.length !== 0) {
        throw new Error(`Expected idempotent 0 changes on second run, got ${secondRun.createdOrUpdated.join(', ')}`);
      }

      const tplDir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-tpl-'));
      try {
        fs.mkdirSync(path.join(tplDir, '.agents', 'rules'), { recursive: true });
        fs.writeFileSync(path.join(tplDir, '.agents', 'rules', 'clean.md'), '# Clean Rule\n', 'utf8');
        fs.mkdirSync(path.join(tplDir, 'packages', 'tooling', 'src'), { recursive: true });
        fs.writeFileSync(path.join(tplDir, 'packages', 'tooling', 'src', 'gate.ts'), 'export const ok = true;\n', 'utf8');
        fs.writeFileSync(path.join(tplDir, 'AGENTS.md'), '# Template Identity Should Not Overwrite\n', 'utf8');
        fs.mkdirSync(path.join(tplDir, 'apps', 'mobile'), { recursive: true });
        fs.writeFileSync(path.join(tplDir, 'apps', 'mobile', 'index.ts'), 'export const app = 999;\n', 'utf8');
        fs.mkdirSync(path.join(tmpDir, 'apps', 'mobile'), { recursive: true });
        fs.writeFileSync(path.join(tmpDir, 'apps', 'mobile', 'index.ts'), 'export const app = 1;\n', 'utf8');

        const tplPreview = syncAgentAdapters(tmpDir, { dryRun: true, fromTemplate: tplDir });
        if (
          tplPreview.templateSynced.length !== 2 ||
          fs.existsSync(path.join(tmpDir, '.agents', 'rules', 'clean.md')) ||
          fs.existsSync(path.join(tmpDir, 'packages', 'tooling', 'src', 'gate.ts'))
        ) {
          throw new Error(`fromTemplate dryRun should report 2 governance files without writing to disk: ${JSON.stringify(tplPreview)}`);
        }

        const tplSync = syncAgentAdapters(tmpDir, { dryRun: false, fromTemplate: tplDir });
        if (tplSync.templateSynced.length !== 2) {
          throw new Error(`Expected 2 governance files synced from template, got ${JSON.stringify(tplSync)}`);
        }
        if (fs.readFileSync(path.join(tmpDir, 'AGENTS.md'), 'utf8') !== '# Demo Project\n') {
          throw new Error('fromTemplate must NEVER overwrite project AGENTS.md!');
        }
        if (fs.readFileSync(path.join(tmpDir, 'apps', 'mobile', 'index.ts'), 'utf8') !== 'export const app = 1;\n') {
          throw new Error('fromTemplate must NEVER touch business code under apps/!');
        }

        // Verify .agents/skills sync + dry-run adapter fan-out parity + idempotency
        const tplSkillDir = path.join(tplDir, '.agents', 'skills', 'arch-audit');
        fs.mkdirSync(tplSkillDir, { recursive: true });
        fs.writeFileSync(
          path.join(tplSkillDir, 'SKILL.md'),
          '---\nname: arch-audit\ndescription: Template architecture boundary audit.\n---\n# Arch Audit\n',
          'utf8',
        );

        const tplSkillPreview = syncAgentAdapters(tmpDir, { dryRun: true, fromTemplate: tplDir });
        if (
          tplSkillPreview.templateSynced.length !== 1 ||
          tplSkillPreview.skillCount !== 2 ||
          tplSkillPreview.createdOrUpdated.length !== 4 ||
          fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'arch-audit', 'SKILL.md')) ||
          fs.existsSync(path.join(tmpDir, '.claude', 'skills', 'arch-audit', 'SKILL.md'))
        ) {
          throw new Error(`fromTemplate skill dryRun fan-out mismatch: ${JSON.stringify(tplSkillPreview)}`);
        }

        const tplSkillApply = syncAgentAdapters(tmpDir, { dryRun: false, fromTemplate: tplDir });
        if (
          tplSkillApply.templateSynced.length !== 1 ||
          tplSkillApply.skillCount !== 2 ||
          tplSkillApply.createdOrUpdated.length !== 4 ||
          !fs.existsSync(path.join(tmpDir, '.claude', 'skills', 'arch-audit', 'SKILL.md'))
        ) {
          throw new Error(`fromTemplate skill apply fan-out mismatch: ${JSON.stringify(tplSkillApply)}`);
        }
        if (fs.readFileSync(path.join(tmpDir, 'AGENTS.md'), 'utf8') !== '# Demo Project\n') {
          throw new Error('fromTemplate skill sync must NEVER overwrite project AGENTS.md!');
        }
        if (fs.readFileSync(path.join(tmpDir, 'apps', 'mobile', 'index.ts'), 'utf8') !== 'export const app = 1;\n') {
          throw new Error('fromTemplate skill sync must NEVER touch business code under apps/!');
        }

        const tplIdempotent = syncAgentAdapters(tmpDir, { dryRun: false, fromTemplate: tplDir });
        if (tplIdempotent.createdOrUpdated.length !== 0 || tplIdempotent.templateSynced.length !== 0) {
          throw new Error(`Expected idempotent 0 changes after template sync, got ${JSON.stringify(tplIdempotent)}`);
        }
      } finally {
        fs.rmSync(tplDir, { recursive: true, force: true });
      }

      console.log(
        '[PASS] sync-agent-adapters self-test: dry-run, multi-line frontmatter, 4-target fan-out, --from-template sync, and idempotency verified.',
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  } else {
    try {
      const dryRun = process.argv.includes('--dry-run');
      const tplIdx = process.argv.indexOf('--from-template');
      const fromTemplate = tplIdx >= 0 ? process.argv[tplIdx + 1] : undefined;
      if (tplIdx >= 0 && (!fromTemplate || fromTemplate.startsWith('--'))) {
        throw new Error('[sync-agent-adapters] Missing directory argument after --from-template');
      }
      const targetRoot = process.env.HARNESS_TARGET_ROOT || process.cwd();
      const res = syncAgentAdapters(targetRoot, { dryRun, fromTemplate });
      const mode = dryRun ? 'DRY-RUN' : 'SYNCED';
      const tplNote = res.templateSynced.length > 0 ? ` (${res.templateSynced.length} from template)` : '';
      console.log(`[${mode}] ${res.createdOrUpdated.length} adapter file(s)${tplNote} for ${res.skillCount} skill(s):`);
      for (const f of res.createdOrUpdated) {
        console.log(`  + ${f}`);
      }
    } catch (err: unknown) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    }
  }
}
