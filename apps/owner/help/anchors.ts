// The only names lessons use to find controls (`data-help="<anchor>"`). Screens keep a marker on the control that does the
// same job; the guard test (tests/unit/help-topics.test.ts) fails when a topic names a marker no source carries.
export const SCREEN_ANCHORS = [
  "nav.overview", "nav.share", "nav.help", "nav.pages", "nav.catalog", "nav.schedules", "nav.media", "nav.analytics",
  "nav.leads", "nav.wifi", "nav.requests", "nav.collaborators", "nav.telegram", "nav.usage", "nav.order-history", "nav.loyalty",
  "nav.pager-devices",
] as const;

export const ANCHORS = [
  /** What opens the menu: More on a phone's bottom bar (bottom-bar.tsx), the side menu's button on wide screens
   *  (apps/shared/app-shell.tsx). */
  "nav.menu",
  ...SCREEN_ANCHORS,
  "catalog.list",
  /** Each product; also carries `data-help-item=<product id>`. */
  "catalog.product",
  "catalog.product.open",
  "catalog.product.price",
  /** `data-help-state` = idle | saving | saved | failed. */
  "catalog.product.save",
  /** `data-help-state` = idle | publishing | published | sent | failed. */
  "catalog.publish",
  "catalog.empty",
  "catalog.product.sold-out",
  /** "Sold out today" for the whole menu (screens/catalog/sold-out-today.tsx): its line, the sheet and its "Sell again" buttons. */
  "catalog.sold-out-today", "catalog.sold-out.sheet", "catalog.sold-out.again",
  /** The Products list: its Add button, the search box, a row's Offer and Ready in parts, and the way back from a
   *  product's page or the add form. */
  "catalog.add", "catalog.search", "catalog.product.offer", "catalog.product.ready", "catalog.product.ready.input", "catalog.back",
  /** Only while nothing waits to be published. */
  "catalog.nothing-waiting",
  /** The line above the first category that opens the Menu times page. */
  "catalog.menu-times",
  /** A row's "Served" box: when the item is served. */
  "catalog.product.served",
  /** Where someone who may not publish reads who has to (screens/catalog/publish-bar.tsx). */
  "catalog.ask-publisher",
  /** The offer sheet of the Products list. `catalog.offer.save` answers with saving | saved | failed. */
  "catalog.offer", "catalog.offer.shared", "catalog.offer.amount", "catalog.offer.starts", "catalog.offer.ends", "catalog.offer.words", "catalog.offer.save",
  // The Products lessons (help/topics/menu-*.ts).
  "catalog.add-product.price", "catalog.add-product.en", "catalog.add-product.ar", "catalog.add-product.category", "catalog.add-product.save",
  "catalog.product.words", "catalog.product.category", "catalog.product.category.list", "catalog.product.hidden", "catalog.product.details",
  "catalog.product.options", "catalog.product.options.none", "catalog.product.options.add", "catalog.product.group.edit",
  "catalog.option.ask", "catalog.option.group", "catalog.option.sold-out", "catalog.option.done",
  "catalog.product.words.sheet", "catalog.product.words.done",
  /** The Up/Down buttons of "Place in the list", shown once its line is opened. */
  "catalog.product.place", "catalog.product.place.moves",
  /** Duplicate, the Up/Down buttons and the delete question answer a lesson with saving | saved | failed (catalog/index.tsx). */
  "catalog.product.duplicate", "catalog.product.delete", "catalog.product.delete.confirm", "catalog.product.delete.held", "catalog.product.delete.undone",
  /** `catalog.categories`: the headings on the list. `catalog.category.sheet`: the window of one category.
   *  `.none`: only while there is no category. */
  "catalog.categories", "catalog.category.heading", "catalog.category.edit", "catalog.category.sheet", "catalog.category.none",
  "catalog.category.new.en", "catalog.category.new.ar", "catalog.category.place",
  "catalog.category.delete", "catalog.category.delete.dialog", "catalog.category.delete.yes",
  /** Both name boxes of a new product and of a category's window. */
  "catalog.add-product.names", "catalog.category.names",
  /** Nothing for a lesson to do: the product was hidden before it was opened, it stands alone in its list, or there is no
   *  other category to move it to. On the list: only one category. In a category's window: nowhere to move its items. */
  "catalog.product.was-hidden", "catalog.product.place.alone", "catalog.product.category.nowhere", "catalog.category.alone",
  "catalog.category.delete.nowhere",
  // The offer lessons (help/topics/offers.ts). The delete-like question of End offer answers with saving | saved | failed.
  "offers.list", "offers.form", "offers.none", "offers.none-editable", "offers.no-products", "offers.end.confirm",
  "schedules.kind", "schedules.offer", "schedules.times", "schedules.starts-set", "schedules.ready", "schedules.actions",
  // Markers below are used by the Help pictures (scripts/help-shots.mjs).
  "share.qr", "share.actions", "share.share", "share.copy", "share.print", "share.png", "share.svg",
  "pages.publish",
  /** The Pages route (screens/live-editor/home/): `pages.screen` is the whole route, then the rows of its first screen and
   *  lists, and Back. */
  "pages.screen", "part.back", "part.update", "part.opening-hours", "part.photos", "part.contact", "part.more", "part.see",
  "part.contact-actions", "part.social-links", "part.profile-hero", "part.add-contact", "part.about",
  "part.services", "part.reviews", "part.branches", "part.faq", "part.payment-options", "part.profile-footer", "part.wifi",
  "part.catalog-products", "part.catalog-offers", "part.catalog-import", "part.order-modes",
  "part.style", "part.timezone", "part.move",
  /** "Page style and words" (live-editor/look/), under Everything else: the rows above it are on that screen. */
  "part.look",
  /** Only while nothing on the page waits to be published. */
  "pages.live", "pages.publish-times",
  /** `editor.done` answers a lesson with saving | saved | failed, also after its window closed (editors/done-result.tsx). */
  "editor.done", "editor.close", "editor.add",
  /** The fields of the open editor window (each editor's own box). */
  "editor.fields",
  /** Whole screens, lit while the owner fills them in and presses their one button (Done, Save or Add). */
  "question.screen", "look.words", "look.messages", "list.screen", "contact.entry", "contact.add",
  /** The Undo of a screen that saves by itself: there once something was saved on this visit. */
  "identity.undo",
  /** Where someone who may not publish reads who has to (home/publish-bar.tsx, news/). */
  "pages.ask-publisher",
  /** Today's news is on the page or on its way to guests. */
  "news.live",
  /** Nothing to work on: no number yet, a full gallery, no unused photo, a page that is not live or is turned off. */
  "contact.none", "photos.full", "media.none", "share.locked", "share.off",
  /** The "You ask" line of the Wi-Fi screen. */
  "wifi.asked", "wifi.form-switch",
  /** Name, logo and cover: its picture and rows (live-editor/identity/). */
  "identity.fields", "identity.name", "identity.logo", "identity.cover",
  /** Photos: its "Add photos" button (live-editor/photos/). */
  "photos.add",
  /** The Pages preview's box, the two buttons above it for words no part owns, and the special dates of the hours window. */
  "pages.preview", "pages.labels", "pages.messages", "hours.special",
  /** The one time choice of the page's style (plan-template.tsx): `template.set` says it was made before this visit. */
  "template.choices", "template.use", "template.set",
  /** The photo library screen. */
  "media.screen",
  /** `offers.products`: the menu to tick in a new offer; `offers.use`: the button that takes the ticked items. */
  "offers.add", "offers.card", "offers.products", "offers.use",
  /** "Offers at checkout" (live-editor/checkout-offers/): its line on Ordering, New offer, "Money off the order", the
   *  offer's screen and its Save offer (which answers with saving | saved | failed), and the list saying it is full. */
  "ordering.offers", "offers.new", "offers.money", "offers.editor", "offers.save", "offers.full",
  "hours.same", "hours.days",
  "catalog.add-product", "catalog.category", "catalog.category.add", "catalog.categories.save",
  /** `wifi.locked`: the screen says visitor Wi-Fi is not in the plan. */
  "wifi.network", "wifi.ask", "wifi.section", "wifi.form", "wifi.locked",
  /** `schedules.empty`: nothing that can still be changed. `schedules.confirm` says saving | saved | failed. */
  "schedules.new", "schedules.save", "schedules.publish", "schedules.form", "schedules.list", "schedules.empty", "schedules.confirm",
  "requests.slug", "requests.reason",
  /** `leads.confirm` says saving | saved | failed. */
  "leads.export", "leads.list", "leads.empty", "leads.confirm",
  "order.types", "order.charges", "ordering.tax",
  "collaborators.invite",
  "requests.send",
  "loyalty.screen", "loyalty.tab-customers", "loyalty.tab-card", "loyalty.tab-staff", "loyalty.back",
  "loyalty.program", "loyalty.on", "loyalty.change", "loyalty.stamps", "loyalty.reward", "loyalty.pick", "loyalty.minimum",
  "loyalty.rule-wait", "loyalty.rule-minimum", "loyalty.rule-group", "loyalty.rule-limits",
  "loyalty.cashiers", "loyalty.cashier", "loyalty.add-cashier", "loyalty.counter-mode",
  /** `.ios`: an iPhone tab, which gets no notifications. `.blocked`: notifications are blocked. */
  "counter.ios", "counter.blocked", "pager.ios", "pager.blocked",
  /** The waiter page line on Pager devices (screens/waiter-link.tsx): the line, its QR code and its row of link buttons.
   *  `waiter-none`: read, and there is no waiter page. `tab-phones` is there only while the other tab is open. */
  "pager.waiter", "pager.waiter-qr", "pager.waiter-send", "pager.waiter-none", "pager.tab-phones",
  "counter.nav-orders", "counter.nav-stamps", "counter.nav-more",
  /** Sold out today on the cashier phone: its row under More, its page, what it says when there is nothing to mark, and the
   *  item button (`data-help-state` saved once sold out here). */
  "counter.sold-out", "counter.sold-out.page", "counter.sold-out.unpublished", "counter.sold-out.empty", "counter.sold-out.toggle", "counter.alerts", "counter.ring", "counter.ring-on", "counter.phone", "counter.stamp", "counter.find", "counter.card",
  "counter.new-guest", "counter.name", "counter.name-field", "counter.name-save",
  "pager.one-phone", "pager.no-tables", "pager.counter-card", "loyalty.no-tables", "loyalty.was-off", "loyalty.customers-off", "loyalty.no-card",
  "pager.tabs", "pager.tab-settings", "pager.line-counter", "pager.line-tables", "pager.connect", "pager.counter", "pager.test", "pager.connected", "pager.counter-on", "pager.tables", "pager.tables-save", "pager.limits",
  // Cashiers, cashier mode and stamps (screens/loyalty.tsx, screens/loyalty-parts/). `loyalty.is-on`/`is-off`: whether the
  // switch is on.
  "loyalty.is-on", "loyalty.is-off", "loyalty.wait", "loyalty.cap", "loyalty.group", "loyalty.new-name", "loyalty.new-role",
  "loyalty.new-pin", "loyalty.staff", "loyalty.pin-input", "loyalty.tables-input", "loyalty.add-open", "loyalty.pin-open", "loyalty.turn-off", "loyalty.counter-on", "loyalty.no-staff",
  "loyalty.no-manager", "loyalty.no-phones", "loyalty.phones", "loyalty.phone-off", "loyalty.phone-off-confirm", "loyalty.remove", "loyalty.remove-confirm",
  "loyalty.fix-phone", "loyalty.fix-find", "loyalty.fix-card",
  "collaborators.open", "collaborators.email", "collaborators.people", "collaborators.access", "collaborators.access-save", "collaborators.invites",
  "collaborators.nobody", "collaborators.no-invites",
  // Parts that only a page tour names (help/topics/tours.ts).
  "tour.quick", "tour.home.status", "tour.home.today", "tour.home.orders", "tour.home.copy", "tour.home.jobs", "tour.home.more",
  "tour.orders.save", "tour.orders.clear", "tour.orders.range", "tour.orders.list", "tour.orders.view",
  "tour.loyalty.tabs", "tour.loyalty.summary", "tour.loyalty.fix", "tour.loyalty.turn-on", "tour.pager.stops", "tour.pager.limits", "tour.pager.tables", "tour.pager.devices",
  "tour.share.branches", "tour.share.link",
  "tour.help.search", "tour.help.screens", "tour.help.jobs", "tour.help.questions", "tour.help.contact",
  "tour.schedules.about", "tour.schedules.list", "tour.media.about", "tour.media.library", "tour.media.delete",
  "tour.stats.about", "tour.stats.locked", "tour.stats.taps", "tour.sales.presses", "tour.leads.filters", "tour.leads.list",
  "tour.requests.name", "tour.requests.status", "tour.team.people", "tour.team.invites",
  "tour.telegram.page", "tour.telegram.who", "tour.telegram.connect", "tour.telegram.link", "tour.telegram.connected",
  "tour.usage.contact", "tour.usage.plan", "tour.usage.features",
  // Parts that only the tours of the Products windows and its Menu times page name (help/topics/sub-tours.ts).
  /** `tour.photo.tile`: a photo picker's square alone, where `photo.<slot>` also holds the boxes beside it. */
  "catalog.add-product.options", "catalog.add-product.next", "tour.photo.tile",
  "catalog.option.choice", "catalog.option.extras", "catalog.option.items", "catalog.option.row", "catalog.option.item", "catalog.option.name.show", "catalog.option.items.add",
  "tour.option.name", "tour.option.required", "tour.option.many", "tour.option.add", "catalog.option.remove", "tour.option.search", "tour.option.must",
  /** The offer window: `item` only while no offer is chosen, or for one made elsewhere (`open` leads to it). */
  "tour.offer.item", "tour.offer.mode", "tour.offer.sticker", "tour.offer.open",
  "tour.sold-out.until", "tour.sold-out.item", "tour.sold-out.all",
  /** Menu times. `runs` to `menu`: no row is open (`row`: to read only; `ended`: no other special menu is there). The
   *  rest, but for the two buttons, are an open row's. */
  "tour.times.runs", "tour.times.warning", "tour.times.bar", "tour.times.empty", "tour.times.row", "tour.times.time", "tour.times.menu", "tour.times.ended",
  "tour.times.hours", "tour.times.days", "tour.times.sections", "tour.times.edit", "tour.times.delete",
  "tour.times.menu-change", "tour.times.menu-again", "tour.times.menu-skip", "tour.times.menu-end", "tour.times.menu-delete", "tour.times.new", "tour.times.special",
  /** One time: the ready-made ones, then the form. `stops`: once it has dates. */
  "tour.time.preset", "tour.time.dated", "tour.time.own", "tour.time.name", "tour.time.hours", "tour.time.days", "tour.time.dates", "tour.time.stops", "tour.time.save",
  /** One special menu: its occasions, when it runs, then its items (`tour.ticks.*`, the menu to tick). `rival`: another
   *  one is on the same days; `often` then gives way to it. */
  "tour.special.start-days", "tour.special.start-ramadan", "tour.special.start-dates", "tour.special.days", "tour.special.often", "tour.special.day", "tour.special.dates",
  "tour.special.hours", "tour.special.mode", "tour.special.name", "tour.special.rival", "tour.special.next", "tour.special.back", "tour.ticks.search", "tour.ticks.item", "tour.special.save",
  "tour.served.same", "tour.served.all-day", "tour.served.time", "tour.served.special", "tour.served.new", "tour.served.save",
  /** The cashier phone's Orders page (help/topics/counter-tours.ts). `empty-new`: New with nothing in it, on a phone new
   *  orders reach. `empty`: any other tab with nothing in it. */
  "tour.counter.tabs", "tour.counter.scan", "tour.counter.list", "tour.counter.empty-new", "tour.counter.empty", "tour.counter.ring", "tour.counter.help",
  /** Its Stamps page: the form, the camera (`photo`: it did not open), then the card once found. `*-bill`: with the box
   *  about the bill. None of them, only `off`, while loyalty is off: nothing there works then. */
  "tour.counter.stamps.off", "tour.counter.stamps.phone", "tour.counter.stamps.add", "tour.counter.stamps.add-bill", "tour.counter.stamps.find",
  "tour.counter.stamps.scan", "tour.counter.stamps.point", "tour.counter.stamps.photo", "tour.counter.stamps.cancel", "tour.counter.stamps.how",
  "tour.counter.card.new", "tour.counter.card.count", "tour.counter.card.wait", "tour.counter.card.held", "tour.counter.card.give",
  "tour.counter.card.give-code", "tour.counter.card.confirm", "tour.counter.card.undo", "tour.counter.card.pin", "tour.counter.card.message", "tour.counter.card.next",
  /** Its More page (the Sold out today row is `counter.sold-out`), and the Sold out today page. */
  "tour.counter.more.stops", "tour.counter.more.unpublished", "tour.counter.more.alerts", "tour.counter.more.help", "tour.counter.more.cashier", "tour.counter.more.leave",
  "tour.counter.sold-out.until", "tour.counter.sold-out.failed", "tour.counter.sold-out.search", "tour.counter.sold-out.mark", "tour.counter.sold-out.again", "tour.counter.sold-out.back",
  /** The parts of the cashier's open order, for the example orders (help/topics/example-tours.ts; screens/counter/examples/). */
  "tour.order.head", "tour.order.copy-head", "tour.order.time", "tour.order.late", "tour.order.due", "tour.order.contact", "tour.order.items", "tour.order.copy-item", "tour.order.note",
  "tour.order.gift", "tour.order.gift-use", "tour.order.discount", "tour.order.total", "tour.order.reach", "tour.order.number", "tour.order.stamp", "tour.order.confirm",
  "tour.order.details", "tour.order.ignore", "tour.order.sending", "tour.order.undo", "tour.order.ready", "tour.order.stamped", "tour.order.cancel",
  "tour.order.told", "tour.order.tell", "tour.order.picked-up", "tour.order.remove", "tour.order.not-picked-up", "tour.order.start",
  "tour.order.status", "tour.order.close", "tour.order.failed", "tour.order.try-again",
  /** More, Your account, and two windows of Products: "From your menu" and a product's name, price and description. */
  "tour.more.account", "tour.more.page", "tour.more.orders", "tour.more.customers", "tour.more.settings", "tour.more.copy", "tour.more.contact",
  "tour.account.name", "tour.account.email", "tour.account.lost", "tour.account.out", "tour.from-menu.add", "tour.words.name", "tour.words.description",
  /** The new café setup (screens/setup; help/topics/setup-tours.ts). */
  "tour.setup.next", "tour.setup.skip", "tour.setup.steps", "tour.setup.ready.fix", "tour.setup.keep-going", "tour.setup.live.qr", "tour.setup.live.link",
  "tour.setup.live.share", "tour.setup.live.next", "tour.setup.send.name", "tour.setup.send.logo", "tour.setup.send.cover", "tour.setup.send.social", "tour.setup.send.menu",
  "tour.setup.cafe.name", "tour.setup.cafe.place", "tour.setup.cafe.photos", "tour.setup.cafe.rating", "tour.setup.look.styles", "tour.setup.look.full", "tour.setup.look.own",
  "tour.setup.look.other", "tour.setup.look.all", "tour.setup.hours.days", "tour.setup.hours.times", "tour.setup.hours.closed", "tour.setup.hours.special", "tour.setup.hours.clock",
  "tour.setup.reach.number", "tour.setup.reach.address", "tour.setup.reach.branches", "tour.setup.reach.wifi", "tour.setup.reach.link", "tour.setup.reach.add", "tour.setup.voice.tick",
  "tour.setup.voice.edit", "tour.setup.voice.own", "tour.setup.voice.more", "tour.setup.voice.language", "tour.setup.services.tick", "tour.setup.services.open", "tour.setup.services.idea",
  "tour.setup.services.own", "tour.setup.services.sides", "tour.setup.services.description", "tour.setup.services.points", "tour.setup.services.opens", "tour.setup.services.message", "tour.setup.services.other",
  "tour.setup.done", "tour.setup.questions.tick", "tour.setup.questions.edit", "tour.setup.questions.own", "tour.setup.place.about", "tour.setup.place.photos", "tour.setup.place.review",
  "tour.setup.words.tabs", "tour.setup.words.button", "tour.setup.words.title", "tour.setup.words.cart", "tour.setup.words.message", "tour.setup.words.line", "tour.setup.words.ready",
  "tour.setup.words.big", "tour.setup.words.footer-line", "tour.setup.words.links", "tour.setup.words.logo", "tour.setup.words.contact", "tour.setup.ready.page", "tour.setup.ready.parts",
  "tour.setup.ready.news", "tour.setup.ready.again", "tour.setup.sections.move", "tour.setup.sections.edit", "tour.setup.sections.idea", "tour.setup.sections.type", "tour.setup.sections.paste",
  "tour.setup.sections.tick", "tour.setup.sections.own", "tour.setup.sections.wait", "tour.setup.flavours.preview", "tour.setup.flavours.tick", "tour.setup.flavours.edit", "tour.setup.flavours.own",
  "tour.setup.prices.tabs", "tour.setup.prices.doubts", "tour.setup.prices.open", "tour.setup.prices.price", "tour.setup.prices.add", "tour.setup.prices.several", "tour.setup.prices.words",
  "tour.setup.prices.extras", "tour.setup.prices.tags", "tour.setup.prices.place", "tour.setup.prices.guests", "tour.setup.prices.seen", "tour.setup.choices.tabs", "tour.setup.choices.tick",
  "tour.setup.choices.edit", "tour.setup.choices.price", "tour.setup.choices.which", "tour.setup.choices.own", "tour.setup.photos.check", "tour.setup.photos.add", "tour.setup.photos.open",
  "tour.setup.photos.split", "tour.setup.photos.tips", "tour.setup.photos.tabs", "tour.setup.photos.one", "tour.setup.photos.change", "tour.setup.photos.which", "tour.setup.photos.other",
  "tour.setup.photos.type", "tour.setup.photos.not", "tour.setup.times.minutes", "tour.setup.times.move", "tour.setup.times.longer", "tour.setup.ready.menu", "tour.setup.ready.no-price",
  "tour.setup.ready.no-photo", "tour.setup.ways.ways", "tour.setup.ways.tables", "tour.setup.ways.price", "tour.setup.ways.free", "tour.setup.ways.times", "tour.setup.ways.chosen",
  "tour.setup.ways.stop", "tour.setup.bill.tax", "tour.setup.bill.service", "tour.setup.bill.taxed", "tour.setup.bill.currency", "tour.setup.arrive.number", "tour.setup.arrive.phone",
  "tour.setup.arrive.test", "tour.setup.arrive.remote", "tour.setup.arrive.scan", "tour.setup.arrive.waiter", "tour.setup.ready-time.example", "tour.setup.ready-time.extra", "tour.setup.ready-time.untimed",
  "tour.setup.ready-time.red", "tour.setup.ready-time.limits", "tour.setup.offers.tick", "tour.setup.offers.edit", "tour.setup.offers.own", "tour.setup.offers.both", "tour.setup.offers.bill",
  "tour.setup.stamps.needed", "tour.setup.stamps.free", "tour.setup.stamps.rules", "tour.setup.people.edit", "tour.setup.people.manager", "tour.setup.people.add", "tour.setup.people.invite",
  "tour.setup.ready.done", "tour.setup.ready.left", "tour.setup.live.lessons", "tour.setup.live.special",
  // Parts that only the tours of Your page's screens name (help/topics/sub-tours-page.ts, in that order).
  "list.picture", "list.row", "identity.picture", "identity.location", "identity.rating", "identity.status", "look.language", "look.tabs", "look.card-message", "look.other-lines",
  "photos.picture", "photos.cover", "photos.photo", "photos.before", "news.hours", "about.picture", "offers.row", "ordering.delivery",
  "ordering.service", "ordering.times", "ordering.tax-on", "card.back", "card.button",
  "tour.look.see", "tour.cta.to", "tour.cta.number", "tour.cta.message", "tour.cta.insert",
  "tour.ask.question", "tour.ask.type", "tour.ask.must", "tour.ask.add", "tour.ask.days", "tour.ask.answers", "tour.line.box", "tour.line.second", "tour.line.reset",
  "tour.hours.times", "tour.hours.closed", "tour.hours.week", "tour.hours.special", "tour.hours.add-day", "tour.hours.save", "tour.contact.empty", "tour.contact.payments",
  "tour.add.box", "tour.add.paste", "tour.add.uses", "tour.add.found", "tour.add.name", "tour.add.change", "tour.add.places", "tour.add.icons",
  "tour.entry.value", "tour.entry.name", "tour.entry.handle", "tour.entry.places", "tour.entry.move", "tour.entry.remove",
  "tour.saved.card", "tour.saved.links", "tour.saved.hours", "tour.saved.about", "tour.saved.note", "tour.bottom.word", "tour.bottom.text", "tour.bottom.links", "tour.bottom.logo",
  "tour.identity.box", "tour.identity.hint", "tour.words.row", "tour.messages.line", "tour.language.missing", "tour.language.menu", "tour.zone.search", "tour.zone.city",
  "tour.style.search", "tour.style.chosen", "tour.style.name", "tour.style.full", "tour.style.colours", "tour.style.use", "tour.photos.empty", "tour.photos.under",
  "tour.photo.move", "tour.photo.change", "tour.photo.fit", "tour.photo.remove", "tour.photo.extra", "tour.photo.add", "tour.photo.done",
  "tour.news.stop", "tour.news.box", "tour.news.second", "tour.news.remove", "tour.news.how-long", "tour.about.switch", "tour.about.language",
  "tour.deals.empty", "tour.deals.switch", "tour.deals.both", "tour.deals.delivery", "tour.deals.items", "tour.deals.own",
  "tour.which.buy-get", "tour.which.other", "tour.which.second", "tour.which.percent", "tour.which.gift",
  "tour.deal.bill", "tour.deal.off", "tour.deal.buys", "tour.deal.percent", "tour.deal.items", "tour.deal.given", "tour.deal.min", "tour.deal.when", "tour.deal.delete",
  "tour.when.always", "tour.when.some", "tour.when.days", "tour.when.hours", "tour.when.dates", "tour.when.done",
  "tour.items.tabs", "tour.items.all", "tour.items.category", "tour.items.search", "tour.items.item", "tour.items.done", "tour.both.both", "tour.both.bigger", "tour.both.done",
  "tour.own.nothing", "tour.own.spend", "tour.own.buy", "tour.own.sentence", "tour.own.next-free", "tour.own.other-free", "tour.own.next-cheaper", "tour.own.money", "tour.own.delivery", "tour.own.item", "tour.own.next",
  "tour.ordering.remote", "tour.price.bill", "tour.price.box", "tour.price.free", "tour.price.no", "tour.price.yes",
  "tour.order-times.which", "tour.order-times.open", "tour.order-times.always", "tour.order-times.own", "tour.order-times.day", "tour.order-times.result", "tour.order-times.margin",
  "tour.remote.app", "tour.remote.whatsapp", "tour.remote.days", "tour.remote.trip", "tour.list.examples", "tour.list.move", "tour.list.remove", "tour.review.stars", "tour.branch.opens",
  "tour.translate.words", "tour.translate.box", "tour.translate.suggest", "tour.translate.fill", "tour.translate.done", "tour.wifi.password", "tour.wifi.open", "tour.arrange.line", "tour.arrange.done",
] as const;

/** Markers on the rows of a list; each also carries `data-help-item=<id>`, so a step can wait for a new one. */
export const ITEM_ANCHORS = ["catalog.product", "catalog.category", "loyalty.cashier", "offers.card"] as const;

/** The Pages preview's tabs, in the bottom navigation's order. */
export const PREVIEW_PANELS = ["home", "catalog", "cart"] as const;
export type PreviewPanel = (typeof PREVIEW_PANELS)[number];

/** The parts of the Pages preview, by the section names the editor bridge uses, with the tab each is on. They are not
 *  `data-help` markers: tour/preview.ts finds them in the preview's own markup. */
export const PAGE_SECTIONS = {
  "profile-hero": "home", "add-contact": "home", "contact-actions": "home", update: "home", services: "home", "top-picks": "home",
  reviews: "home", about: "home", gallery: "home", "social-links": "home", "opening-hours": "home", branches: "home", faq: "home",
  "payment-options": "home", "profile-footer": "home", wifi: "home",
  "catalog-products": "catalog", "catalog-categories": "catalog", "catalog-offers": "catalog",
  "order-modes": "cart", "order-charges": "cart", "visitor-messages": "cart",
} as const satisfies Record<string, PreviewPanel>;

export type PageSection = keyof typeof PAGE_SECTIONS;
/** The "+ Add" cards an owner can reach in the preview. The others are at the far end of rows that are swiped, where a
 *  mouse drag opens a card instead: a lesson taps the section, then `editor.add` in its window. */
export type AddCard = "social-links" | "faq" | "payment-options" | "catalog-categories";
/** `page.<section>`: the part and its Edit pill. `toolbar`: the buttons of the part tapped last. `tab`: the preview's
 *  bottom navigation. */
export type PageAnchor = `page.${PageSection}` | `page.${AddCard}.add` | "page.toolbar" | `page.toolbar.${"up" | "down" | "hide"}` | `page.tab.${PreviewPanel}`;

/** `field.<id>`: the editor window's field with that id (controls.tsx). `photo.<slot>`: a photo picker (photo-picker.tsx). */
export type Anchor = (typeof ANCHORS)[number] | PageAnchor | `field.${string}` | `photo.${string}`;
