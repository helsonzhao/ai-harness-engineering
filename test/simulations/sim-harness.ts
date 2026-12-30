/**
 * test/simulations/sim-harness.ts — 5-dimension real-backend integration test harness (*sim.js / *sim.ts).
 * Enforces coverage across five standard dimensions:
 * 1. happyPath (happy path with out-of-band DB readback)
 * 2. invalidPayload (invalid input rejection)
 * 3. unauthorizedAttack (authorization & IDOR attack blocking)
 * 4. boundaryEdgeCases (boundary values & default degradation)
 * 5. idempotencyAndConcurrency (idempotency & concurrent burst safety)
 */
import assert from 'node:assert/strict';

export interface FiveDimensionSuiteConfig<TCtx> {
  suiteName: string;
  setup: () => Promise<TCtx>;
  dim1_happyPathAndMutation: (ctx: TCtx) => Promise<void>;
  dim2_invalidPayloadGuard: (ctx: TCtx) => Promise<void>;
  dim3_unauthorizedIdorAttack: (ctx: TCtx) => Promise<void>;
  dim4_boundaryEdgeCases: (ctx: TCtx) => Promise<void>;
  dim5_idempotencyAndConcurrency: (ctx: TCtx) => Promise<void>;
  teardown: (ctx: TCtx | undefined) => Promise<void>;
}

/**
 * [Anti-Cheating Primitive] Non-Tautological Mutation Assertion.
 * Blocks tests that pass the same value as the initial state and falsely report update success.
 */
export async function assertNonTautologicalMutation<TDoc, TVal>(params: {
  fieldName: keyof TDoc & string;
  expectedOldValue: TVal;
  mutatedNewValue: TVal;
  fetchBeforeDoc: () => Promise<TDoc>;
  executeMutation: (newValue: TVal) => Promise<void>;
  fetchAfterDoc: () => Promise<TDoc>;
}): Promise<void> {
  const { fieldName, expectedOldValue, mutatedNewValue, fetchBeforeDoc, executeMutation, fetchAfterDoc } = params;

  // 1. Enforce strict inequality between old and new values
  if (Object.is(expectedOldValue, mutatedNewValue) || JSON.stringify(expectedOldValue) === JSON.stringify(mutatedNewValue)) {
    throw new Error(
      `[TAUTOLOGICAL_TEST_CHEATING_DETECTED] Target value (${JSON.stringify(
        mutatedNewValue
      )}) for field "${fieldName}" equals the initial value; tautological update tests are forbidden.`
    );
  }

  // 2. Verify pre-mutation persisted state matches expectedOldValue
  const beforeDoc = await fetchBeforeDoc();
  assert.deepStrictEqual(
    beforeDoc[fieldName],
    expectedOldValue,
    `[Mutation Before Check] Expected persisted field "${fieldName}" before mutation to equal ${JSON.stringify(expectedOldValue)}`
  );

  // 3. Execute real write operation
  await executeMutation(mutatedNewValue);

  // 4. Out-of-band DB readback verifying state transitioned to mutatedNewValue
  const afterDoc = await fetchAfterDoc();
  assert.deepStrictEqual(
    afterDoc[fieldName],
    mutatedNewValue,
    `[Mutation After Check] Persisted field "${fieldName}" did not update to ${JSON.stringify(mutatedNewValue)}`
  );
}

/**
 * Execute the 5-dimension real-backend simulation suite, guaranteeing all five dimensions run and finally cleans up sandbox state.
 */
export async function runFiveDimensionSuite<TCtx>(config: FiveDimensionSuiteConfig<TCtx>): Promise<void> {
  let ctx: TCtx | undefined;
  console.log(`\n=== [5D-SIM START] ${config.suiteName} ===`);
  try {
    ctx = await config.setup();

    console.log('  -> [Dim 1/5] Verifying happy path & non-tautological DB mutation...');
    await config.dim1_happyPathAndMutation(ctx);

    console.log('  -> [Dim 2/5] Verifying invalid payload rejection & zero dirty writes...');
    await config.dim2_invalidPayloadGuard(ctx);

    console.log('  -> [Dim 3/5] Verifying zero-trust auth & IDOR attack blocking...');
    await config.dim3_unauthorizedIdorAttack(ctx);

    console.log('  -> [Dim 4/5] Verifying boundary edge cases & fallback normalization...');
    await config.dim4_boundaryEdgeCases(ctx);

    console.log('  -> [Dim 5/5] Verifying high-concurrency idempotency & atomic locking...');
    await config.dim5_idempotencyAndConcurrency(ctx);

    console.log(`=== [5D-SIM PASS] ${config.suiteName} passed all 5 live-backend dimensions! ===\n`);
  } finally {
    console.log(`  -> [TEARDOWN] Cleaning sandbox data for ${config.suiteName}...`);
    await config.teardown(ctx);
  }
}
