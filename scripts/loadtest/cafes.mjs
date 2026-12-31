// Which cafes get a real cashier page: the biggest ones (the seed gives them their Late setting, the driver their page).
export const pageCafes = (cafes, count) => [...cafes].sort((a, b) => b.weight - a.weight || a.i - b.i).slice(0, count);
