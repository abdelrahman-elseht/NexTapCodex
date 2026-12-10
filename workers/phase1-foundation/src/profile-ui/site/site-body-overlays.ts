// Prototype body markup from the end of the profile screen onward (the footer host is in the profile body): catalog screen, sheet and window overlays, cart screen, and bottom navigation.
// Verbatim copy of the owner prototype <body> structure (asset URLs rewritten); catalog.js binds item content.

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

<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="display:none"><symbol id="sc-radio" viewBox="0 0 100 100"><path pathLength="1" d="M15.8,24.3c2.1-0.4,4.7-3.9,6.5-5.3c1.7-1.3,4.1-3.7,6.2-4.3c-3.9,3.8-6.5,9.5-10.0,13.8c-2.3,2.8-5.3,6.1-6.0,9.8c2.0-0.4,4.4-2.5,6.4-3.4c5.7-2.8,11.3-6.8,16.6-10.4c4.8-3.2,11.1-7.5,13.9-12.9c-0.7,3.0-3.3,6.4-4.9,9.2c-2.7,4.8-6.0,8.4-9.7,12.4c-6.8,7.4-15.1,14.1-20.7,22.6c3.5-0.7,7.1-2.9,10.2-4.6c6.4-3.3,12.2-8.3,17.6-13.1c5.4-4.8,10.8-9.6,15.8-14.9c1.9-2.0,4.1-4.4,5.5-6.8c0.0,1.2-0.6,2.5-1.0,3.6c-1.4,3.7-3.0,7.4-4.7,11.0c-2.7,5.9-6.3,11.3-9.9,16.7c-3.1,4.7-7.0,8.9-10.8,13.2c-2.4,2.7-4.8,5.9-7.6,8.4c9.3-7.5,18.9-14.6,27.9-22.6c4.9-4.4,9.5-9.0,13.5-14.4c1.4-1.9,2.4-4.9,3.7-6.5c-0.4,3.3-2.1,6.8-3.3,10.0c-2.2,6.3-5.3,12.5-8.4,18.4c-3.4,6.7-8.1,12.6-11.9,19.2c-0.7,1.2-1.8,2.4-2.2,3.7c2.3-0.4,4.8-3.1,7.0-4.2c4.1-2.0,7.7-4.9,11.1-8.0c3.1-2.9,5.3-6.7,7.9-10.1c1.4-1.9,3.3-4.0,4.3-6.2c0.0,1.1-0.5,2.3-0.8,3.3c-1.4,4.1-3.3,8.1-5.0,12.2c-1.5,3.5-3.4,7.0-5.2,10.4c-0.9,1.7-2.4,3.5-3.2,5.2c2.4-1.1,5.2-3.9,7.2-5.8c2.0-2.0,5.0-4.7,6.3-7.3c-0.2,1.4-2.0,3.5-3.0,4.8"/></symbol><symbol id="sc-box" viewBox="0 0 100 100"><path pathLength="1" d="M6.9,4.7c15.3,2.2,30.7,1.3,46.1,1.3c9.7,0,19.4,0.0,29.2,0.0c2.1-0.0,4.3-0.6,6.2,1.2c-5.4,1.2-10.8,2.5-16.3,2.5c-9.5-0.0-18.9,2.3-28.5,2.3c-7.4-0.0-14.9-0.4-22.3,1.0c-4.0,0.8-7.2,3.9-10.7,6.8c8.9-0.1,17.9,1.9,26.9,1.9c8.3-0.0,16.5-1.1,24.8-1.8c2.4-0.2,24.2-4.8,24.6,2.2c-14.2,5.3-29.4,0.9-43.8,0.5c-12.1-0.3-24.8,2.7-36.6,6.8c14.9,4.2,30.2,2.0,45.3,2.4c7.8,0.1,15.4,1.9,23.3,1.9c2.6-0.0,6.6-0.9,9,0.4c-2.5,1.7-8.1,0.9-10.8,1.1c-13.3,0.8-26.6,2.3-39.9,3.9c-6.7,0.8-13.4,0.9-20.2,0.9c-1.4-0.0-2.9-0.1-4.1,0.4c5.0,4.6,15.1,2.8,20.7,2.9c11.3,0.1,22.6-0.0,34.0-0.0c9.0,0,20.1-2.4,29.0,0.6c-4.0,4.2-12.3,3.3-17.0,4.2c-11.0,2.1-21.5,5.0-32.7,5.2c-5.5,0.1-11.2,1.0-16.8,2.0c-4.5,0.8-9.4,0.8-13.8,2.3c2.3,3.1,7.3,2.5,10.1,2.6c15.7,0.5,31.4-0.2,47.0-2.1c7.9-0.9,15.0,1.7,22.5,4.8c-12.2,4.9-25.9,4.7-38.5,5.9c-8.4,0.8-16.7,1.0-25.2,0.9c-4.7-0.0-10.2-0.8-14.7,1.5c12.1,4.9,26.2,2.2,38.7,2.1c7.1-0.0,14.3,1.1,21.3,3.0c-2.3,2.9-7.5,3.3-10.3,4.1c-8.2,2.1-16.4,3.6-24.7,5.7c-6.8,1.6-13.6,3.6-20.5,4.7c-1.7,0.2-3.3,0.4-4.9,1.3c2.0,0.7,3.7,0.5,5.9,0.5c9.7,0.1,19.5,0.3,29.3-0.0c15.3-0.5,30.4-4.7,45.7-4.6"/></symbol></svg>

<!-- Item window: opens when a product card is tapped -->
<dialog class="md-dialog sheet-dialog" id="item-sheet" aria-labelledby="sheet-name">
  <div class="md-overlay"></div>
  <div class="md-surface sheet" data-part="surface">
    <button class="sheet-close" id="sheet-close" type="button" aria-label="Close" data-md-close>
      <img src="/profile-assets/site/assets/icon-close.svg" alt="">
    </button>

    <div class="sheet-scroll">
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
        <div class="sheet-details" id="sheet-details"></div>
      </div>
      <div class="option-groups" id="sheet-options"></div>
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
