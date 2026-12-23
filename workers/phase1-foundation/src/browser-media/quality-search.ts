// Owns the quality search of the photo compressor: which quality levels to encode, and which result to keep.
// Pure: the caller supplies one encode-and-measure trial per level. Used by automatic-compression-worker.ts.
// searchQuality: the slot-cap grid search. searchRescueQuality: the rescue-size search (every level from 0 to 90).

export const SSIM_FLOOR = 0.95;

export type QualityTrial<T> = { quality: number; bytes: number; ssim: number; value: T };

/**
 * The smallest file that passes (SSIM >= 0.95 and at most cap bytes) among the levels of the grid, the same file a sweep
 * of every level keeps, while encoding only the levels around the answer.
 *
 * File size grows with the quality level, so the smallest passing file is the lowest passing level. From the start level
 * the search walks down while SSIM holds (a level over the cap with good SSIM keeps it walking down, since lower levels
 * are smaller) and stops after two levels in a row fail SSIM, so one dip in SSIM does not end it early. When the start
 * level fails SSIM it also tries the level below, then walks up to the first level whose SSIM passes; higher levels are
 * only larger. Ties keep the sweep's order: the start level first, then the grid from the bottom.
 */
export async function searchQuality<T>(grid: readonly number[], start: number, cap: number, trial: (quality: number) => Promise<QualityTrial<T>>): Promise<QualityTrial<T> | undefined> {
  const levels = [...grid].sort((a, b) => a - b);
  const index = levels.indexOf(start);
  if (index < 0) throw new Error("The start quality must be one of the grid levels.");
  const tried = new Map<number, QualityTrial<T>>();
  const at = async (position: number) => {
    const quality = levels[position]!;
    let result = tried.get(quality);
    if (!result) { result = await trial(quality); tried.set(quality, result); }
    return result;
  };

  const first = await at(index);
  let misses = 0;
  // Down from the start (or, when the start fails SSIM, its neighbour below as a guard against one dip in SSIM).
  for (let position = index - 1; position >= 0 && misses < 2; position -= 1) {
    if (first.ssim < SSIM_FLOOR && position < index - 1) break;
    misses = (await at(position)).ssim >= SSIM_FLOOR ? 0 : misses + 1;
  }
  // Up from the start until SSIM passes; every higher level is larger still.
  if (first.ssim < SSIM_FLOOR) {
    for (let position = index + 1; position < levels.length; position += 1) {
      if ((await at(position)).ssim >= SSIM_FLOOR) break;
    }
  }

  const order = [start, ...levels.filter((quality) => quality !== start)];
  const passing = order.map((quality) => tried.get(quality)).filter((result): result is QualityTrial<T> => Boolean(result && result.bytes <= cap && result.ssim >= SSIM_FLOOR));
  return passing.sort((a, b) => a.bytes - b.bytes)[0];
}

/** Every level of the grid, as the compressor searched before: kept to check that searchQuality keeps the same file. */
export async function sweepQuality<T>(grid: readonly number[], start: number, cap: number, trial: (quality: number) => Promise<QualityTrial<T>>): Promise<QualityTrial<T> | undefined> {
  const order = [start, ...[...grid].sort((a, b) => a - b).filter((quality) => quality !== start)];
  const passing: QualityTrial<T>[] = [];
  for (const quality of order) {
    const result = await trial(quality);
    if (result.bytes <= cap && result.ssim >= SSIM_FLOOR) passing.push(result);
  }
  return passing.sort((a, b) => a.bytes - b.bytes)[0];
}

/**
 * The rescue-size search: the smallest file that reaches 0.95 within cap or, when no level does, the fitting file with the
 * best SSIM. Same answer as a binary search over every level from min to max (size and SSIM grow with the quality level;
 * measured on the sample photos, tests/fixtures/photo-samples/measurements/sweep-*.tsv), with fewer encodes: levels already encoded
 * (`known`, from the slot-cap search at the same encoder settings) are reused and narrow the range, and the first new level
 * is the one whose size the two known files nearest the cap point to (sizes grow about 4 % per level). From there one step
 * finds the cap boundary of a photo that cannot reach 0.95; a photo that can goes on with a binary search for its smallest
 * passing level. Among the files it encoded it keeps the best one that fits, so a size curve that dips back under the cap
 * where the estimate lands still gives the better file.
 */
export async function searchRescueQuality<T>(known: readonly QualityTrial<T>[], cap: number, trial: (quality: number) => Promise<QualityTrial<T>>, min = 0, max = 90): Promise<QualityTrial<T> | undefined> {
  const tried = new Map<number, QualityTrial<T>>();
  for (const result of known) if (result.quality >= min && result.quality <= max) tried.set(result.quality, result);
  let low = min, high = max;
  for (const result of tried.values()) {
    if (result.bytes > cap || result.ssim >= SSIM_FLOOR) high = Math.min(high, result.quality - 1);
    else low = Math.max(low, result.quality + 1);
  }
  const estimate = estimateCapLevel([...tried.values()], cap);
  let next = estimate ?? (low + high) >> 1;
  let afterEstimate = estimate !== undefined;
  while (low <= high) {
    const quality = Math.min(high, Math.max(low, next));
    let result = tried.get(quality);
    if (!result) { result = await trial(quality); tried.set(quality, result); }
    const over = result.bytes > cap;
    const fails = !over && !(result.ssim >= SSIM_FLOOR);
    if (fails) low = quality + 1; else high = quality - 1;
    // Right after the estimate, try its neighbour toward the cap boundary (usually one level away); otherwise halve the range.
    next = afterEstimate && (fails || over) ? (fails ? low : high) : (low + high) >> 1;
    afterEstimate = false;
  }
  const fitting = [...tried.values()].filter((result) => result.bytes <= cap);
  const passing = fitting.filter((result) => result.ssim >= SSIM_FLOOR).sort((a, b) => a.bytes - b.bytes || a.quality - b.quality);
  return passing[0] ?? fitting.sort((a, b) => b.ssim - a.ssim || b.quality - a.quality)[0];
}

/** The level whose file the two known files nearest the cap (in log size) point to, or undefined without two distinct sizes. */
function estimateCapLevel<T>(trials: readonly QualityTrial<T>[], cap: number): number | undefined {
  const byDistance = [...trials].sort((a, b) => Math.abs(Math.log(a.bytes / cap)) - Math.abs(Math.log(b.bytes / cap)));
  const nearest = byDistance[0];
  const other = byDistance.find((result) => nearest && result.quality !== nearest.quality && result.bytes !== nearest.bytes);
  if (!nearest || !other) return undefined;
  const growth = Math.log(other.bytes / nearest.bytes) / (other.quality - nearest.quality);
  if (!(growth > 0)) return undefined;
  return Math.floor(nearest.quality + Math.log(cap / nearest.bytes) / growth);
}
