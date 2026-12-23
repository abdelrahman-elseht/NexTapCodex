// Ownership: static scan of customer-page CSS, scripts and renderer TypeScript for CSS custom properties.
// Finds var(--name) uses and --name definitions (declarations, inline style text, setProperty calls), then reports
// names that are used without any definition. Owns the scan and the used/defined rule only.
// Excludes the file list and the rule wiring (scripts/check-customer-view.mjs) and runtime styling.

const USE = /var\(\s*--([A-Za-z][\w-]*)\s*(,)?/g;
const DECLARE = /(?<![\w-])--([A-Za-z][\w-]*)\s*:/g;
const SET_PROPERTY = /setProperty\(\s*(['"`])--([A-Za-z][\w-]*)\1/g;

const lineOf = (text, index) => text.slice(0, index).split("\n").length;

// sources: [{ file, text }]. Returns the used and defined names; each use records where it is and whether it has a fallback.
export function scanCssVars(sources) {
  const used = new Map();
  const defined = new Set();
  for (const { file, text } of sources) {
    const code = text.replace(/\/\*[\s\S]*?\*\//g, "");
    for (const match of code.matchAll(USE)) {
      const name = match[1];
      if (!used.has(name)) used.set(name, []);
      used.get(name).push({ where: `${file}:${lineOf(code, match.index)}`, fallback: Boolean(match[2]) });
    }
    for (const match of code.matchAll(DECLARE)) defined.add(match[1]);
    for (const match of code.matchAll(SET_PROPERTY)) defined.add(match[2]);
  }
  return { used, defined };
}

// Problems: used names with at least one use that has no fallback and no definition anywhere in the sources.
// Warnings: undefined names that are only used with a fallback value (var(--x, 12px)).
export function checkCssVars(sources) {
  const { used, defined } = scanCssVars(sources);
  const problems = [];
  const warnings = [];
  for (const [name, refs] of used) {
    if (defined.has(name)) continue;
    const bare = refs.filter((ref) => !ref.fallback);
    if (bare.length) {
      const places = bare.slice(0, 3).map((ref) => ref.where).join(", ");
      problems.push(`--${name} is used without a definition (${places}${bare.length > 3 ? `, +${bare.length - 3} more` : ""})`);
    } else {
      warnings.push(`--${name} is undefined and only used with a fallback (${refs[0].where})`);
    }
  }
  const fallbackOnly = warnings.length;
  return {
    problems,
    warnings,
    counts: { used: used.size, defined: defined.size, fallbackOnly },
  };
}
