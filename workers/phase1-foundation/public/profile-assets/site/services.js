/* Services: "Book now" opens WhatsApp with the business's number and the service in the message (the phone's dialer when the page has no WhatsApp number). */
(() => {
  const dataBlock = document.getElementById("nextap-site-data");
  const page = (dataBlock && (globalThis.__nextapSiteData ??= JSON.parse(dataBlock.textContent)).page) || {};   // parsed once per page
  document.querySelectorAll("[data-book]").forEach((a) => {
    if (page.whatsappNumber) {
      a.href = `https://wa.me/${page.whatsappNumber}?text=${encodeURIComponent(`Hi ${page.businessName}, I'd like to book: ${a.dataset.book}`)}`;
    } else if (page.phone) {
      a.href = `tel:${page.phone}`;
      a.removeAttribute("target");
    } else {
      a.removeAttribute("href");
    }
  });
})();
