#!/usr/bin/env node
/**
 * packages/tooling/src/run-gates.ts — Config-driven unified static gate runner.
 * Reads root harness.config.json, orchestrates built-in gates (UI color tokens, Zod runtime JSON parsing,
 * single-file line limits, and doc/lock hygiene), and exports CUSTOM_GATE_PLUGINS plus
 * REFERENCE_CLIENT_GATE_PLUGINS for project-specific extension.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkUiTokensInSource,
  inspectHarnessIgnore,
  stripCommentsPreserveLines,
  type GateViolation,
} from './check-ui-tokens.ts';
import { checkZodJsonInSource } from './check-zod-json.ts';
import { runRepositoryHygieneScan } from './doc-gardener.ts';

export interface HarnessGateConfig {
  readonly paths: {
    readonly uiRoots: readonly string[];
    readonly themeDirs: readonly string[];
    readonly sourceRoots: readonly string[];
    readonly excludeDirs: readonly string[];
  };
  readonly limits: {
    readonly warnLines: number;
    readonly maxLines: number;
  };
  readonly enabledGates: readonly string[];
}

export interface GateSourceFile {
  readonly filePath: string;
  readonly content: string;
}

export interface GatePluginContext {
  readonly repoRoot: string;
  readonly config: HarnessGateConfig;
  readonly sourceFiles: readonly GateSourceFile[];
}

export type GatePlugin = (ctx: GatePluginContext) => GateViolation[];

export interface GateRunSummary {
  readonly scannedFiles: number;
  readonly violations: GateViolation[];
  readonly warnings: string[];
}

/** Register custom platform or domain gate plugins here in application repositories. */
export const CUSTOM_GATE_PLUGINS: GatePlugin[] = [];

const UNSAFE_SANDBOX_URI_REGEX =
  /(?:\/Containers\/Data\/Application\/|\/Library\/Caches\/|\/cacheDirectory\/|file:\/\/\/var\/mobile\/|file:\/\/\/Users\/)/;
const NOISY_SUCCESS_TOAST_REGEX =
  /\b(?:Toast|toast)\.(?:showSuccess|success|showInfo|info)\s*\(|\bshow(?:Success|Info)Toast\s*\(/;
const UI_CONSOLE_LOG_REGEX = /\bconsole\.log\s*\(/;
const ROOT_RETURN_NULL_REGEX = /\breturn\s+null\s*;?/;

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((item) => typeof item === 'string');
}

function isTestFile(rel: string): boolean {
  return (
    rel.includes('/__tests__/') ||
    rel.endsWith('.test.ts') ||
    rel.endsWith('.test.tsx') ||
    rel.endsWith('.spec.ts') ||
    rel.endsWith('.spec.tsx')
  );
}

function isInUiRoots(rel: string, uiRoots: readonly string[]): boolean {
  return uiRoots.some((r) => rel.startsWith(`${r}/`) || rel === r);
}

function scanLinesWithReasonedIgnore(
  rel: string,
  content: string,
  ruleId: string,
  pattern: RegExp,
  message: string,
  remediation: string,
): GateViolation[] {
  const rawLines = content.split(/\r?\n/);
  const cleanLines = stripCommentsPreserveLines(content);
  const violations: GateViolation[] = [];

  cleanLines.forEach((cleanLine, idx) => {
    const ignore = inspectHarnessIgnore(rawLines[idx], ruleId);
    if (ignore.matched) {
      if (!ignore.reason) {
        violations.push({
          ruleId: 'HARNESS-IGNORE-NO-REASON',
          file: rel,
          line: idx + 1,
          message: `Bare ignore comment without a reason detected: "harness-ignore: ${ruleId}"`,
          remediation: `Inline exemptions must state a concrete technical reason: // harness-ignore: ${ruleId} - <reason>`,
        });
      }
      return;
    }
    if (pattern.test(cleanLine)) {
      violations.push({
        ruleId,
        file: rel,
        line: idx + 1,
        message,
        remediation,
      });
    }
  });

  return violations;
}

/** Block persisting absolute OS sandbox paths or volatile cache directories that break across reinstalls. */
export const checkSandboxMediaUriPlugin: GatePlugin = (ctx) => {
  const out: GateViolation[] = [];
  for (const { filePath, content } of ctx.sourceFiles) {
    const rel = path.relative(ctx.repoRoot, filePath).replace(/\\/g, '/');
    if (!rel.startsWith('apps/') || !/\.(?:ts|tsx)$/.test(rel) || isTestFile(rel)) continue;
    out.push(
      ...scanLinesWithReasonedIgnore(
        rel,
        content,
        'MEDIA-01-UNSAFE-SANDBOX-URI',
        UNSAFE_SANDBOX_URI_REGEX,
        'Hardcoded absolute sandbox container path or temporary cache URI detected',
        'Persist sandbox-agnostic relative identifiers (local-media://specimens/<filename>) and resolve against the active container directory at render time.',
      ),
    );
  }
  return out;
};

/** Block redundant success/info toasts that violate the silent-success, single bottom error-toast UX rule. */
export const checkSilentSuccessToastPlugin: GatePlugin = (ctx) => {
  const out: GateViolation[] = [];
  for (const { filePath, content } of ctx.sourceFiles) {
    const rel = path.relative(ctx.repoRoot, filePath).replace(/\\/g, '/');
    if (!isInUiRoots(rel, ctx.config.paths.uiRoots) || !/\.(?:ts|tsx)$/.test(rel) || isTestFile(rel)) continue;
    out.push(
      ...scanLinesWithReasonedIgnore(
        rel,
        content,
        'UX-01-NOISY-SUCCESS-TOAST',
        NOISY_SUCCESS_TOAST_REGEX,
        'Routine success or info toast call violates the silent-success interaction principle',
        'Reflect routine save, bookmark, or state toggles inline in the UI; reserve bottom toasts strictly for actionable errors.',
      ),
    );
  }
  return out;
};

/** Block leftover raw console.log() debug noise in UI components. */
export const checkUiConsoleNoisePlugin: GatePlugin = (ctx) => {
  const out: GateViolation[] = [];
  for (const { filePath, content } of ctx.sourceFiles) {
    const rel = path.relative(ctx.repoRoot, filePath).replace(/\\/g, '/');
    if (!isInUiRoots(rel, ctx.config.paths.uiRoots) || !rel.endsWith('.tsx') || isTestFile(rel)) continue;
    out.push(
      ...scanLinesWithReasonedIgnore(
        rel,
        content,
        'LOG-01-UI-CONSOLE-NOISE',
        UI_CONSOLE_LOG_REGEX,
        'Raw console.log() debug output left in UI component',
        'Remove temporary debug logs or switch to a structured telemetry logger with module tags and start/ok/fail phases.',
      ),
    );
  }
  return out;
};

function isRootLayoutEntry(rel: string, uiRoots: readonly string[]): boolean {
  if (!isInUiRoots(rel, uiRoots) || rel.includes('/(')) return false;
  const base = path.posix.basename(rel);
  if (base === 'App.tsx') return true;
  if (base !== '_layout.tsx') return false;
  return uiRoots.some((rawRoot) => {
    const root = rawRoot.replace(/\/+$/, '');
    if (!root || root === '.') {
      return rel === '_layout.tsx' || rel === 'app/_layout.tsx';
    }
    return rel === `${root}/_layout.tsx` || rel === `${root}/app/_layout.tsx`;
  });
}

/** Block early `return null` in root layout entrypoints during async hydration, which unmounts navigation or stalls splash screens. */
export const checkRootLayoutNullReturnPlugin: GatePlugin = (ctx) => {
  const out: GateViolation[] = [];
  for (const { filePath, content } of ctx.sourceFiles) {
    const rel = path.relative(ctx.repoRoot, filePath).replace(/\\/g, '/');
    if (!isRootLayoutEntry(rel, ctx.config.paths.uiRoots) || isTestFile(rel)) {
      continue;
    }
    out.push(
      ...scanLinesWithReasonedIgnore(
        rel,
        content,
        'COMPAT-01-ROOT-NULL-RETURN',
        ROOT_RETURN_NULL_REGEX,
        'Root layout entrypoint returns null during async initialization, unmounting the root view tree',
        'Keep the root navigation container mounted and render a startup overlay or skeleton placeholder to prevent splash-screen hangs or deep-link loss.',
      ),
    );
  }
  return out;
};

/** Reference client compatibility and UX discipline plugins (attach selectively to CUSTOM_GATE_PLUGINS). */
export const REFERENCE_CLIENT_GATE_PLUGINS: readonly GatePlugin[] = [
  checkSandboxMediaUriPlugin,
  checkSilentSuccessToastPlugin,
  checkUiConsoleNoisePlugin,
  checkRootLayoutNullReturnPlugin,
];

export function parseHarnessConfig(raw: unknown): HarnessGateConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('[run-gates] Invalid harness.config.json: expected root object.');
  }
  const obj = raw as Record<string, unknown>;
  const pathsObj = obj.paths as Record<string, unknown> | undefined;
  const limitsObj = obj.limits as Record<string, unknown> | undefined;

  if (
    !pathsObj ||
    !isStringArray(pathsObj.uiRoots) ||
    !isStringArray(pathsObj.themeDirs) ||
    !isStringArray(pathsObj.sourceRoots) ||
    !isStringArray(pathsObj.excludeDirs)
  ) {
    throw new Error('[run-gates] Invalid harness.config.json: paths.{uiRoots,themeDirs,sourceRoots,excludeDirs} must be string[].');
  }
  if (
    !limitsObj ||
    typeof limitsObj.warnLines !== 'number' ||
    typeof limitsObj.maxLines !== 'number'
  ) {
    throw new Error('[run-gates] Invalid harness.config.json: limits.{warnLines,maxLines} must be numbers.');
  }
  if (!isStringArray(obj.enabledGates)) {
    throw new Error('[run-gates] Invalid harness.config.json: enabledGates must be string[].');
  }

  return {
    paths: {
      uiRoots: pathsObj.uiRoots.map((r) => r.replace(/\/+$/, '')),
      themeDirs: pathsObj.themeDirs,
      sourceRoots: pathsObj.sourceRoots.map((r) => r.replace(/\/+$/, '')),
      excludeDirs: pathsObj.excludeDirs.map((d) => d.replace(/\/+$/, '')),
    },
    limits: {
      warnLines: limitsObj.warnLines,
      maxLines: limitsObj.maxLines,
    },
    enabledGates: obj.enabledGates,
  };
}

export function loadHarnessConfig(configPath: string): HarnessGateConfig {
  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')); // harness-ignore: SCHEMA-02-UNVALIDATED-JSON - Validated immediately on the next line by zero-dependency parseHarnessConfig()
  return parseHarnessConfig(raw);
}

function isExcludedPath(repoRoot: string, absDir: string, entryName: string, excludeSet: Set<string>, excludePrefixes: string[]): boolean {
  if (excludeSet.has(entryName)) return true;
  const relDir = path.relative(repoRoot, absDir).replace(/\\/g, '/');
  return excludePrefixes.some((p) => relDir === p || relDir.startsWith(`${p}/`));
}

function collectSourceFiles(repoRoot: string, config: HarnessGateConfig): GateSourceFile[] {
  const excludeSet = new Set(config.paths.excludeDirs.filter((d) => !d.includes('/')));
  const excludePrefixes = config.paths.excludeDirs.filter((d) => d.includes('/'));
  const seen = new Set<string>();
  const out: GateSourceFile[] = [];

  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (isExcludedPath(repoRoot, abs, entry.name, excludeSet, excludePrefixes)) continue;
        walk(abs);
      } else if (/\.(?:ts|tsx|css)$/.test(entry.name)) {
        if (seen.has(abs)) continue;
        seen.add(abs);
        out.push({ filePath: abs, content: fs.readFileSync(abs, 'utf8') });
      }
    }
  };

  const scanRoots = new Set([...config.paths.sourceRoots, ...config.paths.uiRoots]);
  for (const relRoot of scanRoots) {
    walk(path.join(repoRoot, relRoot));
  }
  return out;
}

function collectDocFiles(repoRoot: string, excludeDirs: readonly string[]): string[] {
  const skip = new Set(excludeDirs.filter((d) => !d.includes('/')));
  const docs: string[] = [];
  for (const rootDoc of ['AGENTS.md', 'ARCHITECTURE.md']) {
    const abs = path.join(repoRoot, rootDoc);
    if (fs.existsSync(abs)) docs.push(abs);
  }
  const docsDir = path.join(repoRoot, 'docs');
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (skip.has(entry.name)) continue;
        walk(path.join(dir, entry.name));
      } else if (entry.name.endsWith('.md')) {
        docs.push(path.join(dir, entry.name));
      }
    }
  };
  walk(docsDir);
  return docs;
}

export function runAllGates(
  repoRoot: string,
  config: HarnessGateConfig,
  plugins: readonly GatePlugin[] = [],
): GateRunSummary {
  const sourceFiles = collectSourceFiles(repoRoot, config);
  const enabled = new Set(config.enabledGates);
  const violations: GateViolation[] = [];
  const warnings: string[] = [];

  for (const { filePath, content } of sourceFiles) {
    const rel = path.relative(repoRoot, filePath).replace(/\\/g, '/');

    if (enabled.has('ui-tokens') && isInUiRoots(rel, config.paths.uiRoots)) {
      violations.push(...checkUiTokensInSource(rel, content, { themeDirs: config.paths.themeDirs }));
    }

    if (enabled.has('zod-json') && /\.(?:ts|tsx)$/.test(rel)) {
      violations.push(...checkZodJsonInSource(rel, content));
    }

    if (enabled.has('file-lines') && /\.(?:ts|tsx)$/.test(rel) && !isTestFile(rel)) {
      const trimmed = content.replace(/\r?\n$/, '');
      const lineCount = trimmed.length === 0 ? 0 : trimmed.split(/\r?\n/).length;
      if (lineCount > config.limits.maxLines) {
        violations.push({
          ruleId: 'ARCH-06-FILE-TOO-LONG',
          file: rel,
          line: lineCount,
          message: `File has ${lineCount} lines, exceeding the hard cap of ${config.limits.maxLines} lines`,
          remediation: 'Split responsibilities into pure logic modules, use cases, and subcomponents to keep files under 300 lines.',
        });
      } else if (lineCount > config.limits.warnLines) {
        warnings.push(`[WARN][FILE-LINES] ${rel}: ${lineCount} lines (exceeds ${config.limits.warnLines}-line warning threshold; consider splitting)`);
      }
    }
  }

  if (enabled.has('doc-hygiene')) {
    const docs = collectDocFiles(repoRoot, config.paths.excludeDirs);
    const lockPath = path.join(repoRoot, '.harness-lock.json');
    const tsFiles = sourceFiles.filter((f) => /\.(?:ts|tsx)$/.test(f.filePath)).map((f) => f.filePath);
    const hygieneIssues = runRepositoryHygieneScan(
      repoRoot,
      docs,
      tsFiles,
      fs.existsSync(lockPath) ? lockPath : undefined,
    );
    for (const msg of hygieneIssues) {
      const tagMatch = msg.match(/^\[([A-Z-]+)\]\s*(.*)$/);
      violations.push({
        ruleId: tagMatch ? tagMatch[1] : 'DOC-HYGIENE',
        file: '.',
        line: 1,
        message: tagMatch ? tagMatch[2] : msg,
        remediation: 'Fix broken documentation links, revert unauthorized rule changes, or remove dead exports.',
      });
    }
  }

  const pluginCtx: GatePluginContext = { repoRoot, config, sourceFiles };
  for (const plugin of plugins) {
    violations.push(...plugin(pluginCtx));
  }

  return {
    scannedFiles: sourceFiles.length,
    violations,
    warnings,
  };
}

const isMain = Boolean(
  process.argv[1] &&
    fs.existsSync(process.argv[1]) &&
    fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)),
);

if (isMain) {
  const defaultConfigPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../harness.config.json');

  if (process.argv.includes('--self-test')) {
    const badDir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-gates-bad-'));
    const cleanDir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-gates-clean-'));
    try {
      const cfg = loadHarnessConfig(defaultConfigPath);

      const badCardFile = path.join(badDir, 'apps', 'mobile', 'src', 'Card.tsx');
      const badLayoutFile = path.join(badDir, 'apps', 'mobile', 'src', 'app', '_layout.tsx');
      fs.mkdirSync(path.dirname(badLayoutFile), { recursive: true });
      fs.writeFileSync(
        badCardFile,
        [
          'export function Card(raw: string) {',
          '  const data = JSON.parse(raw);',
          "  const fallbackUri = 'file:///var/mobile/Containers/Data/Application/9F2A/Documents/specimens/s1.jpg';",
          "  toast.success('Saved successfully');",
          "  console.log('render card', fallbackUri);",
          "  return <View style={{ color: '#FF0000' }}>{data}</View>;",
          '}',
        ].join('\n'),
        'utf8',
      );
      fs.writeFileSync(
        badLayoutFile,
        'export default function RootLayout({ hydrated }: { hydrated: boolean }) {\n  if (!hydrated) return null;\n  return <Slot />;\n}\n',
        'utf8',
      );

      const badSummary = runAllGates(badDir, cfg, REFERENCE_CLIENT_GATE_PLUGINS);
      const expectedRules = [
        'UI-01-HARDCODED-COLOR',
        'SCHEMA-02-UNVALIDATED-JSON',
        'MEDIA-01-UNSAFE-SANDBOX-URI',
        'UX-01-NOISY-SUCCESS-TOAST',
        'LOG-01-UI-CONSOLE-NOISE',
        'COMPAT-01-ROOT-NULL-RETURN',
      ];
      const ruleIds = new Set(badSummary.violations.map((v) => v.ruleId));
      for (const expected of expectedRules) {
        if (!ruleIds.has(expected)) {
          throw new Error(`Expected rule ${expected} in violations, got: ${JSON.stringify(badSummary.violations)}`);
        }
      }

      const cleanIndexFile = path.join(cleanDir, 'apps', 'mobile', 'src', 'index.ts');
      const cleanCardFile = path.join(cleanDir, 'apps', 'mobile', 'src', 'Card.tsx');
      const cleanLayoutFile = path.join(cleanDir, 'apps', 'mobile', 'src', 'app', '_layout.tsx');
      const cleanNestedSettingsLayoutFile = path.join(
        cleanDir,
        'apps',
        'mobile',
        'src',
        'app',
        'settings',
        '_layout.tsx',
      );
      fs.mkdirSync(path.dirname(cleanNestedSettingsLayoutFile), { recursive: true });
      fs.writeFileSync(
        cleanCardFile,
        [
          'export function Card(raw: string, dtoSchema: { safeParse: (v: unknown) => unknown }, themeBg: string) {',
          '  const parsed = dtoSchema.safeParse(JSON.parse(raw));',
          "  const mediaUri = 'local-media://specimens/s1.jpg';",
          '  return <View style={{ backgroundColor: themeBg }} data-uri={mediaUri}>{String(Boolean(parsed))}</View>;',
          '}',
        ].join('\n'),
        'utf8',
      );
      fs.writeFileSync(
        cleanLayoutFile,
        'export function RootLayout({ hydrated }: { hydrated: boolean }) {\n  return <View data-ready={hydrated}><Slot /></View>;\n}\n',
        'utf8',
      );
      fs.writeFileSync(
        cleanNestedSettingsLayoutFile,
        'export function SettingsLayout({ ready }: { ready: boolean }) {\n  if (!ready) return null;\n  return <Slot />;\n}\n',
        'utf8',
      );
      fs.writeFileSync(
        cleanIndexFile,
        "export { Card } from './Card.tsx';\nexport { RootLayout } from './app/_layout.tsx';\nexport { SettingsLayout } from './app/settings/_layout.tsx';\n",
        'utf8',
      );

      const cleanSummary = runAllGates(cleanDir, cfg, REFERENCE_CLIENT_GATE_PLUGINS);
      if (cleanSummary.violations.length !== 0) {
        throw new Error(`Expected 0 violations on clean fixture, got: ${JSON.stringify(cleanSummary.violations)}`);
      }

      console.log(
        '[PASS] run-gates self-test: config validator, UI token, Zod JSON, and 4 client reference plugins verified.',
      );
    } finally {
      fs.rmSync(badDir, { recursive: true, force: true });
      fs.rmSync(cleanDir, { recursive: true, force: true });
    }
  } else {
    try {
      const repoRoot = process.env.HARNESS_TARGET_ROOT || process.cwd();
      const localCfg = path.join(repoRoot, 'harness.config.json');
      const cfg = loadHarnessConfig(fs.existsSync(localCfg) ? localCfg : defaultConfigPath);
      const summary = runAllGates(repoRoot, cfg, CUSTOM_GATE_PLUGINS);
      for (const w of summary.warnings) {
        console.warn(w);
      }
      if (summary.violations.length > 0) {
        for (const v of summary.violations) {
          console.error(`[${v.ruleId}] ${v.file}:${v.line} ${v.message}\n  Hint: ${v.remediation}`);
        }
        console.error(`Gate runner failed with ${summary.violations.length} violation(s) across ${summary.scannedFiles} file(s).`);
        process.exit(1);
      }
      console.log(`[PASS] run-gates clean: 0 violations across ${summary.scannedFiles} file(s).`);
    } catch (err: unknown) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    }
  }
}
