// Owns drawing a look's preview without the guest page's opening (the "welcome" letters and counter), which an owner
// comparing looks reads as test text. Guests still get it: only the drawn copy in the setup loses it. Excludes the frames.

/** The drawn page without its opening; the page's own opening script then finds nothing and does nothing. */
export function withoutIntro(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const intro = doc.querySelector("#preloader");
  if (!intro) return html;
  intro.remove();
  return `<!doctype html>${doc.documentElement.outerHTML}`;
}
