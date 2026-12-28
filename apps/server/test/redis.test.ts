import test from "node:test";
import assert from "node:assert/strict";
import { RoomManager } from "../src/rooms.ts";
import { RedisRoomRouter } from "../src/redis-router.ts";

test("Redis route set/get/delete/size", () => {
  const router = new RedisRoomRouter();
  const code = "TEST99";
  router.set(code, "instance-1");
  assert.equal(router.get(code), "instance-1");
  assert.ok(router.size() >= 1);
  router.delete(code);
  assert.equal(router.get(code), null);
});

test("RoomManager with Redis router creates and deletes route", () => {
  const router = new RedisRoomRouter();
  const manager = new RoomManager({ router });
  const h = manager.createRoom();
  assert.equal(router.get(h.roomCode), "instance-1");
  manager.leaveRoom(h.roomCode, h.playerId);
  assert.equal(router.get(h.roomCode), null);
});

test("Redis service unavailable throws", () => {
  const router = new RedisRoomRouter({ port: 6399 });
  assert.throws(() => router.get("X"), (e) => e.code === "SERVICE_UNAVAILABLE");
});
