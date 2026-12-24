/** A count with its noun, for both apps. Arabic words four cases: one, two, 3 to 10 (and none), and 11 or more. */
export type ArabicForms = readonly [one: string, two: string, few: string, many: string];

/** One and two are written as words ("طلب واحد", "طلبان"); give the two form in the case its sentence needs. */
export const arCount = (n: number, [one, two, few, many]: ArabicForms) => n === 1 ? one : n === 2 ? two : `${n} ${n >= 11 ? many : few}`;

export const enCount = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
