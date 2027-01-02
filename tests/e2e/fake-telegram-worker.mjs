// The local journeys' stand-in for api.telegram.org: start-local-worker.mjs binds it to the Worker as TELEGRAM_API, so no
// bot message of a local run can reach Telegram. It hands each call to the journey that plays Telegram on this port
// (journey-telegram.ts); with no such journey running, the call fails as it does when Telegram is down.
const FAKE_TELEGRAM_PORT = 8791;

export default {
  async fetch(request) {
    const url = new globalThis.URL(request.url);
    try {
      return await globalThis.fetch(`http://127.0.0.1:${FAKE_TELEGRAM_PORT}${url.pathname}`, { method: request.method, headers: { "content-type": "application/json" }, body: await request.text() });
    } catch { return new globalThis.Response("no journey plays Telegram", { status: 502 }); }
  },
};
