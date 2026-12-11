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
