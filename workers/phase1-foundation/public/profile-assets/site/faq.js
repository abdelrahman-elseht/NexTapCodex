
/* FAQ (faq component, CSS-only motion): one answer open at a time; tap the open question to close it.
   Arrow keys, Home and End move between the questions. */
(() => {
  const faq = document.getElementById("faq")
  if (!faq) return   // no FAQ on this page (the band is hidden)
  const items = [...faq.querySelectorAll(".faq-item")]
  const questions = items.map((item) => item.querySelector(".faq-q"))
  const AVATAR = '<svg viewBox="0 0 263 252" fill="currentColor" aria-hidden="true">'
    + '<path d="M155.726 142.646C146.149 139.871 142.461 128.258 148.681 120.466L187.804 71.4521C197.894 58.8118 216.188 56.4448 229.162 66.1009L255.614 85.7874C261.744 90.3494 264.325 98.2844 262.053 105.58L251.408 139.759C246.55 155.357 230.105 164.2 214.415 159.653L155.726 142.646Z"/>'
    + '<path d="M143.404 115.886C137.806 124.137 125.622 124.056 120.132 115.732L85.6075 63.3779C76.7038 49.876 80.1057 31.7465 93.2985 22.3909L120.196 3.31712C126.428 -1.1029 134.773 -1.10601 141.009 3.30938L170.226 23.9958C183.559 33.4357 186.888 51.808 177.715 65.3256L143.404 115.886Z"/>'
    + '<path d="M115.051 118.12C121.167 125.995 117.326 137.557 107.713 140.206L47.2524 156.862C31.6599 161.158 15.4689 152.32 10.648 136.882L0.819439 105.408C-1.45817 98.1138 1.11742 90.1769 7.2438 85.6103L35.9463 64.2156C49.0442 54.4526 67.546 56.964 77.5674 69.8653L115.051 118.12Z"/>'
    + '<path d="M109.654 146.532C119.096 143.328 128.766 150.741 128.123 160.691L124.084 223.274C123.043 239.413 109.394 251.822 93.2286 251.327L60.2704 250.318C52.6329 250.085 45.9754 245.054 43.6643 237.771L32.8367 203.649C27.8957 188.078 36.3217 171.416 51.7915 166.166L109.654 146.532Z"/>'
    + '<path d="M133.079 159.806C132.95 149.836 142.988 142.93 152.253 146.616L210.525 169.796C225.553 175.774 233.137 192.589 227.67 207.811L216.526 238.844C213.944 246.035 207.102 250.813 199.461 250.76L163.663 250.513C147.327 250.401 134.085 237.238 133.872 220.903L133.079 159.806Z"/>'
    + '</svg>'
  faq.querySelectorAll(".faq-avatar").forEach((s) => { s.innerHTML = AVATAR })

  const setOpen = (item, open) => {
    item.querySelector(".faq-q").setAttribute("aria-expanded", String(open))
    const track = item.querySelector(".faq-track")
    if (open) track.setAttribute("data-open", ""); else track.removeAttribute("data-open")
    item.querySelector(".faq-clip").inert = !open   // closed answers cannot take focus
  }
  // The section is as tall as its content. The closed height is measured once; an open answer adds its row's
  // height, which is read directly (the row is laid out even while its clip is closed). Everything below moves by the same amount.
  const band = document.getElementById("faq-band")
  const payment = document.getElementById("payment-band")
  const footer = document.getElementById("footer-host")
  const root = document.documentElement
  const bandTop = parseFloat(band.style.top)   // NaN on the bound page, which is in flow and needs no tops
  const paymentGap = 25   // the space between the FAQ and the payment band (final-next)
  const footerGap = parseFloat(footer.style.top) - parseFloat(payment.style.top)
  const openItem = () => items.find((item) => item.querySelector(".faq-q").getAttribute("aria-expanded") === "true")
  const answerHeight = (item) => (item ? item.querySelector(".faq-row").offsetHeight : 0)
  // one open height for every question (the tallest answer), so switching questions never resizes the section
  const openHeight = () => Math.max(...items.map((item) => answerHeight(item)))
  let closedHeight = 0

  const place = () => {
    const open = !!openItem()
    const extra = open ? openHeight() : 0
    band.style.height = `${closedHeight + extra}px`
    root.style.setProperty("--faq-shift", `${extra}px`)
    root.toggleAttribute("data-faq-open", open)
  }

  const layout = () => {
    root.classList.remove("faq-ready")   // no transition while measuring
    band.style.height = "auto"
    closedHeight = band.offsetHeight - answerHeight(openItem())   // the measured open answer, not the shared height
    if (!Number.isNaN(bandTop)) {
      payment.style.top = `${bandTop + closedHeight + paymentGap}px`
      footer.style.top = `${bandTop + closedHeight + paymentGap + footerGap}px`
    }
    place()
    requestAnimationFrame(() => root.classList.add("faq-ready"))
  }

  items.forEach((item) => setOpen(item, false))
  layout()
  // Measured again only when the width changes. Phones fire resize while scrolling (the browser bars show and hide),
  // and each layout() restyled the whole document (the faq-ready class sits on <html>) in the middle of the scroll.
  let width = innerWidth
  window.addEventListener("resize", () => { if (innerWidth !== width) { width = innerWidth; layout() } })
  // The first measure can run before the web fonts apply, which leaves the band at the fallback height. Measure again once they are ready.
  document.fonts.ready.then(layout)

  items.forEach((item) => {
    item.querySelector(".faq-q").addEventListener("click", () => {
      const wasOpen = item.querySelector(".faq-q").getAttribute("aria-expanded") === "true"
      items.forEach((other) => setOpen(other, other === item && !wasOpen))
      place()
      // an opened answer below the fold: the page moves down until the question and its answer sit above the navbar.
      // The answer is still opening, so its bottom is the question's bottom plus the answer row's laid-out height.
      if (!wasOpen) {
        const page = faq.closest(".page")
        window.SiteGlide?.reveal(page, () => {
          const q = item.querySelector(".faq-q").getBoundingClientRect()
          const zoom = page.getBoundingClientRect().height / page.clientHeight   // page px to screen px
          return { top: q.top, bottom: q.bottom + answerHeight(item) * zoom }
        })
      }
    })
  })

  const STEPS = { ArrowDown: (i) => i + 1, ArrowUp: (i) => i - 1, Home: () => 0, End: () => questions.length - 1 }
  faq.addEventListener("keydown", (e) => {
    const step = STEPS[e.key]
    const index = questions.indexOf(e.target)
    if (!step || index < 0) return
    e.preventDefault()
    const next = step(index)
    questions[(next + questions.length) % questions.length].focus()
  })
})()
