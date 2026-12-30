#!/usr/bin/env tsx
/**
 * packages/tooling/src/check-i18n.ts — TypeScript AST gate for zero hardcoded UI copy and i18n visual-width budgets.
 * Enforced rules:
 * 1. I18N-01: Raw CJK text or multi-word English text inside JSX tags not wrapped in t()
 * 2. I18N-02: Hardcoded string literals passed directly to Alert.alert() / Toast.show()
 * 3. I18N-03: Locale entries exceeding narrow/medium/wide visual-width budgets (12 / 22 / 32 units; CJK = 2, Latin = 1)
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ts from 'typescript';

export interface I18nViolation {
  file: string;
  line: number;
  ruleId: string;
  rawText: string;
  remediation: string;
}

export type VisualBudgetTier = 'narrow' | 'medium' | 'wide';

export interface VisualBudgetRule {
  readonly tier: VisualBudgetTier;
  readonly keyPattern: RegExp;
  readonly maxUnits: number;
  readonly label: string;
}

export const DEFAULT_VISUAL_BUDGET_RULES: readonly VisualBudgetRule[] = [
  {
    tier: 'narrow',
    keyPattern: /(?:^|\.)(?:tab|tabs|badge|chip|pill)(?:\.|$)/i,
    maxUnits: 12,
    label: 'Bottom tab labels and capsule badges',
  },
  {
    tier: 'medium',
    keyPattern: /(?:^|\.)(?:btn|button|action|secondaryCta)(?:\.|$)/i,
    maxUnits: 22,
    label: 'Two-column card and secondary action buttons',
  },
  {
    tier: 'wide',
    keyPattern: /(?:^|\.)(?:title|headerTitle|primaryCta|submitBtn)(?:\.|$)/i,
    maxUnits: 32,
    label: 'Navigation titles and primary footer CTAs',
  },
];

const WIDE_GLYPH_REGEX = /[\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/;

/**
 * Compute equivalent visual width of a locale string: strip {{param}} / {param}
 * placeholders, then count full-width CJK glyphs as 2 units and Latin/half-width chars as 1.
 */
export function measureVisualUnits(text: string): number {
  const stripped = text.replace(/\{\{?\s*[A-Za-z0-9_.]+\s*\}?\}/g, '').trim();
  let units = 0;
  for (const ch of stripped) {
    units += WIDE_GLYPH_REGEX.test(ch) ? 2 : 1;
  }
  return units;
}

export function checkLocaleVisualBudgets(
  localeFile: string,
  flatEntries: Record<string, string>,
  rules: readonly VisualBudgetRule[] = DEFAULT_VISUAL_BUDGET_RULES,
): I18nViolation[] {
  const violations: I18nViolation[] = [];
  for (const [key, value] of Object.entries(flatEntries)) {
    const matchedRule = rules.find((r) => r.keyPattern.test(key));
    if (!matchedRule) continue;
    const units = measureVisualUnits(value);
    if (units > matchedRule.maxUnits) {
      violations.push({
        file: localeFile,
        line: 1,
        ruleId: `I18N-03-VISUAL-BUDGET-${matchedRule.tier.toUpperCase()}`,
        rawText: `${key}="${value}" (${units} > ${matchedRule.maxUnits})`,
        remediation: `${matchedRule.label} visual-width cap is ${matchedRule.maxUnits} units (actual ${units}; CJK = 2, Latin = 1). Shorten the translation to prevent truncation on 375x667 viewports.`,
      });
    }
  }
  return violations;
}

export function scanHardcodedI18nAST(filePath: string, sourceText: string): I18nViolation[] {
  const violations: I18nViolation[] = [];
  const sourceFile = ts.createSourceFile(
    filePath,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );

  function report(node: ts.Node, ruleId: string, rawText: string) {
    const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    violations.push({
      file: filePath,
      line: line + 1,
      ruleId,
      rawText,
      remediation: `Extract hardcoded copy "${rawText}" into locales/*.json and render it via {t('namespace.key')}.`,
    });
  }

  function visit(node: ts.Node) {
    if (ts.isJsxText(node)) {
      const text = node.getText(sourceFile).trim();
      // Block any CJK characters or two-or-more consecutive English words as bare JSX text
      if (text && (/[\u4e00-\u9fa5]/.test(text) || /[A-Za-z]{2,}\s+[A-Za-z]{2,}/.test(text))) {
        report(node, 'I18N-01-HARDCODED-JSX-TEXT', text);
      }
    }

    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.arguments.length > 0 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      const objName = ts.isIdentifier(node.expression.expression) ? node.expression.expression.text : '';
      const methodName = node.expression.name.text;
      if (methodName === 'alert' && (objName === 'Alert' || objName === '')) {
        report(node.arguments[0], 'I18N-02-HARDCODED-ALERT', node.arguments[0].text);
      } else if (methodName === 'show' && objName === 'Toast') {
        report(node.arguments[0], 'I18N-02-HARDCODED-TOAST', node.arguments[0].text);
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return violations;
}

const IGNORED_I18N_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.expo', '__tests__', 'test']);

function collectTsxFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || IGNORED_I18N_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectTsxFiles(fullPath, out);
    } else if (entry.isFile() && /\.tsx$/.test(entry.name) && !/\.(test|spec)\.tsx$/.test(entry.name)) {
      out.push(fullPath);
    }
  }
  return out;
}

export function scanWorkspaceI18n(rootDir: string): I18nViolation[] {
  const roots = ['apps', 'src'].map((sub) => path.join(rootDir, sub)).filter((p) => fs.existsSync(p));
  const files: string[] = [];
  for (const r of roots) collectTsxFiles(r, files);
  const violations: I18nViolation[] = [];
  for (const file of files) {
    violations.push(...scanHardcodedI18nAST(file, fs.readFileSync(file, 'utf8')));
  }
  return violations;
}

function runSelfTest(): void {
  // Intentional CJK + English literals verify both CJK and multi-word Latin AST detection
  const sampleTsx = `
    export function EmptyCard() {
      Alert.alert('Operation failed, please retry');
      Toast.show('Save failed, please retry');
      return <View><Text>No species discovered yet</Text><Text>未知物种</Text><Text>{t('common.ok')}</Text></View>;
    }
  `;
  const astViolations = scanHardcodedI18nAST('EmptyCard.tsx', sampleTsx);
  const budgetViolations = checkLocaleVisualBudgets('locales/de.json', {
    'tabs.collection': 'Sammlung',
    'capture.button.save': 'In meine persönliche Natur-Sammlung speichern',
    'capture.primaryCta': 'In Sammlung speichern',
  });
  // Intentional CJK fixture verifies double-width visual unit counting (7 CJK chars = 14 > 12)
  const cjkBudgetViolations = checkLocaleVisualBudgets('locales/zh.json', {
    'tabs.collection': '我的自然标本馆',
  });

  if (astViolations.length !== 4) {
    console.error(`[FAIL] check-i18n AST self-test expected 4 violations (JSX Latin/CJK + Alert + Toast), got ${astViolations.length}`);
    process.exit(1);
  }
  if (budgetViolations.length !== 1 || budgetViolations[0].ruleId !== 'I18N-03-VISUAL-BUDGET-MEDIUM') {
    console.error('[FAIL] check-i18n visual budget self-test missed expected I18N-03-VISUAL-BUDGET-MEDIUM:', budgetViolations);
    process.exit(1);
  }
  if (cjkBudgetViolations.length !== 1 || cjkBudgetViolations[0].ruleId !== 'I18N-03-VISUAL-BUDGET-NARROW') {
    console.error('[FAIL] check-i18n CJK double-width budget self-test missed expected I18N-03-VISUAL-BUDGET-NARROW:', cjkBudgetViolations);
    process.exit(1);
  }
  console.log(
    '[PASS] check-i18n.ts self-test passed: blocked 4 hardcoded AST copy violations (JSX/Alert/Toast) and verified 12/22/32 Latin+CJK visual-width budgets.',
  );
}

const isMain = Boolean(
  process.argv[1] &&
    fs.existsSync(process.argv[1]) &&
    fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)),
);

if (isMain) {
  if (process.argv.includes('--self-test')) {
    runSelfTest();
  } else {
    const targetRoot = process.env.HARNESS_TARGET_ROOT || process.cwd();
    const violations = scanWorkspaceI18n(targetRoot);
    if (violations.length > 0) {
      for (const v of violations) {
        const rel = path.relative(targetRoot, v.file);
        console.error(`[${v.ruleId}] ${rel}:${v.line}\n  Hardcoded copy detected: "${v.rawText}"\n  Hint: ${v.remediation}`);
      }
      console.error(`i18n check failed with ${violations.length} violation(s).`);
      process.exit(1);
    }
    console.log(`[PASS] check-i18n.ts scan complete (${targetRoot}): 0 hardcoded copy violations.`);
  }
}
