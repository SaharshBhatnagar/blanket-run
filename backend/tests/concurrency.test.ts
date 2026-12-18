import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { createLocalServer } from '../src/localServer.js';
import { MemoryStore } from '../src/store/memoryStore.js';
import type { Bundle, RerouteSuggestion, SystemState } from '../src/types.js';

interface ClaimApiResponse {
  bundle?: Bundle;
  reclaimed?: boolean;
  error?: string;
  state: SystemState;
}

interface DeliverApiResponse {
  bundle?: Bundle;
  error?: string;
  rerouteSuggestions?: RerouteSuggestion[];
  state: SystemState;
}

describe('BlanketRun atomic concurrency & reroute invariants', () => {
  const store = new MemoryStore();
  const server = createLocalServer(store);
  let baseUrl = '';

  before(async () => {
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  async function resetSeed(): Promise<SystemState> {
    const res = await fetch(`${baseUrl}/api/demo/reset`, { method: 'POST' });
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('x-request-id'));
    assert.equal(res.headers.get('x-store-mode'), 'memory');
    assert.ok(Number(res.headers.get('x-latency-ms')) > 0);
    const data = (await res.json()) as { state: SystemState };
    return data.state;
  }

  it('allows exactly 1x 200 OK and 9x 409 Conflict across 10 simultaneous claims', async () => {
    const initial = await resetSeed();
    const targetBundle = initial.bundles[0];
    const targetShelter = initial.shelters[0];
    assert.ok(targetBundle && targetShelter);

    const requests = Array.from({ length: 10 }, (_, i) =>
      fetch(`${baseUrl}/api/bundles/${targetBundle.id}/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          volunteerName: `Volunteer-${i + 1}`,
          targetShelterId: targetShelter.id,
          expectedVersion: targetBundle.version,
        }),
      }),
    );

    const responses = await Promise.all(requests);
    const okResponses = responses.filter((r) => r.status === 200);
    const conflictResponses = responses.filter((r) => r.status === 409);

    assert.equal(okResponses.length, 1, 'Expected exactly one 200 OK winner');
    assert.equal(conflictResponses.length, 9, 'Expected exactly nine 409 Conflicts');

    for (const res of responses) {
      assert.ok(res.headers.get('x-request-id'));
      assert.equal(res.headers.get('x-store-mode'), 'memory');
      assert.ok(res.headers.get('x-latency-ms'));
    }

    const winnerBody = (await okResponses[0]!.json()) as ClaimApiResponse;
    assert.equal(winnerBody.bundle?.status, 'CLAIMED');
    assert.equal(winnerBody.bundle?.version, targetBundle.version + 1);

    const conflictBody = (await conflictResponses[0]!.json()) as ClaimApiResponse;
    assert.ok(conflictBody.error);
    assert.ok(conflictBody.state, '409 response must include fresh state');
  });

  it('allows immediate atomic reclaim once a lease expires', async () => {
    const initial = await resetSeed();
    const targetBundle = initial.bundles[1];
    const shelterA = initial.shelters[0];
    const shelterB = initial.shelters[1];
    assert.ok(targetBundle && shelterA && shelterB);

    // 0.001 min = 60ms lease
    const firstClaimRes = await fetch(`${baseUrl}/api/bundles/${targetBundle.id}/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        volunteerName: 'Aarav',
        targetShelterId: shelterA.id,
        expectedVersion: targetBundle.version,
        leaseMinutes: 0.001,
      }),
    });
    assert.equal(firstClaimRes.status, 200);
    const firstClaim = (await firstClaimRes.json()) as ClaimApiResponse;
    assert.ok(firstClaim.bundle);

    // Immediate attempt before expiry must fail with 409
    const earlyRes = await fetch(`${baseUrl}/api/bundles/${targetBundle.id}/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        volunteerName: 'Diya',
        targetShelterId: shelterB.id,
        expectedVersion: firstClaim.bundle.version,
      }),
    });
    assert.equal(earlyRes.status, 409);

    // Wait past lease expiry
    await new Promise((resolve) => setTimeout(resolve, 110));

    const reclaimRes = await fetch(`${baseUrl}/api/bundles/${targetBundle.id}/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        volunteerName: 'Diya',
        targetShelterId: shelterB.id,
        expectedVersion: firstClaim.bundle.version,
      }),
    });
    assert.equal(reclaimRes.status, 200);
    const reclaimBody = (await reclaimRes.json()) as ClaimApiResponse;
    assert.equal(reclaimBody.reclaimed, true);
    assert.equal(reclaimBody.bundle?.claimedBy, 'Diya');
    assert.equal(reclaimBody.bundle?.targetShelterId, shelterB.id);
    assert.equal(reclaimBody.bundle?.version, firstClaim.bundle.version + 1);
  });

  it('aborts delivery with 409 and ranked rerouteSuggestions when shelter drops to 0', async () => {
    const initial = await resetSeed();
    const targetBundle = initial.bundles[0];
    const primaryShelter = initial.shelters[0];
    assert.ok(targetBundle && primaryShelter);

    // Claim bundle for primary shelter
    const claimRes = await fetch(`${baseUrl}/api/bundles/${targetBundle.id}/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        volunteerName: 'Aarav',
        targetShelterId: primaryShelter.id,
        expectedVersion: targetBundle.version,
      }),
    });
    assert.equal(claimRes.status, 200);

    // Shelter hits 0 unmet demand mid-route
    const demandRes = await fetch(`${baseUrl}/api/shelters/${primaryShelter.id}/demand`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ neededCount: 0, actor: 'Shelter Desk' }),
    });
    assert.equal(demandRes.status, 200);

    // Delivery attempt must abort atomically with 409 and ranked suggestions
    const deliverRes = await fetch(`${baseUrl}/api/bundles/${targetBundle.id}/deliver`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        volunteerName: 'Aarav',
        targetShelterId: primaryShelter.id,
      }),
    });
    assert.equal(deliverRes.status, 409);

    const abortBody = (await deliverRes.json()) as DeliverApiResponse;
    assert.ok(abortBody.error?.includes('Transaction aborted'));
    assert.ok(abortBody.rerouteSuggestions && abortBody.rerouteSuggestions.length > 0);
    assert.ok(
      abortBody.rerouteSuggestions.every((s) => s.shelterId !== primaryShelter.id),
      'Suggestions must exclude the full shelter',
    );
    for (let i = 1; i < abortBody.rerouteSuggestions.length; i += 1) {
      const prev = abortBody.rerouteSuggestions[i - 1]!;
      const curr = abortBody.rerouteSuggestions[i]!;
      if (prev.canFitFullBundle === curr.canFitFullBundle) {
        assert.ok(prev.urgencyScore >= curr.urgencyScore);
      }
    }

    // One-click reroute delivery to the highest-urgency alternate shelter succeeds
    const bestAlternate = abortBody.rerouteSuggestions[0]!;
    const rerouteDeliverRes = await fetch(
      `${baseUrl}/api/bundles/${targetBundle.id}/deliver`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          volunteerName: 'Aarav',
          targetShelterId: bestAlternate.shelterId,
        }),
      },
    );
    assert.equal(rerouteDeliverRes.status, 200);
    const rerouteBody = (await rerouteDeliverRes.json()) as DeliverApiResponse;
    assert.equal(rerouteBody.bundle?.status, 'DELIVERED');
    assert.equal(rerouteBody.bundle?.deliveredToShelterId, bestAlternate.shelterId);

    const updatedAlternate = rerouteBody.state.shelters.find(
      (s) => s.id === bestAlternate.shelterId,
    );
    assert.equal(
      updatedAlternate?.neededCount,
      bestAlternate.neededCount - targetBundle.quantity,
    );
  });
});
