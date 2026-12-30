#!/usr/bin/env node
/**
 * scripts/scaffold-context.ts — Full-stack module directory & header guardrail scaffolder.
 * Supports both server bounded contexts (--layer server) and client feature modules (--layer client).
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

export type ScaffoldLayer = 'server' | 'client';

const reservedNames = new Set([
  'app', 'components', 'db', 'features', 'i18n', 'lib', 'shared', 'theme', 'contracts', 'tooling',
]);

function buildServerFiles(normalized: string): [string, string][] {
  const withHeader = (rule: string, ...lines: string[]) =>
    [`// ${rule}`, ...(lines.length > 0 ? lines : ['export {};']), ''].join('\n');

  return [
    [
      'index.ts',
      withHeader(
        '[Public Entrypoint] External routes and sibling modules must import public symbols only from this file; deep internal imports are forbidden.',
        "export * from './domain/index';",
        "export * from './application/index';",
      ),
    ],
    ['domain/index.ts', withHeader('[Pure Domain Layer] Guardrail: 100% pure TypeScript with zero framework or database SDK imports; only shared contract types and pure helpers allowed.')],
    ['application/index.ts', withHeader('[Application Use-Case Layer] Guardrail: Depend only on inner Domain and abstract repository interfaces; never connect directly to database SDKs.')],
    ['infrastructure/index.ts', withHeader('[Infrastructure Adapter Layer] Guardrail: Sole boundary allowed to call database and external service SDKs; never leak raw driver errors inward.')],
    ['delivery/index.ts', withHeader('[Delivery Layer] Guardrail: Handle auth extraction, request validation, and response framing only; never write database queries inside controllers.')],
    ['README.md', `# Context: ${normalized}\n\n- Responsibility: Describe the core domain responsibility of this server context.\n- Public Entrypoint: External consumers must import only from ./index.ts; never expose infrastructure/ internals.\n`],
  ];
}

function buildClientFiles(normalized: string): [string, string][] {
  const withHeader = (rule: string, ...lines: string[]) =>
    [`// ${rule}`, ...(lines.length > 0 ? lines : ['export {};']), ''].join('\n');

  return [
    [
      'index.ts',
      withHeader(
        '[Public Entrypoint] Routes and sibling features must import public screens, components, and hooks only from this file; deep internal imports are forbidden.',
        "export * from './model/index';",
        "export * from './application/index';",
        "export * from './hooks/index';",
        "export * from './components/index';",
        "export * from './screens/index';",
      ),
    ],
    ['screens/index.ts', withHeader("[Layer 1 UI Screen] Guardrail: 1. Never call SQL/DB SDKs directly; 2. Never hardcode #hex colors (use theme tokens); 3. Never hardcode visible copy (use t('key')).")],
    ['components/index.ts', withHeader("[Layer 1 Presentational Components] Guardrail: Keep side-effect free; read colors via theme tokens and copy via t('key'); never call storage or network SDKs.")],
    ['hooks/index.ts', withHeader('[Layer 1 State Bindings] Guardrail: Bind state and invoke use cases only; never declare mutable top-level module caches or duplicate derived counts.')],
    ['model/index.ts', withHeader('[Layer 2 Pure Model] Guardrail: 100% pure TypeScript; never import UI component libraries, local storage, or network SDKs.')],
    ['application/index.ts', withHeader('[Layer 2 Application Use Cases] Guardrail: Orchestrate workflows against abstract storage/API interfaces for fast headless unit tests.')],
    ['data/index.ts', withHeader('[Layer 3 Data Adapter] Guardrail: Sole external I/O boundary encapsulating local storage, device permissions, and remote API calls.')],
    ['README.md', `# Feature: ${normalized}\n\n- Responsibility: Describe the core user-facing responsibility of this client feature.\n- Upstream Baselines: Link the corresponding screen PRD, interactive HTML canvas anchor, and screen TRD.\n- Public Entrypoint: Export public APIs only via ./index.ts; never expose data/ internals.\n`],
  ];
}

export function generateModuleScaffold(
  rawName: string,
  baseRoot = process.env.HARNESS_TARGET_ROOT || process.cwd(),
  layer: ScaffoldLayer = 'server',
): string[] {
  const normalized = (rawName || '').trim().toLowerCase();
  if (!/^[a-z][a-z0-9-]*$/.test(normalized) || reservedNames.has(normalized)) {
    throw new Error('[INVALID-ARG] Provide a valid non-reserved kebab-case module name, e.g.: npm run generate:context -- capture --layer client');
  }
  if (layer !== 'server' && layer !== 'client') {
    throw new Error(`[INVALID-ARG] --layer only supports "server" or "client", received: ${String(layer)}`);
  }

  const rootSegment = layer === 'client' ? 'src/features' : 'src/contexts';
  const moduleDir = path.resolve(baseRoot, rootSegment, normalized);
  if (fs.existsSync(moduleDir)) {
    throw new Error(`[SCAFFOLD-EXISTS] Module directory already exists: ${moduleDir}`);
  }

  const filesToWrite = layer === 'client' ? buildClientFiles(normalized) : buildServerFiles(normalized);
  for (const [relPath, content] of filesToWrite) {
    const filePath = path.join(moduleDir, relPath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content, 'utf8');
  }

  return filesToWrite.map(([relPath]) => path.relative(baseRoot, path.join(moduleDir, relPath)));
}

export function parseCliArgs(argv: string[]): { name: string; layer: ScaffoldLayer } {
  let layer: ScaffoldLayer = 'server';
  const positional: string[] = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--layer') {
      const val = argv[i + 1];
      if (val !== 'server' && val !== 'client') {
        throw new Error(`[INVALID-ARG] --layer only supports "server" or "client", received: ${String(val)}`);
      }
      layer = val;
      i += 1;
    } else if (arg.startsWith('--layer=')) {
      const val = arg.slice('--layer='.length);
      if (val !== 'server' && val !== 'client') {
        throw new Error(`[INVALID-ARG] --layer only supports "server" or "client", received: ${val}`);
      }
      layer = val;
    } else if (arg.startsWith('--')) {
      throw new Error(`[INVALID-ARG] Unsupported option "${arg}"; only --layer server|client and --self-test are supported`);
    } else {
      positional.push(arg);
    }
  }

  return { name: positional[0] || '', layer };
}

const isMain = Boolean(
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url),
);

if (isMain) {
  if (process.argv.includes('--self-test')) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-scaffold-'));
    try {
      const serverCreated = generateModuleScaffold('discoveries', tmpDir, 'server');
      if (serverCreated.length !== 6) {
        throw new Error(`Expected 6 server scaffold files, got ${serverCreated.length}`);
      }
      const serverIndex = fs.readFileSync(path.join(tmpDir, 'src/contexts/discoveries/index.ts'), 'utf8');
      if (serverIndex.includes('infrastructure')) {
        throw new Error('Server index.ts must not export infrastructure/ internals!');
      }
      const clientCreated = generateModuleScaffold('capture', tmpDir, 'client');
      if (clientCreated.length !== 8) {
        throw new Error(`Expected 8 client scaffold files, got ${clientCreated.length}`);
      }
      for (const relPath of [...serverCreated, ...clientCreated]) {
        const absPath = path.join(tmpDir, relPath);
        if (!fs.existsSync(absPath)) {
          throw new Error(`Expected scaffold file to exist: ${absPath}`);
        }
      }
      const parsedEq = parseCliArgs(['capture', '--layer=client']);
      if (parsedEq.name !== 'capture' || parsedEq.layer !== 'client') {
        throw new Error(`Expected --layer=client to parse properly, got ${JSON.stringify(parsedEq)}`);
      }
      let unknownFlagBlocked = false;
      try {
        parseCliArgs(['capture', '--layr', 'client']);
      } catch (err: unknown) {
        unknownFlagBlocked = err instanceof Error && err.message.includes('[INVALID-ARG]');
      }
      if (!unknownFlagBlocked) {
        throw new Error('Unknown flag --layr was not rejected with [INVALID-ARG]!');
      }
      let reservedBlocked = false;
      try {
        generateModuleScaffold('app', tmpDir, 'server');
      } catch (err: unknown) {
        reservedBlocked = err instanceof Error && err.message.includes('[INVALID-ARG]');
      }
      if (!reservedBlocked) {
        throw new Error("Reserved module name 'app' was not blocked with [INVALID-ARG]!");
      }
      console.log('[PASS] scaffold-context self-test: server (6 files) & client (8 files) scaffolds, --layer=client, and flag/reserved guards verified.');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  } else {
    try {
      const { name, layer } = parseCliArgs(process.argv.slice(2));
      const created = generateModuleScaffold(name, undefined, layer);
      console.log(`Module '${name}' (${layer}) generated:\n${created.map((f) => `  + ${f}`).join('\n')}`);
    } catch (err: unknown) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    }
  }
}
