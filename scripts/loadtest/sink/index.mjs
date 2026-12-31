// The load test's stand-in for the browsers' push services: answers 201 to every push and hands it, still encrypted, to
// the driver over a WebSocket kept by one of a few Durable Objects. It never decrypts anything.
/* global WebSocketPair */
import { DurableObject } from "cloudflare:workers";

const KEPT_MAX = 2000;

export class Inbox extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.kept = [];
    this.counts = { received: 0, forwarded: 0, dropped: 0 };
  }
  async fetch(request) {
    if (request.headers.get("Upgrade") === "websocket") {
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      for (const message of this.kept.splice(0)) { server.send(message); this.counts.forwarded++; }
      return new Response(null, { status: 101, webSocket: client });
    }
    if (request.method === "GET") return Response.json(this.counts);
    const bytes = new Uint8Array(await request.arrayBuffer());
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    const message = JSON.stringify({ c: Number(new URL(request.url).pathname.split("/").pop()), b: btoa(binary) });
    this.counts.received++;
    const socket = this.ctx.getWebSockets().at(-1);
    try { if (!socket) throw new Error("no listener"); socket.send(message); this.counts.forwarded++; }
    catch { if (this.kept.length < KEPT_MAX) this.kept.push(message); else this.counts.dropped++; }
    return new Response(null, { status: 201 });
  }
  webSocketMessage(socket, message) { if (message === "ping") socket.send("pong"); }
}

export default {
  fetch(request, env) {
    // /push/<key>/<shard>/<cafe>, /listen|up|stats/<key>/<shard>: the setup chooses a cafe's shard so that it reaches its driver
    const [, kind, key, id] = new URL(request.url).pathname.split("/");
    if (!env.SINK_KEY || key !== env.SINK_KEY || !/^\d+$/.test(id ?? "")) return new Response(null, { status: kind === "up" ? 200 : 404 });
    return env.INBOX.get(env.INBOX.idFromName(`shard-${Number(id)}`)).fetch(request);
  },
};
