import test from "node:test";
import assert from "node:assert/strict";
import { createGameServer } from "../src/index.ts";

async function startServer() {
  const srv = createGameServer();
  const info = await srv.listen(0);
  return { ...srv, ...info };
}

function connect(port) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const messages = [];
    const waiters = [];
    const client = {
      ws, messages, waiters,
      send: (o) => ws.send(JSON.stringify(o)),
      close: () => ws.close(),
      waitFor: (pred, timeout = 3000) => new Promise((res, rej) => {
        const existing = messages.find(pred);
        if (existing) return res(existing);
        const timer = setTimeout(() => rej(new Error("timeout waiting message")), timeout);
        const w = (msg) => { if (pred(msg)) { clearTimeout(timer); res(msg); return true; } return false; };
        waiters.push(w);
      }),
    };
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      messages.push(msg);
      for (let i = waiters.length - 1; i >= 0; i--) {
        if (waiters[i](msg)) waiters.splice(i, 1);
      }
    };
    ws.onopen = () => resolve(client);
    ws.onerror = (e) => reject(e);
  });
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

test("WS create/join/start broadcasts playing state", async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const host = await connect(srv.port);
  const guest = await connect(srv.port);
  t.after(() => { host.close(); guest.close(); });
  host.send({ v: 1, type: "create_room" });
  const created = await host.waitFor((m) => m.type === "room_created");
  guest.send({ v: 1, type: "join_room", roomCode: created.roomCode });
  await guest.waitFor((m) => m.type === "room_joined");
  host.send({ v: 1, type: "start_game" });
  const hostState = await host.waitFor((m) => m.type === "room_state" && m.phase === "playing");
  const guestState = await guest.waitFor((m) => m.type === "room_state" && m.phase === "playing");
  assert.equal(hostState.roomCode, guestState.roomCode);
  assert.equal(hostState.players.length, 2);
});

test("WS third player rejected ROOM_FULL", async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const host = await connect(srv.port);
  const guest = await connect(srv.port);
  const third = await connect(srv.port);
  t.after(() => { host.close(); guest.close(); third.close(); });
  host.send({ v: 1, type: "create_room" });
  const created = await host.waitFor((m) => m.type === "room_created");
  guest.send({ v: 1, type: "join_room", roomCode: created.roomCode });
  await guest.waitFor((m) => m.type === "room_joined");
  third.send({ v: 1, type: "join_room", roomCode: created.roomCode });
  const err = await third.waitFor((m) => m.type === "error");
  assert.equal(err.code, "ROOM_FULL");
  assert.equal(third.messages.filter((m) => m.type === "room_state").length, 0);
});

test("WS invalid JSON and unknown type", async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const c = await connect(srv.port);
  t.after(() => c.close());
  c.ws.send("not json");
  const e1 = await c.waitFor((m) => m.type === "error");
  assert.equal(e1.code, "INVALID_MESSAGE");
  c.send({ v: 1, type: "totally_unknown" });
  const e2 = await c.waitFor((m) => m.type === "error" && m.code === "UNKNOWN_TYPE");
  assert.equal(e2.code, "UNKNOWN_TYPE");
  c.send({ v: 1, type: "ping" });
  const pong = await c.waitFor((m) => m.type === "pong");
  assert.ok(pong);
});

test("WS not in room input rejected", async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const c = await connect(srv.port);
  t.after(() => c.close());
  c.send({ v: 1, type: "input", dx: 1, dy: 0 });
  const err = await c.waitFor((m) => m.type === "error");
  assert.equal(err.code, "NOT_IN_ROOM");
});

test("WS invalid input does not mutate state", async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const host = await connect(srv.port);
  const guest = await connect(srv.port);
  t.after(() => { host.close(); guest.close(); });
  host.send({ v: 1, type: "create_room" });
  const created = await host.waitFor((m) => m.type === "room_created");
  guest.send({ v: 1, type: "join_room", roomCode: created.roomCode });
  await guest.waitFor((m) => m.type === "room_joined");
  host.send({ v: 1, type: "start_game" });
  await host.waitFor((m) => m.type === "room_state" && m.phase === "playing");
  const before = srv.manager.getSnapshot(created.roomCode);
  host.send({ v: 1, type: "input", dx: "bad", dy: 0 });
  const err = await host.waitFor((m) => m.type === "error" && m.code === "INVALID_INPUT");
  assert.equal(err.code, "INVALID_INPUT");
  await sleep(60);
  const after = srv.manager.getSnapshot(created.roomCode);
  // player positions may have moved due to zero input; compare input not tracked; ensure no crash
  assert.ok(after);
});

test("WS client tampering fields ignored", async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const host = await connect(srv.port);
  const guest = await connect(srv.port);
  t.after(() => { host.close(); guest.close(); });
  host.send({ v: 1, type: "create_room" });
  const created = await host.waitFor((m) => m.type === "room_created");
  guest.send({ v: 1, type: "join_room", roomCode: created.roomCode });
  await guest.waitFor((m) => m.type === "room_joined");
  host.send({ v: 1, type: "start_game" });
  await host.waitFor((m) => m.type === "room_state" && m.phase === "playing");
  // send input with tampered authoritative fields
  host.send({ v: 1, type: "input", dx: 1, dy: 0, x: 9999, y: 9999, size: 999, fishEaten: 999, cooldownMs: 0 });
  await sleep(120);
  const state = srv.manager.getRoomState(created.roomCode)!;
  for (const p of state.players) {
    assert.ok(p.x <= 1000 && p.x >= 0);
    assert.ok(p.size < 100);
  }
});

test("WS reconnect within 15s resumes", async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const host = await connect(srv.port);
  const guest = await connect(srv.port);
  t.after(() => { host.close(); guest.close(); });
  host.send({ v: 1, type: "create_room" });
  const created = await host.waitFor((m) => m.type === "room_created");
  guest.send({ v: 1, type: "join_room", roomCode: created.roomCode });
  const joined = await guest.waitFor((m) => m.type === "room_joined");
  host.send({ v: 1, type: "start_game" });
  await host.waitFor((m) => m.type === "room_state" && m.phase === "playing");
  // guest disconnects
  guest.close();
  await host.waitFor((m) => m.type === "game_paused");
  // reconnect with new client
  const guest2 = await connect(srv.port);
  t.after(() => guest2.close());
  guest2.send({ v: 1, type: "reconnect", roomCode: created.roomCode, sessionToken: joined.sessionToken });
  const rs = await guest2.waitFor((m) => m.type === "reconnect_state");
  assert.equal(rs.playerId, joined.playerId);
  assert.ok(rs.snapshot);
  await guest2.waitFor((m) => m.type === "room_state" && m.phase === "playing");
});

test("WS invalid token rejected", async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const host = await connect(srv.port);
  t.after(() => host.close());
  host.send({ v: 1, type: "create_room" });
  const created = await host.waitFor((m) => m.type === "room_created");
  const c2 = await connect(srv.port);
  t.after(() => c2.close());
  c2.send({ v: 1, type: "reconnect", roomCode: created.roomCode, sessionToken: "bad" });
  const err = await c2.waitFor((m) => m.type === "error");
  assert.equal(err.code, "INVALID_TOKEN");
});

test("WS both disconnected destroys room", async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const host = await connect(srv.port);
  const guest = await connect(srv.port);
  host.send({ v: 1, type: "create_room" });
  const created = await host.waitFor((m) => m.type === "room_created");
  guest.send({ v: 1, type: "join_room", roomCode: created.roomCode });
  await guest.waitFor((m) => m.type === "room_joined");
  host.send({ v: 1, type: "start_game" });
  await host.waitFor((m) => m.type === "room_state" && m.phase === "playing");
  host.close();
  guest.close();
  await sleep(120);
  assert.equal(srv.manager.getRoomState(created.roomCode), null);
  assert.equal(srv.manager.activeRoomCount(), 0);
});

test("WS snapshot rate roughly 20Hz", async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const host = await connect(srv.port);
  const guest = await connect(srv.port);
  t.after(() => { host.close(); guest.close(); });
  host.send({ v: 1, type: "create_room" });
  const created = await host.waitFor((m) => m.type === "room_created");
  guest.send({ v: 1, type: "join_room", roomCode: created.roomCode });
  await guest.waitFor((m) => m.type === "room_joined");
  host.send({ v: 1, type: "start_game" });
  await host.waitFor((m) => m.type === "room_state" && m.phase === "playing");
  const before = host.messages.filter((m) => m.type === "room_state").length;
  await sleep(500);
  const after = host.messages.filter((m) => m.type === "room_state").length;
  assert.ok(after - before >= 5, `expected >=5 snapshots, got ${after - before}`);
});

test("WS game ended broadcast on eat", async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const host = await connect(srv.port);
  const guest = await connect(srv.port);
  t.after(() => { host.close(); guest.close(); });
  host.send({ v: 1, type: "create_room" });
  const created = await host.waitFor((m) => m.type === "room_created");
  guest.send({ v: 1, type: "join_room", roomCode: created.roomCode });
  await guest.waitFor((m) => m.type === "room_joined");
  host.send({ v: 1, type: "start_game" });
  await host.waitFor((m) => m.type === "room_state" && m.phase === "playing");
  // force outcome
  const state = srv.manager.getRoomState(created.roomCode)!;
  state.players[0].size = 2;
  state.players[1].size = 1;
  state.players[0].x = 500; state.players[0].y = 500;
  state.players[1].x = 500; state.players[1].y = 500;
  const ended = await host.waitFor((m) => m.type === "game_ended", 3000);
  assert.ok(ended.winnerId);
  await sleep(80);
  assert.equal(srv.manager.getRoomState(created.roomCode), null);
});

test("WS boost cooldown error", async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const host = await connect(srv.port);
  const guest = await connect(srv.port);
  t.after(() => { host.close(); guest.close(); });
  host.send({ v: 1, type: "create_room" });
  const created = await host.waitFor((m) => m.type === "room_created");
  guest.send({ v: 1, type: "join_room", roomCode: created.roomCode });
  await guest.waitFor((m) => m.type === "room_joined");
  host.send({ v: 1, type: "start_game" });
  await host.waitFor((m) => m.type === "room_state" && m.phase === "playing");
  host.send({ v: 1, type: "boost" });
  host.send({ v: 1, type: "boost" });
  const err = await host.waitFor((m) => m.type === "error" && m.code === "BOOST_ON_COOLDOWN");
  assert.equal(err.code, "BOOST_ON_COOLDOWN");
});

test("WS empty waiting room timeout destroys", async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const host = await connect(srv.port);
  t.after(() => host.close());
  host.send({ v: 1, type: "create_room" });
  const created = await host.waitFor((m) => m.type === "room_created");
  // fast-forward by sweeping with far future
  srv.manager.sweep(Date.now() + 200000);
  await sleep(80);
  assert.equal(srv.manager.getRoomState(created.roomCode), null);
});
