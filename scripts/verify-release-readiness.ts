#!/usr/bin/env node
/**
 * scripts/verify-release-readiness.ts — Zero-dependency pre-release commercial readiness gate.
 * Verifies production HTTPS URLs, test key prefixes, opaque PNG app icons (direct IHDR/tRNS byte inspection),
 * legal webpage links, personal developer account category/claim redlines, and forbidden permissions.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

export type DeveloperAccountType = 'personal' | 'organization';

export interface ReleaseReadinessManifest {
  readonly env: Readonly<Record<string, string>>;
  readonly legalUrls: {
    readonly privacyUrl?: string;
    readonly termsUrl?: string;
    readonly supportUrl?: string;
    readonly deleteAccountUrl?: string;
  };
  readonly appIconPath?: string;
  readonly requireSquare1024?: boolean;
  readonly accountType?: DeveloperAccountType;
  readonly primaryCategory?: string;
  readonly allowedPersonalCategories?: readonly string[];
  readonly declaredContentClaims?: readonly string[];
  readonly forbiddenContentClaims?: readonly string[];
  readonly declaredPermissions?: readonly string[];
  readonly forbiddenPermissions?: readonly string[];
}

export interface ReleaseCheckViolation {
  readonly code: string;
  readonly message: string;
  readonly remediation: string;
}

export const DEFAULT_ALLOWED_PERSONAL_CATEGORIES: readonly string[] = [
  'Education',
  'Reference',
  'Lifestyle',
  'Productivity',
  'Utilities',
  'Photo & Video',
  'Entertainment',
  'Social Networking',
  'Travel',
  'Weather',
  'Books',
];

export const DEFAULT_PERSONAL_FORBIDDEN_CLAIMS: readonly string[] = [
  'clinical_medical_advice',
  'edibility_guarantee',
  'prescription_management',
  'regulated_financial_lending',
];

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '10.0.2.2', '::1', '[::1]']);
const TEST_KEY_REGEX = /^(?:test_|pk_test_|sk_test_|sandbox_|demo_|replace_me|changeme)/i;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((item) => typeof item === 'string');
}

export function isValidPublicHttpsUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || !u.hostname) return false;
    const host = u.hostname.toLowerCase();
    if (LOOPBACK_HOSTS.has(host) || host.endsWith('.local')) return false;
    return true;
  } catch {
    return false;
  }
}

export function parseReleaseManifest(raw: unknown): ReleaseReadinessManifest {
  if (!isPlainObject(raw)) {
    throw new Error('Invalid release manifest: root value must be a JSON object.');
  }
  if (!isPlainObject(raw.env)) {
    throw new Error('Invalid release manifest: "env" must be an object of string values.');
  }
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw.env)) {
    if (typeof v !== 'string') {
      throw new Error(`Invalid release manifest: env.${k} must be a string.`);
    }
    env[k] = v;
  }

  if (!isPlainObject(raw.legalUrls)) {
    throw new Error('Invalid release manifest: "legalUrls" must be an object.');
  }
  const legalUrls: Record<string, string> = {};
  for (const field of ['privacyUrl', 'termsUrl', 'supportUrl', 'deleteAccountUrl'] as const) {
    if (raw.legalUrls[field] !== undefined) {
      if (typeof raw.legalUrls[field] !== 'string') {
        throw new Error(`Invalid release manifest: legalUrls.${field} must be a string.`);
      }
      legalUrls[field] = raw.legalUrls[field] as string;
    }
  }

  if (raw.appIconPath !== undefined && typeof raw.appIconPath !== 'string') {
    throw new Error('Invalid release manifest: "appIconPath" must be a string.');
  }
  if (raw.requireSquare1024 !== undefined && typeof raw.requireSquare1024 !== 'boolean') {
    throw new Error('Invalid release manifest: "requireSquare1024" must be a boolean.');
  }
  if (raw.accountType !== undefined && raw.accountType !== 'personal' && raw.accountType !== 'organization') {
    throw new Error('Invalid release manifest: "accountType" must be "personal" or "organization".');
  }
  if (
    raw.primaryCategory !== undefined &&
    (typeof raw.primaryCategory !== 'string' || raw.primaryCategory.trim().length === 0)
  ) {
    throw new Error('Invalid release manifest: "primaryCategory" must be a non-empty string.');
  }
  if (raw.allowedPersonalCategories !== undefined && !isStringArray(raw.allowedPersonalCategories)) {
    throw new Error('Invalid release manifest: "allowedPersonalCategories" must be a string[].');
  }
  if (raw.declaredContentClaims !== undefined && !isStringArray(raw.declaredContentClaims)) {
    throw new Error('Invalid release manifest: "declaredContentClaims" must be a string[].');
  }
  if (raw.forbiddenContentClaims !== undefined && !isStringArray(raw.forbiddenContentClaims)) {
    throw new Error('Invalid release manifest: "forbiddenContentClaims" must be a string[].');
  }
  if (raw.declaredPermissions !== undefined && !isStringArray(raw.declaredPermissions)) {
    throw new Error('Invalid release manifest: "declaredPermissions" must be a string[].');
  }
  if (raw.forbiddenPermissions !== undefined && !isStringArray(raw.forbiddenPermissions)) {
    throw new Error('Invalid release manifest: "forbiddenPermissions" must be a string[].');
  }

  return {
    env,
    legalUrls,
    appIconPath: raw.appIconPath as string | undefined,
    requireSquare1024: raw.requireSquare1024 as boolean | undefined,
    accountType: raw.accountType as DeveloperAccountType | undefined,
    primaryCategory: raw.primaryCategory as string | undefined,
    allowedPersonalCategories: raw.allowedPersonalCategories as string[] | undefined,
    declaredContentClaims: raw.declaredContentClaims as string[] | undefined,
    forbiddenContentClaims: raw.forbiddenContentClaims as string[] | undefined,
    declaredPermissions: raw.declaredPermissions as string[] | undefined,
    forbiddenPermissions: raw.forbiddenPermissions as string[] | undefined,
  };
}

export function inspectPngHeader(
  iconAbsPath: string,
): { width: number; height: number; colorType: number; hasTrns: boolean; hasAlpha: boolean } {
  const buf = fs.readFileSync(iconAbsPath);
  if (buf.length < 33 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error('File is not a valid PNG image');
  }
  const ihdrLen = buf.readUInt32BE(8);
  const chunkType = buf.subarray(12, 16).toString('ascii');
  if (ihdrLen !== 13 || chunkType !== 'IHDR') {
    throw new Error(`Expected 13-byte IHDR chunk first, got "${chunkType}" (${ihdrLen} bytes)`);
  }
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const colorType = buf[25];

  // Scan PNG chunks up to IDAT/IEND to detect tRNS transparency chunks in indexed-color PNGs
  let hasTrns = false;
  let offset = 8;
  while (offset + 12 <= buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    if (type === 'tRNS') {
      hasTrns = true;
      break;
    }
    if (type === 'IDAT' || type === 'IEND') {
      break;
    }
    const nextOffset = offset + 12 + len;
    if (nextOffset <= offset) break;
    offset = nextOffset;
  }

  // PNG colorType: 4 = Grayscale+Alpha, 6 = Truecolour+Alpha (RGBA)
  const hasAlpha = colorType === 4 || colorType === 6 || hasTrns;
  return { width, height, colorType, hasTrns, hasAlpha };
}

export function verifyReleaseReadiness(
  manifest: ReleaseReadinessManifest,
  baseDir: string,
): ReleaseCheckViolation[] {
  const violations: ReleaseCheckViolation[] = [];

  for (const [key, value] of Object.entries(manifest.env)) {
    const trimmed = value.trim();
    if (!trimmed) {
      violations.push({
        code: 'PROD-ENV-EMPTY',
        message: `Production environment variable "${key}" is empty`,
        remediation: `Inject a valid production value for ${key}; never ship with empty production env vars.`,
      });
      continue;
    }
    if (/URL|ENDPOINT|HOST|ORIGIN/i.test(key) && !isValidPublicHttpsUrl(trimmed)) {
      violations.push({
        code: 'PROD-ENV-URL',
        message: `Production endpoint "${key}=${trimmed}" is not a valid public HTTPS domain (or points to localhost/loopback)`,
        remediation: 'Switch production configuration to a public HTTPS domain before building.',
      });
    }
    if (/KEY|TOKEN|SECRET|CLIENT_ID/i.test(key) && TEST_KEY_REGEX.test(trimmed)) {
      violations.push({
        code: 'PROD-ENV-TEST-KEY',
        message: `Production credential "${key}" uses a test prefix or placeholder value`,
        remediation: 'Replace test_/sandbox_ credentials with live production keys before release.',
      });
    }
  }

  for (const field of ['privacyUrl', 'termsUrl', 'supportUrl'] as const) {
    const url = manifest.legalUrls[field]?.trim() ?? '';
    if (!isValidPublicHttpsUrl(url)) {
      violations.push({
        code: 'LEGAL-URL-INVALID',
        message: `Legal page "${field}" is missing or not a public HTTPS URL (got: "${url}")`,
        remediation: 'Deploy publicly accessible HTTPS legal pages and update the release manifest.',
      });
    }
  }

  if (manifest.legalUrls.deleteAccountUrl !== undefined) {
    const delUrl = manifest.legalUrls.deleteAccountUrl.trim();
    if (!isValidPublicHttpsUrl(delUrl)) {
      violations.push({
        code: 'LEGAL-URL-INVALID',
        message: `Legal page "deleteAccountUrl" is not a public HTTPS URL (got: "${delUrl}")`,
        remediation: 'Configure the account-deletion guidance URL as a publicly accessible HTTPS link.',
      });
    }
  }

  if (manifest.appIconPath) {
    const absIcon = path.resolve(baseDir, manifest.appIconPath);
    if (!fs.existsSync(absIcon) || !fs.statSync(absIcon).isFile()) {
      violations.push({
        code: 'ICON-MISSING',
        message: `App icon file not found: ${manifest.appIconPath}`,
        remediation: 'Verify appIconPath and supply an opaque 24-bit RGB PNG app icon.',
      });
    } else {
      try {
        const info = inspectPngHeader(absIcon);
        if (info.hasAlpha) {
          violations.push({
            code: 'ICON-ALPHA-CHANNEL',
            message: `App icon "${manifest.appIconPath}" contains transparency (colorType=${info.colorType}, tRNS=${info.hasTrns})`,
            remediation: 'Flatten the app icon into an opaque 24-bit RGB PNG (colorType=2) with no alpha channel or tRNS chunk to prevent store rejection.',
          });
        }
        if (manifest.requireSquare1024 && (info.width !== 1024 || info.height !== 1024)) {
          violations.push({
            code: 'ICON-DIMENSIONS',
            message: `App icon dimensions are ${info.width}x${info.height}, expected 1024x1024`,
            remediation: 'Export an exact 1024x1024 px master app icon.',
          });
        }
      } catch (err: unknown) {
        violations.push({
          code: 'ICON-INVALID-PNG',
          message: `Failed to parse app icon PNG: ${err instanceof Error ? err.message : String(err)}`,
          remediation: 'Ensure the app icon is a valid, uncorrupted PNG file.',
        });
      }
    }
  }

  if (manifest.accountType === 'personal' && manifest.primaryCategory !== undefined) {
    const allowedCategories = new Set(
      (manifest.allowedPersonalCategories ?? DEFAULT_ALLOWED_PERSONAL_CATEGORIES).map((c) => c.trim().toLowerCase()),
    );
    if (!allowedCategories.has(manifest.primaryCategory.trim().toLowerCase())) {
      violations.push({
        code: 'ACCOUNT-CATEGORY-RESTRICTED',
        message: `Personal developer accounts cannot declare regulated or high-risk store category: "${manifest.primaryCategory}"`,
        remediation:
          'Restrict primaryCategory to the personal-account allowlist (e.g. Education / Reference / Lifestyle), or transfer to a verified organization developer account.',
      });
    }
  }

  const forbiddenClaims = new Set(
    [
      ...(manifest.forbiddenContentClaims ?? []),
      ...(manifest.accountType === 'personal' ? DEFAULT_PERSONAL_FORBIDDEN_CLAIMS : []),
    ].map((c) => c.trim().toLowerCase()),
  );
  for (const claim of manifest.declaredContentClaims ?? []) {
    if (forbiddenClaims.has(claim.trim().toLowerCase())) {
      violations.push({
        code: 'ACCOUNT-DECLARATION-RESTRICTED',
        message: `Restricted sensitive feature or compliance claim detected: "${claim}"`,
        remediation:
          'Remove claims outside your account qualification and educational scope (e.g. clinical advice or edibility guarantees) to protect sibling apps under the same developer account.',
      });
    }
  }

  const forbidden = new Set(manifest.forbiddenPermissions ?? []);
  for (const perm of manifest.declaredPermissions ?? []) {
    if (forbidden.has(perm)) {
      violations.push({
        code: 'PERMISSION-FORBIDDEN',
        message: `Unauthorized or unnecessary system permission declared: "${perm}"`,
        remediation: 'Remove unused sensitive permissions to prevent app-store review rejection.',
      });
    }
  }

  return violations;
}

function createMinimalPng(width: number, height: number, colorType: number, includeTrns = false): Buffer {
  const ihdr = Buffer.alloc(25);
  ihdr.writeUInt32BE(13, 0);
  ihdr.write('IHDR', 4, 'ascii');
  ihdr.writeUInt32BE(width, 8);
  ihdr.writeUInt32BE(height, 12);
  ihdr[16] = 8;
  ihdr[17] = colorType;

  const chunks: Buffer[] = [PNG_SIGNATURE, ihdr];
  if (includeTrns) {
    const trns = Buffer.alloc(13);
    trns.writeUInt32BE(1, 0);
    trns.write('tRNS', 4, 'ascii');
    trns[8] = 0x00;
    chunks.push(trns);
  }
  const iend = Buffer.alloc(12);
  iend.writeUInt32BE(0, 0);
  iend.write('IEND', 4, 'ascii');
  chunks.push(iend);
  return Buffer.concat(chunks);
}

export function resolveConfigArg(argv: string[]): string {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--config') {
      const next = argv[i + 1];
      if (!next || next.startsWith('-')) {
        throw new Error('Option --config requires a manifest file path.');
      }
      return next;
    }
    if (arg.startsWith('--config=')) {
      const val = arg.slice('--config='.length);
      if (!val || val.startsWith('-')) {
        throw new Error('Option --config= requires a non-empty manifest file path.');
      }
      return val;
    }
    if (arg.startsWith('-')) {
      throw new Error(`Unsupported option "${arg}".`);
    }
  }
  return 'release-readiness.json';
}

function isExecutedDirectly(metaUrl: string): boolean {
  if (!process.argv[1]) return false;
  const invoked = path.resolve(process.argv[1]);
  const current = fileURLToPath(metaUrl);
  try {
    return fs.realpathSync(invoked) === fs.realpathSync(current);
  } catch {
    return invoked === current;
  }
}

const isMain = isExecutedDirectly(import.meta.url);

if (isMain) {
  if (process.argv.includes('--self-test')) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-readiness-'));
    try {
      const rgbaIcon = path.join(tmpDir, 'icon-rgba.png');
      const trnsIcon = path.join(tmpDir, 'icon-trns.png');
      const rgbIcon = path.join(tmpDir, 'icon-rgb.png');
      fs.writeFileSync(rgbaIcon, createMinimalPng(1024, 1024, 6));
      fs.writeFileSync(trnsIcon, createMinimalPng(1024, 1024, 3, true));
      fs.writeFileSync(rgbIcon, createMinimalPng(1024, 1024, 2));

      const badViolations = verifyReleaseReadiness(
        parseReleaseManifest({
          env: { API_BASE_URL: 'https://[::1]/api', IAP_PUBLIC_KEY: 'test_pk_123' },
          legalUrls: {
            privacyUrl: 'https://legal.example.app/privacy',
            termsUrl: 'https://',
            supportUrl: 'https://legal.example.app/support',
            deleteAccountUrl: 'http://localhost/delete',
          },
          appIconPath: 'icon-rgba.png',
          requireSquare1024: true,
          declaredPermissions: ['NSCameraUsageDescription', 'NSMotionUsageDescription'],
          forbiddenPermissions: ['NSMotionUsageDescription'],
        }),
        tmpDir,
      );

      const codes = new Set(badViolations.map((v) => v.code));
      for (const expected of ['PROD-ENV-URL', 'PROD-ENV-TEST-KEY', 'LEGAL-URL-INVALID', 'ICON-ALPHA-CHANNEL', 'PERMISSION-FORBIDDEN']) {
        if (!codes.has(expected)) {
          throw new Error(`Expected violation ${expected}, got ${JSON.stringify(badViolations)}`);
        }
      }

      // Verify indexed-color PNG with tRNS transparency chunk is also blocked
      const trnsViolations = verifyReleaseReadiness(
        parseReleaseManifest({
          env: { API_BASE_URL: 'https://api.example.app' },
          legalUrls: {
            privacyUrl: 'https://legal.example.app/privacy',
            termsUrl: 'https://legal.example.app/terms',
            supportUrl: 'https://legal.example.app/support',
          },
          appIconPath: 'icon-trns.png',
        }),
        tmpDir,
      );
      if (trnsViolations.length !== 1 || trnsViolations[0].code !== 'ICON-ALPHA-CHANNEL') {
        throw new Error(`Expected tRNS chunk to trigger ICON-ALPHA-CHANNEL, got ${JSON.stringify(trnsViolations)}`);
      }

      // Verify personal developer account category and sensitive claim redline locks
      const personalAccountViolations = verifyReleaseReadiness(
        parseReleaseManifest({
          env: { API_BASE_URL: 'https://api.example.app' },
          legalUrls: {
            privacyUrl: 'https://legal.example.app/privacy',
            termsUrl: 'https://legal.example.app/terms',
            supportUrl: 'https://legal.example.app/support',
          },
          accountType: 'personal',
          primaryCategory: 'Medical',
          declaredContentClaims: ['edibility_guarantee'],
        }),
        tmpDir,
      );
      const personalCodes = new Set(personalAccountViolations.map((v) => v.code));
      for (const expected of ['ACCOUNT-CATEGORY-RESTRICTED', 'ACCOUNT-DECLARATION-RESTRICTED']) {
        if (!personalCodes.has(expected)) {
          throw new Error(
            `Expected personal account violation ${expected}, got ${JSON.stringify(personalAccountViolations)}`,
          );
        }
      }

      // Verify malformed JSON root types and invalid fields are rejected by parseReleaseManifest
      for (const invalidInput of [
        null,
        [],
        { env: 'bad', legalUrls: {} },
        { env: {}, legalUrls: { privacyUrl: 123 } },
        { env: {}, legalUrls: {}, accountType: 'enterprise' },
        { env: {}, legalUrls: {}, primaryCategory: '   ' },
        { env: {}, legalUrls: {}, allowedPersonalCategories: [123] },
        { env: {}, legalUrls: {}, declaredContentClaims: 'not-an-array' },
        { env: {}, legalUrls: {}, forbiddenContentClaims: [false] },
      ]) {
        let rejected = false;
        try {
          parseReleaseManifest(invalidInput);
        } catch {
          rejected = true;
        }
        if (!rejected) {
          throw new Error(`parseReleaseManifest failed to reject invalid input: ${JSON.stringify(invalidInput)}`);
        }
      }

      // Verify bare --config without path argument is rejected
      let missingConfigRejected = false;
      try {
        resolveConfigArg(['--config']);
      } catch {
        missingConfigRejected = true;
      }
      if (!missingConfigRejected) {
        throw new Error('resolveConfigArg did not reject bare --config flag');
      }

      const goodViolations = verifyReleaseReadiness(
        parseReleaseManifest({
          env: { API_BASE_URL: 'https://api.example.app', IAP_PUBLIC_KEY: 'appl_live_key_9981' },
          legalUrls: {
            privacyUrl: 'https://legal.example.app/privacy',
            termsUrl: 'https://legal.example.app/terms',
            supportUrl: 'https://legal.example.app/support',
            deleteAccountUrl: 'https://legal.example.app/delete-account',
          },
          appIconPath: 'icon-rgb.png',
          requireSquare1024: true,
          accountType: 'personal',
          primaryCategory: 'Education',
          allowedPersonalCategories: ['Education', 'Reference', 'Lifestyle'],
          declaredContentClaims: ['nature_observation_education'],
          forbiddenContentClaims: ['clinical_medical_advice', 'edibility_guarantee'],
          declaredPermissions: ['NSCameraUsageDescription'],
          forbiddenPermissions: ['NSMotionUsageDescription'],
        }),
        tmpDir,
      );
      if (goodViolations.length !== 0) {
        throw new Error(`Expected 0 violations on valid release manifest, got ${JSON.stringify(goodViolations)}`);
      }

      console.log(
        '[PASS] verify-release-readiness self-test: prod env, PNG alpha/tRNS, URLs, personal-account category/claim locks, schema validation, and CLI args verified.',
      );
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  } else {
    try {
      const cfgArg = resolveConfigArg(process.argv.slice(2));
      const cfgPath = path.resolve(process.cwd(), cfgArg);
      if (!fs.existsSync(cfgPath) || !fs.statSync(cfgPath).isFile()) {
        console.error(`Usage: node scripts/verify-release-readiness.ts --config <manifest.json> | --self-test\nMissing manifest file: ${cfgPath}`);
        process.exit(1);
      }
      const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); // harness-ignore: SCHEMA-02-UNVALIDATED-JSON - Validated immediately on the next line by zero-dependency parseReleaseManifest()
      const manifest = parseReleaseManifest(raw);
      const issues = verifyReleaseReadiness(manifest, path.dirname(cfgPath));
      if (issues.length > 0) {
        for (const v of issues) {
          console.error(`[${v.code}] ${v.message}\n  Hint: ${v.remediation}`);
        }
        console.error(`Release readiness check failed with ${issues.length} violation(s).`);
        process.exit(1);
      }
      console.log('[PASS] Release readiness check passed with 0 violations.');
    } catch (err: unknown) {
      console.error(`[RELEASE-CHECK-ERROR] ${err instanceof Error ? err.message : String(err)}`);
      console.error('Usage: node scripts/verify-release-readiness.ts --config <manifest.json> | --self-test');
      process.exit(1);
    }
  }
}
