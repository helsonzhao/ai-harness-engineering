#!/usr/bin/env node
/**
 * packages/tooling/src/check-ui-tokens.ts — Static UI color token gate and reasoned line-ignore parser.
 * Scans UI source files (exempting theme definition paths and test files) to block hardcoded
 * #hex / rgb() / rgba() / hsl() color literals, and requires every inline harness-ignore comment
 * to include "- <concrete technical reason>" (rejecting bare ignores and placeholder strings).
 */
import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface GateViolation {
  readonly ruleId: string;
  readonly file: string;
  readonly line: number;
  readonly message: string;
  readonly remediation: string;
}

export interface UiTokenCheckOptions {
  readonly themeDirs?: readonly string[];
}

const COLOR_LITERAL_REGEX = /(?:#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b|\brgba?\s*\(|\bhsla?\s*\()/g;
const PLACEHOLDER_REASON_REGEX = /^(?:todo|tbd|fixme|none|n\/a|skip|-+|\.+)$/i;

export function inspectHarnessIgnore(
  rawLine: string | undefined,
  ruleId: string,
): { matched: boolean; reason: string | null } {
  if (!rawLine) return { matched: false, reason: null };
  const idx = rawLine.indexOf(`harness-ignore: ${ruleId}`);
  if (idx === -1) return { matched: false, reason: null };
  const tail = rawLine.slice(idx + `harness-ignore: ${ruleId}`.length).replace(/\*\/\s*\}?\s*$/, '').trim();
  const m = tail.match(/^-\s+(.+)$/);
  if (!m) return { matched: true, reason: null };
  const reason = m[1].trim();
  if (!reason || PLACEHOLDER_REASON_REGEX.test(reason)) {
    return { matched: true, reason: null };
  }
  return { matched: true, reason };
}

/**
 * Strip /* ... * /, {/* ... * /}, and trailing // comments line-by-line while preserving original line indices.
 */
export function stripCommentsPreserveLines(sourceCode: string): string[] {
  const lines = sourceCode.split(/\r?\n/);
  const result: string[] = [];
  let inBlockComment = false;

  for (const line of lines) {
    let out = '';
    let i = 0;
    let inString: "'" | '"' | '`' | null = null;

    while (i < line.length) {
      const ch = line[i];
      const next = line[i + 1];

      if (inBlockComment) {
        if (ch === '*' && next === '/') {
          inBlockComment = false;
          i += 2;
          if (line[i] === '}') i += 1;
        } else {
          i += 1;
        }
        continue;
      }

      if (inString) {
        out += ch;
        if (ch === '\\' && i + 1 < line.length) {
          out += line[i + 1];
          i += 2;
          continue;
        }
        if (ch === inString) {
          inString = null;
        }
        i += 1;
        continue;
      }

      if (ch === "'" || ch === '"' || ch === '`') {
        inString = ch;
        out += ch;
        i += 1;
        continue;
      }

      if (ch === '{' && line[i + 1] === '/' && line[i + 2] === '*') {
        inBlockComment = true;
        i += 3;
        continue;
      }

      if (ch === '/' && next === '*') {
        inBlockComment = true;
        i += 2;
        continue;
      }

      if (ch === '/' && next === '/') {
        break;
      }

      out += ch;
      i += 1;
    }

    result.push(out);
  }

  return result;
}

export function checkUiTokensInSource(
  filePath: string,
  sourceCode: string,
  options: UiTokenCheckOptions = {},
): GateViolation[] {
  const norm = filePath.replace(/\\/g, '/');
  if (
    norm.includes('/__tests__/') ||
    norm.endsWith('.test.ts') ||
    norm.endsWith('.test.tsx') ||
    norm.endsWith('.spec.ts') ||
    norm.endsWith('.spec.tsx')
  ) {
    return [];
  }

  const themeDirs = options.themeDirs ?? ['src/theme/', 'theme/tokens', 'theme.css'];
  if (themeDirs.some((dir) => norm.includes(dir))) {
    return [];
  }

  const rawLines = sourceCode.split(/\r?\n/);
  const codeLines = stripCommentsPreserveLines(sourceCode);
  const violations: GateViolation[] = [];

  codeLines.forEach((cleanLine, idx) => {
    const ignore = inspectHarnessIgnore(rawLines[idx], 'UI-01-HARDCODED-COLOR');
    if (ignore.matched) {
      if (!ignore.reason) {
        violations.push({
          ruleId: 'HARNESS-IGNORE-NO-REASON',
          file: norm,
          line: idx + 1,
          message: 'Bare ignore comment without a reason detected: "harness-ignore: UI-01-HARDCODED-COLOR"',
          remediation: 'Inline exemptions must state a concrete technical reason: // harness-ignore: UI-01-HARDCODED-COLOR - <reason>',
        });
      }
      return;
    }
    for (const match of cleanLine.matchAll(COLOR_LITERAL_REGEX)) {
      violations.push({
        ruleId: 'UI-01-HARDCODED-COLOR',
        file: norm,
        line: idx + 1,
        message: `Hardcoded color literal "${match[0]}" detected`,
        remediation: 'Read colors via semantic useTheme() tokens or CSS theme variables (raw color literals belong only in theme definition files).',
      });
    }
  });

  return violations;
}

const isMain = Boolean(
  process.argv[1] &&
    fs.existsSync(process.argv[1]) &&
    fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)),
);

if (isMain) {
  if (process.argv.includes('--self-test')) {
    const badUi = `
      export function ActionButton() {
        {/* #163422 color inside JSX comment must not trigger */}
        /*
          #ABCDEF color inside block comment must not trigger
        */
        const ok = 'var(--bg)'; // #fff color in trailing comment must not trigger
        /* inline comment */ const leak = '#FF0000';
        return <View style={{ backgroundColor: '#163422', borderColor: 'rgba(0, 0, 0, 0.1)' }}>{ok}{leak}</View>;
      }
    `;
    const themeFile = `export const lightColors = { brandPrimary: '#163422' };`;
    const themeCss = `:root { --brand-primary: #163422; }`;
    const bareIgnoredUi = "const overlay = 'rgba(0,0,0,0.5)'; // harness-ignore: UI-01-HARDCODED-COLOR";
    const placeholderIgnoredUi =
      "const overlay = 'rgba(0,0,0,0.5)'; // harness-ignore: UI-01-HARDCODED-COLOR - TODO";
    const reasonedIgnoredUi =
      "const overlay = 'rgba(0,0,0,0.5)'; // harness-ignore: UI-01-HARDCODED-COLOR - Native camera viewfinder translucent mask has no semantic token";

    const badViolations = checkUiTokensInSource('apps/mobile/src/features/capture/Button.tsx', badUi);
    const themeViolations = checkUiTokensInSource('apps/mobile/src/theme/tokens.ts', themeFile);
    const cssThemeViolations = checkUiTokensInSource('apps/web/src/theme.css', themeCss);
    const bareIgnoreViolations = checkUiTokensInSource('apps/mobile/src/features/capture/Mask.tsx', bareIgnoredUi);
    const placeholderIgnoreViolations = checkUiTokensInSource(
      'apps/mobile/src/features/capture/Mask.tsx',
      placeholderIgnoredUi,
    );
    const reasonedIgnoreViolations = checkUiTokensInSource(
      'apps/mobile/src/features/capture/Mask.tsx',
      reasonedIgnoredUi,
    );

    if (
      badViolations.length !== 3 ||
      themeViolations.length !== 0 ||
      cssThemeViolations.length !== 0 ||
      bareIgnoreViolations.length !== 1 ||
      bareIgnoreViolations[0].ruleId !== 'HARNESS-IGNORE-NO-REASON' ||
      placeholderIgnoreViolations.length !== 1 ||
      placeholderIgnoreViolations[0].ruleId !== 'HARNESS-IGNORE-NO-REASON' ||
      reasonedIgnoreViolations.length !== 0
    ) {
      console.error('[FAIL] check-ui-tokens self-test mismatch:', {
        badViolations,
        themeViolations,
        cssThemeViolations,
        bareIgnoreViolations,
        placeholderIgnoreViolations,
        reasonedIgnoreViolations,
      });
      process.exit(1);
    }
    console.log(
      '[PASS] check-ui-tokens self-test: hardcoded colors & bare harness-ignore blocked, comments/theme.css/reasoned ignore handled cleanly.',
    );
  } else {
    const targetFile = process.argv[2];
    if (!targetFile || !fs.existsSync(targetFile) || !fs.statSync(targetFile).isFile()) {
      console.error('Usage: node packages/tooling/src/check-ui-tokens.ts <filePath> | --self-test');
      process.exit(1);
    }
    const issues = checkUiTokensInSource(targetFile, fs.readFileSync(targetFile, 'utf8'));
    if (issues.length > 0) {
      for (const v of issues) {
        console.error(`[${v.ruleId}] ${v.file}:${v.line} ${v.message}\n  Hint: ${v.remediation}`);
      }
      process.exit(1);
    }
    console.log(`[PASS] ${targetFile}: 0 UI token violations.`);
  }
}
