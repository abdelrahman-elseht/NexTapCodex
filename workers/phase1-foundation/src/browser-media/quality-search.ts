// Owns the quality search of the photo compressor: which quality levels to encode, and which result to keep.
// Pure: the caller supplies one encode-and-measure trial per level. Used by automatic-compression-worker.ts.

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
