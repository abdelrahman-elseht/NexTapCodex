/* Services: "Book now" opens WhatsApp with the business's number and the service in the message (the phone's dialer when the page has no WhatsApp number).
   The message is the owner's wording or the page language's default (site data "messages"). */
(() => {
  const dataBlock = document.getElementById("nextap-site-data");
  const data = (dataBlock && (globalThis.__nextapSiteData ??= JSON.parse(dataBlock.textContent))) || {};   // parsed once per page
  const page = data.page || {};
  // The owner's wording, else the page language's default (site-messages.ts); the English default when the data has none.
  const template = data.messages?.bookNow || "Hi {business}, I'd like to book: {service}";
  const message = (service) => template.replace(/\{(business|service)\}/g, (_, key) => (key === "business" ? page.businessName : service));
  document.querySelectorAll("[data-book]").forEach((a) => {
    if (page.whatsappNumber) {
      a.href = `https://wa.me/${page.whatsappNumber}?text=${encodeURIComponent(message(a.dataset.book))}`;
    } else if (page.phone) {
      a.href = `tel:${page.phone}`;
      a.removeAttribute("target");
    } else {
      a.removeAttribute("href");
    }
  });
})();

/* Flip hint (owner, Dec 11): a services card in view tips over about 30 degrees and back, as if peeking at its back,
   so visitors learn the cards turn. The first comes 2 seconds after the page opens, then it repeats every 2.5 seconds while
   a card is on screen and nobody is touching or scrolling, waits while the page is hidden or the cards are off screen, and
   stops for the rest of the visit once the visitor turns a card. It isn't saved on the phone: a saved stop meant a visitor
   (or the owner testing) who had turned a card once never saw the hint again. Timers only: nothing runs between hints,
   and the hint itself is one CSS animation. */
(() => {
  const cards = [...document.querySelectorAll(".flip")];
  if (!cards.length || !globalThis.IntersectionObserver || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const inView = new Set();
  let timer = 0, quiet = 0, shown = 0;
  const schedule = () => {
    clearTimeout(timer);
    if (inView.size && !document.hidden) timer = setTimeout(peek, shown ? 2500 : 2000 - performance.now());   // first 2s after the page opens, then every 2.5s (owner)
  };
  const peek = () => {
    if (performance.now() - quiet < 1200) { timer = setTimeout(peek, 1200); return; }   // the visitor is busy: wait
    const card = [...inView].find((c) => !c.querySelector(".flip-toggle").checked)?.querySelector(".flip-card");
    if (card) {
      card.classList.add("is-peek");
      card.addEventListener("animationend", () => card.classList.remove("is-peek"), { once: true });
      shown++;
    }
    schedule();
  };
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => (e.isIntersecting ? inView.add(e.target) : inView.delete(e.target)));
    schedule();
  }, { threshold: 0.6 });
  const busy = () => { quiet = performance.now(); };
  const stop = () => {
    clearTimeout(timer);
    io.disconnect();
    document.removeEventListener("touchstart", busy, true);
    document.removeEventListener("scroll", busy, true);
  };
  cards.forEach((c) => { io.observe(c); c.querySelector(".flip-toggle")?.addEventListener("change", stop, { once: true }); });
  document.addEventListener("touchstart", busy, { capture: true, passive: true });
  document.addEventListener("scroll", busy, { capture: true, passive: true });
  document.addEventListener("visibilitychange", schedule);
})();
