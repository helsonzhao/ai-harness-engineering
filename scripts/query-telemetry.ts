#!/usr/bin/env node
/**
 * [Optional Structured Telemetry Reference] Agent-Queryable Local Structured Telemetry CLI.
 * Designed for server or desktop debugging streams writing local JSONL logs; hosted cloud functions or
 * lightweight clients can apply the same querying pattern against platform log CLIs.
 * Supports three-phase filtering ('start' | 'ok' | 'fail'), adjacent event +Δms deltas, and automatic
 * redaction for secrets, exact GPS coordinates, and local OS sandbox paths.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

export type TelemetryPhase = 'start' | 'ok' | 'fail';

export interface TelemetryRecord {
  ts: number;
  level: 'debug' | 'info' | 'warn' | 'error';
  tag: string;
  phase?: TelemetryPhase;
  traceId?: string;
  durationMs?: number;
  errorCode?: string;
  payload?: Record<string, unknown>;
}

export interface TelemetryFilter {
  module?: string;
  level?: string;
  phase?: TelemetryPhase;
  trace?: string;
  slowMs?: number;
}

const SECRET_KEY_REGEX =
  /(?:(?:^|[_-])token$|(?:access|refresh|id|auth|session|csrf|api|bearer)Token|secret|password|passwd|api[_-]?key|authorization|cookie|jwt|session[_-]?key)/i;
const GPS_KEY_REGEX = /^(?:lat|lng|lon|latitude|longitude|gps|coordinates|exactCoords)$/i;
const SECRET_VAL_REGEX = /^(?:Bearer\s+\S+|sk-[A-Za-z0-9_-]{10,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/i;
const SANDBOX_PATH_VAL_REGEX = /^(?:file:\/\/)?\/(?:Users|private\/var\/mobile|var\/mobile|data\/user\/\d+)\/\S+/i;

function redactValue(key: string, val: unknown): unknown {
  if (SECRET_KEY_REGEX.test(key)) return '[REDACTED_SECRET]';
  if (GPS_KEY_REGEX.test(key)) return '[REDACTED_GPS]';
  if (typeof val === 'string') {
    if (SECRET_VAL_REGEX.test(val.trim())) return '[REDACTED_SECRET]';
    if (SANDBOX_PATH_VAL_REGEX.test(val.trim())) return 'local-media://[REDACTED_PATH]';
    return val;
  }
  if (Array.isArray(val)) {
    return val.map((item) => redactValue(key, item));
  }
  if (val && typeof val === 'object') {
    return redactTelemetryPayload(val as Record<string, unknown>);
  }
  return val;
}

export function redactTelemetryPayload(
  payload?: Record<string, unknown>,
): Record<string, unknown> {
  if (!payload) return {};
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    clean[k] = redactValue(k, v);
  }
  return clean;
}

export function formatTelemetryTimeline(rows: TelemetryRecord[], filter: TelemetryFilter): string[] {
  const matched = rows.filter(
    (r) =>
      (!filter.module || r.tag.includes(`[${filter.module}]`)) &&
      (!filter.level || r.level === filter.level) &&
      (!filter.phase || r.phase === filter.phase) &&
      (!filter.trace || r.traceId === filter.trace) &&
      (!filter.slowMs || Number(r.durationMs ?? 0) >= filter.slowMs),
  );
  let prevTs = matched[0]?.ts ?? 0;
  return matched.slice(-50).map((r) => {
    const delta = r.ts - prevTs;
    prevTs = r.ts;
    const phaseBadge = r.phase ? ` (${r.phase}${r.errorCode ? `:${r.errorCode}` : ''})` : '';
    const safePayload = redactTelemetryPayload(r.payload);
    return `${new Date(r.ts).toISOString()} (+${delta}ms) [${r.level}] ${r.tag}${phaseBadge} ${JSON.stringify(safePayload)}`;
  });
}

const isMain = Boolean(
  process.argv[1] &&
    fs.existsSync(process.argv[1]) &&
    fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url)),
);

if (isMain) {
  if (process.argv.includes('--self-test')) {
    const sample: TelemetryRecord[] = [
      {
        ts: 1700000000000,
        level: 'info',
        tag: '[Capture][Identify]',
        phase: 'start',
        traceId: 'req_1',
        payload: {
          accessToken: 'Bearer secret_jwt_token',
          auth_token: 'tok_xyz_99',
          promptTokens: 412,
          totalTokens: 528,
          lat: 51.4787,
          lng: -0.2956,
          localPath: 'file:///var/mobile/Containers/Data/Application/9F2A/Documents/specimens/s1.jpg',
        },
      },
      {
        ts: 1700000000185,
        level: 'error',
        tag: '[Capture][Identify]',
        phase: 'fail',
        errorCode: 'VISION_TIMEOUT',
        traceId: 'req_1',
        durationMs: 185,
        payload: { attemptId: 'att_9' },
      },
    ];
    const lines = formatTelemetryTimeline(sample, { module: 'Capture', trace: 'req_1' });
    const failOnly = formatTelemetryTimeline(sample, { module: 'Capture', phase: 'fail' });
    if (
      lines.length !== 2 ||
      !lines[0].includes('(start)') ||
      !lines[0].includes('[REDACTED_SECRET]') ||
      !lines[0].includes('[REDACTED_GPS]') ||
      !lines[0].includes('local-media://[REDACTED_PATH]') ||
      !lines[0].includes('"promptTokens":412') ||
      !lines[0].includes('"totalTokens":528') ||
      lines[0].includes('51.4787') ||
      lines[0].includes('secret_jwt_token') ||
      lines[0].includes('tok_xyz_99') ||
      !lines[1].includes('(+185ms)') ||
      !lines[1].includes('(fail:VISION_TIMEOUT)') ||
      failOnly.length !== 1
    ) {
      throw new Error(`Telemetry timeline or PII redaction self-test failed: ${JSON.stringify(lines)}`);
    }
    console.log('[PASS] query-telemetry self-test: start/ok/fail phases, +Δms timeline, and PII/GPS/sandbox redaction verified.');
  } else {
    const logPath = process.env.HARNESS_LOG_FILE ?? '.harness/logs/runtime.jsonl';
    const raw = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8').trim().split('\n').filter(Boolean) : [];
    const rows = raw.map((line) => JSON.parse(line) as TelemetryRecord); // harness-ignore: SCHEMA-02-UNVALIDATED-JSON - Local dev diagnostic CLI parsing line-delimited JSONL log records
    const getArg = (prefix: string) => process.argv.find((a) => a.startsWith(prefix))?.slice(prefix.length);
    const phaseArg = getArg('--phase=') as TelemetryPhase | undefined;
    const out = formatTelemetryTimeline(rows, {
      module: getArg('--module='),
      level: getArg('--level='),
      phase: phaseArg,
      trace: getArg('--trace='),
      slowMs: getArg('--slow-ms=') ? Number(getArg('--slow-ms=')) : undefined,
    });
    console.log(out.join('\n'));
  }
}
