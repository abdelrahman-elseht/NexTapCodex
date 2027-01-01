// Owns why the system answered 5xx: each driver notes every 5xx by operation (order, confirm, ready, status, cancel,
// socket) with the lab entry's text (lab-why.ts); merge.mjs turns them and the orders into "5xx by text and phase" and a
// line for every 10 s of each phase.
import { percentiles } from "./record.mjs";

const events = [];
export function seen(op, status, text) {
  if (status >= 500 && events.length < 200_000) events.push([Date.now(), op, text || `(no x-lt-error) ${status}`]);
}
/** What this driver saw, counted per 10 s since the agreed start. */
export function seenSince(t0) {
  const out = new Map();
  for (const [t, op, text] of events) {
    const slot = Math.floor((t - t0) / 10_000), key = `${slot}\t${op}\t${text}`;
    out.set(key, out.get(key) ?? { slot, op, text, n: 0 });
    out.get(key).n++;
  }
  return [...out.values()];
}

/** All drivers together. A 5xx after the last phase (the drain) counts in the last one. */
export function why(parts, planned) {
  const phaseAt = (slot) => slot < 0 ? "before the start" : planned.findLast((p) => p.at <= slot * 10)?.name;
  const errors = new Map(), slots = new Map();
  const line = (phase, from) => {
    const key = `${phase}\t${from}`;
    if (!slots.has(key)) slots.set(key, { phase, from, sent: 0, accepted: 0, order5xx: 0, other5xx: 0, ms: [] });
    return slots.get(key);
  };
  for (const part of parts) {
    for (const { slot, op, text, n } of part.errors ?? []) {
      const phase = phaseAt(slot), key = `${phase}\t${op}\t${text}`;
      errors.set(key, errors.get(key) ?? { phase, op, text, n: 0 });
      errors.get(key).n += n;
      if (op !== "order" && slot >= 0) line(phase, slot * 10 - planned.find((p) => p.name === phase).at).other5xx += n;
    }
    for (const r of part.records) {
      const phase = planned.find((p) => p.name === r.phase);
      if (!phase || r.extra) continue;
      const one = line(phase.name, Math.max(0, Math.floor((r.started - part.t0 - phase.at * 1000) / 10_000) * 10));
      one.sent++;
      if (r.accepted) one.accepted++;
      if (r.status >= 500) one.order5xx++;
      if (r.tSend !== undefined && r.tAccept !== undefined && !r.net) one.ms.push(r.tAccept - r.tSend);
    }
  }
  const order = (x) => planned.findIndex((p) => p.name === x.phase) * 1e6 + x.from;
  return { errors: [...errors.values()].sort((a, b) => b.n - a.n),
    timeline: [...slots.values()].sort((a, b) => order(a) - order(b)).map(({ ms, ...x }) => { const p = percentiles(ms); return { ...x, p50: p.p50 ?? null, p95: p.p95 ?? null }; }) };
}
