// Owns what D1 cost the run, by statement (lab-cost.ts sends it with each answer): a driver adds it up by the phase it
// is in when the answer comes, and merge.mjs adds the drivers and keeps the dearest statements of each group of phases.
const BEFORE = "before the first phase";
let phase = BEFORE;
const sums = new Map(), reads = new Map();

export function costPhase(name) { phase = name; }
export function spent(text) {
  if (!text) return;
  const [op, warm, ...rows] = String(text).split(";");
  const [asked, skipped] = warm.split(",").map(Number);
  if (asked) {
    const one = reads.get(phase) ?? { phase, reads: 0, warm: 0 };
    one.reads += asked; one.warm += skipped;
    reads.set(phase, one);
  }
  for (const row of rows) {
    const [label, ...values] = row.split("|");
    const key = `${phase}\t${op}\t${label}`;
    const one = sums.get(key) ?? { phase, op, label, values: [0, 0, 0, 0, 0] };
    values.forEach((value, i) => { one.values[i] += Number(value); });
    sums.set(key, one);
  }
}
export const costs = () => ({ statements: [...sums.values()], reads: [...reads.values()] });

const GROUPS = { step: "steps", recover: "recover", jump: "jump", hot: "one hot cafe" };
/** All drivers together: per group of phases, the `top` statements by D1's own time, with the group's totals. */
export function costReport(parts, planned, top = 20) {
  const groupOf = (name) => GROUPS[planned.find((one) => one.name === name)?.kind] ?? name;
  const groups = new Map();
  const group = (name) => {
    const key = groupOf(name);
    if (!groups.has(key)) groups.set(key, { group: key, reads: 0, warm: 0, statements: new Map() });
    return groups.get(key);
  };
  for (const part of parts) {
    for (const one of part.cost?.reads ?? []) { const of = group(one.phase); of.reads += one.reads; of.warm += one.warm; }
    for (const { phase: name, op, label, values } of part.cost?.statements ?? []) {
      const of = group(name).statements, key = `${op}\t${label}`;
      const sum = of.get(key) ?? { op, label, values: [0, 0, 0, 0, 0] };
      values.forEach((value, i) => { sum.values[i] += value; });
      of.set(key, sum);
    }
  }
  const order = [BEFORE, ...Object.values(GROUPS)];
  return [...groups.values()].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group)).map((one) => {
    const list = [...one.statements.values()].sort((a, b) => b.values[1] - a.values[1] || b.values[2] - a.values[2]);
    const total = list.reduce((sum, x) => sum + x.values[1], 0);
    return { group: one.group, orderReads: one.reads, warmReads: one.warm, d1Ms: Math.round(total), statements: list.length,
      top: list.slice(0, top).map(({ op, label, values: [count, d1, wall, read, written] }) => ({ op, label, count, d1Ms: Math.round(d1 * 10) / 10,
        share: total ? Math.round(d1 / total * 1000) / 10 : 0, meanD1Ms: Math.round(d1 / count * 100) / 100, meanWorkerMs: Math.round(wall / count * 10) / 10, read, written })) };
  });
}
