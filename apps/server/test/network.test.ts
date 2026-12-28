import test from "node:test";
import assert from "node:assert/strict";
import { createGameServer } from "../src/index.ts";
import { startFlakyProxy } from "./helpers/flaky-proxy.ts";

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
    const client = { ws, messages, waiters, send: (o) => ws.send(JSON.stringify(o)), close: () => ws.close(), waitFor: (pred, timeout = 5000) => new Promise((res, rej) => { const existing = messages.find(pred); if (existing) return res(existing); const timer = setTimeout(() => rej(new Error("timeout waiting message")), timeout); const w = (msg) => { if (pred(msg)) { clearTimeout(timer); res(msg); return true; } return false; }; waiters.push(w); }) };
    ws.onmessage = (ev) => { const msg = JSON.parse(ev.data); messages.push(msg); for (let i = waiters.length - 1; i >= 0; i--) if (waiters[i](msg)) waiters.splice(i, 1); };
    ws.onopen = () => resolve(client);
    ws.onerror = (e) => reject(e);
  });
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

test("network 100ms delay + loss keeps two clients consistent", async (t) => {
  const srv = await startServer();
  t.after(() => srv.close());
  const hostProxy = await startFlakyProxy({ targetPort: srv.port, delayMs: 100, loss: 0.05, seed: 1 });
  const guestProxy = await startFlakyProxy({ targetPort: srv.port, delayMs: 100, loss: 0.05, seed: 2 });
  t.after(() => { hostProxy.close(); guestProxy.close(); });
  const host = await connect(hostProxy.port);
  const guest = await connect(guestProxy.port);
  t.after(() => { host.close(); guest.close(); });

  host.send({ v: 1, type: "create_room" });
  const created = await host.waitFor((m) => m.type === "room_created", 5000);
  guest.send({ v: 1, type: "join_room", roomCode: created.roomCode });
  await guest.waitFor((m) => m.type === "room_joined", 5000);
  host.send({ v: 1, type: "start_game" });
  await host.waitFor((m) => m.type === "room_state" && m.phase === "playing", 5000);
  await guest.waitFor((m) => m.type === "room_state" && m.phase === "playing", 5000);

  // collect snapshots
  await sleep(700);
  const hostSnaps = host.messages.filter((m) => m.type === "room_state" && m.phase === "playing");
  const guestSnaps = guest.messages.filter((m) => m.type === "room_state" && m.phase === "playing");
  // find common tick
  const guestByTick = new Map(guestSnaps.map((m) => [m.tick, m]));
  let common = null;
  for (const h of hostSnaps) {
    if (guestByTick.has(h.tick)) { common = [h, guestByTick.get(h.tick)]; break; }
  }
  assert.ok(common, "expected at least one common tick snapshot");
  assert.deepEqual(common[0], common[1]);
});
