// Raw comparison copy of the profile page: the slice-1 verbatim prototype markup (brand bar through payment options, plus footer templates).
// Served only at /local/preview/site-raw. Not edited for data binding; the bound page is in site-body-profile.ts.
// Uses absolute positions, so the page stylesheet needs the raw-abs body class (see render-site-page.ts).

export const siteBodyProfileRawMarkup = String.raw`
<!-- The footer, written once. Every page with a [data-footer] slot gets a copy of it. -->
<template id="footer-tpl">
  <footer class="footer">
    <div class="footer-disclaimer">
      <p>PAYMENT DETAILS ARE PROVIDED BY THE BUSINESS.</p>
      <p>NexTap does not process payments.</p>
    </div>
    <div class="footer-row">
      <p>Share profile   ·   Save contact   ·   Get directions</p>
      <span class="footer-logo" role="img" aria-label="NexTap"></span>
    </div>
  </footer>
</template>
<!-- The brand bar, written once. Every page with a [data-brandbar] slot gets a copy of it. -->
<template id="brandbar-tpl">
  <header class="brandbar">
    <p class="brand-name">Northside Coffe</p>
  </header>
</template>
<div class="app">
<div class="stage">
<div class="page" id="page-home">
<main class="screen" aria-label="Northside Coffee profile">

  <!-- Brand bar -->
  <header class="abs" style="left:0; top:0; width:390px; height:66px; background:var(--primary);">
    <p class="abs os-sb body-lg" style="left:20px; top:20.5px; width:140px; height:25px; color:var(--white); text-align:center;">Northside Coffe</p>
  </header>

  <!-- Hero: cover photo, logo, name, location, hours, rating -->
  <div class="abs" style="left:0; top:66px; width:390px; height:394px; background:var(--primary);"></div>
  <img class="abs" src="/profile-assets/site/assets/cover.avif" alt="" style="left:0; top:271px; width:390px; height:189px; object-fit:cover;">
  <div class="abs" style="left:0; top:271px; width:390px; height:189px; background:rgba(32,7,19,0.48);"></div>

  <img class="abs" src="/profile-assets/site/assets/logo.svg" alt="Northside Coffee logo" style="left:145.5px; top:79px; width:99px; height:99px;">
  <h1 class="abs pop-sb" style="left:16px; top:202px; width:358px; height:90px; font-size:60px; line-height:normal; color:var(--white); text-align:center; font-weight:600;">Northside</h1>
  <p class="abs pop-sb" style="left:18.79px; top:257px; width:352.63px; height:90px; font-size:60px; line-height:normal; color:var(--white); text-align:center; font-weight:600;">Coffee</p>

  <div class="abs" style="left:113px; top:387px; width:141px; height:19px;">
    <img class="abs" src="/profile-assets/site/assets/icon-location.svg" alt="" style="left:0; top:3.5px; width:12px; height:12px;">
    <p class="abs os-rg body" style="left:16px; top:0; width:125px; height:19px; color:var(--white); white-space:nowrap;">Queen Street West</p>
  </div>
  <div class="abs" style="left:113px; top:410px; width:164px; height:19px;">
    <img class="abs" src="/profile-assets/site/assets/icon-time.svg" alt="" style="left:0; top:3.5px; width:12px; height:12px;">
    <p class="abs" style="left:16px; top:0; width:148px; height:19px; color:var(--white); white-space:nowrap;"><span class="os-sb body">Open now</span> <span class="os-rg caption">until 5:00 PM</span></p>
  </div>
  <div class="abs" style="left:173.5px; top:433px; width:43px; height:19px;">
    <img class="abs" src="/profile-assets/site/assets/icon-star.svg" alt="" style="left:0; top:3.5px; width:12px; height:12px;">
    <p class="abs os-rg body" style="left:16px; top:0; width:27px; height:19px; color:var(--white); white-space:pre;"> 4.9</p>
  </div>

  <!-- Add to contacts -->
  <div class="abs" style="left:0; top:460px; width:390px; height:74px; background:var(--accent); overflow:hidden;">
    <button class="contacts-btn" type="button" aria-label="Add Northside Coffee to contacts">
      <img src="/profile-assets/site/assets/icon-contacts.svg" alt="">
      <span>Add to contacts</span>
    </button>
  </div>

  <!-- Urgent update -->
  <section class="abs" style="left:0; top:534px; width:390px; height:83px; padding:16px; background:var(--announcement); color:var(--white);">
    <div class="abs" style="left:16px; top:16px; width:358px; height:18px;">
      <p class="abs os-rg caption" style="left:0; top:2px; width:86px; height:14px; color:var(--accent); white-space:nowrap;">TODAY'S UPDATE</p>
      <p class="abs os-rg smalltxt" style="left:102px; top:3.5px; width:58px; height:11px; color:var(--white); white-space:nowrap;">15 MIN AGO</p>
    </div>
    <p class="abs os-sb body-lg" style="left:16px; top:42px; width:291px; height:25px; color:var(--white); white-space:nowrap;">Fresh pastries are out at 7:30 AM.</p>
  </section>

  <!-- Quick actions -->
  <section class="abs" style="left:0; top:617px; width:390px; height:110px; background:var(--secondary);">
    <div class="abs" style="left:16px; top:16px; width:358px; height:78px;">
      <!-- Wire these to the business's real phone, WhatsApp and map links -->
      <a class="qa" href="#call" style="left:0;" aria-label="Call">
        <img class="qa-icon" src="/profile-assets/site/assets/icon-call.svg" alt="">
        <span class="qa-label">CALL</span>
      </a>
      <a class="qa" href="#whatsapp" style="left:72px;" aria-label="WhatsApp">
        <img class="qa-icon" src="/profile-assets/site/assets/icon-whatsapp.svg" alt="">
        <span class="qa-label">WHATSAPP</span>
      </a>
      <a class="qa" href="#directions" style="left:144px;" aria-label="Directions">
        <span class="abs" style="left:22px; top:7.5px; width:24px; height:24px; overflow:hidden;">
          <span class="abs" style="left:4px; top:2px; width:16px; height:20px;">
            <img class="abs" src="/profile-assets/site/assets/icon-directions.svg" alt="" style="left:-1px; top:-1px; width:18px; height:22px;">
          </span>
        </span>
        <span class="qa-label">DIRECTIONS</span>
      </a>
      <a class="qa" href="#reviews" style="left:216px;" aria-label="Reviews">
        <img class="qa-icon" src="/profile-assets/site/assets/icon-google.svg" alt="">
        <span class="qa-label">REVIEWS</span>
      </a>
      <!-- Wi-Fi: opens the Wi-Fi window (form, then the QR code and the network details) -->
      <a class="qa" id="wifi-qa" href="#wifi" data-md-trigger aria-controls="wifi-sheet" aria-haspopup="dialog" aria-label="Wi-Fi" style="left:288px;">
        <img class="qa-icon" src="/profile-assets/site/assets/icon-wifi.svg" alt="">
        <span class="qa-label">WI-FI</span>
      </a>
    </div>
  </section>

  <!-- Services -->
  <section class="band" style="top:727px; height:302px; background:var(--secondary);">
    <h2 class="h2 pop-sb">Services</h2>
    <div class="carousel" style="height:226px;" aria-label="Services">
      <div class="flip">
        <label class="flip-hit"><input class="flip-toggle" type="checkbox" aria-label="Show details: Thoughtful brews"></label>
        <a class="flip-cta" href="#" data-book="Thoughtful brews, from 60.00 EGP" target="_blank" rel="noopener" style="--i:5"><span>Book now</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
        <div class="flip-card">
          <div class="flip-face flip-front">
            <img class="flip-img" src="/profile-assets/site/assets/coffee.avif" alt="">
            <div class="tint"></div>
            <div class="flip-ptxt">
              <p class="os-sb body-lg">Thoughtful brews</p>
              <p class="os-rg caption">Espresso, batch brew and rotating single origins.</p>
            </div>
          </div>
          <div class="flip-face flip-back">
            <p class="os-sb body-lg flip-item" style="--i:0">Thoughtful brews</p>
            <ul class="flip-list">
              <li class="flip-item" style="--i:1"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/></svg>Espresso and batch brew</li>
              <li class="flip-item" style="--i:2"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/></svg>Rotating single origins</li>
              <li class="flip-item" style="--i:3"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/></svg>Brewed to order</li>
            </ul>
            <p class="flip-price flip-item" style="--i:4">From 60.00 EGP</p>
          </div>
        </div>
      </div>
      <div class="flip">
        <label class="flip-hit"><input class="flip-toggle" type="checkbox" aria-label="Show details: Bring the bar"></label>
        <a class="flip-cta" href="#" data-book="Bring the bar, from 2500.00 EGP" target="_blank" rel="noopener" style="--i:5"><span>Book now</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
        <div class="flip-card">
          <div class="flip-face flip-front">
            <img class="flip-img" src="/profile-assets/site/assets/catering.avif" srcset="/profile-assets/site/assets/catering-2x.avif 2x" alt="">
            <div class="tint"></div>
            <div class="flip-ptxt">
              <p class="os-sb body-lg">Bring the bar</p>
              <p class="os-rg caption">Coffee and pastry service for your next gathering.</p>
            </div>
          </div>
          <div class="flip-face flip-back">
            <p class="os-sb body-lg flip-item" style="--i:0">Bring the bar</p>
            <ul class="flip-list">
              <li class="flip-item" style="--i:1"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/></svg>Barista and espresso bar</li>
              <li class="flip-item" style="--i:2"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/></svg>Pastries from our bakery</li>
              <li class="flip-item" style="--i:3"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/></svg>Set up for up to 50 guests</li>
            </ul>
            <p class="flip-price flip-item" style="--i:4">From 2500.00 EGP</p>
          </div>
        </div>
      </div>
      <div class="flip">
        <label class="flip-hit"><input class="flip-toggle" type="checkbox" aria-label="Show details: Make it a moment"></label>
        <a class="flip-cta" href="#" data-book="Make it a moment, from 1200.00 EGP" target="_blank" rel="noopener" style="--i:5"><span>Book now</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/></svg></a>
        <div class="flip-card">
          <div class="flip-face flip-front">
            <img class="flip-img" src="/profile-assets/site/assets/events.avif" srcset="/profile-assets/site/assets/events-2x.avif 2x" alt="">
            <div class="tint"></div>
            <div class="flip-ptxt">
              <p class="os-sb body-lg">Make it a moment</p>
              <p class="os-rg caption">Book our sunny back room for a small event.</p>
            </div>
          </div>
          <div class="flip-face flip-back">
            <p class="os-sb body-lg flip-item" style="--i:0">Make it a moment</p>
            <ul class="flip-list">
              <li class="flip-item" style="--i:1"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/></svg>Seats up to 20 guests</li>
              <li class="flip-item" style="--i:2"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/></svg>Coffee and pastry package</li>
              <li class="flip-item" style="--i:3"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" stroke-linecap="round" stroke-linejoin="round"/></svg>Booked in advance</li>
            </ul>
            <p class="flip-price flip-item" style="--i:4">From 1200.00 EGP</p>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- Top picks -->
  <section class="band" style="top:1029px; height:286px; background:var(--secondary);">
    <div style="position:relative; width:100%; height:34px;">
      <h2 class="h2 pop-sb abs" style="left:0; top:-1px; color:var(--primary);">Top picks</h2>
    </div>
    <div class="carousel" style="height:212px;" aria-label="Top picks">
      <article class="photo-card" style="width:251px; height:212px;">
        <img class="photo" src="/profile-assets/site/assets/flat-white.avif" alt="Northside Flat White">
        <div class="tint"></div>
        <div class="ptxt" style="left:12px; top:137px; width:227px;">
          <div class="pick-head">
            <div class="pick-row">
              <span class="os-sb body-lg" style="width:93px;">Northside</span>
              <span class="os-rg body" style="color:var(--white);">5.50 EGP</span>
            </div>
            <p class="os-sb body-lg">Flat White</p>
          </div>
          <p class="os-rg caption" style="width:100%;">Double espresso, silky oat milk</p>
        </div>
      </article>
      <article class="photo-card" style="width:251px; height:212px;">
        <img class="photo" src="/profile-assets/site/assets/cover.avif" alt="Cardamom Morning Bun">
        <div class="tint"></div>
        <div class="ptxt" style="left:12px; top:137px; width:227px;">
          <div class="pick-head">
            <div class="pick-row">
              <span class="os-sb body-lg" style="width:116px;">Cardamom</span>
              <span class="os-rg body" style="color:var(--white);">4.25 EGP</span>
            </div>
            <p class="os-sb body-lg">Morning Bun</p>
          </div>
          <p class="os-rg caption" style="width:227px;">Laminated in-house, every morning</p>
        </div>
      </article>
      <article class="photo-card" style="width:251px; height:212px;">
        <img class="photo" src="/profile-assets/site/assets/pour-over.avif" alt="Single-Origin Pour-over">
        <div class="tint"></div>
        <div class="ptxt" style="left:12px; top:137px; width:227px;">
          <div class="pick-head">
            <div class="pick-row">
              <span class="os-sb body-lg" style="width:113px;">Single-Origin</span>
              <span class="os-rg body" style="color:var(--white);">6.00 EGP</span>
            </div>
            <p class="os-sb body-lg">Pour-over</p>
          </div>
          <p class="os-rg caption" style="width:227px;">Rotating beans, brewed to order</p>
        </div>
      </article>
    </div>
  </section>

  <!-- Reviews -->
  <section class="band" style="top:1315px; height:252px; padding-bottom:24px; background:var(--primary);">
    <h2 class="h2 pop-md" style="color:var(--white);">Reviews</h2>
    <div class="carousel" style="height:168px; gap:10px;" aria-label="Reviews">
      <article class="review" style="background:var(--white); color:var(--primary);">
        <p class="ti-sb" style="color:var(--announcement);">★★★★★</p>
        <p class="os-sb body">“The best flat white on the west side. And the cardamom bun is dangerous.”</p>
        <p class="os-rg smalltxt">MAYA R.</p>
        <p class="os-rg caption">Regular since 2022</p>
      </article>
      <article class="review" style="background:var(--accent); color:var(--primary);">
        <p class="ti-sb" style="color:var(--announcement);">★★★★★</p>
        <p class="os-sb body">“A lovely place to start the day. The team remembers your order.”</p>
        <p class="os-rg smalltxt">JAMES T.</p>
        <p class="os-rg caption">Neighbourhood regular</p>
      </article>
      <article class="review" style="background:var(--announcement); color:var(--white); gap:9px;">
        <p class="ti-sb">★★★★★</p>
        <p class="os-sb body">“Warm, calm, and always a very good cup.”</p>
        <p class="os-rg smalltxt">LENA K.</p>
        <p class="os-rg caption">Visited last week</p>
      </article>
    </div>
  </section>

  <!-- About -->
  <section class="band" style="top:1567px; height:160px; background:var(--secondary); color:var(--primary);">
    <h2 class="h2 pop-sb">About Northside</h2>
    <p class="os-rg body" style="width:358px;">Northside is a neighbourhood cafe and bakery on Queen Street West.</p>
    <p class="os-rg body" style="width:358px;">We serve coffee from local roasters and bake pastries in-house.</p>
  </section>

  <!-- Gallery -->
  <section class="band" style="top:1727px; height:216px; padding-bottom:24px; background:var(--accent);">
    <h2 class="h2 pop-sb" style="color:var(--primary);">Gallery</h2>
    <div class="carousel" style="height:132px;" aria-label="Gallery">
      <div class="gallery-card"><img src="/profile-assets/site/assets/the-bar.avif" alt="The Bar"></div>
      <div class="gallery-card"><img src="/profile-assets/site/assets/the-bar.avif" alt="The Bar"></div>
      <div class="gallery-card"><img src="/profile-assets/site/assets/the-bar.avif" alt="The Bar"></div>
    </div>
  </section>

  <!-- Social links -->
  <section class="band" style="top:1943px; height:142px; padding-bottom:24px; background:var(--primary);">
    <h2 class="h2 pop-sb" style="color:var(--white);">Social links</h2>
    <div style="display:flex; gap:8px; width:358px; height:58px;">
      <a class="social" href="#instagram" aria-label="Instagram: @northside">
        <span class="s-label">INSTAGRAM</span>
        <span class="s-handle">@northside</span>
        <img class="s-icon" src="/profile-assets/site/assets/icon-instagram.svg" alt="">
      </a>
      <a class="social" href="#tiktok" aria-label="TikTok: @northsidecoffee">
        <span class="s-label">TIKTOK</span>
        <span class="s-handle">@northsidecoffee</span>
        <img class="s-icon" src="/profile-assets/site/assets/icon-tiktok.svg" alt="">
      </a>
      <a class="social" href="#facebook" aria-label="Facebook: Northside Coffee">
        <span class="s-label">FACEBOOK</span>
        <span class="s-handle">Northside Coffee</span>
        <img class="s-icon" src="/profile-assets/site/assets/icon-facebook.svg" alt="">
      </a>
    </div>
  </section>

  <!-- Opening hours -->
  <section class="band" style="top:2085px; height:213px; background:var(--secondary); color:var(--primary);">
    <p class="os-rg smalltxt nowrap">Open until 5:00 PM</p>
    <h2 class="h2 pop-sb">Opening hours</h2>
    <div class="hours-row os-sb"><span class="day">MON — FRI</span><span class="time">7:00 AM — 6:00 PM</span></div>
    <div class="hours-row os-sb"><span class="day">SATURDAY</span><span class="time">8:00 AM — 5:00 PM</span></div>
    <div class="hours-row os-sb"><span class="day">SUNDAY</span><span class="time">8:00 AM — 4:00 PM</span></div>
  </section>

  <!-- Locations -->
  <section class="band" style="top:2298px; height:302px; background:var(--secondary);">
    <h2 class="h2 pop-sb" style="color:var(--primary);">Locations</h2>
    <div class="carousel" style="height:226px;" aria-label="Locations">
      <article class="photo-card" style="width:323px; height:226px;">
        <img class="photo" src="/profile-assets/site/assets/coffee.avif" alt="">
        <div class="tint"></div>
        <div class="ptxt" style="left:12px; top:171px;">
          <p class="os-sb body-lg">Queen Street West</p>
          <p class="os-rg caption">1148 Queen St W</p>
        </div>
      </article>
      <article class="photo-card" style="width:323px; height:226px;">
        <img class="photo" src="/profile-assets/site/assets/catering.avif" srcset="/profile-assets/site/assets/catering-2x.avif 2x" alt="">
        <div class="tint"></div>
        <div class="ptxt" style="left:12px; top:171px;">
          <p class="os-sb body-lg">Kensington Market</p>
          <p class="os-rg caption">31 Baldwin Street</p>
        </div>
      </article>
      <article class="photo-card" style="width:323px; height:226px;">
        <img class="photo" src="/profile-assets/site/assets/events.avif" srcset="/profile-assets/site/assets/events-2x.avif 2x" alt="">
        <div class="tint"></div>
        <div class="ptxt" style="left:12px; top:171px;">
          <p class="os-sb body-lg">The Junction</p>
          <p class="os-rg caption">2705 Dundas St W</p>
        </div>
      </article>
    </div>
  </section>

  <!-- FAQs -->
  <section class="band" id="faq-band" style="top:2600px; height:288px; background:var(--secondary); color:var(--primary);">
    <h2 class="h2 pop-sb">FAQs</h2>
    <div class="faq" id="faq">
      <div class="faq-item">
        <button class="faq-q" type="button" id="faq-q1" aria-expanded="false" aria-controls="faq-a1">Do you have plant-based milk?</button>
        <div class="faq-track"><div class="faq-clip"><div class="faq-row">
          <div class="faq-a" id="faq-a1" role="region" aria-labelledby="faq-q1">Yes. Oat and almond milk are always available.</div>
          <span class="faq-avatar" aria-hidden="true"></span>
        </div></div></div>
      </div>
      <div class="faq-item">
        <button class="faq-q" type="button" id="faq-q2" aria-expanded="false" aria-controls="faq-a2">Can I book a table?</button>
        <div class="faq-track"><div class="faq-clip"><div class="faq-row">
          <div class="faq-a" id="faq-a2" role="region" aria-labelledby="faq-q2">Walk-ins are welcome. Call us for groups of six or more.</div>
          <span class="faq-avatar" aria-hidden="true"></span>
        </div></div></div>
      </div>
      <div class="faq-item">
        <button class="faq-q" type="button" id="faq-q3" aria-expanded="false" aria-controls="faq-a3">Are dogs welcome?</button>
        <div class="faq-track"><div class="faq-clip"><div class="faq-row">
          <div class="faq-a" id="faq-a3" role="region" aria-labelledby="faq-q3">Friendly dogs are welcome on the patio.</div>
          <span class="faq-avatar" aria-hidden="true"></span>
        </div></div></div>
      </div>
      <div class="faq-item">
        <button class="faq-q" type="button" id="faq-q4" aria-expanded="false" aria-controls="faq-a4">Are you open on Sundays?</button>
        <div class="faq-track"><div class="faq-clip"><div class="faq-row">
          <div class="faq-a" id="faq-a4" role="region" aria-labelledby="faq-q4">Yes. Sundays from 8:00 AM to 4:00 PM.</div>
          <span class="faq-avatar" aria-hidden="true"></span>
        </div></div></div>
      </div>
      <div class="faq-item">
        <button class="faq-q" type="button" id="faq-q5" aria-expanded="false" aria-controls="faq-a5">How can I pay?</button>
        <div class="faq-track"><div class="faq-clip"><div class="faq-row">
          <div class="faq-a" id="faq-a5" role="region" aria-labelledby="faq-q5">We accept InstaPay and Vodafone Cash.</div>
          <span class="faq-avatar" aria-hidden="true"></span>
        </div></div></div>
      </div>
    </div>
  </section>

  <!-- Payment options -->
  <section class="band" id="payment-band" style="top:2932px; height:115px; background:var(--primary);">
    <h2 class="h2 pop-sb" style="color:var(--white);">Payment options</h2>
    <div style="display:flex; gap:8px; width:358px; height:39px;">
      <div class="pay">
        <img src="/profile-assets/site/assets/icon-instapay.svg" alt="">
        <span>InstaPay</span>
      </div>
      <button class="pay" type="button" data-md-trigger aria-controls="vf-sheet" aria-haspopup="dialog">
        <img src="/profile-assets/site/assets/icon-vodafone.svg" alt="">
        <span>Vodafone Cash</span>
      </button>
    </div>
  </section>

  <div class="abs footer-host" id="footer-host" style="left:0; top:3047px; width:390px;" data-footer></div>
`;
