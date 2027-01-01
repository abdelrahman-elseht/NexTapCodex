// Owns the arithmetic on a café's dates (YYYY-MM-DD) that the Worker and the owner app share, and the hour its day starts on without opening
// hours. Pure, with no imports, so the app's pages stay small.

/** The hour a business day starts on. */
export const BUSINESS_DAY_START_HOUR = 4;
export const shiftDay = (day: string, by: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
/** 0 is Sunday. */
export const weekdayOf = (date: string): number => new Date(date).getUTCDay();
