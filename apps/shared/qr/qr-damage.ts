// Owns the readability guard for a centre logo: how many codewords of each error-correction block a logo pad covers, at
// level H, for versions 1 to 13 (the logo is never drawn above 13). A pad is allowed only while every block keeps at least
// a fifth of its correction capacity free; that is the margin the Wi-Fi QR's logo has always had (11 of 14 at version 2).
// Excludes placement and drawing (branded-qr.ts).

/** Level H Reed-Solomon blocks per version, as [count, total codewords, data codewords] groups (ISO/IEC 18004, Table 9). */
const LEVEL_H_BLOCKS: number[][] = [
  [1, 26, 9], [1, 44, 16], [2, 35, 13], [4, 25, 9], [2, 33, 11, 2, 34, 12], [4, 43, 15], [4, 39, 13, 1, 40, 14],
  [4, 40, 14, 2, 41, 15], [4, 36, 12, 4, 37, 13], [6, 43, 15, 2, 44, 16], [3, 36, 12, 8, 37, 13], [7, 42, 14, 4, 43, 15],
  [12, 33, 11, 4, 34, 12],
];

type Layout = { blockOf: Map<string, { block: number; codeword: number }>; capacity: number };
const layouts = new Map<number, Layout>();

/** Which block and codeword each data module belongs to, from the standard zigzag placement and block interleaving. */
function layoutFor(version: number, isFunction: (row: number, col: number) => boolean): Layout | null {
  const table = LEVEL_H_BLOCKS[version - 1];
  if (!table) return null;
  const cached = layouts.get(version);
  if (cached) return cached;
  const n = 17 + 4 * version;
  const blocks: Array<{ data: number; total: number }> = [];
  for (let index = 0; index < table.length; index += 3) {
    for (let copy = 0; copy < table[index]!; copy++) blocks.push({ total: table[index + 1]!, data: table[index + 2]! });
  }
  const ec = blocks[0]!.total - blocks[0]!.data;
  const sequence: number[] = [];
  const maxData = Math.max(...blocks.map((block) => block.data));
  for (let j = 0; j < maxData; j++) blocks.forEach((block, index) => { if (j < block.data) sequence.push(index); });
  for (let j = 0; j < ec; j++) blocks.forEach((_, index) => sequence.push(index));
  const blockOf = new Map<string, { block: number; codeword: number }>();
  let bit = 0;
  let upward = true;
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < n; step++) {
      const row = upward ? n - 1 - step : step;
      for (const c of [col, col - 1]) {
        if (isFunction(row, c)) continue;
        const codeword = Math.floor(bit / 8);
        if (codeword < sequence.length) blockOf.set(`${row},${c}`, { block: sequence[codeword]!, codeword });
        bit++;
      }
    }
    upward = !upward;
  }
  const layout = { blockOf, capacity: Math.floor(ec / 2) };
  layouts.set(version, layout);
  return layout;
}

/** The most codewords one block loses under the pad, and what one block can correct. Null above version 13. */
export function padDamage(version: number, covered: Array<[number, number]>, isFunction: (row: number, col: number) => boolean):
  { worst: number; capacity: number } | null {
  const layout = layoutFor(version, isFunction);
  if (!layout) return null;
  const perBlock = new Map<number, Set<number>>();
  for (const [row, col] of covered) {
    const place = layout.blockOf.get(`${row},${col}`);
    if (!place) continue;
    const set = perBlock.get(place.block) ?? new Set<number>();
    set.add(place.codeword);
    perBlock.set(place.block, set);
  }
  let worst = 0;
  for (const set of perBlock.values()) worst = Math.max(worst, set.size);
  return { worst, capacity: layout.capacity };
}

/** True while every block keeps at least a fifth of its correction capacity free. */
export function padIsReadable(damage: { worst: number; capacity: number } | null): boolean {
  return damage !== null && damage.worst * 5 <= damage.capacity * 4;
}
