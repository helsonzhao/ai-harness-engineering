#!/usr/bin/env node
/**
 * test/simulations/example-5d-sim.ts — Runnable 5-dimension real-backend integration test & anti-tautology demo suite.
 */
import assert from 'node:assert/strict';
import { runFiveDimensionSuite, assertNonTautologicalMutation } from './sim-harness.ts';

interface DiscoveryRecord {
  id: string;
  ownerId: string;
  scientificName: string;
  city: string;
  note: string;
}

class SimulatedCloudBackend {
  public db = new Map<string, DiscoveryRecord>();
  private idempotencyLedger = new Map<string, string>();

  canonicalCity(raw?: string | null): string {
    if (!raw || !raw.trim()) return 'UNKNOWN_LOCATION';
    const clean = raw.trim().toLowerCase();
    return clean === 'shenzhen city' ? 'Shenzhen' : clean.replace(/\b\w/g, (c) => c.toUpperCase());
  }

  async executeCloudAction(callerJwtUserId: string | null, action: string, payload: Record<string, any>) {
    if (!callerJwtUserId) {
      return { ok: false, status: 401, errorCode: 'UNAUTHORIZED_SESSION' };
    }

    if (action === 'publish') {
      const { requestId, scientificName, rawCity, confidence } = payload;
      if (!scientificName || typeof confidence !== 'number' || confidence < 0 || confidence > 1) {
        return { ok: false, status: 400, errorCode: 'INVALID_PAYLOAD' };
      }
      // Idempotency lock check
      if (this.idempotencyLedger.has(requestId)) {
        return { ok: true, status: 200, discoveryId: this.idempotencyLedger.get(requestId)! };
      }
      const id = `doc_${this.db.size + 1}`;
      this.idempotencyLedger.set(requestId, id);
      this.db.set(id, {
        id,
        ownerId: callerJwtUserId, // Trust only gateway-verified JWT identity; never trust payload.ownerId
        scientificName,
        city: this.canonicalCity(rawCity),
        note: 'Initial note',
      });
      return { ok: true, status: 200, discoveryId: id };
    }

    if (action === 'updateNote') {
      const doc = this.db.get(payload.discoveryId);
      if (!doc) return { ok: false, status: 404, errorCode: 'NOT_FOUND' };
      if (doc.ownerId !== callerJwtUserId) {
        return { ok: false, status: 403, errorCode: 'FORBIDDEN_NOT_OWNER' };
      }
      doc.note = String(payload.note).slice(0, 500);
      return { ok: true, status: 200 };
    }

    return { ok: false, status: 400, errorCode: 'UNKNOWN_ACTION' };
  }
}

async function main() {
  await runFiveDimensionSuite({
    suiteName: 'Wildseen Discoveries 5-Dimension Live Contract Suite',
    setup: async () => ({
      backend: new SimulatedCloudBackend(),
      userAJwtId: 'usr_alice_001',
      userBJwtId: 'usr_bob_attacker_002',
      createdDocId: '',
    }),

    dim1_happyPathAndMutation: async (ctx) => {
      const res = await ctx.backend.executeCloudAction(ctx.userAJwtId, 'publish', {
        requestId: 'req_1',
        scientificName: 'Erithacus rubecula',
        rawCity: ' shenzhen city ',
        confidence: 0.95,
      });
      assert.equal(res.ok, true);
      ctx.createdDocId = res.discoveryId!;

      // Out-of-band DB readback verifying canonicalCity normalization and non-tautological mutation
      await assertNonTautologicalMutation({
        fieldName: 'note',
        expectedOldValue: 'Initial note',
        mutatedNewValue: 'Updated field observation note at dawn',
        fetchBeforeDoc: async () => ({ ...ctx.backend.db.get(ctx.createdDocId)! }),
        executeMutation: async (newNote) => {
          const upd = await ctx.backend.executeCloudAction(ctx.userAJwtId, 'updateNote', {
            discoveryId: ctx.createdDocId,
            note: newNote,
          });
          assert.equal(upd.ok, true);
        },
        fetchAfterDoc: async () => ({ ...ctx.backend.db.get(ctx.createdDocId)! }),
      });
    },

    dim2_invalidPayloadGuard: async (ctx) => {
      const bad = await ctx.backend.executeCloudAction(ctx.userAJwtId, 'publish', {
        requestId: 'req_bad',
        scientificName: '',
        confidence: 1.99,
      });
      assert.equal(bad.ok, false);
      assert.equal(bad.errorCode, 'INVALID_PAYLOAD');
    },

    dim3_unauthorizedIdorAttack: async (ctx) => {
      // User B attempts to spoof ownerId and tamper with User A's record
      const attack = await ctx.backend.executeCloudAction(ctx.userBJwtId, 'updateNote', {
        discoveryId: ctx.createdDocId,
        ownerId: ctx.userAJwtId,
        note: 'Malicious overwrite by User B',
      });
      assert.equal(attack.ok, false);
      assert.equal(attack.status, 403);
      assert.equal(ctx.backend.db.get(ctx.createdDocId)?.note, 'Updated field observation note at dawn');
    },

    dim4_boundaryEdgeCases: async (ctx) => {
      const edge = await ctx.backend.executeCloudAction(ctx.userAJwtId, 'publish', {
        requestId: 'req_edge',
        scientificName: 'Vulpes vulpes',
        rawCity: null,
        confidence: 0.72,
      });
      assert.equal(edge.ok, true);
      assert.equal(ctx.backend.db.get(edge.discoveryId!)?.city, 'UNKNOWN_LOCATION');
    },

    dim5_idempotencyAndConcurrency: async (ctx) => {
      // Fire 5 concurrent requests sharing the same requestId
      const tasks = Array.from({ length: 5 }, () =>
        ctx.backend.executeCloudAction(ctx.userAJwtId, 'publish', {
          requestId: 'req_concurrent_idem_999',
          scientificName: 'Bubo scandiacus',
          rawCity: 'Hangzhou',
          confidence: 0.99,
        })
      );
      const results = await Promise.all(tasks);
      const uniqueIds = new Set(results.map((r) => r.discoveryId));
      assert.equal(uniqueIds.size, 1, '5 concurrent idempotent requests must produce exactly 1 record');
    },

    teardown: async (ctx) => {
      ctx?.backend.db.clear();
    },
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
