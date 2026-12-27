// What several suggestions add up from the daily totals the app already has.
import { addDays, summarise, type SalesData, type ServerSalesDay, type Summary } from "../sales";

/** The days from `back` days ago up to but not including `until` days ago. */
export const daysBack = (data: SalesData, back: number, until = 0): ServerSalesDay[] => {
  const from = addDays(data.today, -back), to = addDays(data.today, -until);
  return data.days.filter((day) => day.day >= from && day.day < to);
};

/** Items sold over those days, by their key. */
export const itemsBack = (data: SalesData, back: number, until = 0): Summary["items"] => summarise(daysBack(data, back, until), data.today).items;

/** The menu's items guests can see, by id. */
export const onMenu = (data: SalesData): Set<string> => new Set(data.menu.filter(([, , , hidden]) => !hidden).map(([id]) => id));
