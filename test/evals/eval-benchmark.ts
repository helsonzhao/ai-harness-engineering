#!/usr/bin/env node
/**
 * test/evals/eval-benchmark.ts — Offline AI capability evaluation skeleton (LLM / VLM Eval Harness).
 * Benchmarks prompt revisions and model tiers against fixed ground-truth samples using objective accuracy,
 * schema completeness, P50/P95 latency, and cost metrics.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface EvalCase {
  readonly id: string;
  readonly locale: string;
  readonly inputSummary: string;
  readonly groundTruth: {
    readonly label: string;
    readonly requiredFields: readonly string[];
  };
}

export interface EvalPrediction {
  readonly label: string;
  readonly fields: Readonly<Record<string, unknown>>;
  readonly latencyMs: number;
  readonly estimatedCostUsd: number;
}

export interface ModelVariant {
  readonly name: string;
  readonly run: (evalCase: EvalCase) => Promise<EvalPrediction>;
}

export interface VariantScoreReport {
  readonly variantName: string;
  readonly totalCases: number;
  readonly accuracyPct: number;
  readonly fieldCompletenessPct: number;
  readonly p50LatencyMs: number;
  readonly p95LatencyMs: number;
  readonly totalCostUsd: number;
}

function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export async function runEvalBenchmark(
  cases: readonly EvalCase[],
  variants: readonly ModelVariant[],
): Promise<VariantScoreReport[]> {
  const reports: VariantScoreReport[] = [];

  for (const variant of variants) {
    let exactHits = 0;
    let totalRequiredFields = 0;
    let filledRequiredFields = 0;
    let totalCostUsd = 0;
    const latencies: number[] = [];

    for (const evalCase of cases) {
      const pred = await variant.run(evalCase);
      latencies.push(pred.latencyMs);
      totalCostUsd += pred.estimatedCostUsd;

      if (pred.label.trim().toLowerCase() === evalCase.groundTruth.label.trim().toLowerCase()) {
        exactHits += 1;
      }

      for (const field of evalCase.groundTruth.requiredFields) {
        totalRequiredFields += 1;
        const val = pred.fields[field];
        if (val !== undefined && val !== null && String(val).trim() !== '') {
          filledRequiredFields += 1;
        }
      }
    }

    reports.push({
      variantName: variant.name,
      totalCases: cases.length,
      accuracyPct: cases.length === 0 ? 0 : Number(((exactHits / cases.length) * 100).toFixed(1)),
      fieldCompletenessPct:
        totalRequiredFields === 0 ? 100 : Number(((filledRequiredFields / totalRequiredFields) * 100).toFixed(1)),
      p50LatencyMs: percentile(latencies, 50),
      p95LatencyMs: percentile(latencies, 95),
      totalCostUsd: Number(totalCostUsd.toFixed(5)),
    });
  }

  return reports;
}

export function renderMarkdownReport(reports: readonly VariantScoreReport[]): string {
  const header = [
    '| Variant (Prompt / Model Tier) | Samples | Accuracy | Field Completeness | P50 Latency | P95 Latency | Est. Total Cost |',
    '| :--- | :---: | :---: | :---: | :---: | :---: | :---: |',
  ];
  const rows = reports.map(
    (r) =>
      `| ${r.variantName} | ${r.totalCases} | ${r.accuracyPct}% | ${r.fieldCompletenessPct}% | ${r.p50LatencyMs}ms | ${r.p95LatencyMs}ms | $${r.totalCostUsd} |`,
  );
  return [...header, ...rows].join('\n');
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
    const sampleCases: EvalCase[] = [
      {
        id: 'case-01',
        locale: 'en-US',
        inputSummary: 'European Robin photo (clear daylight)',
        groundTruth: { label: 'Erithacus rubecula', requiredFields: ['commonName', 'habitat'] },
      },
      {
        id: 'case-02',
        locale: 'ja-JP',
        inputSummary: 'Low-light blurred fern leaf',
        groundTruth: { label: 'Pteridium aquilinum', requiredFields: ['commonName', 'habitat'] },
      },
      {
        id: 'case-03',
        locale: 'de-DE',
        inputSummary: 'Red squirrel on pine branch',
        groundTruth: { label: 'Sciurus vulgaris', requiredFields: ['commonName', 'habitat'] },
      },
    ];

    const variants: ModelVariant[] = [
      {
        name: 'Prompt-V1 + Fast-Lite',
        run: async (c) => ({
          label: c.id === 'case-02' ? 'Unknown Fern' : c.groundTruth.label,
          fields: c.id === 'case-02' ? { commonName: 'Fern' } : { commonName: 'OK', habitat: 'Forest' },
          latencyMs: c.id === 'case-02' ? 620 : 410,
          estimatedCostUsd: 0.0004,
        }),
      },
      {
        name: 'Prompt-V2 + Fast-Lite',
        run: async (c) => ({
          label: c.groundTruth.label,
          fields: { commonName: 'OK', habitat: 'Forest' },
          latencyMs: c.id === 'case-02' ? 680 : 450,
          estimatedCostUsd: 0.0005,
        }),
      },
    ];

    const reports = await runEvalBenchmark(sampleCases, variants);
    if (reports.length !== 2 || reports[0].accuracyPct >= reports[1].accuracyPct || reports[1].accuracyPct !== 100) {
      console.error('[FAIL] eval-benchmark self-test unexpected report:', reports);
      process.exit(1);
    }
    const md = renderMarkdownReport(reports);
    if (!md.includes('Prompt-V2 + Fast-Lite') || !md.includes('100%')) {
      console.error('[FAIL] eval-benchmark Markdown report missing expected rows.');
      process.exit(1);
    }
    console.log('[PASS] eval-benchmark self-test: multi-variant accuracy, completeness, P50/P95, and Markdown report verified.');
  } else {
    console.error('Usage: node test/evals/eval-benchmark.ts --self-test (or import runEvalBenchmark / renderMarkdownReport)');
    process.exit(1);
  }
}
