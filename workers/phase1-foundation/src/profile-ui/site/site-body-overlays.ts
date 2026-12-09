// Prototype body markup from the end of the profile screen onward (the footer host is in the profile body): catalog screen, sheet and window overlays, cart screen, and bottom navigation.
// Verbatim copy of the owner prototype <body> markup (only asset URLs rewritten to /profile-assets/site/assets/).
// Do not restyle or reformat here; data binding happens in a later slice.

export const siteBodyOverlaysMarkup = String.raw`</main>
</div>

<div class="page" id="page-catalog">
<main class="cat-screen" aria-label="Northside Coffee catalog">

  <div class="brandbar-slot" data-brandbar></div>

  <section class="hero">
    <h1 class="hero-title">Find your next favorite.</h1>

    <div class="search">
      <label class="search-field">
        <img src="/profile-assets/site/assets/icon-search.svg" alt="">
        <input id="search" type="search" placeholder="Search coffee, pastries, and more" aria-label="Search">
      </label>
      <button class="filter-btn" type="button" aria-label="Filters">
        <img src="/profile-assets/site/assets/icon-filter.svg" alt="">
      </button>
    </div>

    <div class="offers-section">
      <div class="offers-head">
        <h2>Offers worth a pause</h2>
        <span class="offers-count" id="offers-count"></span>
      </div>
      <div class="scroll-row offers" id="offers"></div>
    </div>
  </section>

  <section class="categories">
    <h2 class="section-title">Browse categories</h2>
    <div class="chips" id="chips" role="group" aria-label="Categories"></div>
  </section>

  <div class="sections-wrap" id="sections-wrap">
    <div id="sections">
      <div class="empty" id="empty" hidden><p></p></div>
    </div>
  </div>

  <div class="footer-slot" data-footer></div>

</main>
</div>

<!-- Item window: opens when a product card is tapped -->
<dialog class="md-dialog sheet-dialog" id="item-sheet" aria-labelledby="sheet-name">
  <div class="md-overlay"></div>
  <div class="md-surface sheet" data-part="surface">
    <button class="sheet-close" id="sheet-close" type="button" aria-label="Close" data-md-close>
      <img src="/profile-assets/site/assets/icon-close.svg" alt="">
    </button>

    <div class="sheet-photos">
      <div class="photo-track" id="photo-track" data-part="image"></div>
      <div class="photo-dots" id="photo-dots"></div>
    </div>

    <div class="sheet-info">
      <div class="sheet-head">
        <p class="sheet-name" id="sheet-name" data-part="title"></p>
        <p class="sheet-price" id="sheet-price"></p>
      </div>
      <p class="sheet-desc" id="sheet-desc"></p>
    </div>

    <div class="option-group" id="milk-group">
      <p class="group-label">Milk</p>
      <div class="options" role="radiogroup" aria-label="Milk"></div>
    </div>

    <div class="option-group" id="temp-group">
      <p class="group-label">Temperature</p>
      <div class="options" role="radiogroup" aria-label="Temperature"></div>
    </div>

    <div class="price-row">
      <div class="stepper">
        <button class="step-btn" id="qty-minus" type="button" aria-label="Decrease quantity">
          <img src="/profile-assets/site/assets/icon-minus.svg" alt="">
        </button>
        <flow-number class="qty" id="qty" value="1" aria-live="polite"></flow-number>
        <button class="step-btn" id="qty-plus" type="button" aria-label="Increase quantity">
          <img src="/profile-assets/site/assets/icon-add.svg" alt="">
        </button>
      </div>
      <span class="sheet-total-value"><flow-number id="sheet-total" value="0" aria-live="polite"></flow-number> EGP</span>
    </div>

    <button class="add-cart" id="add-cart" type="button">Add to cart</button>
  </div>
</dialog>

<!-- Vodafone Cash window: opens from the Vodafone Cash option. The full code is always shown; the actions wait for an amount -->
<dialog class="md-dialog is-center" id="vf-sheet" aria-labelledby="vf-title">
  <div class="md-overlay"></div>
  <div class="md-surface pay-sheet" data-part="surface">
    <button class="sheet-close" type="button" aria-label="Close" data-md-close>
      <img src="/profile-assets/site/assets/icon-close.svg" alt="">
    </button>

    <div class="pay-head">
      <img src="/profile-assets/site/assets/icon-vodafone.svg" alt="">
      <p class="pay-title" id="vf-title">Vodafone Cash</p>
    </div>
    <p class="pay-desc">Enter the amount in EGP, then check the number before you send.</p>

    <label class="pay-field">
      <span class="group-label">Amount (EGP)</span>
      <input class="pay-input" id="vf-amount" type="text" inputmode="numeric" autocomplete="off" maxlength="5" placeholder="0">
    </label>

    <div class="pay-field">
      <span class="group-label">Full code</span>
      <p class="pay-code is-empty" id="vf-code" aria-live="polite"></p>
    </div>

    <button class="pay-btn primary" id="vf-dial" type="button" disabled>Open dialer</button>
    <button class="pay-btn" id="vf-copy" type="button" disabled>Copy full code</button>

    <p class="pay-note">NexTap never asks for a PIN or OTP and does not confirm payments.</p>
  </div>
</dialog>

<!-- Wi-Fi window: the form asks for the details the business chooses; Get Wi-Fi flips the window to the QR code and the network details -->
<dialog class="md-dialog is-center" id="wifi-sheet" aria-labelledby="wifi-title">
  <div class="md-overlay"></div>
  <div class="md-surface wifi-sheet" data-part="surface">
    <button class="sheet-close" type="button" aria-label="Close" data-md-close>
      <img src="/profile-assets/site/assets/icon-close.svg" alt="">
    </button>
    <div class="wifi-card">
      <div class="wifi-face wifi-front">
        <form class="wifi-form" id="wifi-form" novalidate>
          <p class="pay-title" id="wifi-title">Wi-Fi access</p>
          <p class="pay-desc">Fill in your details to get the Wi-Fi.</p>
          <div class="wifi-fields" id="wifi-fields"></div>
          <button class="pay-btn primary" id="wifi-get" type="submit" disabled>Get Wi-Fi</button>
        </form>
      </div>
      <div class="wifi-face wifi-back">
        <p class="pay-title">Connect to Wi-Fi</p>
        <p class="pay-desc">Scan the code, or copy the details below.</p>
        <div class="wifi-qr" id="wifi-qr" role="img" aria-label="Wi-Fi QR code"></div>
        <div class="wifi-row">
          <div><span class="group-label">Network name</span><p class="wifi-value" id="wifi-ssid"></p></div>
          <button class="wifi-copy" id="wifi-copy-name" type="button">Copy name</button>
        </div>
        <div class="wifi-row">
          <div><span class="group-label">Password</span><p class="wifi-value" id="wifi-pass"></p></div>
          <button class="wifi-copy" id="wifi-copy-pass" type="button">Copy password</button>
        </div>
      </div>
    </div>
  </div>
</dialog>

<!-- Cart: three screens (on-site, delivery, pickup) built from one template in the script at the end -->
<div class="page" id="page-cart">
<main class="cat-screen cart-page" aria-label="Cart">
  <div class="brandbar-slot" data-brandbar></div>

  <section class="cart-screen">
    <div class="cart-block">
      <h2 class="cart-heading">Review your items</h2>
      <div class="cart-items" id="cart-items"></div>
    </div>
    <section class="cart-card cart-part" id="cart-receive" aria-label="How to receive your order"></section>
    <div class="cart-slot" id="cart-details"></div>
    <section class="cart-card cart-part" id="cart-note" aria-label="Special instructions"></section>
    <section class="cart-card cart-part cart-summary" id="cart-summary" aria-label="Order summary"></section>
  </section>

  <div class="footer-slot" data-footer></div>
</main>
</div>
</div>


<!-- Bottom navigation: Home / Catalog / Cart -->
<nav class="tabbar" aria-label="Main">
  <svg class="tabbar-bar" viewBox="0 0 430 70" preserveAspectRatio="none" aria-hidden="true">
    <path id="tabbar-shape" fill="#3D1221" d="M22 0H13.6667C43.6667 0 33.6667 44 71.6667 44C109.667 44 99.6667 0 129.667 0H408C420 0 430 10 430 22V70H0V22C0 10 10 0 22 0Z"></path>
  </svg>
  <img class="tab-bubble" src="/profile-assets/site/assets/nav-tab-home.svg" alt="" data-index="0">
  <img class="tab-bubble" src="/profile-assets/site/assets/nav-tab-catalog.svg" alt="" data-index="1">
  <img class="tab-bubble" src="/profile-assets/site/assets/nav-tab-cart.svg" alt="" data-index="2">
  <span class="cart-badge" id="cart-badge" aria-hidden="true" hidden><flow-number value="0"></flow-number></span>
  <button class="tab" type="button" data-index="0" aria-label="Home" aria-current="page" style="left:0;">
    <img class="tab-icon" src="/profile-assets/site/assets/nav-icon-home.svg" alt="">
  </button>
  <button class="tab" type="button" data-index="1" aria-label="Catalog" style="left:130px;">
    <img class="tab-icon" src="/profile-assets/site/assets/nav-icon-catalog.svg" alt="">
  </button>
  <button class="tab" type="button" data-index="2" aria-label="Cart" style="left:260px;">
    <img class="tab-icon" src="/profile-assets/site/assets/nav-icon-cart.svg" alt="">
  </button>
</nav>
</div>

`;
