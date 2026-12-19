import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { createLocalServer } from '../src/localServer.js';
import { DynamoStore } from '../src/store/dynamoStore.js';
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

interface OtpApiResponse {
  bundle?: Bundle;
  otp?: string;
  error?: string;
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

  async function generateOtp(bundleId: string, actor = 'Shelter Desk'): Promise<OtpApiResponse> {
    const res = await fetch(`${baseUrl}/api/bundles/${bundleId}/otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor }),
    });
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('x-request-id'));
    assert.equal(res.headers.get('x-store-mode'), 'memory');
    assert.ok(res.headers.get('x-latency-ms'));
    const data = (await res.json()) as OtpApiResponse;
    assert.ok(data.otp && /^\d{4}$/.test(data.otp));
    return data;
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

    const demandRes = await fetch(`${baseUrl}/api/shelters/${primaryShelter.id}/demand`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ neededCount: 0, actor: 'Shelter Desk' }),
    });
    assert.equal(demandRes.status, 200);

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
    assert.ok(abortBody.error?.includes('is now full (0 needed)'));
    assert.ok(abortBody.error?.includes(targetBundle.title));
    assert.ok(!abortBody.error?.includes('Transaction aborted'));
    assert.ok(!abortBody.error?.includes(targetBundle.id));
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

    const bestAlternate = abortBody.rerouteSuggestions[0]!;
    const claimedState = (await claimRes.json()) as ClaimApiResponse;
    assert.ok(claimedState.bundle);

    const rerouteStepRes = await fetch(
      `${baseUrl}/api/bundles/${targetBundle.id}/reroute`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          volunteerName: 'Aarav',
          targetShelterId: bestAlternate.shelterId,
          expectedVersion: claimedState.bundle.version,
        }),
      },
    );
    assert.equal(rerouteStepRes.status, 200);
    assert.ok(rerouteStepRes.headers.get('x-request-id'));
    assert.equal(rerouteStepRes.headers.get('x-store-mode'), 'memory');
    assert.ok(rerouteStepRes.headers.get('x-latency-ms'));

    const rerouteStepBody = (await rerouteStepRes.json()) as DeliverApiResponse;
    assert.equal(rerouteStepBody.bundle?.status, 'CLAIMED');
    assert.equal(rerouteStepBody.bundle?.targetShelterId, bestAlternate.shelterId);
    assert.equal(rerouteStepBody.bundle?.version, claimedState.bundle.version + 1);
    const alternateAfterReroute = rerouteStepBody.state.shelters.find(
      (s) => s.id === bestAlternate.shelterId,
    );
    assert.equal(alternateAfterReroute?.neededCount, bestAlternate.neededCount);

    const rerouteEvent = rerouteStepBody.state.events.find((e) => e.type === 'REROUTE');
    assert.ok(rerouteEvent);
    assert.ok(rerouteEvent.message.includes(targetBundle.title));
    assert.ok(rerouteEvent.message.includes(primaryShelter.name));
    assert.ok(rerouteEvent.message.includes(bestAlternate.name));
    assert.ok(!rerouteEvent.message.includes(targetBundle.id));
    assert.ok(!rerouteEvent.message.includes(primaryShelter.id));
    assert.ok(!rerouteEvent.message.includes(bestAlternate.shelterId));

    const altOtp = await generateOtp(targetBundle.id, `${bestAlternate.name} Desk`);
    const otpEvent = altOtp.state.events.find((e) => e.type === 'OTP_GENERATED');
    assert.ok(otpEvent);
    assert.ok(!otpEvent.message.includes(altOtp.otp!));

    const rerouteDeliverRes = await fetch(
      `${baseUrl}/api/bundles/${targetBundle.id}/deliver`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          volunteerName: 'Aarav',
          targetShelterId: bestAlternate.shelterId,
          otp: altOtp.otp,
        }),
      },
    );
    assert.equal(rerouteDeliverRes.status, 200);
    const rerouteBody = (await rerouteDeliverRes.json()) as DeliverApiResponse;
    assert.equal(rerouteBody.bundle?.status, 'DELIVERED');
    assert.equal(rerouteBody.bundle?.deliveredToShelterId, bestAlternate.shelterId);
    assert.equal(rerouteBody.bundle?.handoverOtp, null);
    assert.equal(rerouteBody.bundle?.otpGeneratedAt, null);

    const updatedAlternate = rerouteBody.state.shelters.find(
      (s) => s.id === bestAlternate.shelterId,
    );
    assert.equal(
      updatedAlternate?.neededCount,
      bestAlternate.neededCount - targetBundle.quantity,
    );

    const deliverEvent = rerouteBody.state.events.find((e) => e.type === 'DELIVER');
    assert.ok(deliverEvent);
    assert.ok(!deliverEvent.message.includes(bestAlternate.shelterId));
    assert.ok(!deliverEvent.message.includes(targetBundle.id));
  });

  it('rejects POST /api/bundles/:id/reroute to a full shelter with 409 and ranked alternates', async () => {
    const initial = await resetSeed();
    const targetBundle = initial.bundles[0];
    const primaryShelter = initial.shelters[0];
    const fullShelter = initial.shelters[1];
    assert.ok(targetBundle && primaryShelter && fullShelter);

    const claimRes = await fetch(`${baseUrl}/api/bundles/${targetBundle.id}/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        volunteerName: 'Kabir',
        targetShelterId: primaryShelter.id,
        expectedVersion: targetBundle.version,
      }),
    });
    assert.equal(claimRes.status, 200);
    const claimed = (await claimRes.json()) as ClaimApiResponse;
    assert.ok(claimed.bundle);

    const markFullRes = await fetch(`${baseUrl}/api/shelters/${fullShelter.id}/demand`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ neededCount: 0, actor: 'Shelter Desk' }),
    });
    assert.equal(markFullRes.status, 200);

    const rerouteRes = await fetch(
      `${baseUrl}/api/bundles/${targetBundle.id}/reroute`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          volunteerName: 'Kabir',
          targetShelterId: fullShelter.id,
          expectedVersion: claimed.bundle.version,
        }),
      },
    );
    assert.equal(rerouteRes.status, 409);

    const body = (await rerouteRes.json()) as DeliverApiResponse;
    assert.equal(
      body.error,
      `${fullShelter.name} is already full (0 needed). Choose another shelter.`,
    );
    assert.ok(body.rerouteSuggestions && body.rerouteSuggestions.length > 0);
    assert.ok(body.rerouteSuggestions.every((s) => s.shelterId !== fullShelter.id));
  });

  it('allows partial-need delivery when 0 < shelter.neededCount < bundle.quantity and floors at 0', async () => {
    const initial = await resetSeed();
    const targetBundle = initial.bundles.find((b) => b.quantity > 5);
    const targetShelter = initial.shelters[0];
    assert.ok(targetBundle && targetShelter);

    const claimRes = await fetch(`${baseUrl}/api/bundles/${targetBundle.id}/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        volunteerName: 'Meera',
        targetShelterId: targetShelter.id,
        expectedVersion: targetBundle.version,
      }),
    });
    assert.equal(claimRes.status, 200);

    const demandRes = await fetch(`${baseUrl}/api/shelters/${targetShelter.id}/demand`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ neededCount: 5, actor: 'Shelter Desk' }),
    });
    assert.equal(demandRes.status, 200);

    const otpData = await generateOtp(targetBundle.id, `${targetShelter.name} Desk`);

    const deliverRes = await fetch(`${baseUrl}/api/bundles/${targetBundle.id}/deliver`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        volunteerName: 'Meera',
        targetShelterId: targetShelter.id,
        otp: otpData.otp,
      }),
    });
    assert.equal(deliverRes.status, 200);

    const body = (await deliverRes.json()) as DeliverApiResponse;
    assert.equal(body.bundle?.status, 'DELIVERED');
    assert.equal(body.bundle?.deliveredToShelterId, targetShelter.id);
    assert.equal(body.bundle?.handoverOtp, null);
    assert.equal(body.bundle?.otpGeneratedAt, null);

    const updatedShelter = body.state.shelters.find((s) => s.id === targetShelter.id);
    assert.equal(updatedShelter?.neededCount, 0);
  });

  it('enforces per-delivery 4-digit handover OTP and clears it on reroute', async () => {
    const initial = await resetSeed();
    const targetBundle = initial.bundles[0];
    const shelterA = initial.shelters[0];
    const shelterB = initial.shelters[1];
    assert.ok(targetBundle && shelterA && shelterB);

    const claimRes = await fetch(`${baseUrl}/api/bundles/${targetBundle.id}/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        volunteerName: 'Vikram',
        targetShelterId: shelterA.id,
        expectedVersion: targetBundle.version,
      }),
    });
    assert.equal(claimRes.status, 200);
    const claimed = (await claimRes.json()) as ClaimApiResponse;
    assert.ok(claimed.bundle);

    const noOtpDeliver = await fetch(`${baseUrl}/api/bundles/${targetBundle.id}/deliver`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        volunteerName: 'Vikram',
        targetShelterId: shelterA.id,
      }),
    });
    assert.equal(noOtpDeliver.status, 400);
    const noOtpBody = (await noOtpDeliver.json()) as DeliverApiResponse;
    assert.equal(noOtpBody.bundle, undefined);
    const stillClaimed1 = noOtpBody.state.bundles.find((b) => b.id === targetBundle.id);
    assert.equal(stillClaimed1?.status, 'CLAIMED');
    const shelterAAfter400 = noOtpBody.state.shelters.find((s) => s.id === shelterA.id);
    assert.equal(shelterAAfter400?.neededCount, shelterA.neededCount);

    const firstOtp = await generateOtp(targetBundle.id, `${shelterA.name} Desk`);
    const generatedEvent = firstOtp.state.events.find((e) => e.type === 'OTP_GENERATED');
    assert.ok(generatedEvent);
    assert.ok(!generatedEvent.message.includes(firstOtp.otp!));

    const wrongOtp = firstOtp.otp === '0000' ? '1111' : firstOtp.otp === '9999' ? '1234' : '9999';
    const wrongOtpDeliver = await fetch(`${baseUrl}/api/bundles/${targetBundle.id}/deliver`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        volunteerName: 'Vikram',
        targetShelterId: shelterA.id,
        otp: wrongOtp,
      }),
    });
    assert.equal(wrongOtpDeliver.status, 403);
    const wrongBody = (await wrongOtpDeliver.json()) as DeliverApiResponse;
    const stillClaimed2 = wrongBody.state.bundles.find((b) => b.id === targetBundle.id);
    assert.equal(stillClaimed2?.status, 'CLAIMED');
    const shelterAAfter403 = wrongBody.state.shelters.find((s) => s.id === shelterA.id);
    assert.equal(shelterAAfter403?.neededCount, shelterA.neededCount);

    const rerouteRes = await fetch(`${baseUrl}/api/bundles/${targetBundle.id}/reroute`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        volunteerName: 'Vikram',
        targetShelterId: shelterB.id,
        expectedVersion: claimed.bundle.version,
      }),
    });
    assert.equal(rerouteRes.status, 200);
    const rerouted = (await rerouteRes.json()) as DeliverApiResponse;
    assert.equal(rerouted.bundle?.handoverOtp, null);
    assert.equal(rerouted.bundle?.otpGeneratedAt, null);

    const staleOtpDeliver = await fetch(`${baseUrl}/api/bundles/${targetBundle.id}/deliver`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        volunteerName: 'Vikram',
        targetShelterId: shelterB.id,
        otp: firstOtp.otp,
      }),
    });
    assert.equal(staleOtpDeliver.status, 400);

    const freshOtp = await generateOtp(targetBundle.id, `${shelterB.name} Desk`);
    const finalDeliver = await fetch(`${baseUrl}/api/bundles/${targetBundle.id}/deliver`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        volunteerName: 'Vikram',
        targetShelterId: shelterB.id,
        otp: freshOtp.otp,
      }),
    });
    assert.equal(finalDeliver.status, 200);
    const finalBody = (await finalDeliver.json()) as DeliverApiResponse;
    assert.equal(finalBody.bundle?.status, 'DELIVERED');
    assert.equal(finalBody.bundle?.handoverOtp, null);
    assert.equal(finalBody.bundle?.otpGeneratedAt, null);
  });

  it('rejects shelter demand updates above totalCapacity with 400 Bad Request', async () => {
    const initial = await resetSeed();
    const targetShelter = initial.shelters[0];
    assert.ok(targetShelter);

    const overRes = await fetch(`${baseUrl}/api/shelters/${targetShelter.id}/demand`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ neededCount: targetShelter.totalCapacity + 1 }),
    });
    assert.equal(overRes.status, 400);
    const overBody = (await overRes.json()) as { error?: string };
    assert.equal(
      overBody.error,
      `neededCount must be an integer between 0 and ${targetShelter.totalCapacity}.`,
    );

    const hugeRes = await fetch(`${baseUrl}/api/shelters/${targetShelter.id}/demand`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ neededCount: 600 }),
    });
    assert.equal(hugeRes.status, 400);
    const hugeBody = (await hugeRes.json()) as { error?: string };
    assert.equal(
      hugeBody.error,
      `neededCount must be an integer between 0 and ${targetShelter.totalCapacity}.`,
    );
  });

  it('hardens DynamoStore with ConsistentRead, tx retry, pagination, and batch backoff', async () => {
    const queryConsistentFlags: boolean[] = [];
    const getConsistentFlags: boolean[] = [];
    const queryStartKeys: Array<Record<string, unknown> | undefined> = [];
    const seenExpectedNeeded: number[] = [];
    const capturedDeliverBundleUpdates: Array<{
      ConditionExpression: string;
      UpdateExpression: string;
      ExpressionAttributeValues: Record<string, unknown>;
    }> = [];
    let txCalls = 0;
    let batchCalls = 0;
    let shelterReadCount = 0;
    let resetQueryPage = 0;
    const now = Date.now();

    const bundleItem = {
      PK: 'BUNDLE',
      SK: 'BUNDLE#bnd-101',
      entityType: 'BUNDLE',
      id: 'bnd-101',
      hubId: 'hub-gn-gate',
      title: 'Heavy Wool Blankets Pack A',
      itemType: 'Blankets',
      quantity: 12,
      status: 'CLAIMED',
      version: 2,
      claimedBy: 'Aarav',
      targetShelterId: 'sh-kashmere-gate',
      claimedAt: now - 5_000,
      leaseExpiresAt: now + 60_000,
      deliveredAt: null,
      deliveredToShelterId: null,
      handoverOtp: '4821',
      otpGeneratedAt: now - 1_000,
    };

    const shelterItem = {
      PK: 'SHELTER',
      SK: 'SHELTER#sh-kashmere-gate',
      entityType: 'SHELTER',
      id: 'sh-kashmere-gate',
      name: 'Kashmere Gate Rain Basera',
      area: 'ISBT North Gate',
      nightTempC: 4,
      neededCount: 18,
      totalCapacity: 60,
      contactPerson: 'Rajesh Kumar',
      orbitAngle: 350,
    };

    const fakeDocClient = {
      async send(command: { constructor: { name: string }; input: Record<string, unknown> }) {
        const name = command.constructor.name;
        const input = command.input;

        if (name === 'GetCommand') {
          getConsistentFlags.push(Boolean(input.ConsistentRead));
          const key = input.Key as { PK: string; SK: string };
          if (key.PK === 'BUNDLE') {
            return { Item: { ...bundleItem } };
          }
          if (key.PK === 'SHELTER') {
            shelterReadCount += 1;
            const currentNeeded = shelterReadCount === 1 ? 18 : 7;
            return { Item: { ...shelterItem, neededCount: currentNeeded } };
          }
          return { Item: undefined };
        }

        if (name === 'QueryCommand') {
          queryConsistentFlags.push(Boolean(input.ConsistentRead));
          const values = input.ExpressionAttributeValues as { ':pk': string };
          if (input.ProjectionExpression === 'PK, SK') {
            queryStartKeys.push(input.ExclusiveStartKey as Record<string, unknown> | undefined);
            if (values[':pk'] === 'EVENT' && resetQueryPage === 0) {
              resetQueryPage += 1;
              return {
                Items: [{ PK: 'EVENT', SK: 'EVENT#1' }],
                LastEvaluatedKey: { PK: 'EVENT', SK: 'EVENT#1' },
              };
            }
            return { Items: [{ PK: values[':pk'], SK: `${values[':pk']}#1` }] };
          }
          if (values[':pk'] === 'SHELTER') {
            return { Items: [{ ...shelterItem, neededCount: 7 }] };
          }
          if (values[':pk'] === 'BUNDLE') {
            return { Items: [{ ...bundleItem, status: 'DELIVERED', version: 3 }] };
          }
          return { Items: [] };
        }

        if (name === 'TransactWriteCommand') {
          txCalls += 1;
          const items = input.TransactItems as Array<{
            Update?: {
              ConditionExpression?: string;
              UpdateExpression?: string;
              ExpressionAttributeValues?: Record<string, unknown>;
            };
          }>;
          if (items[0]?.Update) {
            capturedDeliverBundleUpdates.push({
              ConditionExpression: items[0].Update.ConditionExpression ?? '',
              UpdateExpression: items[0].Update.UpdateExpression ?? '',
              ExpressionAttributeValues: items[0].Update.ExpressionAttributeValues ?? {},
            });
          }
          const expected = items[1]?.Update?.ExpressionAttributeValues?.[':expectedNeeded'] as number;
          seenExpectedNeeded.push(expected);
          if (txCalls === 1) {
            const err = new Error('Simulated concurrent shelter update');
            err.name = 'TransactionCanceledException';
            throw err;
          }
          return {};
        }

        if (name === 'BatchWriteCommand') {
          batchCalls += 1;
          const reqItems = input.RequestItems as Record<string, unknown[]>;
          if (batchCalls === 1) {
            return {
              UnprocessedItems: {
                'test-table': [reqItems['test-table']![0]],
              },
            };
          }
          return { UnprocessedItems: {} };
        }

        if (name === 'PutCommand') {
          return {};
        }

        throw new Error(`Unexpected command: ${name}`);
      },
    };

    const dynamoStore = new DynamoStore(
      'test-table',
      fakeDocClient as unknown as DynamoDBDocumentClient,
    );

    const deliverResult = await dynamoStore.deliverBundle({
      bundleId: 'bnd-101',
      volunteerName: 'Aarav',
      targetShelterId: 'sh-kashmere-gate',
      otp: '4821',
    });
    assert.equal(deliverResult.ok, true);
    assert.equal(txCalls, 2);
    assert.deepEqual(seenExpectedNeeded, [18, 7]);
    assert.equal(capturedDeliverBundleUpdates.length, 2);
    assert.ok(
      capturedDeliverBundleUpdates[0]!.ConditionExpression.includes(
        'handoverOtp = :expectedOtp',
      ),
    );
    assert.equal(
      capturedDeliverBundleUpdates[0]!.ExpressionAttributeValues[':expectedOtp'],
      '4821',
    );
    assert.ok(
      capturedDeliverBundleUpdates[0]!.UpdateExpression.includes(
        'handoverOtp = :nullVal, otpGeneratedAt = :nullVal',
      ),
    );

    const overCap = await dynamoStore.updateShelterDemand({
      shelterId: 'sh-kashmere-gate',
      neededCount: 61,
    });
    assert.equal(overCap.ok, false);
    if (!overCap.ok) {
      assert.equal(overCap.code, 'BAD_REQUEST');
      assert.equal(overCap.error, 'neededCount must be an integer between 0 and 60.');
    }

    await dynamoStore.resetDemo();
    assert.ok(queryStartKeys.some((k) => k !== undefined));
    assert.ok(batchCalls >= 2);
    assert.ok(queryConsistentFlags.length > 0 && queryConsistentFlags.every(Boolean));
    assert.ok(getConsistentFlags.length > 0 && getConsistentFlags.every(Boolean));

    const capturedRerouteTxs: Array<Array<Record<string, unknown>>> = [];
    const altShelterItem = {
      PK: 'SHELTER',
      SK: 'SHELTER#sh-yamuna-pushta',
      entityType: 'SHELTER',
      id: 'sh-yamuna-pushta',
      name: 'Yamuna Pushta Night Shelter',
      area: 'Geeta Colony Floodplain',
      nightTempC: 5,
      neededCount: 34,
      totalCapacity: 75,
      contactPerson: 'Sunita Devi',
      orbitAngle: 80,
    };

    const rerouteFakeClient = {
      async send(command: { constructor: { name: string }; input: Record<string, unknown> }) {
        const name = command.constructor.name;
        const input = command.input;
        if (name === 'GetCommand') {
          const key = input.Key as { PK: string; SK: string };
          if (key.PK === 'BUNDLE') {
            return { Item: { ...bundleItem } };
          }
          if (key.SK === 'SHELTER#sh-yamuna-pushta') {
            return { Item: { ...altShelterItem } };
          }
          return { Item: { ...shelterItem } };
        }
        if (name === 'QueryCommand') {
          const values = input.ExpressionAttributeValues as { ':pk': string };
          if (values[':pk'] === 'SHELTER') {
            return { Items: [{ ...shelterItem }, { ...altShelterItem }] };
          }
          if (values[':pk'] === 'BUNDLE') {
            return {
              Items: [
                {
                  ...bundleItem,
                  version: bundleItem.version + 1,
                  targetShelterId: altShelterItem.id,
                },
              ],
            };
          }
          return { Items: [] };
        }
        if (name === 'TransactWriteCommand') {
          capturedRerouteTxs.push(input.TransactItems as Array<Record<string, unknown>>);
          return {};
        }
        throw new Error(`Unexpected command: ${name}`);
      },
    };

    const capturedOtpUpdates: Array<Record<string, unknown>> = [];
    const capturedOtpEvents: Array<{ type: string; message: string }> = [];
    const otpFakeClient = {
      async send(command: { constructor: { name: string }; input: Record<string, unknown> }) {
        const name = command.constructor.name;
        const input = command.input;
        if (name === 'GetCommand') {
          const key = input.Key as { PK: string; SK: string };
          if (key.PK === 'BUNDLE') {
            return { Item: { ...bundleItem, handoverOtp: null, otpGeneratedAt: null } };
          }
          return { Item: { ...shelterItem } };
        }
        if (name === 'UpdateCommand') {
          capturedOtpUpdates.push(input);
          const vals = input.ExpressionAttributeValues as Record<string, unknown>;
          return {
            Attributes: {
              ...bundleItem,
              handoverOtp: vals[':otp'],
              otpGeneratedAt: vals[':now'],
            },
          };
        }
        if (name === 'PutCommand') {
          const item = input.Item as { type: string; message: string };
          capturedOtpEvents.push({ type: item.type, message: item.message });
          return {};
        }
        if (name === 'QueryCommand') {
          const values = input.ExpressionAttributeValues as { ':pk': string };
          if (values[':pk'] === 'SHELTER') {
            return { Items: [{ ...shelterItem }] };
          }
          if (values[':pk'] === 'BUNDLE') {
            return { Items: [{ ...bundleItem }] };
          }
          return { Items: [] };
        }
        throw new Error(`Unexpected command: ${name}`);
      },
    };
    const otpDynamoStore = new DynamoStore(
      'test-table',
      otpFakeClient as unknown as DynamoDBDocumentClient,
    );
    const otpResult = await otpDynamoStore.generateDeliveryOtp({
      bundleId: 'bnd-101',
      actor: 'Kashmere Desk',
    });
    assert.equal(otpResult.ok, true);
    if (otpResult.ok) {
      assert.ok(/^\d{4}$/.test(otpResult.otp));
      assert.equal(capturedOtpUpdates.length, 1);
      assert.equal(
        capturedOtpUpdates[0]!.ConditionExpression,
        'attribute_exists(PK) AND #status = :claimed AND leaseExpiresAt > :now AND targetShelterId = :shelterId',
      );
      assert.equal(capturedOtpEvents.length, 1);
      assert.equal(capturedOtpEvents[0]!.type, 'OTP_GENERATED');
      assert.ok(!capturedOtpEvents[0]!.message.includes(otpResult.otp));
    }

    const rerouteDynamoStore = new DynamoStore(
      'test-table',
      rerouteFakeClient as unknown as DynamoDBDocumentClient,
    );
    const rerouteRes = await rerouteDynamoStore.rerouteBundle({
      bundleId: 'bnd-101',
      volunteerName: 'Aarav',
      targetShelterId: 'sh-yamuna-pushta',
      expectedVersion: 2,
    });
    assert.equal(rerouteRes.ok, true);
    assert.equal(capturedRerouteTxs.length, 1);
    const txItems = capturedRerouteTxs[0]!;
    assert.equal(txItems.length, 3);
    const condCheck = txItems[0]!.ConditionCheck as {
      Key: { PK: string; SK: string };
      ConditionExpression: string;
    };
    assert.deepEqual(condCheck.Key, { PK: 'SHELTER', SK: 'SHELTER#sh-yamuna-pushta' });
    assert.equal(condCheck.ConditionExpression, 'attribute_exists(PK) AND neededCount > :zero');
    const bundleUpdate = txItems[1]!.Update as {
      Key: { PK: string; SK: string };
      UpdateExpression: string;
    };
    assert.deepEqual(bundleUpdate.Key, { PK: 'BUNDLE', SK: 'BUNDLE#bnd-101' });
    assert.ok(bundleUpdate.UpdateExpression.includes('targetShelterId = :shelterId'));
    assert.ok(
      bundleUpdate.UpdateExpression.includes(
        'handoverOtp = :nullVal, otpGeneratedAt = :nullVal',
      ),
    );
    const eventPut = txItems[2]!.Put as {
      Item: { type: string; statusCode: number; message: string };
    };
    assert.equal(eventPut.Item.type, 'REROUTE');
    assert.equal(eventPut.Item.statusCode, 200);
    assert.equal(
      eventPut.Item.message,
      'Aarav rerouted Heavy Wool Blankets Pack A from Kashmere Gate Rain Basera to Yamuna Pushta Night Shelter.',
    );
  });
});
