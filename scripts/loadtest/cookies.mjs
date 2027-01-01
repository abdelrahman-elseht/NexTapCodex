// A guest's cookies as a browser keeps them: every Set-Cookie of an answer, each under its name and Path, and sent back
// only to addresses under that Path. The order answer sets two (the order phone's, and the page's signed one).

/** `jar` with what the answer's Set-Cookie lines add; `lines` is Node's array, absent when the answer set none. */
export function keptCookies(lines, jar = new Map()) {
  for (const line of lines ?? []) {
    const [pair, ...attributes] = line.split(";").map((part) => part.trim());
    const path = attributes.find((one) => /^path=/i.test(one))?.slice(5) || "/";
    jar.set(`${pair.split("=")[0]} ${path}`, { pair, path });
  }
  return jar;
}

/** The Cookie header for a request of `address` (a path, with or without its query), or undefined when none applies. */
export function cookieHeader(jar, address) {
  const asked = address.split("?")[0];
  const sent = [...(jar?.values() ?? [])].filter(({ path }) => asked === path || asked.startsWith(path.endsWith("/") ? path : `${path}/`));
  return sent.length ? sent.map(({ pair }) => pair).join("; ") : undefined;
}
