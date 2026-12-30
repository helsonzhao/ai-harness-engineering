#!/usr/bin/env tsx
/**
 * packages/tooling/src/arch-check.ts — TypeScript AST-based full-stack architecture boundary and state checker.
 * Supports both client `features/<name>/{screens,components,hooks,model,application,data}`
 * and server `contexts/<name>/{delivery,domain,application,infrastructure,repositories}` topologies:
 * 1. ARCH-01: UI/delivery and pure business logic layers must not directly import low-level I/O SDKs (react-native-appwrite / axios / expo-sqlite, etc.).
 * 2. ARCH-02: Pure business logic layers (model / domain / application) must not import UI or platform frameworks (react / react-native / expo-* / zustand).
 * 3. ARCH-03: Cross-module imports must not penetrate private subdirectories (must import via target module's root index.ts).
 * 4. STATE-01: Business modules must not declare mutable top-level variables (let/var) to prevent cross-account state leakage.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ts from 'typescript';

export interface ArchViolation {
  file: string;
  line: number;
  ruleId: string;
  message: string;
  remediation: string;
}

const FORBIDDEN_IO_SDKS = new Set([
  'react-native-appwrite',
  'node-appwrite',
  '@supabase/supabase-js',
  'firebase/firestore',
  'axios',
  'expo-sqlite',
]);

const FORBIDDEN_DOMAIN_IMPORTS = new Set([
  'react',
  'react-native',
  'zustand',
  'redux',
]);

const PRIVATE_SUBLAYERS = new Set([
  'screens',
  'components',
  'hooks',
  'ui',
  'model',
  'application',
  'data',
  'delivery',
  'domain',
  'infrastructure',
  'repositories',
]);

function detectModuleScope(normalizedPath: string): { kind: 'features' | 'contexts'; name: string } | null {
  const m = normalizedPath.match(/\/(features|contexts)\/([^/]+)\//);
  if (!m) return null;
  return { kind: m[1] as 'features' | 'contexts', name: m[2] };
}

export function analyzeArchitectureAST(filePath: string, sourceText: string): ArchViolation[] {
  const violations: ArchViolation[] = [];
  const normalizedPath = filePath.replace(/\\/g, '/');
  const isUiLayer =
    normalizedPath.includes('/src/app/') ||
    normalizedPath.includes('/src/components/') ||
    /\/(features|contexts)\/[^/]+\/(screens|components|hooks|ui|delivery)\//.test(normalizedPath);
  const isDomainLayer =
    /\/(features|contexts)\/[^/]+\/(model|domain|application)\//.test(normalizedPath);
  const isTestFile =
    normalizedPath.includes('__tests__') ||
    normalizedPath.endsWith('.test.ts') ||
    normalizedPath.endsWith('.test.tsx') ||
    normalizedPath.endsWith('.spec.ts');
  const currentScope = detectModuleScope(normalizedPath);

  const sourceFile = ts.createSourceFile(
    filePath,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

  function report(node: ts.Node, ruleId: string, message: string, remediation: string): void {
    const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    violations.push({
      file: normalizedPath,
      line: line + 1,
      ruleId,
      message,
      remediation,
    });
  }

  function checkCrossModuleDeepImport(node: ts.Node, spec: string): void {
    const aliasMatch = spec.match(/^(?:@\/|~\/)?(?:src\/)?(features|contexts)\/([^/]+)\/(.+)$/);
    if (aliasMatch) {
      const targetKind = aliasMatch[1] as 'features' | 'contexts';
      const targetName = aliasMatch[2];
      const rest = aliasMatch[3].replace(/(?:^|\/)index(?:\.(?:ts|tsx|js))?$/, '');
      if (
        rest &&
        (!currentScope || currentScope.kind !== targetKind || currentScope.name !== targetName)
      ) {
        report(
          node,
          'ARCH-03-DEEP-CONTEXT-IMPORT',
          `Cross-module deep import of private internal path "${spec}" is forbidden`,
          `Import via the target module's single public entrypoint instead: import { ... } from '@/${targetKind}/${targetName}';`,
        );
      }
      return;
    }

    if (spec.startsWith('../') || spec.startsWith('./')) {
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(normalizedPath), spec));
      const targetScope = detectModuleScope(`${resolved}/`);
      if (
        targetScope &&
        (!currentScope || targetScope.kind !== currentScope.kind || targetScope.name !== currentScope.name)
      ) {
        const afterMod = resolved.split(`/${targetScope.kind}/${targetScope.name}/`)[1] || '';
        const firstSeg = afterMod.split('/')[0]?.replace(/\.(?:ts|tsx|js)$/, '') || '';
        if (firstSeg && firstSeg !== 'index' && (PRIVATE_SUBLAYERS.has(firstSeg) || afterMod.includes('/'))) {
          report(
            node,
            'ARCH-03-DEEP-CONTEXT-IMPORT',
            `Cross-module relative deep import of internal implementation "${spec}" is forbidden`,
            `Import public symbols via the target module's root entrypoint ${targetScope.name}/index.ts.`,
          );
        }
      }
    }
  }

  function visit(node: ts.Node): void {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const spec = node.moduleSpecifier.text;

      if ((isUiLayer || isDomainLayer) && FORBIDDEN_IO_SDKS.has(spec)) {
        const adapterDir = currentScope?.kind === 'features' ? 'data/' : 'infrastructure/ (or repositories/)';
        report(
          node,
          'ARCH-01-FORBIDDEN-IO-SDK',
          `Direct import of low-level I/O SDK "${spec}" is forbidden in UI or pure business logic layers`,
          `Move external I/O operations into this module's ${adapterDir} data adapter layer (see ARCHITECTURE.md ARCH-01).`,
        );
      } else if (isDomainLayer && (FORBIDDEN_DOMAIN_IMPORTS.has(spec) || spec.startsWith('expo-'))) {
        report(
          node,
          'ARCH-02-IMPURE-DOMAIN',
          `Pure business logic layers must stay 100% framework-free TypeScript; forbidden import "${spec}" detected`,
          `Remove UI or platform framework dependencies so model/ and domain/ run fast unit tests without external runtimes.`,
        );
      }

      checkCrossModuleDeepImport(node, spec);
    }

    if (!isTestFile && ts.isVariableStatement(node) && node.parent === sourceFile) {
      const flags = node.declarationList.flags;
      const isConst = (flags & ts.NodeFlags.Const) !== 0;
      if (!isConst) {
        report(
          node,
          'STATE-01-MODULE-MUTABLE-VAR',
          `Mutable top-level variable (let/var) is forbidden in business modules to prevent state leakage across account switches or concurrent requests`,
          `Consolidate mutable state into a resettable state container or scoped repository instance (see ARCHITECTURE.md SSOT state rules).`,
        );
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return violations;
}

const IGNORED_WALK_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.expo', '__tests__', 'test']);

function collectSourceFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || IGNORED_WALK_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectSourceFiles(fullPath, out);
    } else if (
      entry.isFile() &&
      /\.(ts|tsx)$/.test(entry.name) &&
      !/\.(test|spec|d)\.(ts|tsx)$/.test(entry.name)
    ) {
      out.push(fullPath);
    }
  }
  return out;
}

export function scanWorkspaceArchitecture(rootDir: string): ArchViolation[] {
  const roots = ['apps', 'src'].map((sub) => path.join(rootDir, sub)).filter((p) => fs.existsSync(p));
  const files: string[] = [];
  for (const r of roots) collectSourceFiles(r, files);
  const violations: ArchViolation[] = [];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    violations.push(...analyzeArchitectureAST(file, content));
  }
  return violations;
}

function runSelfTest(): void {
  const serverBadSample = `
    import { Databases } from 'node-appwrite';
    import { internalRepo } from '@/contexts/account/infrastructure/InternalRepo';
    let leakedGlobalToken = 'abc';
  `;
  const serverFound = analyzeArchitectureAST(
    '/project/apps/server/src/contexts/discoveries/domain/BadPolicy.ts',
    serverBadSample,
  );
  if (serverFound.length !== 3) {
    console.error(`[FAIL] arch-check server topology self-test expected 3 violations, got ${serverFound.length}`);
    process.exit(1);
  }

  const clientBadSample = `
    import * as SQLite from 'expo-sqlite';
    import { View } from 'react-native';
    import { rawCard } from '../../collection/components/PrivateSpeciesCard';
    import { leakedServerFn } from '@/contexts/capture/domain/ServerOnly';
    import { allowedEntry } from '@/features/collection/index.ts';
  `;
  const clientFound = analyzeArchitectureAST(
    '/project/apps/mobile/src/features/capture/model/captureDraft.ts',
    clientBadSample,
  );
  if (clientFound.length !== 4) {
    console.error(`[FAIL] arch-check client features topology self-test expected 4 violations, got ${clientFound.length}`);
    process.exit(1);
  }

  const appEntryBadSample = `
    import { sqliteRepo } from '../features/collection/data/sqliteRepo';
    import { collectionPublic } from '../features/collection';
  `;
  const appEntryFound = analyzeArchitectureAST(
    '/project/apps/mobile/src/app/index.tsx',
    appEntryBadSample,
  );
  if (appEntryFound.length !== 1 || appEntryFound[0].ruleId !== 'ARCH-03-DEEP-CONTEXT-IMPORT') {
    console.error(`[FAIL] arch-check route entry relative deep-import self-test expected 1 ARCH-03 violation, got ${appEntryFound.length}`);
    process.exit(1);
  }

  const rootAppBadSample = `
    import { sqliteRepo } from './features/collection/data/sqliteRepo';
    import { collectionPublic } from './features/collection';
  `;
  const rootAppFound = analyzeArchitectureAST(
    '/project/apps/mobile/src/App.tsx',
    rootAppBadSample,
  );
  if (rootAppFound.length !== 1 || rootAppFound[0].ruleId !== 'ARCH-03-DEEP-CONTEXT-IMPORT') {
    console.error(`[FAIL] arch-check root entry ./ relative deep-import self-test expected 1 ARCH-03 violation, got ${rootAppFound.length}`);
    process.exit(1);
  }

  const intraModuleOkSample = `
    import { helper } from './helper';
  `;
  const intraModuleFound = analyzeArchitectureAST(
    '/project/apps/mobile/src/features/collection/application/getSpecies.ts',
    intraModuleOkSample,
  );
  if (intraModuleFound.length !== 0) {
    console.error(`[FAIL] arch-check intra-module ./ relative import false positive: ${intraModuleFound.length}`);
    process.exit(1);
  }

  console.log('[PASS] arch-check.ts AST self-test passed: client features/ and server contexts/ layer boundaries verified.');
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
    const violations = scanWorkspaceArchitecture(targetRoot);
    if (violations.length > 0) {
      for (const v of violations) {
        const rel = path.relative(targetRoot, v.file);
        console.error(`[${v.ruleId}] ${rel}:${v.line}\n  ${v.message}\n  Hint: ${v.remediation}`);
      }
      console.error(`Architecture check failed with ${violations.length} violation(s).`);
      process.exit(1);
    }
    console.log(`[PASS] arch-check.ts scan complete (${targetRoot}): 0 boundary violations.`);
  }
}
