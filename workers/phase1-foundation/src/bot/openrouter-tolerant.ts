// Owns reading a model's JSON answer without silently losing a group (live Griffin, one of 40 page reads): the menu answer is {"sections":[{"section":..,"rows":[..]}]}, and the model once
// merged two groups into one object, {"section":A,"rows":R1,"section":B,"rows":R2}; JSON.parse keeps only the last "section" and "rows", so the first group's rows vanished with no error.
// parseAnswer reads the text with JSON.parse and, only when an object holds the key "rows" more than once, re-reads it with a small scanner that cuts such an object back into one group
// per "rows" (each takes the "section" written just before it, or the one before that when it has none) and puts those groups in the array the object sat in. Every other answer is exactly
// what JSON.parse returns. Pure; the model call is in openrouter-call.ts. Excludes what a group may hold (openrouter-parse.ts).

class Groups extends Array<unknown> {}

/** The answer's JSON, with a merged object (a repeated "rows" key) split into its groups inside the array that held it; null when the text is not JSON. */
export function parseAnswer(text: string): unknown {
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return null; }
  if (!/"rows"[\s\S]*"rows"/.test(text)) return parsed;
  try { return scanValue(text, { at: skip(text, 0) }); } catch { return parsed; }
}

interface Cursor { at: number }
const skip = (text: string, from: number): number => { let at = from; while (/\s/.test(text[at] ?? "")) at += 1; return at; };

function scanString(text: string, cursor: Cursor): string {
  const start = cursor.at;
  if (text[start] !== '"') throw new Error("string expected");
  let at = start + 1;
  while (at < text.length && text[at] !== '"') at += text[at] === "\\" ? 2 : 1;
  cursor.at = at + 1;
  return JSON.parse(text.slice(start, at + 1)) as string;
}

function scanValue(text: string, cursor: Cursor): unknown {
  const char = text[cursor.at];
  if (char === '"') return scanString(text, cursor);
  if (char === "[") {
    cursor.at = skip(text, cursor.at + 1);
    const items: unknown[] = [];
    while (text[cursor.at] !== "]") {
      const value = scanValue(text, cursor);
      items.push(...(value instanceof Groups ? value : [value]));
      cursor.at = skip(text, cursor.at);
      if (text[cursor.at] === ",") cursor.at = skip(text, cursor.at + 1);
      else if (text[cursor.at] !== "]") throw new Error("array expected");
    }
    cursor.at = skip(text, cursor.at + 1);
    return items;
  }
  if (char === "{") {
    cursor.at = skip(text, cursor.at + 1);
    const entries: Array<[string, unknown]> = [];
    while (text[cursor.at] !== "}") {
      const key = scanString(text, cursor);
      cursor.at = skip(text, cursor.at);
      if (text[cursor.at] !== ":") throw new Error("colon expected");
      cursor.at = skip(text, cursor.at + 1);
      entries.push([key, scanValue(text, cursor)]);
      cursor.at = skip(text, cursor.at);
      if (text[cursor.at] === ",") cursor.at = skip(text, cursor.at + 1);
      else if (text[cursor.at] !== "}") throw new Error("object expected");
    }
    cursor.at = skip(text, cursor.at + 1);
    return entries.filter(([key]) => key === "rows").length > 1 ? splitGroups(entries) : Object.fromEntries(entries);
  }
  const literal = /^(?:true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(text.slice(cursor.at, cursor.at + 40));
  if (!literal) throw new Error("value expected");
  cursor.at = skip(text, cursor.at + literal[0].length);
  return JSON.parse(literal[0]);
}

/** One group per "rows": it takes the keys written since the previous "rows" (the "section" before it), and the group before's keys when it has none of its own. */
function splitGroups(entries: Array<[string, unknown]>): Groups {
  const groups = new Groups();
  let pending: Array<[string, unknown]> = [];
  let last: Array<[string, unknown]> = [];
  for (const entry of entries) {
    pending.push(entry);
    if (entry[0] !== "rows") continue;
    const own = pending.filter(([key]) => key !== "rows");
    last = own.length ? own : last;
    groups.push(Object.fromEntries([...last, entry]));
    pending = [];
  }
  return groups;
}
