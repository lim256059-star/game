import test from "node:test";
import assert from "node:assert/strict";
import {
  WORLD_WIDTH, WORLD_HEIGHT, INITIAL_FISH_COUNT, MAX_FISH, FISH_SPAWN_INTERVAL_MS,
  PLAYER_BASE_SPEED, BOOST_COOLDOWN_MS, BOOST_DURATION_MS, BOOST_SPEED_MULTIPLIER,
  ITEM_SPAWN_INTERVAL_MS, MAX_ITEMS, ITEM_COOLDOWN_REDUCTION_MS, GAME_DURATION_MS,
  createGameState, tickGame, applyInput, requestBoost, getSnapshot, deterministicSerialize,
} from "../src/game.ts";

function start(seed = 1) {
  return createGameState({ seed, hostId: "p1", guestId: "p2" });
}

test("REQ06_positionAlwaysWithinBounds", () => {
  const s = start();
  for (const p of s.players) { p.x = 999; p.y = 999; }
  applyInput(s, "p1", 1, 1);
  for (let i = 0; i < 20; i++) tickGame(s, 50);
  for (const p of s.players) assert.ok(p.x >= 0 && p.x <= WORLD_WIDTH && p.y >= 0 && p.y <= WORLD_HEIGHT);
});

test("REQ06_outOfBoundsMovementIsClampedOrBounced", () => {
  const s = start();
  s.players[0].x = WORLD_WIDTH; s.players[0].y = WORLD_HEIGHT;
  applyInput(s, "p1", 1, 1);
  tickGame(s, 50);
  assert.equal(s.players[0].x, WORLD_WIDTH);
  assert.equal(s.players[0].y, WORLD_HEIGHT);
});

test("REQ06_fishSpawnInsideBounds", () => {
  const s = start(2);
  for (const f of s.fish) assert.ok(f.x >= 0 && f.x <= WORLD_WIDTH && f.y >= 0 && f.y <= WORLD_HEIGHT);
});

test("REQ06_itemSpawnInsideBounds", () => {
  const s = start(3);
  s.spawnItemAccumulatorMs = ITEM_SPAWN_INTERVAL_MS - 1;
  tickGame(s, 1);
  const it = s.items[0];
  assert.ok(it);
  assert.ok(it.x >= 0 && it.x <= WORLD_WIDTH && it.y >= 0 && it.y <= WORLD_HEIGHT);
});

test("REQ07_inputVectorClampedToUnitCircle", () => {
  const s = start();
  assert.equal(applyInput(s, "p1", 10, 0), true);
  assert.equal(s.players[0].inputX, 1);
  assert.equal(s.players[0].inputY, 0);
});

test("REQ07_inputUpdatesVelocityImmediately", () => {
  const s = start();
  assert.equal(applyInput(s, "p1", 1, 0), true);
  tickGame(s, 50);
  assert.equal(s.players[0].x, 250 + PLAYER_BASE_SPEED * 0.05);
});

test("REQ08_deterministicTick_sameInputSameState", () => {
  const a = start(42), b = start(42);
  const inputs = [[1,0],[0,1],[-1,0],[0,-1]];
  for (let i = 0; i < 100; i++) {
    const [dx, dy] = inputs[i % inputs.length];
    applyInput(a, "p1", dx, dy); applyInput(b, "p1", dx, dy);
    tickGame(a, 50); tickGame(b, 50);
  }
  assert.equal(deterministicSerialize(a), deterministicSerialize(b));
});

test("REQ09_initialFishCountIs15", () => {
  assert.equal(start().fish.length, INITIAL_FISH_COUNT);
  assert.equal(INITIAL_FISH_COUNT, 15);
});

test("REQ09_fishSpawnEvery2Seconds", () => {
  const s = start(4);
  s.fish.length = MAX_FISH - 1;
  s.spawnFishAccumulatorMs = FISH_SPAWN_INTERVAL_MS - 1;
  tickGame(s, 1);
  assert.equal(s.fish.length, MAX_FISH);
});

test("REQ09_fishCountNeverExceeds15", () => {
  const s = start(5);
  for (let i = 0; i < 200; i++) tickGame(s, 50);
  assert.ok(s.fish.length <= MAX_FISH);
});

test("REQ09_eatFishIncreasesSizeBy0_1", () => {
  const s = start(6);
  const f = s.fish[0];
  const p = s.players[0];
  p.x = f.x; p.y = f.y;
  tickGame(s, 50);
  assert.equal(p.size, 1.1);
  assert.equal(p.fishEaten, 1);
});

test("REQ09_fishEatenIncrements", () => {
  const s = start(7);
  const p = s.players[0];
  s.fish = [s.fish[0]];
  p.x = s.fish[0].x; p.y = s.fish[0].y;
  tickGame(s, 50);
  assert.equal(p.fishEaten, 1);
});

test("REQ09_fishRandomSpeedBouncesAtBoundary", () => {
  const s = start(8);
  s.fish[0].x = 999; s.fish[0].y = 500; s.fish[0].vx = 80; s.fish[0].vy = 0;
  tickGame(s, 50);
  assert.ok(s.fish[0].x <= WORLD_WIDTH);
  assert.ok(s.fish[0].vx < 0);
});

test("REQ10_largerPlayerEatsSmallerOnCollision", () => {
  const s = start(9);
  const [a, b] = s.players;
  a.x = b.x = 500; a.y = b.y = 500; a.size = 1.2; b.size = 1.0;
  tickGame(s, 50);
  assert.equal(s.phase, "ended");
  assert.equal(s.winnerId, a.id);
});

test("REQ10_equalSizeDoesNotEat", () => {
  const s = start(10);
  const [a, b] = s.players;
  a.x = b.x = 500; a.y = b.y = 500; a.size = b.size = 1.0;
  tickGame(s, 50);
  assert.equal(s.phase, "playing");
});

test("REQ10_smallerDoesNotEat", () => {
  const s = start(11);
  const [a, b] = s.players;
  a.x = b.x = 500; a.y = b.y = 500; a.size = 1.0; b.size = 1.2;
  tickGame(s, 50);
  assert.equal(s.phase, "ended");
  assert.equal(s.winnerId, b.id);
});

test("REQ11_eatenImmediatelyEndsGame", () => {
  const s = start(12);
  const [a, b] = s.players;
  a.x = b.x = 500; a.y = b.y = 500; a.size = 2; b.size = 1;
  tickGame(s, 50);
  assert.equal(s.phase, "ended");
  assert.equal(s.endReason, "eaten");
});

test("REQ11_timeoutComparesSize", () => {
  const s = start(13);
  s.players[0].size = 2; s.players[1].size = 1; s.remainingMs = 50;
  tickGame(s, 50);
  assert.equal(s.phase, "ended");
  assert.equal(s.winnerId, "p1");
  assert.equal(s.endReason, "timeout");
});

test("REQ11_equalSizeTimeoutIsDraw", () => {
  const s = start(14);
  s.players[0].size = s.players[1].size = 2; s.remainingMs = 50;
  tickGame(s, 50);
  assert.equal(s.isDraw, true);
});

test("REQ12_boostCooldownIs5Seconds", () => {
  const s = start(15);
  assert.equal(requestBoost(s, "p1"), true);
  assert.equal(s.players[0].boostCooldownMs, BOOST_COOLDOWN_MS);
});

test("REQ12_boostDurationIs1Second", () => {
  const s = start(16);
  requestBoost(s, "p1");
  assert.equal(s.players[0].boostRemainingMs, BOOST_DURATION_MS);
  for (let i = 0; i < 20; i++) tickGame(s, 50);
  assert.equal(s.players[0].boostActive, false);
});

test("REQ12_boostSpeedMultiplierIs1_6", () => {
  const s = start(17);
  const p = s.players[0];
  s.players[1].x = 50; s.players[1].y = 50;
  p.x = 500; p.y = 500;
  applyInput(s, "p1", 1, 0);
  requestBoost(s, "p1");
  for (let i = 0; i < 20; i++) tickGame(s, 50);
  assert.equal(p.x, 500 + PLAYER_BASE_SPEED * BOOST_SPEED_MULTIPLIER * 1);
});

test("REQ12_boostRejectedOnCooldown", () => {
  const s = start(18);
  assert.equal(requestBoost(s, "p1"), true);
  assert.equal(requestBoost(s, "p1"), false);
});

test("REQ12_boostCooldownNotNegative", () => {
  const s = start(19);
  requestBoost(s, "p1");
  for (let i = 0; i < 200; i++) tickGame(s, 50);
  assert.ok(s.players[0].boostCooldownMs >= 0);
});

test("REQ13_itemSpawnEvery15Seconds", () => {
  const s = start(20);
  s.spawnItemAccumulatorMs = ITEM_SPAWN_INTERVAL_MS - 1;
  tickGame(s, 1);
  assert.equal(s.items.length, 1);
});

test("REQ13_itemCountNeverExceedsTwo", () => {
  const s = start(21);
  for (let i = 0; i < 1000; i++) tickGame(s, 50);
  assert.ok(s.items.length <= MAX_ITEMS);
});

test("REQ13_pickupReducesCooldownBy2SecondsMin0", () => {
  const s = start(22);
  const p = s.players[0];
  requestBoost(s, "p1");
  p.boostCooldownMs = 1500;
  s.items = [{ id: "i1", x: p.x, y: p.y, type: "cooldown" }];
  tickGame(s, 50);
  assert.equal(p.boostCooldownMs, 0);
});

test("REQ13_itemRemovedAfterPickup", () => {
  const s = start(23);
  const p = s.players[0];
  s.items = [{ id: "i1", x: p.x, y: p.y, type: "cooldown" }];
  tickGame(s, 50);
  assert.equal(s.items.length, 0);
});

test("REQ14_snapshotContainsRequiredFields", () => {
  const s = start(24);
  const snap = getSnapshot(s);
  for (const k of ["tick","serverTimeMs","phase","roomCode","world","remainingMs","players","fish","items"]) assert.ok(k in snap, k);
  assert.equal(snap.world.width, WORLD_WIDTH);
  assert.equal(snap.world.height, WORLD_HEIGHT);
});

test("REQ14_snapshotDoesNotLeakInternalFields", () => {
  const snap = getSnapshot(start(25));
  assert.equal("rngState" in snap, false);
  assert.equal("fishSpawnAccumulatorMs" in snap, false);
});



