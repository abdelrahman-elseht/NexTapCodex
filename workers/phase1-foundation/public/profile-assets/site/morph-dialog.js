
/* Morphing dialog (morphing-dialog component). A trigger (a product card, the Wi-Fi button, the Vodafone Cash button)
   and its window share parts (data-part): the window's box is the surface, and its photo and title map onto the card's.
   The motion is CSS. JS measures once per open or close and writes four numbers per part (--tx, --ty, --sx, --sy).
   Measures are read in screen pixels and written in the dialog's own pixels, because the 390px canvas is CSS-zoomed on
   narrow screens. A close pressed during the open waits until the open has landed. */
(() => {
  const root = document.documentElement
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches
  const dialogFor = (t) => document.getElementById(t.getAttribute("aria-controls"))
  const triggerFor = (d) => d._trigger || document.querySelector(`[aria-controls="${d.id}"]`)
  const zoomOf = () => parseFloat(document.querySelector(".app")?.dataset.scale) || 1
  // the timing tokens never change on a page, so each is read from the stylesheet once (a read after the open's writes
  // forced a style pass every time)
  const tokens = new Map()
  const cssVar = (name) => {
    if (!tokens.get(name)) tokens.set(name, getComputedStyle(root).getPropertyValue(name).trim())   // an empty read (stylesheet not applied yet) is read again
    return tokens.get(name)
  }
  const msOf = (name) => {
    const v = cssVar(name)
    return v.endsWith("ms") ? parseFloat(v) : parseFloat(v) * 1000
  }
  const easeOf = () => cssVar("--md-ease") || "ease-out"
  const surfaceOf = (d) => d.querySelector('[data-part="surface"]')
  const clear = (d, sel) => { for (const n of d.querySelectorAll(sel)) n.remove() }
  const setPart = (el, x, y, sx, sy) => {
    el.style.setProperty("--tx", `${x}px`)
    el.style.setProperty("--ty", `${y}px`)
    el.style.setProperty("--sx", String(sx))
    el.style.setProperty("--sy", String(sy))
  }

  // Every box an open or close needs, read together at rest, before anything is written. Reading a box after a write
  // makes the browser lay the whole page out again first; the open used to do that about seven times in the tap's frame.
  // The window photo's box: the item window's photos are narrower than their track (the next one's edge shows), so the
  // photo on show is the slide nearest the track's start; any other window's photo is the part itself.
  const photoBox = (real) => {
    const track = real.getBoundingClientRect()
    let best = track, off = Infinity
    for (const slide of real.querySelectorAll(":scope > .photo-slide")) {
      const r = slide.getBoundingClientRect()
      if (Math.abs(r.left - track.left) < off) { off = Math.abs(r.left - track.left); best = r }
    }
    return best
  }

  const measure = (d, t) => {
    const s = surfaceOf(d)
    const close = d.querySelector("[data-md-lift]")
    const real = d.querySelector('[data-part="image"]')
    const bar = document.querySelector(".tabbar-bar")
    const picture = s.hasAttribute("data-md-picture") ? (t.matches("img") ? t : t.querySelector("img")) : null
    return {
      z: zoomOf(),
      D: d.getBoundingClientRect(),
      SL: s.getBoundingClientRect(),              // the window's box, at rest
      CS: t.getBoundingClientRect(),              // the card
      X: close ? close.getBoundingClientRect() : null,
      R: real ? photoBox(real) : null,
      line: bar && bar.getClientRects().length ? bar.getBoundingClientRect().top : null,
      inWindow: !!t.closest("dialog"),            // a photo in a window (the photo viewer): the bottom bar is under that window
      // a one-picture window: the trigger's picture and both corner radii (the round logo's 50%, the window's 28px)
      pic: picture && { img: picture, from: getComputedStyle(picture).borderTopLeftRadius, to: getComputedStyle(s).borderTopLeftRadius },
      parts: [...d.querySelectorAll("[data-part]")].filter((el) => el !== s).map((el) => {
        const from = t.querySelector(`[data-part="${el.dataset.part}"]`)
        return { el, EL: from && el.getBoundingClientRect(), CC: from && from.getBoundingClientRect() }
      }),
    }
  }

  // Places every part for the card (the start of an open, the end of a close). The surface maps its box onto the card.
  // A child part sits inside the surface, so its values also undo the surface's own move; without that it starts in the wrong place.
  const place = (d, m) => {
    const { z, SL, CS } = m
    const sx = CS.width / SL.width
    const sy = CS.height / SL.height
    setPart(surfaceOf(d), (CS.left - SL.left) / z, (CS.top - SL.top) / z, sx, sy)
    for (const { el, EL, CC } of m.parts) {
      if (!CC) { setPart(el, 0, 0, 1, 1); continue }
      setPart(el,
        ((CC.left - CS.left) / sx + SL.left - EL.left) / z,
        ((CC.top - CS.top) / sy + SL.top - EL.top) / z,
        CC.width / (sx * EL.width),
        CC.height / (sy * EL.height))
    }
  }

  // done runs when the surface lands (its transform transition ends), or after the duration if nothing moved.
  // A flight has a token: a flight that a newer open or close has replaced must not land on the window (WebKit can
  // fire the close event late, and a stale timer must not close a window that was opened again).
  const flight = (d, ms, done) => {
    const s = surfaceOf(d)
    const token = d._flight = {}
    let landed = false
    const land = () => {
      if (landed) return
      landed = true
      clearTimeout(timer)
      s.removeEventListener("transitionend", onEnd)
      if (d._flight === token) done()
    }
    const onEnd = (e) => { if (e.target === s && e.propertyName === "transform") land() }
    const timer = setTimeout(land, ms + 80)
    s.addEventListener("transitionend", onEnd)
  }

  // A flying copy's box (left, top, width, height) for a screen rect, in the dialog's own pixels (divide by the zoom).
  const boxOf = (m, r, borderRadius) => ({
    left: `${(r.left - m.D.left) / m.z}px`, top: `${(r.top - m.D.top) / m.z}px`,
    width: `${r.width / m.z}px`, height: `${r.height / m.z}px`, borderRadius,
  })

  // Fades the trigger card's opacity. Inline styles; the close event clears them.
  const fadeCard = (t, to, ms, delay) => {
    t.style.transition = "none"
    t.style.opacity = to ? "0" : "1"
    void getComputedStyle(t).opacity               // a style pass only (offsetWidth also laid the page out)
    t.style.transition = `opacity ${ms}ms ease-out ${delay}ms`
    t.style.opacity = String(to)
  }

  // The photo flies as a copy of the whole card (photo, blur layer, name, price, +) whose box (left, top, width, height)
  // changes, not a scaled box: the photo keeps its object-fit cover crop every frame, and the blur layer and text fade
  // in on the way, so a close lands as the finished card in one piece (no photo first, then the blur on top).
  // Rects are screen pixels; the copy is placed in the dialog's own pixels (divide by the zoom).
  const flyPhoto = (d, t, opening, ms, m) => {
    const real = d.querySelector('[data-part="image"]')
    const img = t.querySelector('img[data-part="image"]')
    if (!real || !img) return
    const atCard = boxOf(m, m.CS, "14px")
    const atWindow = boxOf(m, m.R, "12px")   // the window photo's box and radius
    const fly = t.cloneNode(true)
    // A copied <img> is a new image element that Safari can draw blank until it decodes the photo again; the copy shows
    // the photo already on the card, drawn once into a canvas (it keeps the photo's class, so its object-fit crop too).
    const photo = fly.querySelector("img.product-photo")
    if (photo && img.complete && img.naturalWidth) {
      const canvas = document.createElement("canvas")
      canvas.className = photo.className
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      try { canvas.getContext("2d").drawImage(img, 0, 0); photo.replaceWith(canvas) } catch (_) { /* keep the copied img */ }
    }
    fly.removeAttribute("style")
    for (const el of [fly, ...fly.querySelectorAll("*")]) {
      for (const a of ["data-part", "data-md-trigger", "aria-controls", "id", "tabindex", "role", "aria-label"]) el.removeAttribute(a)
    }
    fly.classList.add("md-photo-fly")
    fly.setAttribute("aria-hidden", "true")
    fly.inert = true
    // The item window shows its own wide photo, cut differently from the card's: the copy carries it too, fading in on the
    // way out (and out on the way back), so the copy lands looking exactly like the window's first photo, not the card's
    // crop that then changed to another size.
    let wide = null
    const first = real.querySelector(":scope > .photo-slide img")
    if (first && first.complete && first.naturalWidth && first.currentSrc !== img.currentSrc) {
      wide = document.createElement("canvas")
      wide.className = "product-photo"
      wide.width = first.naturalWidth
      wide.height = first.naturalHeight
      try { wide.getContext("2d").drawImage(first, 0, 0); fly.querySelector(".product-photo")?.after(wide) } catch (_) { wide = null }
    }
    const tint = document.createElement("div")                 // the window photo's tint
    tint.className = "md-photo-tint"
    ;(wide || fly.querySelector(".product-photo"))?.after(tint)
    d.appendChild(fly)
    real.style.visibility = "hidden"
    const ease = easeOf()
    // a menu card's photo is taller than its card and has drifted with the scroll (site-overlay.css): the copy's photo
    // starts there and is the window photo's own size as it lands
    const drift = getComputedStyle(img).transform
    if (drift !== "none") {
      const drifted = [{ top: "-8%", height: "116%", transform: drift }, { top: 0, height: "100%", transform: "none" }]
      fly.querySelector(".product-photo").animate(opening ? drifted : drifted.reverse(), { duration: ms, easing: ease, fill: "both" })
    }
    fly.animate(opening ? [atCard, atWindow] : [atWindow, atCard], { duration: ms, easing: ease, fill: "both" })
    // a close hands over to the real card (blurred glass and all, faded in underneath) as the copy lands
    if (!opening) fly.animate([{ opacity: 1 }, { opacity: 1, offset: 0.72 }, { opacity: 0 }], { duration: ms, fill: "both" })
    // the card's layers over the photo (blur, name, price, +): they fade out early in an open and fade in during a
    // close while the copy shrinks. They are whole by 72%, where the copy starts its fade: a copy that faded with its
    // shade still half in showed its sharp photo over the real card's burgundy glass for a moment (owner, Dec 12).
    const layers = opening ? [{ opacity: 1 }, { opacity: 0, offset: 0.25 }, { opacity: 0 }]
                           : [{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1, offset: 0.72 }, { opacity: 1 }]
    const tinted = opening ? [{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1 }]
                           : [{ opacity: 1 }, { opacity: 0, offset: 0.7 }, { opacity: 0 }]
    // An open shows the window's crop within the first 30%: a slower crossfade showed both crops at once for most of the
    // flight, which read as the photo opening at the wrong shape (owner, Dec 12: change it).
    if (wide) wide.animate(opening ? [{ opacity: 0 }, { opacity: 1, offset: 0.3 }, { opacity: 1 }]
                                   : [{ opacity: 1 }, { opacity: 1, offset: 0.3 }, { opacity: 0, offset: 0.85 }, { opacity: 0 }], { duration: ms, fill: "both" })
    for (const el of fly.children) {
      if (el.classList.contains("product-photo")) continue
      el.animate(el === tint ? tinted : layers, { duration: ms, fill: "both" })
    }
  }
  // A window that is one picture (the logo window, data-md-picture): the trigger's picture flies as a copy whose box and
  // corner radius change, so the round logo opens into the square window and closes back into the circle in one piece.
  // The copy is drawn into a canvas (Safari draws a copied <img> blank until it decodes it again), from the window's
  // larger file when that is decoded, else from the small logo already on the page, scaled up. The window's own pictures
  // and box colour (site.css) stay hidden under the copy until it lands, so the window never shows an empty box.
  const flyPicture = (d, opening, ms, m) => {
    if (!m.pic) return
    const s = surfaceOf(d)
    const own = [...s.querySelectorAll("img")]
    const shown = s.querySelector("img.is-shown")   // the photo viewer: only the photo on show flies, not its neighbours
    const source = [...(shown ? [shown] : own), m.pic.img].filter((i) => i.complete && i.naturalWidth).sort((a, b) => b.naturalWidth - a.naturalWidth)[0]
    if (!source) return
    const copy = document.createElement("canvas")
    copy.width = source.naturalWidth
    copy.height = source.naturalHeight
    try { copy.getContext("2d").drawImage(source, 0, 0) } catch (_) { return }
    copy.className = "md-photo-fly"
    copy.setAttribute("aria-hidden", "true")
    s.before(copy)                                // under the surface, so the window's X stays on top
    for (const img of own) img.style.visibility = "hidden"
    const atCard = boxOf(m, m.CS, m.pic.from)
    const atWindow = boxOf(m, m.SL, m.pic.to)
    copy.animate(opening ? [atCard, atWindow] : [atWindow, atCard], { duration: ms, easing: easeOf(), fill: "both" })
    // a close hands over to the real logo (faded in underneath) as the copy lands
    if (!opening) copy.animate([{ opacity: 1 }, { opacity: 1, offset: 0.72 }, { opacity: 0 }], { duration: ms, fill: "both" })
  }

  // Removes every flying copy in the window, not just the one tracked, so no stale photo can stay over the page.
  const dropPhoto = (d) => {
    clear(d, ":scope > .md-photo-fly")
    const real = d.querySelector('[data-part="image"]')
    if (real) real.style.visibility = ""
    for (const img of d.querySelectorAll("[data-md-picture] img")) img.style.visibility = ""
  }

  // The window sits above the page's bottom bar, but a card partly under that bar should fly in and out from under it,
  // not over it. The window's clip line moves between the screen's bottom and the bar's top with the same easing as the
  // flight, so the part of the card that the bar covers stays hidden, and nothing is cut while the window is at rest.
  const underBar = (d, opening, ms, m) => {
    const { line, D, z } = m
    if (line == null || m.CS.bottom <= line || m.inWindow) return
    const cut = `inset(0px 0px ${Math.max(0, D.bottom - line) / z}px 0px)`
    const keys = [{ clipPath: "inset(0px 0px 0px 0px)" }, { clipPath: cut }]
    const ease = easeOf()
    d._clip = d.animate(opening ? keys.reverse() : keys, { duration: ms, easing: ease, fill: opening ? "none" : "forwards" })
  }
  const dropClip = (d) => { d._clip?.cancel(); d._clip = null }

  // The X is copied out of the window during the morph, so it is not stretched with the surface. The copy rides the
  // window's corner: it travels between the card's corner and the window's corner with the window's own easing, fades in
  // as an open lands and fades out early in a close, so it arrives and leaves with the window.
  const liftClose = (d, t, opening, ms, m) => {
    const close = d.querySelector("[data-md-lift]")
    if (!close || !m.X) return
    unliftClose(d)
    const { z, D, X, SL, CS } = m
    const copy = document.createElement("span")
    copy.className = "sheet-close sheet-close-copy"
    copy.setAttribute("aria-hidden", "true")
    // placed from the X's box on screen, so a pinned X in a scrolled window starts exactly where it is drawn
    copy.style.inset = `${(X.top - D.top) / z}px auto auto ${(X.left - D.left) / z}px`
    copy.appendChild(close.firstElementChild.cloneNode(true))   // with its mark (a shallow copy left an empty circle)
    d.appendChild(copy)
    if (!t) return
    // where the X's corner lands on the card when the surface is scaled onto it (screen pixels, then the dialog's own)
    const sx = CS.width / SL.width, sy = CS.height / SL.height
    const dx = (CS.left + (X.left - SL.left) * sx - X.left) / z
    const dy = (CS.top + (X.top - SL.top) * sy - X.top) / z
    const atCard = { transform: `translate(${dx}px, ${dy}px) scale(${Math.min(1, Math.min(sx, sy))})` }
    const atWindow = { transform: "translate(0px, 0px) scale(1)" }
    const ease = easeOf()
    copy.style.transformOrigin = "0 0"
    copy.animate(opening ? [atCard, atWindow] : [atWindow, atCard], { duration: ms, easing: ease, fill: "both" })
    // it fades exactly like the window's box (site.css: in over the first 45% of an open; out from 10% to 65% of a close)
    copy.animate(opening ? [{ opacity: 0, easing: "ease-out" }, { opacity: 1, offset: 0.45 }, { opacity: 1 }]
                         : [{ opacity: 1 }, { opacity: 1, offset: 0.1, easing: "ease-out" }, { opacity: 0, offset: 0.65 }, { opacity: 0 }], { duration: ms, fill: "both" })
  }

  const unliftClose = (d) => clear(d, ".sheet-close-copy")

  const reset = (d) => {
    d._flight = null
    dropPhoto(d)
    unliftClose(d)
    dropClip(d)
    d.classList.remove("md-snap", "md-flying", "md-opening", "md-closing")
    d._closeQueued = false
  }

  function open(d, t) {
    if (d.open) return
    d._trigger = t
    // focus starts on the window's box (no ring), not on the X, which would show its keyboard ring after a tap
    const box = surfaceOf(d)
    if (box && !box.hasAttribute("tabindex")) { box.tabIndex = -1; box.autofocus = true }
    d.showModal()
    if (box && document.activeElement !== box) box.focus({ preventScroll: true })   // browsers without dialog autofocus
    reset(d)                                      // clear anything a previous close left behind before this open
    surfaceOf(d).scrollTop = 0                    // the window's surface is its scroll box (final-next .sheet)
    d._fit?.()                                    // the window's own last layout change (catalog.js), before the boxes are read
    if (reduced()) return
    const m = measure(d, t)                       // every box, read once at rest, before any transform or copy
    liftClose(d, t, true, msOf("--md-open"), m)
    place(d, m)
    flyPhoto(d, t, true, msOf("--md-open"), m)
    flyPicture(d, true, msOf("--md-open"), m)
    underBar(d, true, msOf("--md-open"), m)
    d.classList.add("md-snap", "md-flying")       // the card's place, drawn with no transition
    void getComputedStyle(surfaceOf(d)).opacity   // a style pass fixes the start (no layout: nothing is measured after this)
    d.classList.remove("md-snap", "md-flying")    // the parts now fly to their own places
    d.classList.add("md-opening")
    // the card fades out while the window fades in over it, so the card turns into the window; a photo opened from inside
    // a window (the photo viewer) stays where it is, so its window never shows a hole behind the viewer
    if (!m.inWindow) fadeCard(t, 0, msOf("--md-open") * 0.45, 0)
    flight(d, msOf("--md-open"), () => {
      d.classList.remove("md-opening")
      dropPhoto(d)
      unliftClose(d)
      if (!m.inWindow) t.style.visibility = "hidden"
      // the item window's other photos (the next one's edge) fade in as its first photo lands, not all at once after it
      for (const slide of d.querySelectorAll('[data-part="image"] > .photo-slide:not(:first-child)')) slide.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "ease-out" })
      if (d._closeQueued) { d._closeQueued = false; beginClose(d) }
    })
  }

  function beginClose(d) {
    if (!d.open || d.classList.contains("md-closing")) return
    if (d.classList.contains("md-opening")) { d._closeQueued = true; return }
    d._pick?.()                                   // the photo viewer: close into the photo now on show
    const t = triggerFor(d)
    // no live card to fly back to (reduced motion, or a cart line re-rendered by Save): close without a flight to a detached node
    if (!t || !t.isConnected || reduced()) { d.close(); return }
    // the X leaves with the window: it rides the corner back toward the card and fades out early
    const m = measure(d, t)                       // at rest, so these are the true boxes; read before any write
    liftClose(d, t, false, msOf("--md-close"), m)
    place(d, m)
    flyPhoto(d, t, false, msOf("--md-close"), m)
    flyPicture(d, false, msOf("--md-close"), m)
    underBar(d, false, msOf("--md-close"), m)
    d.classList.add("md-closing", "md-flying")    // the parts fly back onto the card
    // the real card fades in under the window while the window shrinks onto it and fades out
    t.style.visibility = ""
    if (!m.inWindow) fadeCard(t, 1, msOf("--md-close") * 0.45, 0)
    flight(d, msOf("--md-close"), () => d.close())
  }

  // Once a window is closed: clear the flight and bring the card back.
  document.addEventListener("close", (e) => {
    const d = e.target
    if (!(d instanceof HTMLDialogElement)) return
    if (d.open) return                            // a late close event for a window that has been opened again: the new open owns the state
    reset(d)
    const t = triggerFor(d)
    if (t) { t.style.visibility = ""; t.style.opacity = ""; t.style.transition = "" }
    if (d.id === "item-sheet") t?.focus({ preventScroll: true })
  }, true)

  // Tap wobble for every button, the close X included (final-next: one listener for the page). The class is removed when
  // the wobble ends. Chips, nav tabs and SEE MORE are not included; reduced motion skips it. The CSS is in site.css.
  const wobbleOff = matchMedia("(prefers-reduced-motion: reduce)")
  document.addEventListener("click", (e) => {
    if (wobbleOff.matches) return
    const b = e.target.closest?.("button:not(.tab):not(.chip):not(.see-more):not(.cart-act):not(.cart-seg), a.flip-cta")
    if (!b || b.disabled) return
    b.classList.remove("is-jelly")
    void getComputedStyle(b).animationName         // restart the wobble on a quick second tap (a style pass, no layout)
    b.classList.add("is-jelly")
  })
  document.addEventListener("animationend", (e) => {
    if (e.target.classList?.contains("is-jelly")) e.target.classList.remove("is-jelly")
  })

  // A window's larger picture (data-md-src) is fetched in the background once the page has settled, at low priority, and
  // handed to the window only when decoded (it is shown with .is-ready), so an open finds it ready and never draws it
  // half loaded. This script itself loads when the page is idle (lazy-loader.js), or at the first tap on a window.
  const warm = (img) => {
    const src = img.dataset.mdSrc
    if (!src || img.dataset.mdWarm) return
    img.dataset.mdWarm = "1"
    const image = new Image()
    image.fetchPriority = "low"
    image.src = src
    image.decode().then(() => {
      img.src = src
      return Promise.resolve(img.decode?.()).catch(() => {})
    }).then(() => img.classList.add("is-ready"), () => {})
  }
  const warmAll = () => document.querySelectorAll("img[data-md-src]").forEach(warm)
  if (document.readyState === "complete") warmAll(); else addEventListener("load", warmAll, { once: true })

  // Photo viewer (owner, Dec 11): a photo inside a window (the gallery window's photos, the item window's photos) opens on
  // its own in #photo-view, growing out of the photo like any window and shrinking back into it. The window's other photos
  // are a swipe away (a native scroll-snap row), starting at the one tapped; a close lands on the photo then on show, or
  // on the tapped one when that photo is out of sight in its window. A tap on the photo, outside it, or Escape closes it.
  // The viewer keeps the tapped photo's shape; another shape shows whole inside it.
  const viewer = document.getElementById("photo-view")
  const PHOTOS = "img.gallery-main, img.gallery-extra, .photo-slide"
  const photoOf = (el) => (el.matches("img") ? el : el.querySelector("img"))
  const showPhoto = (target) => {
    const d = target.closest("dialog")
    const img = photoOf(target)
    if (viewer.open || !img || d.matches(".md-opening, .md-closing")) return
    // only photos that have arrived: one still loading (or that failed) would open as an empty or broken frame
    const drawn = (i) => i && i.complete && i.naturalWidth > 0
    if (!drawn(img)) return
    const list = [...d.querySelectorAll(PHOTOS)].map(photoOf).filter(drawn)
    const track = viewer.querySelector(".pv-track")
    let at = list.indexOf(img)
    if (at < 0) return
    track.replaceChildren(...list.map((p) => Object.assign(new Image(), { alt: p.alt, src: p.currentSrc || p.src, decoding: "async" })))
    for (const i of track.children) i.dataset.mdClose = ""
    const pics = [...track.children]
    const show = (n) => { pics[at]?.classList.remove("is-shown"); at = n; pics[at].classList.add("is-shown") }
    show(at)
    viewer.style.setProperty("--ar", img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 460 / 264)
    // opened, before the boxes are read: the row starts at the tapped photo (the offsets work in either direction)
    viewer._fit = () => { track.scrollLeft = pics[at].offsetLeft - pics[0].offsetLeft }
    track.onscroll = () => { const n = Math.round(Math.abs(track.scrollLeft) / (track.clientWidth || 1)); if (n !== at && pics[n]) show(n) }
    viewer._pick = () => {
      const t = list[at], old = viewer._trigger
      const r = t.getBoundingClientRect(), box = (t.closest(".photo-track") || t.closest('[data-part="surface"]')).getBoundingClientRect()
      const seen = r.width && r.bottom > box.top && r.top < box.bottom && r.right > box.left && r.left < box.right
      if (!seen || t === old) return
      old.style.visibility = old.style.opacity = old.style.transition = ""
      viewer._trigger = t
    }
    viewer._step = (dir) => {   // one photo on, never past the first or the last (no wrap on a mis-swipe)
      const n = Math.min(pics.length - 1, Math.max(0, at + dir))
      if (n !== at) track.scrollTo({ left: pics[n].offsetLeft - pics[0].offsetLeft, behavior: reduced() ? "auto" : "smooth" })
    }
    Promise.resolve(pics[at].decode?.()).catch(() => {}).then(() => { if (!viewer.open) open(viewer, img) })
  }
  // A swipe anywhere on the open viewer, not only on the photo, moves to the next or previous photo (owner, Dec 13).
  // Only a clear sideways swipe counts: 50px, or 30px fast, and twice as wide as it is tall, so a tap or a slip of the
  // finger does nothing, and a swipe that ends outside the photo does not also close the viewer. On the photo itself the
  // row's own scroll does it.
  let swipe = null
  viewer?.addEventListener("pointerdown", (e) => { swipe = e.target.closest(".pv-track") ? null : { x: e.clientX, y: e.clientY, t: e.timeStamp } })
  viewer?.addEventListener("pointerup", (e) => {
    if (!swipe) return
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y, fast = Math.abs(dx) / (e.timeStamp - swipe.t || 1) > 0.5
    swipe = null
    if (!(Math.abs(dx) >= 50 || (fast && Math.abs(dx) >= 30)) || Math.abs(dx) < 2 * Math.abs(dy)) return
    pressed = null   // the click that follows is not a tap on the backdrop
    const rtl = getComputedStyle(viewer).direction === "rtl"
    viewer._step?.((dx < 0) !== rtl ? 1 : -1)
  })

  let pressed = null
  document.addEventListener("pointerdown", (e) => { pressed = e.target })
  document.addEventListener("click", (e) => {
    const photo = viewer && e.target.closest?.(PHOTOS)
    if (photo && photo.closest("dialog[open]") && !photo.closest("#photo-view")) { showPhoto(photo); return }
    const trigger = e.target.closest?.("[data-md-trigger]")
    if (trigger) {
      const d = dialogFor(trigger)
      if (d && !d.open) open(d, trigger)
      return
    }
    const closer = e.target.closest?.("[data-md-close]")
    // The X squishes first (the page's tap wobble, at its deepest after about 130 ms), then the window leaves, so the
    // tap reads as a button press. Escape and the backdrop close at once.
    if (closer) {
      const d = closer.closest("dialog")
      if (closer.classList.contains("sheet-close") && !reduced()) setTimeout(() => beginClose(d), 140)
      else beginClose(d)
      return
    }
    // Backdrop: a press and release on the dialog itself, outside the surface.
    if (e.target instanceof HTMLDialogElement && e.target === pressed) beginClose(e.target)
  })
  // Escape: run the morph close instead of the native one.
  document.addEventListener("cancel", (e) => {
    if (e.target instanceof HTMLDialogElement) { e.preventDefault(); beginClose(e.target) }
  }, true)
})()
