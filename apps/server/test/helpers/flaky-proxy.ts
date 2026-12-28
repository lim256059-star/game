import http from "node:http";
import { acceptUpgrade } from "../../src/ws.ts";

export interface FlakyProxyOptions {
  targetPort: number;
  delayMs?: number;
  loss?: number;
  seed?: number;
}

export async function startFlakyProxy(opts: FlakyProxyOptions) {
  const delayMs = opts.delayMs ?? 100;
  const loss = opts.loss ?? 0;
  let rngState = (opts.seed ?? 12345) >>> 0;
  function rand() {
    rngState = (rngState * 1664525 + 1013904223) >>> 0;
    return rngState / 0x100000000;
  }

  const server = http.createServer((req, res) => { res.writeHead(404); res.end(); });
  server.on("upgrade", (req: any, socket: any, head: Buffer) => {
    const clientConn = acceptUpgrade(req, socket, head);
    const serverWs: any = new WebSocket(`ws://127.0.0.1:${opts.targetPort}`);
    let serverOpen = false;
    const pendingFromClient: string[] = [];
    serverWs.onopen = () => {
      serverOpen = true;
      for (const m of pendingFromClient) serverWs.send(m);
      pendingFromClient.length = 0;
    };
    serverWs.onmessage = (ev: any) => {
      const data = String(ev.data);
      let drop = false;
      try {
        const obj = JSON.parse(data);
        if (obj.type === "room_state" && rand() < loss) drop = true;
      } catch {}
      if (drop) return;
      setTimeout(() => clientConn.send(data), delayMs);
    };
    serverWs.onclose = () => clientConn.close();
    serverWs.onerror = () => clientConn.close();
    clientConn.onMessage((data: string) => {
      let drop = false;
      try {
        const obj = JSON.parse(data);
        const essential = obj.type === "create_room" || obj.type === "join_room" || obj.type === "reconnect";
        if (!essential && rand() < loss) drop = true;
      } catch {}
      if (drop) return;
      setTimeout(() => {
        if (serverOpen) serverWs.send(data);
        else pendingFromClient.push(data);
      }, delayMs);
    });
    clientConn.onClose(() => { try { serverWs.close(); } catch {} });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as any).port;
  return {
    port,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
