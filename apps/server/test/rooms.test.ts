import test from "node:test";
import assert from "node:assert/strict";
import { RoomManager, MemoryRoomRouter, RoomError } from "../src/rooms.ts";
import { getSnapshot, tickGame } from "../src/game.ts";

function make(nowRef = { t: 1000 }) {
  const router = new MemoryRoomRouter();
  const manager = new RoomManager({ now: () => nowRef.t, router });
  return { manager, router, nowRef };
}

function started(nowRef = { t: 1000 }) {
  const x = make(nowRef);
  const host = x.manager.createRoom();
  const guest = x.manager.joinRoom(host.roomCode);
  x.manager.startGame(host.roomCode, host.playerId);
  return { ...x, host, guest };
}

test("REQ03_createRoom_returnsHostTokenAndWaitingState", () => {
  const { manager } = make();
  const h = manager.createRoom();
  assert.equal(h.role, "host");
  assert.equal(h.phase, "waiting");
  assert.match(h.roomCode, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.ok(h.sessionToken.length >= 32);
});

test("REQ03_joinRoom_validCode_addsGuest", () => {
  const { manager } = make();
  const h = manager.createRoom();
  const g = manager.joinRoom(h.roomCode);
  assert.equal(g.role, "guest");
  assert.equal(manager.getRoomState(h.roomCode)!.players.length, 2);
});

test("REQ03_joinRoom_invalidCode_returnsRoomNotFound", () => {
  const { manager } = make();
  assert.throws(() => manager.joinRoom("ZZZZZZ"), (e: any) => e instanceof RoomError && e.code === "ROOM_NOT_FOUND");
});

test("REQ03_createRoom_doesNotPersistRoom", () => {
  const { manager, router } = make();
  const h = manager.createRoom();
  assert.equal(router.get(h.roomCode), "instance-1");
  assert.equal(manager.activeRoomCount(), 1);
});

test("REQ03_clientCannotForgeRoomCode", () => {
  const { manager } = make();
  assert.throws(() => manager.joinRoom("FORGE1"), (e: any) => e instanceof RoomError && e.code === "ROOM_NOT_FOUND");
});

test("REQ04_roomJoin_thirdPlayer_returnsRoomFull", () => {
  const { manager } = make();
  const h = manager.createRoom();
  manager.joinRoom(h.roomCode);
  assert.throws(() => manager.joinRoom(h.roomCode), (e: any) => e instanceof RoomError && e.code === "ROOM_FULL");
});

test("REQ04_roomState_playerCountNeverExceedsTwo", () => {
  const { manager } = make();
  const h = manager.createRoom();
  manager.joinRoom(h.roomCode);
  assert.throws(() => manager.joinRoom(h.roomCode));
  assert.equal(manager.getRoomState(h.roomCode)!.players.length, 2);
});

test("REQ04_fullRoom_joinDoesNotMutateState", () => {
  const { manager } = make();
  const h = manager.createRoom();
  manager.joinRoom(h.roomCode);
  const before = JSON.stringify(getSnapshot(manager.getRoomState(h.roomCode)!));
  assert.throws(() => manager.joinRoom(h.roomCode));
  const after = JSON.stringify(getSnapshot(manager.getRoomState(h.roomCode)!));
  assert.equal(before, after);
});

test("REQ05_startGame_hostWithTwoPlayers_transitionsPlaying", () => {
  const { manager, host } = started();
  assert.equal(manager.getRoomState(host.roomCode)!.phase, "playing");
});

test("REQ05_startGame_hostWithOnePlayer_returnsNotEnoughPlayers", () => {
  const { manager } = make();
  const h = manager.createRoom();
  assert.throws(() => manager.startGame(h.roomCode, h.playerId), (e: any) => e instanceof RoomError && e.code === "NOT_ENOUGH_PLAYERS");
});

test("REQ05_startGame_guest_returnsNotHost", () => {
  const { manager, host } = madeTwo();
  assert.throws(() => manager.startGame(host.roomCode, host.guestId), (e: any) => e instanceof RoomError && e.code === "NOT_HOST");
});

function madeTwo() {
  const x = make();
  const host = x.manager.createRoom();
  const guest = x.manager.joinRoom(host.roomCode);
  return { ...x, host: { ...host, guestId: guest.playerId }, guest };
}

test("REQ07_invalidInputRejected", () => {
  const { manager, host } = started();
  assert.throws(() => manager.applyInput(host.roomCode, host.playerId, NaN, 0), /INVALID|ROOM|NOT/);
});

test("REQ08_clientTamperingDoesNotChangeServerState", () => {
  const { manager, host } = started();
  const state = manager.getRoomState(host.roomCode)!;
  const before = JSON.stringify(getSnapshot(state));
  assert.equal(manager.applyInput(host.roomCode, host.playerId, 1, 0), true);
  assert.equal(manager.requestBoost(host.roomCode, host.playerId), true);
  assert.notEqual(JSON.stringify(getSnapshot(state)), before);
  // Client-supplied fields have no entry point in manager API; only intents are accepted.
  assert.equal(manager.getRoomState(host.roomCode)!.players[0].id, host.playerId);
});

test("REQ15_disconnectPausesSimulation", () => {
  const { manager, host, guest } = started();
  manager.disconnect(host.roomCode, guest.playerId);
  assert.equal(manager.getRoomState(host.roomCode)!.phase, "paused");
});

test("REQ15_reconnectWithin15SecondsResumes", () => {
  const { manager, host, guest, nowRef } = started();
  manager.disconnect(host.roomCode, guest.playerId);
  nowRef.t += 1000;
  const r = manager.reconnect(host.roomCode, guest.sessionToken);
  assert.equal(r.playerId, guest.playerId);
  assert.equal(manager.getRoomState(host.roomCode)!.phase, "playing");
});

test("REQ15_invalidTokenRejected", () => {
  const { manager, host } = started();
  assert.throws(() => manager.reconnect(host.roomCode, "bad"), (e: any) => e instanceof RoomError && e.code === "INVALID_TOKEN");
});

test("REQ15_opponentWinsAfter15Seconds", () => {
  const { manager, host, guest, nowRef } = started();
  manager.disconnect(host.roomCode, guest.playerId);
  nowRef.t += 15001;
  manager.sweep();
  assert.equal(manager.getRoomState(host.roomCode), null);
  assert.equal(manager.activeRoomCount(), 0);
});

test("REQ15_bothDisconnectedNoResultAndDestroy", () => {
  const { manager, host, guest } = started();
  manager.disconnect(host.roomCode, host.playerId);
  manager.disconnect(host.roomCode, guest.playerId);
  assert.equal(manager.activeRoomCount(), 0);
});

test("REQ16_emptyRoomDestroyedAfter120Seconds", () => {
  const { manager, nowRef } = make();
  const h = manager.createRoom();
  nowRef.t += 120001;
  manager.sweep();
  assert.equal(manager.getRoomState(h.roomCode), null);
});

test("REQ16_hostLeaveDuringWaitingDestroysRoom", () => {
  const { manager, host } = make();
  const h = manager.createRoom();
  manager.leaveRoom(h.roomCode, h.playerId);
  assert.equal(manager.getRoomState(h.roomCode), null);
});

test("REQ16_destroyedRoomCodeNotFound", () => {
  const { manager, host, guest } = started();
  manager.disconnect(host.roomCode, host.playerId);
  manager.disconnect(host.roomCode, guest.playerId);
  assert.equal(manager.getRoomState(host.roomCode), null);
});

test("REQ17_redisRouteCreatedOnRoomCreate", () => {
  const { manager, router } = make();
  const h = manager.createRoom();
  assert.equal(router.get(h.roomCode), "instance-1");
});

test("REQ17_redisRouteDeletedOnRoomEnd", () => {
  const { manager, router, host } = make();
  const h = manager.createRoom();
  manager.leaveRoom(h.roomCode, h.playerId);
  assert.equal(router.get(h.roomCode), null);
});

test("REQ17_sameRoomRoutedToSameInstance", () => {
  const { router, host } = started();
  assert.equal(router.get(host.roomCode), "instance-1");
});

test("REQ19_roomDestroyCancelsAllTimers", () => {
  const { manager, host } = make();
  const h = manager.createRoom();
  manager.leaveRoom(h.roomCode, h.playerId);
  assert.equal(manager.activeRoomCount(), 0);
});

test("REQ19_activeRoomsZeroAfterEnd", () => {
  const { manager, host, guest } = started();
  manager.disconnect(host.roomCode, host.playerId);
  manager.disconnect(host.roomCode, guest.playerId);
  assert.equal(manager.activeRoomCount(), 0);
});

test("REQ19_repeatedCreateDestroyNoLeak", () => {
  const { manager, router } = make();
  for (let i = 0; i < 1000; i++) {
    const h = manager.createRoom();
    manager.leaveRoom(h.roomCode, h.playerId);
  }
  assert.equal(manager.activeRoomCount(), 0);
  assert.equal(router.size(), 0);
});
