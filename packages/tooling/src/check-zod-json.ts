#!/usr/bin/env node
/**
 * packages/tooling/src/check-zod-json.ts — Runtime deserialization boundary gate.
 * Scans business code for JSON.parse() calls and blocks unvalidated parsing when the module
 * lacks runtime schema validation (.parse() / .safeParse()). Uses inspectHarnessIgnore to
 * require a concrete technical reason on every inline exemption.
 */
import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { inspectHarnessIgnore, stripCommentsPreserveLines, type GateViolation } from './check-ui-tokens.ts';

const NON_SCHEMA_PARSE_RECEIVERS = new Set(['JSON', 'Date', 'path', 'URL', 'qs', 'cookie', 'yaml', 'YAML', 'semver']);
const PARSE_CALL_REGEX = /\b([A-Za-z_$][A-Za-z0-9_$]*)\s*\.\s*(safeParse|parse)\s*\(/g;

function hasRuntimeSchemaValidation(cleanCode: string): boolean {
  for (const match of cleanCode.matchAll(PARSE_CALL_REGEX)) {
    const receiver = match[1];
    const method = match[2];
    if (method === 'safeParse') return true;
    if (!NON_SCHEMA_PARSE_RECEIVERS.has(receiver)) return true;
  }
  return false;
}

export function checkZodJsonInSource(filePath: string, sourceCode: string): GateViolation[] {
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

  const rawLines = sourceCode.split(/\r?\n/);
  const codeLines = stripCommentsPreserveLines(sourceCode);
  const hasSchemaValidation = hasRuntimeSchemaValidation(codeLines.join('\n'));

  const violations: GateViolation[] = [];
  codeLines.forEach((cleanLine, idx) => {
    const ignore = inspectHarnessIgnore(rawLines[idx], 'SCHEMA-02-UNVALIDATED-JSON');
    if (ignore.matched) {
      if (!ignore.reason) {
        violations.push({
          ruleId: 'HARNESS-IGNORE-NO-REASON',
          file: norm,
          line: idx + 1,
          message: 'Bare ignore comment without a reason detected: "harness-ignore: SCHEMA-02-UNVALIDATED-JSON"',
          remediation: 'Inline exemptions must state a concrete technical reason: // harness-ignore: SCHEMA-02-UNVALIDATED-JSON - <reason>',
        });
      }
      return;
    }
    if (/\bJSON\.parse\s*\(/.test(cleanLine) && !hasSchemaValidation) {
      violations.push({
        ruleId: 'SCHEMA-02-UNVALIDATED-JSON',
        file: norm,
        line: idx + 1,
        message: 'Raw JSON.parse() detected without runtime schema validation (.parse() / .safeParse()) in the same module',
        remediation: 'Pass the JSON.parse() result through a shared contract Zod/Valibot schema (e.g. MyDtoSchema.safeParse(raw)) instead of relying solely on TypeScript type assertions.',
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
    const unsafeWithDateParse = `
      // schema.parse(raw) inside a comment must not bypass this gate
      export function parsePayload(raw: string) {
        const ts = Date.parse('2026-12-22T00:00:00Z');
        return { ts, body: JSON.parse(raw) as { id: string } };
      }
    `;
    const safeCode = `
      export function parsePayload(raw: string, dtoSchema: { safeParse: (v: unknown) => unknown }) {
        return dtoSchema.safeParse(JSON.parse(raw));
      }
    `;
    const bareIgnoredCode = `export const readRaw = (raw: string) => JSON.parse(raw); // harness-ignore: SCHEMA-02-UNVALIDATED-JSON`;
    const reasonedIgnoredCode = `export const readRaw = (raw: string) => JSON.parse(raw); // harness-ignore: SCHEMA-02-UNVALIDATED-JSON - Validated immediately on the next line by zero-dependency config parser`;

    const unsafeRes = checkZodJsonInSource('apps/server/src/contexts/capture/parse.ts', unsafeWithDateParse);
    const safeRes = checkZodJsonInSource('apps/server/src/contexts/capture/parseSafe.ts', safeCode);
    const bareIgnoreRes = checkZodJsonInSource('apps/server/src/contexts/capture/bareIgnore.ts', bareIgnoredCode);
    const reasonedIgnoreRes = checkZodJsonInSource(
      'apps/server/src/contexts/capture/reasonedIgnore.ts',
      reasonedIgnoredCode,
    );

    if (
      unsafeRes.length !== 1 ||
      unsafeRes[0].ruleId !== 'SCHEMA-02-UNVALIDATED-JSON' ||
      safeRes.length !== 0 ||
      bareIgnoreRes.length !== 1 ||
      bareIgnoreRes[0].ruleId !== 'HARNESS-IGNORE-NO-REASON' ||
      reasonedIgnoreRes.length !== 0
    ) {
      console.error('[FAIL] check-zod-json self-test mismatch:', {
        unsafeRes,
        safeRes,
        bareIgnoreRes,
        reasonedIgnoreRes,
      });
      process.exit(1);
    }
    console.log(
      '[PASS] check-zod-json self-test: raw JSON.parse() & bare ignore blocked, schema-validated parse & reasoned ignore allowed.',
    );
  } else {
    const targetFile = process.argv[2];
    if (!targetFile || !fs.existsSync(targetFile) || !fs.statSync(targetFile).isFile()) {
      console.error('Usage: node packages/tooling/src/check-zod-json.ts <filePath> | --self-test');
      process.exit(1);
    }
    const issues = checkZodJsonInSource(targetFile, fs.readFileSync(targetFile, 'utf8'));
    if (issues.length > 0) {
      for (const v of issues) {
        console.error(`[${v.ruleId}] ${v.file}:${v.line} ${v.message}\n  Hint: ${v.remediation}`);
      }
      process.exit(1);
    }
    console.log(`[PASS] ${targetFile}: 0 unvalidated JSON.parse() violations.`);
  }
}
