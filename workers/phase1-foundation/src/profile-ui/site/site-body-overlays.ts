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
        <svg aria-hidden="true"><use href="#site-icon-search"/></svg>
        <input id="search" type="search" enterkeyhint="search" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Search coffee, pastries, and more" aria-label="Search" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="search-suggest" autocomplete="off">
      </label>
      <button class="filter-btn" type="button" aria-label="Filters" data-md-trigger aria-controls="filter-sheet" aria-haspopup="dialog">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="#490F24" stroke-width="1.35" stroke-linecap="round"><path d="M4 6H20M7 12H17M10 18H14"/><circle class="knob" cx="9" cy="6" r="1.4" fill="#490F24"/><circle class="knob" cx="14" cy="12" r="1.4" fill="#490F24"/></svg>
      </button>
      <ul class="search-suggest" id="search-suggest" role="listbox" aria-label="Suggestions" hidden></ul>
    </div>

    <div class="offers-section">
      <div class="offers-head">
        <h2>Offers worth a pause</h2>
        <span class="offers-count" id="offers-count"></span>
      </div>
      <div class="scroll-row offers" id="offers"></div>
      <div class="photo-dots offers-dots" id="offers-dots" aria-hidden="true"></div>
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

<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="display:none"><symbol id="sc-radio" viewBox="0 0 100 100"><path pathLength="1" d="M15.8 24.3c2.1-0.4 4.7-3.9 6.5-5.3c1.7-1.3 4.1-3.7 6.2-4.3c-3.9 3.8-6.5 9.5-10.0 13.8c-2.3 2.8-5.3 6.1-6.0 9.8c2.0-0.4 4.4-2.5 6.4-3.4c5.7-2.8 11.3-6.8 16.6-10.4c4.8-3.2 11.1-7.5 13.9-12.9c-0.7 3.0-3.3 6.4-4.9 9.2c-2.7 4.8-6.0 8.4-9.7 12.4c-6.8 7.4-15.1 14.1-20.7 22.6c3.5-0.7 7.1-2.9 10.2-4.6c6.4-3.3 12.2-8.3 17.6-13.1c5.4-4.8 10.8-9.6 15.8-14.9c1.9-2.0 4.1-4.4 5.5-6.8c0.0 1.2-0.6 2.5-1.0 3.6c-1.4 3.7-3.0 7.4-4.7 11.0c-2.7 5.9-6.3 11.3-9.9 16.7c-3.1 4.7-7.0 8.9-10.8 13.2c-2.4 2.7-4.8 5.9-7.6 8.4c9.3-7.5 18.9-14.6 27.9-22.6c4.9-4.4 9.5-9.0 13.5-14.4c1.4-1.9 2.4-4.9 3.7-6.5c-0.4 3.3-2.1 6.8-3.3 10.0c-2.2 6.3-5.3 12.5-8.4 18.4c-3.4 6.7-8.1 12.6-11.9 19.2c-0.7 1.2-1.8 2.4-2.2 3.7c2.3-0.4 4.8-3.1 7.0-4.2c4.1-2.0 7.7-4.9 11.1-8.0c3.1-2.9 5.3-6.7 7.9-10.1c1.4-1.9 3.3-4.0 4.3-6.2c0.0 1.1-0.5 2.3-0.8 3.3c-1.4 4.1-3.3 8.1-5.0 12.2c-1.5 3.5-3.4 7.0-5.2 10.4c-0.9 1.7-2.4 3.5-3.2 5.2c2.4-1.1 5.2-3.9 7.2-5.8c2.0-2.0 5.0-4.7 6.3-7.3c-0.2 1.4-2.0 3.5-3.0 4.8"/></symbol><symbol id="sc-box" viewBox="0 0 100 100"><path pathLength="1" d="M6.9 4.7c15.3 2.2 30.7 1.3 46.1 1.3c9.7 0 19.4 0.0 29.2 0.0c2.1-0.0 4.3-0.6 6.2 1.2c-5.4 1.2-10.8 2.5-16.3 2.5c-9.5-0.0-18.9 2.3-28.5 2.3c-7.4-0.0-14.9-0.4-22.3 1.0c-4.0 0.8-7.2 3.9-10.7 6.8c8.9-0.1 17.9 1.9 26.9 1.9c8.3-0.0 16.5-1.1 24.8-1.8c2.4-0.2 24.2-4.8 24.6 2.2c-14.2 5.3-29.4 0.9-43.8 0.5c-12.1-0.3-24.8 2.7-36.6 6.8c14.9 4.2 30.2 2.0 45.3 2.4c7.8 0.1 15.4 1.9 23.3 1.9c2.6-0.0 6.6-0.9 9 0.4c-2.5 1.7-8.1 0.9-10.8 1.1c-13.3 0.8-26.6 2.3-39.9 3.9c-6.7 0.8-13.4 0.9-20.2 0.9c-1.4-0.0-2.9-0.1-4.1 0.4c5.0 4.6 15.1 2.8 20.7 2.9c11.3 0.1 22.6-0.0 34.0-0.0c9.0 0 20.1-2.4 29.0 0.6c-4.0 4.2-12.3 3.3-17.0 4.2c-11.0 2.1-21.5 5.0-32.7 5.2c-5.5 0.1-11.2 1.0-16.8 2.0c-4.5 0.8-9.4 0.8-13.8 2.3c2.3 3.1 7.3 2.5 10.1 2.6c15.7 0.5 31.4-0.2 47.0-2.1c7.9-0.9 15.0 1.7 22.5 4.8c-12.2 4.9-25.9 4.7-38.5 5.9c-8.4 0.8-16.7 1.0-25.2 0.9c-4.7-0.0-10.2-0.8-14.7 1.5c12.1 4.9 26.2 2.2 38.7 2.1c7.1-0.0 14.3 1.1 21.3 3.0c-2.3 2.9-7.5 3.3-10.3 4.1c-8.2 2.1-16.4 3.6-24.7 5.7c-6.8 1.6-13.6 3.6-20.5 4.7c-1.7 0.2-3.3 0.4-4.9 1.3c2.0 0.7 3.7 0.5 5.9 0.5c9.7 0.1 19.5 0.3 29.3-0.0c15.3-0.5 30.4-4.7 45.7-4.6"/></symbol>
<symbol id="site-icon-search" viewBox="0 0 24 24" fill="none"><g><path d="M18 11C18 14.87 14.87 18 11 18C7.13 18 4 14.87 4 11C4 7.13 7.13 4 11 4C14.87 4 18 7.13 18 11Z" stroke-width="1.35" stroke-linecap="round" stroke="#490F24"/><path d="M20 20L16 16" stroke-width="1.35" stroke-linecap="round" stroke="#490F24"/></g></symbol>
<symbol id="site-icon-location" viewBox="0 0 12 12" fill="none"><g><path d="M6 6.75C5.63 6.75 5.27 6.64 4.96 6.43C4.65 6.23 4.41 5.94 4.27 5.59C4.13 5.25 4.09 4.87 4.16 4.51C4.23 4.15 4.41 3.81 4.67 3.55C4.94 3.29 5.27 3.11 5.63 3.04C6 2.96 6.37 3 6.72 3.14C7.06 3.28 7.35 3.52 7.56 3.83C7.77 4.14 7.88 4.5 7.88 4.88C7.87 5.37 7.68 5.85 7.33 6.2C6.97 6.55 6.5 6.75 6 6.75ZM6 3.75C5.78 3.75 5.56 3.82 5.37 3.94C5.19 4.06 5.05 4.24 4.96 4.44C4.88 4.65 4.85 4.88 4.9 5.09C4.94 5.31 5.05 5.51 5.2 5.67C5.36 5.83 5.56 5.93 5.78 5.98C6 6.02 6.22 6 6.43 5.91C6.64 5.83 6.81 5.69 6.94 5.5C7.06 5.32 7.12 5.1 7.12 4.88C7.12 4.58 7.01 4.29 6.8 4.08C6.58 3.87 6.3 3.75 6 3.75Z" fill="#D7AD58"/><path d="M6 11.25L2.84 7.52C2.79 7.46 2.75 7.41 2.71 7.35C2.17 6.64 1.87 5.77 1.88 4.88C1.88 3.78 2.31 2.73 3.08 1.96C3.86 1.18 4.91 0.75 6 0.75C7.09 0.75 8.14 1.18 8.92 1.96C9.69 2.73 10.12 3.78 10.12 4.88C10.13 5.77 9.83 6.64 9.29 7.35L9.29 7.35C9.29 7.35 9.18 7.5 9.16 7.52L6 11.25ZM3.3 6.9C3.3 6.9 3.39 7.01 3.41 7.04L6 10.09L8.59 7.03C8.61 7.01 8.7 6.9 8.7 6.9C9.14 6.32 9.38 5.61 9.38 4.88C9.38 3.98 9.02 3.12 8.39 2.49C7.75 1.86 6.9 1.5 6 1.5C5.1 1.5 4.25 1.86 3.61 2.49C2.98 3.12 2.62 3.98 2.62 4.88C2.62 5.61 2.86 6.32 3.3 6.9Z" fill="#D7AD58"/></g></symbol>
<symbol id="site-icon-time" viewBox="0 0 12 12" fill="none"><g clip-path="url(#site-icon-time-clip)"><path d="M6 11.25C4.96 11.25 3.95 10.94 3.08 10.37C2.22 9.79 1.55 8.97 1.15 8.01C.75 7.05.65 5.99.85 4.98C1.05 3.96 1.55 3.02 2.29 2.29C3.02 1.55 3.96 1.05 4.98.85C5.99.65 7.05.75 8.01 1.15C8.97 1.55 9.79 2.22 10.37 3.08C10.94 3.95 11.25 4.96 11.25 6C11.25 7.39 10.7 8.73 9.71 9.71C8.73 10.7 7.39 11.25 6 11.25ZM6 1.5C5.11 1.5 4.24 1.76 3.5 2.26C2.76 2.75 2.18 3.46 1.84 4.28C1.5 5.1 1.41 6 1.59 6.88C1.76 7.75 2.19 8.55 2.82 9.18C3.45 9.81 4.25 10.24 5.12 10.41C6 10.59 6.9 10.5 7.72 10.16C8.54 9.82 9.25 9.24 9.74 8.5C10.24 7.76 10.5 6.89 10.5 6C10.5 4.81 10.03 3.66 9.18 2.82C8.34 1.97 7.19 1.5 6 1.5Z" fill="#D7AD58"/><path d="M7.72 8.25L5.62 6.15V2.62H6.38V5.84L8.25 7.72L7.72 8.25Z" fill="#D7AD58"/></g><defs><clipPath id="site-icon-time-clip"><rect width="12" height="12" fill="white"/></clipPath></defs></symbol>
<symbol id="site-icon-star" viewBox="0 0 12 12" fill="none"><g clip-path="url(#site-icon-star-clip)"><path d="M2.71 11.58C2.42 11.73 2.09 11.47 2.15 11.14L2.77 7.59L.13 5.07C-.12 4.84.01 4.41.34 4.36L4.02 3.84L5.65.59C5.8.3 6.2.3 6.35.59L7.99 3.84L11.66 4.36C11.99 4.41 12.12 4.84 11.87 5.07L9.23 7.59L9.85 11.14C9.91 11.47 9.58 11.73 9.29 11.58L6 9.89L2.71 11.58Z" fill="#D7AD58"/></g><defs><clipPath id="site-icon-star-clip"><rect width="12" height="12" fill="white"/></clipPath></defs></symbol>
<symbol id="site-icon-call" viewBox="0 0 24 24" fill="none"><g><path d="M6.79 2.27L8.21 1.84C8.86 1.64 9.56 1.69 10.17 1.97C10.79 2.25 11.28 2.75 11.56 3.36L12.44 5.33C12.68 5.86 12.75 6.46 12.63 7.03C12.52 7.6 12.23 8.12 11.8 8.51L10.25 9.96C10.24 9.97 10.22 10 10.21 10.02C10.05 10.35 10.29 11.23 11.06 12.57C11.93 14.07 12.6 14.67 12.91 14.58L14.94 13.96C15.5 13.79 16.1 13.79 16.65 13.98C17.2 14.16 17.68 14.52 18.02 14.99L19.28 16.73C19.67 17.28 19.85 17.95 19.79 18.62C19.73 19.3 19.42 19.92 18.93 20.39L17.85 21.41C17.47 21.77 17.02 22.03 16.52 22.17C16.02 22.31 15.49 22.33 14.99 22.22C11.97 21.6 9.27 19.17 6.86 14.99C4.45 10.82 3.7 7.26 4.67 4.33C4.83 3.84 5.11 3.4 5.47 3.04C5.84 2.68 6.29 2.42 6.79 2.27ZM7.16 3.5C6.87 3.59 6.59 3.75 6.37 3.96C6.15 4.18 5.98 4.44 5.89 4.74C5.05 7.26 5.73 10.46 7.97 14.35C10.22 18.24 12.65 20.42 15.25 20.96C15.55 21.03 15.87 21.02 16.17 20.93C16.47 20.85 16.74 20.69 16.97 20.48L18.05 19.45C18.31 19.2 18.48 18.86 18.51 18.5C18.55 18.14 18.45 17.78 18.23 17.48L16.98 15.74C16.79 15.49 16.53 15.3 16.24 15.2C15.94 15.1 15.62 15.09 15.32 15.18L13.29 15.81C12.16 16.14 11.1 15.2 9.95 13.21C8.98 11.52 8.64 10.3 9.05 9.45C9.14 9.29 9.24 9.14 9.38 9.02L10.93 7.57C11.15 7.36 11.31 7.08 11.37 6.77C11.43 6.46 11.4 6.15 11.27 5.86L10.38 3.89C10.23 3.56 9.97 3.29 9.64 3.14C9.31 2.99 8.93 2.96 8.58 3.07L7.16 3.5Z" fill="#490F24"/></g></symbol>
<symbol id="site-icon-whatsapp" viewBox="0 0 24 24" fill="none"><path d="M19.0045 4.90625C17.1339 3.03125 14.6429 2 11.9955 2C6.53125 2 2.08482 6.44643 2.08482 11.9107C2.08482 13.6562 2.54018 15.3616 3.40625 16.8661L2 22L7.25446 20.6205C8.70089 21.4107 10.3304 21.8259 11.9911 21.8259H11.9955C17.4554 21.8259 22 17.3795 22 11.9152C22 9.26786 20.875 6.78125 19.0045 4.90625ZM11.9955 20.1563C10.5134 20.1563 9.0625 19.7589 7.79911 19.0089L7.5 18.8304L4.38393 19.6473L5.21429 16.6071L5.01786 16.2946C4.19196 14.9821 3.75893 13.4688 3.75893 11.9107C3.75893 7.37054 7.45536 3.67411 12 3.67411C14.2009 3.67411 16.2679 4.53125 17.8214 6.08929C19.375 7.64732 20.3304 9.71429 20.3259 11.9152C20.3259 16.4598 16.5357 20.1563 11.9955 20.1563ZM16.5134 13.9866C16.2679 13.8616 15.0491 13.2634 14.8214 13.183C14.5938 13.0982 14.4286 13.058 14.2634 13.308C14.0982 13.558 13.625 14.1116 13.4777 14.2813C13.3348 14.4464 13.1875 14.4688 12.942 14.3438C11.4866 13.6161 10.5312 13.0446 9.57143 11.3973C9.31696 10.9598 9.82589 10.9911 10.2991 10.0446C10.3795 9.87947 10.3393 9.73661 10.2768 9.61161C10.2143 9.48661 9.71875 8.26786 9.51339 7.77232C9.3125 7.29018 9.10714 7.35714 8.95536 7.34821C8.8125 7.33929 8.64732 7.33929 8.48214 7.33929C8.31696 7.33929 8.04911 7.40179 7.82143 7.64732C7.59375 7.89732 6.95536 8.49554 6.95536 9.71429C6.95536 10.933 7.84375 12.1116 7.96429 12.2768C8.08929 12.442 9.70982 14.942 12.1964 16.0179C13.7679 16.6964 14.3839 16.7545 15.1696 16.6384C15.6473 16.567 16.6339 16.0402 16.8393 15.4598C17.0446 14.8795 17.0446 14.3839 16.9821 14.2813C16.9241 14.1696 16.7589 14.1071 16.5134 13.9866Z" fill="#490F24"/></symbol>
<symbol id="site-icon-google" viewBox="0 0 24 24" fill="none"><path d="M20.6484 10.3687H12.1805V13.8492H17.018C16.8094 14.9742 16.1766 15.9258 15.2227 16.5633C14.4164 17.1023 13.3875 17.4211 12.1781 17.4211C9.83672 17.4211 7.85625 15.8391 7.14844 13.7133C6.97031 13.1742 6.86719 12.5977 6.86719 12.0047C6.86719 11.4117 6.97031 10.8352 7.14844 10.2961C7.85859 8.17266 9.83906 6.59063 12.1805 6.59063C13.5 6.59063 14.6836 7.04531 15.6164 7.93594L18.1945 5.35547C16.6359 3.90234 14.6039 3.01172 12.1805 3.01172C8.66719 3.01172 5.62734 5.02734 4.14844 7.96641C3.53906 9.18047 3.19219 10.5539 3.19219 12.007C3.19219 13.4602 3.53906 14.8312 4.14844 16.0453C5.62734 18.9844 8.66719 21 12.1805 21C14.6086 21 16.643 20.1938 18.1289 18.8203C19.8281 17.2547 20.8102 14.9484 20.8102 12.2086C20.8102 11.5711 20.7539 10.9594 20.6484 10.3687Z" fill="#490F24"/></symbol>
<symbol id="site-icon-wifi" viewBox="0 0 24 24" fill="none"><path d="M2.5 9.2a13.5 13.5 0 0 1 19 0" stroke="#490F24" stroke-width="1.6" stroke-linecap="round"/><path d="M5.7 12.8a8.6 8.6 0 0 1 12.6 0" stroke="#490F24" stroke-width="1.6" stroke-linecap="round"/><path d="M9 16.3a4 4 0 0 1 6 0" stroke="#490F24" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="19.6" r="1.3" fill="#490F24"/></symbol>
<symbol id="site-icon-directions" viewBox="0 0 18 22" fill="none"><g><path d="M12 9C12 10.66 10.66 12 9 12C7.34 12 6 10.66 6 9C6 7.34 7.34 6 9 6C10.66 6 12 7.34 12 9Z" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke="#490F24"/><path d="M9 1C6.88 1 4.84 1.84 3.34 3.34C1.84 4.84 1 6.88 1 9C1 10.89 1.4 12.13 2.5 13.5L9 21L15.5 13.5C16.6 12.13 17 10.89 17 9C17 6.88 16.16 4.84 14.66 3.34C13.16 1.84 11.12 1 9 1Z" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke="#490F24"/></g></symbol>
<symbol id="site-icon-delete" viewBox="0 0 14 14" fill="none"><g><path d="M4.92 2.52H4.81C4.87 2.52 4.92 2.47 4.92 2.41V2.52ZM4.92 2.52H9.08V2.41C9.08 2.47 9.13 2.52 9.19 2.52H9.08V3.5H10.06V2.41C10.06 1.92 9.67 1.53 9.19 1.53H4.81C4.33 1.53 3.94 1.92 3.94 2.41V3.5H4.92V2.52ZM11.81 3.5H2.19C1.95 3.5 1.75 3.7 1.75 3.94V4.38C1.75 4.44 1.8 4.48 1.86 4.48H2.69L3.02 11.63C3.04 12.1 3.43 12.47 3.9 12.47H10.1C10.57 12.47 10.96 12.1 10.98 11.63L11.31 4.48H12.14C12.2 4.48 12.25 4.44 12.25 4.38V3.94C12.25 3.7 12.05 3.5 11.81 3.5ZM10 11.48H4L3.67 4.48H10.33L10 11.48Z" fill="#490F24"/></g></symbol>
<symbol id="site-icon-knife" viewBox="0 0 13.8004 21.6" fill="none"><g><path d="M11.74.06C9.14 1.34 7.8 3.13 7.8 5.41C7.8 7.59 9.04 9.07 11.4 9.76V12C11.4 12.16 11.46 12.31 11.58 12.42C11.69 12.54 11.84 12.6 12 12.6C12.16 12.6 12.31 12.54 12.42 12.42C12.54 12.31 12.6 12.16 12.6 12V.6C12.6.5 12.57.4 12.53.31C12.48.22 12.4.14 12.32.09C12.23.04 12.13.01 12.03 0C11.93 0 11.83.02 11.74.06ZM9 5.41C9 3.89 9.78 2.63 11.4 1.62V8.51C9.76 7.93 9 6.92 9 5.41Z" fill-rule="evenodd" clip-rule="evenodd" fill="currentColor"/><path d="M10.2 13.8V19.8C10.2 20.28 10.39 20.74 10.73 21.07C11.07 21.41 11.52 21.6 12 21.6C12.48 21.6 12.94 21.41 13.27 21.07C13.61 20.74 13.8 20.28 13.8 19.8V13.8C13.8 13.32 13.61 12.86 13.27 12.53C12.94 12.19 12.48 12 12 12C11.52 12 11.07 12.19 10.73 12.53C10.39 12.86 10.2 13.32 10.2 13.8ZM12 20.4C11.84 20.4 11.69 20.34 11.58 20.22C11.46 20.11 11.4 19.96 11.4 19.8V13.8C11.4 13.64 11.46 13.49 11.58 13.38C11.69 13.26 11.84 13.2 12 13.2C12.16 13.2 12.31 13.26 12.42 13.38C12.54 13.49 12.6 13.64 12.6 13.8V19.8C12.6 19.96 12.54 20.11 12.42 20.22C12.31 20.34 12.16 20.4 12 20.4Z" fill-rule="evenodd" clip-rule="evenodd" fill="currentColor"/><path d="M.04 1.77C.04 1.69.06 1.61.1 1.54C.13 1.47.18 1.41.24 1.35C.29 1.3.36 1.26.44 1.23C.51 1.21.59 1.2.67 1.2C.75 1.2.82 1.22.9 1.26C.97 1.29 1.03 1.34 1.08 1.4C1.14 1.46 1.18 1.52 1.2 1.6C1.23 1.67 1.24 1.75 1.24 1.83C1.14 3.84 1.24 5.2 1.52 5.88C1.74 6.41 2.18 6.64 2.97 6.6C3.12 6.59 3.27 6.65 3.39 6.75C3.51 6.86 3.58 7 3.58 7.16C3.59 7.32 3.54 7.47 3.44 7.59C3.34 7.71 3.19 7.78 3.04 7.79C1.77 7.86.84 7.37.41 6.34C.05 5.45-.07 3.94.04 1.77Z" fill="currentColor"/><path d="M5.96 1.77C5.96 1.69 5.94 1.61 5.91 1.54C5.88 1.46 5.83 1.4 5.77 1.34C5.71 1.28 5.64 1.24 5.57 1.21C5.49 1.19 5.41 1.17 5.33 1.18C5.25 1.18 5.17 1.2 5.1 1.24C5.03 1.27 4.96 1.32 4.91 1.38C4.86 1.44 4.82 1.51 4.79 1.59C4.77 1.67 4.76 1.75 4.76 1.83C4.86 3.84 4.76 5.2 4.48 5.88C4.26 6.41 3.82 6.64 3.04 6.6C2.88 6.59 2.73 6.65 2.61 6.75C2.5 6.86 2.43 7 2.42 7.16C2.41 7.32 2.46 7.47 2.56 7.59C2.66 7.71 2.81 7.78 2.97 7.79C4.24 7.86 5.16 7.37 5.59 6.34C5.95 5.45 6.07 3.94 5.96 1.77Z" fill="currentColor"/><path d="M2.4 1.8C2.4 1.64 2.46 1.49 2.58 1.38C2.69 1.26 2.84 1.2 3 1.2C3.16 1.2 3.31 1.26 3.42 1.38C3.54 1.49 3.6 1.64 3.6 1.8V12.6C3.6 12.76 3.54 12.91 3.42 13.02C3.31 13.14 3.16 13.2 3 13.2C2.84 13.2 2.69 13.14 2.58 13.02C2.46 12.91 2.4 12.76 2.4 12.6V1.8Z" fill="currentColor"/><path d="M1.2 13.8V19.8C1.2 20.28 1.39 20.74 1.73 21.07C2.07 21.41 2.52 21.6 3 21.6C3.48 21.6 3.94 21.41 4.27 21.07C4.61 20.74 4.8 20.28 4.8 19.8V13.8C4.8 13.32 4.61 12.86 4.27 12.53C3.94 12.19 3.48 12 3 12C2.52 12 2.07 12.19 1.73 12.53C1.39 12.86 1.2 13.32 1.2 13.8ZM3 20.4C2.84 20.4 2.69 20.34 2.58 20.22C2.46 20.11 2.4 19.96 2.4 19.8V13.8C2.4 13.64 2.46 13.49 2.58 13.38C2.69 13.26 2.84 13.2 3 13.2C3.16 13.2 3.31 13.26 3.42 13.38C3.54 13.49 3.6 13.64 3.6 13.8V19.8C3.6 19.96 3.54 20.11 3.42 20.22C3.31 20.34 3.16 20.4 3 20.4Z" fill-rule="evenodd" clip-rule="evenodd" fill="currentColor"/></g></symbol>
<symbol id="site-icon-moped" viewBox="0 0 20 19.9996" fill="none"><g><path d="M0 0.829355V0.414677V0H5.84653V1.26842L5.6151 1.24501C5.48794 1.23184 4.24361 1.14353 2.85018 1.04791C1.45676 0.952782 0.245554 0.86448 0 0.829355Z" fill="currentColor"/><path d="M1.66569 2.97958C1.65741 2.78102 1.66276 2.58881 1.67738 2.55222C1.69882 2.49807 2.13487 2.4888 6.65034 2.51173L6.6747 3.75576L6.32147 3.726C6.13479 3.71007 5.09126 3.62351 2.06599 3.37255L1.68079 3.34059L1.66569 2.97958Z" fill="currentColor"/><path d="M9.06215 0.229314C9.18249 0.172235 9.39101 0.0990564 9.525 0.0663701C9.65898 0.0336837 9.85094 0.00538811 9.95131 0.00343669C10.0517 0.000997413 10.249 0.0234388 10.3898 0.053198C10.5306 0.083445 10.7664 0.164429 10.9135 0.233217C11.0607 0.302492 11.2965 0.475681 11.4373 0.618135C11.5781 0.761076 11.7584 1.01379 11.8392 1.1821C11.9196 1.34992 12.0073 1.62409 12.0341 1.79192C12.0663 1.9934 12.0668 2.20025 12.0346 2.40173C12.0083 2.56956 11.9157 2.8491 11.829 3.02375C11.7418 3.1984 11.5718 3.43989 11.4505 3.56137C11.3291 3.68284 11.0875 3.85262 10.9135 3.93946C10.7235 4.03361 10.4702 4.11313 10.2802 4.13753C10.1062 4.15997 9.83194 4.15997 9.67116 4.13753C9.51038 4.11508 9.23608 4.02581 9.06215 3.93946C8.88821 3.85262 8.6373 3.67162 8.50527 3.53698C8.37323 3.40233 8.20319 3.16035 8.12768 2.99936C8.05216 2.83837 7.96836 2.56956 7.94156 2.40173C7.90843 2.19293 7.90941 1.99291 7.94497 1.76752C7.97762 1.5597 8.06288 1.31382 8.1764 1.10111C8.28505 0.8967 8.45167 0.679117 8.5993 0.548859C8.73328 0.43031 8.94181 0.286881 9.06215 0.229314Z" fill="currentColor"/><path d="M13.5216 5.01361C13.6166 4.63113 13.7038 4.2911 13.7155 4.25743C13.7315 4.21109 13.9883 4.19645 15.81 4.19596L16.665 7.63583L16.6626 9.17258H18.3191V10.8313L17.2828 10.8557L17.5932 11.0996C17.7637 11.2338 18.057 11.4972 18.2451 11.6855C18.4331 11.8738 18.6962 12.17 18.8297 12.3441C18.9632 12.5183 19.1586 12.8037 19.2638 12.9779C19.3691 13.152 19.5191 13.4486 19.5966 13.6365C19.6745 13.8243 19.7817 14.1536 19.8353 14.3682C19.8977 14.6185 19.9449 15.0259 20 16.247L14.7625 16.2465L13.5201 18.735L7.94153 18.7345L7.12935 16.2709L0 16.2465L0.016078 15.161C0.0302071 14.2233 0.0457978 14.0389 0.130085 13.8072C0.183678 13.6599 0.284044 13.4403 0.353228 13.3194C0.422412 13.1984 0.597808 12.9788 0.742996 12.8315C0.888672 12.6842 1.13715 12.4939 1.29549 12.4095C1.45384 12.3246 1.70426 12.2202 1.8514 12.1773C2.08331 12.1095 2.48283 12.0987 7.50305 12.0997L9.14348 17.0514L12.4726 17.0758L13.4412 15.1366C14.0438 13.9297 14.4653 13.0222 14.5579 12.7339C14.6392 12.4788 14.7542 12.0509 14.8127 11.7826C14.8994 11.3874 14.9233 11.0933 14.9574 9.17258L12.8867 9.16916L10.7186 7.99685C9.52594 7.35239 8.53398 6.82063 8.51352 6.81575C8.49306 6.81038 8.1408 7.33336 6.98465 9.14819L9.59805 9.17258L10.6772 12.429C11.2706 14.2199 11.7637 15.7128 11.7734 15.7464C11.7866 15.7938 11.5917 15.8074 10.0365 15.8074L8.3961 10.8557L0 10.8313V5.02581H5.01827L5.01632 9.14819L6.45798 6.87966C7.25067 5.63221 7.92546 4.61893 7.95713 4.6282C7.98879 4.63747 9.20926 5.29022 13.3252 7.51241L14.3362 7.51289C14.8921 7.51338 15.3471 7.50314 15.3471 7.48948C15.3471 7.47582 15.2541 7.10212 14.933 5.85223L14.1413 5.8537C13.4694 5.85516 13.3496 5.84394 13.3496 5.78198C13.3496 5.74198 13.427 5.39609 13.5216 5.01361Z" fill="currentColor"/><path d="M1.34256 18.1228C1.30066 17.9618 1.26607 17.7589 1.26607 17.6716L1.26656 17.513H6.23611V17.6716C6.23611 17.7589 6.19762 17.9731 6.15036 18.1472C6.10261 18.3214 5.98763 18.5926 5.89409 18.7497C5.80103 18.9068 5.59299 19.16 5.43221 19.3122C5.27143 19.4644 5.00834 19.6518 4.84756 19.7279C4.68678 19.8045 4.41248 19.8967 4.23855 19.9333C4.06461 19.9694 3.84537 19.9996 3.75133 19.9996C3.65779 19.9996 3.43855 19.9694 3.26412 19.9333C3.09019 19.8967 2.81589 19.8045 2.65511 19.7284C2.49287 19.6513 2.22198 19.4562 2.0461 19.2903C1.86875 19.1225 1.6612 18.8639 1.57399 18.7029C1.48873 18.5448 1.38446 18.2838 1.34256 18.1228Z" fill="currentColor"/><path d="M14.7469 19.0498L15.1289 18.2814L15.5109 17.513H19.1474L19.1172 17.7691C19.1001 17.9101 19.0451 18.1463 18.9944 18.2936C18.9433 18.4409 18.8312 18.6795 18.7445 18.8234C18.6577 18.9668 18.4663 19.1947 18.3191 19.3288C18.172 19.463 17.8977 19.6464 17.7101 19.7362C17.5143 19.8303 17.2132 19.925 17.0037 19.9586C16.7342 20.0016 16.5554 20.0035 16.3216 19.965C16.1476 19.9362 15.8841 19.8669 15.7369 19.8103C15.5898 19.7537 15.3481 19.6176 15.201 19.5074C15.0538 19.3971 14.8911 19.2493 14.7469 19.0498Z" fill="currentColor"/></g></symbol>
<symbol id="site-icon-chat" viewBox="0 0 24 24" fill="none"><g><path d="M12 23C11.73 23 11.48 22.89 11.29 22.71C11.11 22.52 11 22.27 11 22V19H7C6.47 19 5.96 18.79 5.59 18.41C5.21 18.04 5 17.53 5 17V7C5 6.47 5.21 5.96 5.59 5.59C5.96 5.21 6.47 5 7 5H21C21.53 5 22.04 5.21 22.41 5.59C22.79 5.96 23 6.47 23 7V17C23 17.53 22.79 18.04 22.41 18.41C22.04 18.79 21.53 19 21 19H16.9L13.2 22.71C13 22.89 12.76 23 12.5 23H12ZM13 17V20.08L16.08 17H21V7H7V17H13ZM3 15H1V3C1 2.47 1.21 1.96 1.59 1.59C1.96 1.21 2.47 1 3 1H19V3H3V15ZM9 9H19V11H9V9ZM9 13H17V15H9V13Z" fill="currentColor"/></g></symbol>
<symbol id="site-icon-cart-location" viewBox="0 0 20 20" fill="none"><g><path d="M10 1.25C8.18 1.25 6.43 1.98 5.14 3.27C3.85 4.55 3.13 6.3 3.12 8.12C3.12 9.61 3.61 11.06 4.51 12.25C4.51 12.25 4.7 12.5 4.73 12.53L10 18.75L15.27 12.53C15.3 12.5 15.49 12.25 15.49 12.25L15.49 12.25C16.39 11.06 16.88 9.61 16.88 8.12C16.87 6.3 16.15 4.55 14.86 3.27C13.57 1.98 11.82 1.25 10 1.25ZM10 10.62C9.51 10.62 9.02 10.48 8.61 10.2C8.2 9.93 7.88 9.54 7.69 9.08C7.5 8.62 7.45 8.12 7.55 7.64C7.64 7.15 7.88 6.71 8.23 6.36C8.58 6.01 9.03 5.77 9.51 5.67C10 5.58 10.5 5.63 10.96 5.82C11.41 6 11.8 6.32 12.08 6.74C12.35 7.15 12.5 7.63 12.5 8.12C12.5 8.79 12.24 9.42 11.77 9.89C11.3 10.36 10.66 10.62 10 10.62Z" fill="currentColor"/><g></g></g></symbol><symbol id="site-icon-chevron" viewBox="0 0 24 24" fill="none"><path d="M10 19C9.77 19 9.54 18.92 9.36 18.77C9.26 18.69 9.18 18.58 9.11 18.47C9.05 18.35 9.01 18.22 9 18.09C8.99 17.96 9 17.83 9.04 17.7C9.08 17.58 9.15 17.46 9.23 17.36L13.71 12L9.39 6.63C9.31 6.53 9.24 6.41 9.21 6.28C9.17 6.16 9.16 6.02 9.17 5.89C9.19 5.76 9.23 5.64 9.29 5.52C9.35 5.4 9.44 5.3 9.54 5.22C9.64 5.13 9.76 5.06 9.9 5.02C10.03 4.98 10.17 4.96 10.3 4.98C10.44 4.99 10.57 5.03 10.69 5.1C10.81 5.17 10.92 5.26 11 5.37L15.83 11.37C15.98 11.55 16.06 11.77 16.06 12.01C16.06 12.24 15.98 12.46 15.83 12.64L10.83 18.64C10.73 18.76 10.6 18.86 10.46 18.92C10.31 18.98 10.16 19.01 10 19Z" fill="currentColor"/></symbol><symbol id="site-icon-calendar" viewBox="0 0 22 22" fill="none"><path d="M5 3H17C19.21 3 21 4.79 21 7V17C21 19.21 19.21 21 17 21H5C2.79 21 1 19.21 1 17V7C1 4.79 2.79 3 5 3ZM7 1V5M15 1V5M1 9H21" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor"/></symbol><symbol id="site-icon-user" viewBox="0 0 22 22" fill="none"><path d="M11 11C13.21 11 15 9.21 15 7C15 4.79 13.21 3 11 3C8.79 3 7 4.79 7 7C7 9.21 8.79 11 11 11ZM3 20C3 16.69 6.58 14 11 14C15.42 14 19 16.69 19 20" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor"/></symbol><symbol id="site-icon-note" viewBox="0 0 20 20" fill="none"><path d="M10 20C9.76 20 9.53 19.9 9.36 19.73C9.19 19.56 9.09 19.33 9.09 19.09V16.36H5.45C4.97 16.36 4.51 16.17 4.17 15.83C3.83 15.49 3.64 15.03 3.64 14.55V5.45C3.64 4.97 3.83 4.51 4.17 4.17C4.51 3.83 4.97 3.64 5.45 3.64H18.18C18.66 3.64 19.13 3.83 19.47 4.17C19.81 4.51 20 4.97 20 5.45V14.55C20 15.03 19.81 15.49 19.47 15.83C19.13 16.17 18.66 16.36 18.18 16.36H14.45L11.09 19.74C10.91 19.9 10.69 20 10.45 20H10ZM10.91 14.55V17.35L13.71 14.55H18.18V5.45H5.45V14.55H10.91ZM1.82 12.73H0V1.82C0 1.34.19.87.53.53C.87.19 1.34 0 1.82 0H16.36V1.82H1.82V12.73ZM7.27 7.27H16.36V9.09H7.27V7.27ZM7.27 10.91H14.55V12.73H7.27V10.91Z" fill="currentColor"/></symbol><symbol id="site-icon-building" viewBox="0 0 20 20" fill="none"><path d="M17.22 4.44H12.78V5.56H17.22V17.22H12.78V18.33H18.33V5.56C18.33 5.26 18.22 4.98 18.01 4.77C17.8 4.56 17.52 4.44 17.22 4.44ZM11.04 1.67H3.4C3.09 1.67 2.79 1.79 2.57 2.01C2.35 2.23 2.22 2.53 2.22 2.84V18.33H12.22V2.84C12.22 2.53 12.1 2.23 11.88 2.01C11.66 1.79 11.36 1.67 11.04 1.67ZM11.11 17.22H9.44V15.56H5V17.22H3.33V2.84C3.33 2.84 3.34 2.83 3.34 2.82C3.34 2.81 3.35 2.8 3.35 2.8C3.36 2.79 3.37 2.79 3.37 2.78C3.38 2.78 3.39 2.78 3.4 2.78H11.04C11.05 2.78 11.06 2.78 11.07 2.78C11.08 2.79 11.09 2.79 11.09 2.8C11.1 2.8 11.1 2.81 11.11 2.82C11.11 2.83 11.11 2.84 11.11 2.84V17.22ZM4.44 4.44H5.56V5.56H4.44V4.44ZM6.67 4.44H7.78V5.56H6.67V4.44ZM8.89 4.44H10V5.56H8.89V4.44ZM4.44 7.22H5.56V8.33H4.44V7.22ZM6.67 7.22H7.78V8.33H6.67V7.22ZM8.89 7.22H10V8.33H8.89V7.22ZM4.44 10H5.56V11.11H4.44V10ZM6.67 10H7.78V11.11H6.67V10ZM8.89 10H10V11.11H8.89V10ZM4.44 12.78H5.56V13.89H4.44V12.78ZM6.67 12.78H7.78V13.89H6.67V12.78ZM8.89 12.78H10V13.89H8.89V12.78ZM12.78 7.22H13.89V8.33H12.78V7.22ZM15 7.22H16.11V8.33H15V7.22ZM12.78 10H13.89V11.11H12.78V10ZM15 10H16.11V11.11H15V10ZM12.78 12.78H13.89V13.89H12.78V12.78ZM15 12.78H16.11V13.89H15V12.78Z" fill="currentColor"/></symbol><symbol id="site-icon-bag" viewBox="0 0 19.6648 22" fill="none"><path d="M1.81 8.84C1.85 8.34 2.08 7.87 2.45 7.53C2.82 7.19 3.3 7 3.8 7H15.86C16.36 7 16.85 7.19 17.22 7.53C17.59 7.87 17.82 8.34 17.86 8.84L18.66 18.84C18.68 19.12 18.65 19.39 18.56 19.65C18.47 19.91 18.32 20.15 18.13 20.36C17.95 20.56 17.72 20.72 17.47 20.83C17.21 20.94 16.94 21 16.67 21H3C2.72 21 2.45 20.94 2.2 20.83C1.94 20.72 1.72 20.56 1.53 20.36C1.34 20.15 1.2 19.91 1.11 19.65C1.02 19.39.98 19.12 1.01 18.84L1.81 8.84ZM13.83 10V5C13.83 3.94 13.41 2.92 12.66 2.17C11.91 1.42 10.89 1 9.83 1C8.77 1 7.75 1.42 7 2.17C6.25 2.92 5.83 3.94 5.83 5V10" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke="currentColor"/></symbol>
<symbol id="site-icon-arrow" viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="site-icon-instagram" preserveAspectRatio="none" overflow="visible" viewBox="0 0 16 16" fill="none"><g clip-path="url(#site-icon-instagram-0)"><path d="M4.69.06C3.84.1 3.25.23 2.75.43C2.22.64 1.77.91 1.33 1.36C.89 1.8.61 2.25.41 2.77C.21 3.28.08 3.87.04 4.72C.01 5.57 0 5.84 0 8.02C.01 10.19.01 10.46.06 11.31C.1 12.16.23 12.75.43 13.25C.64 13.78.91 14.23 1.36 14.67C1.8 15.11 2.25 15.39 2.78 15.59C3.28 15.79 3.87 15.92 4.72 15.96C5.57 15.99 5.84 16 8.02 16C10.19 15.99 10.46 15.99 11.31 15.94C12.17 15.9 12.75 15.77 13.25 15.57C13.78 15.36 14.23 15.09 14.67 14.64C15.11 14.2 15.39 13.75 15.59 13.22C15.79 12.72 15.92 12.13 15.96 11.28C15.99 10.43 16 10.16 16 7.98C15.99 5.81 15.98 5.54 15.94 4.69C15.9 3.83 15.77 3.25 15.57 2.75C15.36 2.22 15.09 1.77 14.64 1.33C14.2.89 13.75.61 13.23.41C12.72.21 12.13.08 11.28.04C10.43.01 10.16 0 7.98 0C5.81.01 5.54.01 4.69.06ZM4.78 14.52C4 14.48 3.58 14.35 3.29 14.25C2.92 14.1 2.65 13.93 2.37 13.65C2.09 13.37 1.92 13.1 1.77 12.73C1.66 12.45 1.53 12.03 1.5 11.25C1.46 10.4 1.45 10.15 1.44 8.01C1.44 5.88 1.45 5.62 1.48 4.78C1.52 4 1.65 3.58 1.75 3.3C1.9 2.92 2.07 2.66 2.35 2.37C2.63 2.09 2.9 1.92 3.27 1.77C3.55 1.66 3.98 1.53 4.76 1.5C5.6 1.46 5.85 1.45 7.99 1.44C10.12 1.44 10.38 1.45 11.22 1.48C12 1.52 12.42 1.65 12.71 1.76C13.08 1.9 13.35 2.07 13.63 2.35C13.91 2.63 14.08 2.9 14.23 3.27C14.34 3.55 14.47 3.98 14.5 4.76C14.54 5.6 14.55 5.85 14.56 7.99C14.56 10.12 14.55 10.38 14.52 11.22C14.48 12 14.35 12.42 14.25 12.71C14.1 13.08 13.93 13.35 13.65 13.63C13.37 13.91 13.1 14.08 12.73 14.23C12.45 14.34 12.02 14.47 11.25 14.51C10.4 14.55 10.15 14.55 8.01 14.56C5.88 14.56 5.62 14.55 4.78 14.52ZM11.3 3.72C11.3 3.91 11.36 4.1 11.46 4.26C11.57 4.42 11.72 4.54 11.9 4.61C12.07 4.68 12.26 4.7 12.45 4.66C12.64 4.63 12.81 4.53 12.94 4.4C13.08 4.27 13.17 4.09 13.2 3.91C13.24 3.72 13.22 3.53 13.15 3.35C13.08 3.18 12.95 3.03 12.79 2.92C12.64 2.82 12.45 2.76 12.26 2.76C12.01 2.76 11.76 2.86 11.58 3.05C11.4 3.23 11.3 3.47 11.3 3.72ZM3.89 8.01C3.9 10.28 5.74 12.11 8.01 12.11C10.28 12.1 12.11 10.26 12.11 7.99C12.1 5.72 10.26 3.89 7.99 3.89C5.72 3.9 3.89 5.74 3.89 8.01ZM5.33 8.01C5.33 7.48 5.49 6.96 5.78 6.52C6.07 6.08 6.49 5.74 6.97 5.54C7.46 5.34 8 5.28 8.52 5.38C9.03 5.49 9.51 5.74 9.88 6.11C10.26 6.48 10.51 6.96 10.61 7.47C10.72 7.99 10.67 8.53 10.47 9.02C10.26 9.5 9.92 9.92 9.49 10.21C9.05 10.51 8.53 10.67 8.01 10.67C7.66 10.67 7.31 10.6 6.98 10.47C6.66 10.33 6.37 10.14 6.12 9.89C5.87 9.64 5.67 9.35 5.54 9.03C5.4 8.7 5.33 8.36 5.33 8.01Z" fill="#F8F4EC"/></g><defs><clipPath id="site-icon-instagram-0"><rect width="16" height="16" fill="white"/></clipPath></defs></symbol>
<symbol id="site-icon-tiktok" preserveAspectRatio="none" overflow="visible" viewBox="0 0 16 16" fill="none"><g clip-path="url(#site-icon-tiktok-0)"><path d="M8.35.01C9.22 0 10.09.01 10.96 0C11.01 1.02 11.38 2.06 12.12 2.78C12.87 3.52 13.92 3.86 14.95 3.97V6.66C13.99 6.63 13.02 6.43 12.15 6.01C11.77 5.84 11.42 5.62 11.07 5.39C11.06 7.34 11.08 9.29 11.06 11.23C11 12.16 10.7 13.09 10.16 13.85C9.28 15.13 7.77 15.97 6.22 15.99C5.26 16.05 4.31 15.79 3.5 15.31C2.15 14.51 1.2 13.06 1.06 11.5C1.05 11.17 1.04 10.83 1.06 10.51C1.18 9.24 1.8 8.03 2.78 7.2C3.88 6.24 5.43 5.78 6.88 6.05C6.89 7.04 6.85 8.03 6.85 9.01C6.19 8.8 5.42 8.86 4.84 9.26C4.42 9.53 4.1 9.95 3.93 10.43C3.79 10.77 3.83 11.14 3.84 11.5C4 12.59 5.05 13.51 6.17 13.41C6.92 13.41 7.63 12.97 8.02 12.34C8.14 12.12 8.28 11.89 8.29 11.63C8.36 10.44 8.33 9.25 8.34 8.06C8.34 5.37 8.33 2.69 8.35.01Z" fill="#F8F4EC"/></g><defs><clipPath id="site-icon-tiktok-0"><rect width="16" height="16" fill="white"/></clipPath></defs></symbol>
<symbol id="site-icon-facebook" preserveAspectRatio="none" overflow="visible" viewBox="0 0 16 16" fill="none"><g clip-path="url(#site-icon-facebook-0)"><path d="M6.07 15.79V10.47H4.42V8.03H6.07V6.98C6.07 4.25 7.3 2.99 9.97 2.99C10.24 2.99 10.61 3.02 10.95 3.06C11.21 3.09 11.46 3.13 11.71 3.19V5.41C11.57 5.39 11.42 5.38 11.28 5.38C11.11 5.38 10.95 5.38 10.79 5.38C10.32 5.38 9.95 5.44 9.67 5.58C9.48 5.68 9.33 5.82 9.22 6C9.05 6.28 8.97 6.66 8.97 7.16V8.03H11.58L11.32 9.43L11.13 10.47H8.97V15.97C12.93 15.49 16 12.12 16 8.03C16 3.61 12.42.03 8 .03C3.58.03 0 3.61 0 8.03C0 11.78 2.58 14.93 6.07 15.79Z" fill="#F8F4EC"/></g><defs><clipPath id="site-icon-facebook-0"><rect width="16" height="16" fill="white"/></clipPath></defs></symbol>
<symbol id="site-icon-instapay" preserveAspectRatio="none" overflow="visible" viewBox="0 0 24 24" fill="none"><g><path d="M10.68 7.93L12.95 11.88L8.31 16.04M7.38 7.93L9.65 11.88L5.01 16.04M15.56 8.58H19.63C21.03 8.58 21.96 9.56 21.71 10.78C21.46 12 20.12 12.98 18.72 12.98H13.84L12.89 16.07M4.69 8.01L4.22 9.55M3.73 11.2L2.25 16.07" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" stroke="#490F24"/></g></symbol>
<symbol id="site-icon-vodafone" preserveAspectRatio="none" overflow="visible" viewBox="0 0 24 24" fill="none"><g clip-path="url(#site-icon-vodafone-0)"><path d="M12 0C8.82 0 5.77 1.26 3.51 3.51C1.26 5.77 0 8.82 0 12C0 15.18 1.26 18.23 3.51 20.49C5.77 22.74 8.82 24 12 24C15.18 24 18.23 22.74 20.49 20.49C22.74 18.23 24 15.18 24 12C24 8.82 22.74 5.77 20.49 3.51C18.23 1.26 15.18 0 12 0ZM16.25 1.12C16.57 1.12 16.9 1.15 17.11 1.22C14.94 1.67 13.21 3.69 13.22 6C13.22 6.05 13.22 6.11 13.23 6.17C16.87 7.06 18.5 9.25 18.5 12.28C18.54 15.31 16.14 18.64 12.09 18.65C8.82 18.66 5.41 15.86 5.39 11.37C5.38 8.4 7 5.54 9.04 3.85C11.04 2.19 13.77 1.13 16.25 1.12Z" fill="#490F24"/></g><defs><clipPath id="site-icon-vodafone-0"><rect width="24" height="24" fill="white"/></clipPath></defs></symbol>
</svg>

<!-- Photo viewer: a photo inside a window opens here on its own, with that window's other photos a swipe away (morph-dialog.js) -->
<dialog class="md-dialog is-center" id="photo-view" aria-label="Photo">
  <div class="md-overlay"></div>
  <div class="md-surface photo-view" data-part="surface" data-md-picture><div class="pv-track"></div></div>
</dialog>

<!-- Item window: opens when a product card is tapped -->
<dialog class="md-dialog sheet-dialog" id="item-sheet" aria-labelledby="sheet-name">
  <div class="md-overlay"></div>
  <div class="md-surface sheet" data-part="surface">
    <button class="sheet-close" id="sheet-close" type="button" aria-label="Close" data-md-close data-md-lift>
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.5333 1.52C13.8 1.25333 14.2133 1.25333 14.48 1.52C14.7467 1.78667 14.7467 2.2 14.48 2.46667L8.94933 7.99067L14.48 13.52C14.7467 13.7867 14.7467 14.2 14.48 14.4667C14.3467 14.6 14.1733 14.6667 14.0133 14.6667H14C13.9126 14.6677 13.8259 14.6505 13.7455 14.616C13.6651 14.5816 13.5929 14.5307 13.5333 14.4667L8 8.936L2.46667 14.4667C2.33333 14.6 2.16 14.6667 2 14.6667C1.91234 14.6679 1.8254 14.6508 1.74478 14.6163C1.66417 14.5819 1.59168 14.5309 1.532 14.4667C1.26533 14.2 1.26533 13.7867 1.532 13.52L7.05733 7.99333L1.53333 2.46667C1.26667 2.2 1.26667 1.78667 1.53333 1.52C1.8 1.25333 2.21333 1.25333 2.48 1.52L8.00533 7.04667L13.5333 1.52Z" fill="currentColor"/></svg>
    </button>

    <div class="sheet-photos">
      <div class="photo-track" id="photo-track" data-part="image" data-dots="photo-dots"></div>
      <div class="photo-dots" id="photo-dots"></div>
    </div>

    <div class="sheet-info">
      <div class="sheet-head">
        <p class="sheet-name" id="sheet-name" data-part="title"></p>
        <p class="sheet-price" id="sheet-price"></p>
      </div>
      <div class="sheet-details" id="sheet-details"></div>
      <p class="sheet-desc" id="sheet-desc"></p>
    </div>

    <div class="option-groups" id="option-groups"></div>

    <div class="sheet-foot">
      <div class="price-row">
        <div class="stepper">
          <button class="step-btn" id="qty-minus" type="button" aria-label="Decrease quantity">
            <span class="step-mark" aria-hidden="true"></span>
          </button>
          <span class="qty-num" data-qty-edit><flow-number class="qty" id="qty" value="1" aria-live="polite"></flow-number></span>
          <button class="step-btn" id="qty-plus" type="button" aria-label="Increase quantity">
            <span class="step-mark plus" aria-hidden="true"></span>
          </button>
        </div>
        <span class="sheet-total-value"><s class="sheet-total-was" id="sheet-total-was" hidden></s><flow-number id="sheet-total" value="0" aria-live="polite"></flow-number> <span class="cur">EGP</span></span>
      </div>

      <p class="add-note" id="add-note" role="status" hidden></p>
      <button class="add-cart" id="add-cart" type="button">Add to cart</button>
    </div>
  </div>
</dialog>

<!-- Filters window: opens from the search row's Filters button. Sort, a top price and the keywords the owner already wrote for each item (catalog.js builds the pills) -->
<dialog class="md-dialog is-center" id="filter-sheet" aria-labelledby="filter-title">
  <div class="md-overlay"></div>
  <div class="md-surface pay-sheet filter-sheet" data-part="surface">
    <button class="sheet-close" type="button" aria-label="Close" data-md-close>
      <span class="close-mark" aria-hidden="true"></span>
    </button>
    <p class="pay-title" id="filter-title">Filters</p>
    <div class="pay-field"><span class="group-label" id="filter-sort-label">Sort by</span><div class="filter-pills" id="filter-sort" role="group" aria-labelledby="filter-sort-label"></div></div>
    <label class="pay-field"><span class="group-label">Price</span><input class="filter-price" id="filter-price" type="range"><span class="pay-note" id="filter-price-text"></span></label>
    <div class="pay-field" id="filter-tags-field"><span class="group-label" id="filter-tags-label">Tags</span><div class="filter-pills" id="filter-tags" role="group" aria-labelledby="filter-tags-label"></div></div>
    <div class="filter-actions"><button class="pay-btn" id="filter-clear" type="button">Clear</button><button class="pay-btn primary" id="filter-apply" type="button" data-md-close></button></div>
  </div>
</dialog>

<!-- Vodafone Cash window: opens from the Vodafone Cash option. The full code is always shown; the actions wait for an amount -->
<dialog class="md-dialog is-center" id="vf-sheet" aria-labelledby="vf-title">
  <div class="md-overlay"></div>
  <div class="md-surface pay-sheet" data-part="surface">
    <button class="sheet-close" type="button" aria-label="Close" data-md-close>
      <span class="close-mark" aria-hidden="true"></span>
    </button>

    <div class="pay-head">
      <svg aria-hidden="true"><use href="#site-icon-vodafone"/></svg>
      <p class="pay-title" id="vf-title">Vodafone Cash</p>
    </div>
    <p class="pay-desc">Enter the amount in EGP, then check the number before you send.</p>

    <label class="pay-field">
      <span class="group-label">Amount (EGP)</span>
      <input class="pay-input" id="vf-amount" type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off" maxlength="5" placeholder="0">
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

<!-- Wi-Fi window: the form asks for the details the business chooses; Get Wi-Fi flips the window to the QR code and the network details, and a tap on the card above the code flips it back. Each face carries its own X, so the X turns with the face it is on. -->
<dialog class="md-dialog is-center" id="wifi-sheet" aria-labelledby="wifi-title">
  <div class="md-overlay"></div>
  <div class="md-surface wifi-sheet" data-part="surface">
    <div class="wifi-card">
      <div class="wifi-face wifi-front">
        <button class="sheet-close" type="button" aria-label="Close" data-md-close><span class="close-mark" aria-hidden="true"></span></button>
        <form class="wifi-form" id="wifi-form" novalidate>
          <p class="pay-title" id="wifi-title">Wi-Fi access</p>
          <p class="pay-desc">Fill in your details to get the Wi-Fi.</p>
          <div class="wifi-fields" id="wifi-fields"></div>
          <button class="pay-btn primary" id="wifi-get" type="submit" disabled>Get Wi-Fi</button>
        </form>
      </div>
      <div class="wifi-face wifi-back">
        <button class="sheet-close" type="button" aria-label="Close" data-md-close><span class="close-mark" aria-hidden="true"></span></button>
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
    <form class="cart-slot" id="cart-details" novalidate></form>
    <section class="cart-card cart-part" id="cart-note" aria-label="Special instructions"></section>
    <section class="cart-card cart-part cart-summary" id="cart-summary" aria-label="Order summary"></section>
  </section>

  <div class="footer-slot" data-footer></div>
</main>
</div>
</div>


<!-- Bottom navigation: Home / Catalog / Cart. Until shell.js draws the bar, the markup already shows its rest state on
     Home: only the Home bubble, and no Home icon under it (opacity:0 on the rest; shell.js sets every one of them).
     The bubbles and icons are drawn inline from assets/nav-tab-*.svg and nav-icon-*.svg (same paths and colours), so the
     bar needs no image requests on a slow phone and is never drawn without its icons. -->
<nav class="tabbar" aria-label="Main">
  <div class="tabbar-tint" aria-hidden="true"></div>
  <svg class="tabbar-bar" viewBox="0 0 430 70" preserveAspectRatio="none" aria-hidden="true">
    <path id="tabbar-shape" fill="var(--primary)" d="M22 0H13.6667C43.6667 0 33.6667 44 71.6667 44C109.667 44 99.6667 0 129.667 0H408C420 0 430 10 430 22V70H0V22C0 10 10 0 22 0Z"></path>
  </svg>
  <svg class="tab-bubble" viewBox="0 0 143.333 100" preserveAspectRatio="none" fill="none" aria-hidden="true" focusable="false" data-index="0"><circle cx="71.6667" cy="30" r="25" fill="#D4AF6A" stroke-width="2" stroke="#F7F4EB"/><g stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke="#3D1221"><path d="M62.6667 28.5L71.6667 21L80.6667 28.5"/><path d="M65.1667 27.5V39H78.1667V27.5"/><path d="M69.1667 39V32H74.1667V39"/></g></svg>
  <svg class="tab-bubble" viewBox="0 0 143.333 100" preserveAspectRatio="none" fill="none" aria-hidden="true" focusable="false" data-index="1" style="opacity:0"><circle cx="71.6667" cy="30" r="25" fill="#D4AF6A" stroke-width="2" stroke="#F7F4EB"/><g stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke="#3D1221"><path d="M64.6667 22H68.6667C69.2189 22 69.6667 22.4477 69.6667 23V27C69.6667 27.5523 69.2189 28 68.6667 28H64.6667C64.1144 28 63.6667 27.5523 63.6667 27V23C63.6667 22.4477 64.1144 22 64.6667 22Z"/><path d="M74.6667 22H78.6667C79.2189 22 79.6667 22.4477 79.6667 23V27C79.6667 27.5523 79.2189 28 78.6667 28H74.6667C74.1144 28 73.6667 27.5523 73.6667 27V23C73.6667 22.4477 74.1144 22 74.6667 22Z"/><path d="M64.6667 32H68.6667C69.2189 32 69.6667 32.4477 69.6667 33V37C69.6667 37.5523 69.2189 38 68.6667 38H64.6667C64.1144 38 63.6667 37.5523 63.6667 37V33C63.6667 32.4477 64.1144 32 64.6667 32Z"/><path d="M74.6667 32H78.6667C79.2189 32 79.6667 32.4477 79.6667 33V37C79.6667 37.5523 79.2189 38 78.6667 38H74.6667C74.1144 38 73.6667 37.5523 73.6667 37V33C73.6667 32.4477 74.1144 32 74.6667 32Z"/></g></svg>
  <svg class="tab-bubble" viewBox="0 0 143.333 100" preserveAspectRatio="none" fill="none" aria-hidden="true" focusable="false" data-index="2" style="opacity:0"><circle cx="71.6667" cy="30" r="25" fill="#D4AF6A" stroke-width="2" stroke="#F7F4EB"/><g stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke="#3D1221"><path d="M62.3335 22H64.3335L66.5335 33.2C66.627 33.6586 66.8783 34.0698 67.2438 34.3621C67.6092 34.6545 68.0656 34.8094 68.5335 34.8H77.2335C77.6577 34.7983 78.0705 34.6618 78.412 34.4101C78.7536 34.1585 79.0062 33.8047 79.1335 33.4L81.3335 26H65.3335"/><path d="M70.3335 38C70.3335 38.5523 69.8858 39 69.3335 39C68.7812 39 68.3335 38.5523 68.3335 38C68.3335 37.4477 68.7812 37 69.3335 37C69.8858 37 70.3335 37.4477 70.3335 38Z"/><path d="M78.3335 38C78.3335 38.5523 77.8858 39 77.3335 39C76.7812 39 76.3335 38.5523 76.3335 38C76.3335 37.4477 76.7812 37 77.3335 37C77.8858 37 78.3335 37.4477 78.3335 38Z"/></g></svg>
  <span class="cart-badge" id="cart-badge" aria-hidden="true" hidden><flow-number value="0"></flow-number></span>
  <button class="tab" type="button" data-index="0" aria-label="Home" aria-current="page" style="left:0;">
    <svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke="#F7F4EB" aria-hidden="true" focusable="false" style="opacity:0"><path d="M3 10.5L12 3L21 10.5"/><path d="M5.5 9.5V21H18.5V9.5"/><path d="M9.5 21V14H14.5V21"/></svg>
  </button>
  <button class="tab" type="button" data-index="1" aria-label="Catalog" style="left:130px;">
    <svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke="#F7F4EB" aria-hidden="true" focusable="false"><path d="M5 4H9C9.55228 4 10 4.44772 10 5V9C10 9.55228 9.55228 10 9 10H5C4.44772 10 4 9.55228 4 9V5C4 4.44772 4.44772 4 5 4Z"/><path d="M15 4H19C19.5523 4 20 4.44772 20 5V9C20 9.55228 19.5523 10 19 10H15C14.4477 10 14 9.55228 14 9V5C14 4.44772 14.4477 4 15 4Z"/><path d="M5 14H9C9.55228 14 10 14.4477 10 15V19C10 19.5523 9.55228 20 9 20H5C4.44772 20 4 19.5523 4 19V15C4 14.4477 4.44772 14 5 14Z"/><path d="M15 14H19C19.5523 14 20 14.4477 20 15V19C20 19.5523 19.5523 20 19 20H15C14.4477 20 14 19.5523 14 19V15C14 14.4477 14.4477 14 15 14Z"/></svg>
  </button>
  <button class="tab" type="button" data-index="2" aria-label="Cart" style="left:260px;">
    <svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke="#F7F4EB" aria-hidden="true" focusable="false"><path d="M3 4H5L7.2 15.2C7.2935 15.6586 7.54485 16.0698 7.91028 16.3621C8.27572 16.6545 8.73211 16.8094 9.2 16.8H17.9C18.3242 16.7983 18.737 16.6618 19.0785 16.4101C19.4201 16.1585 19.6727 15.8047 19.8 15.4L22 8H6"/><path d="M11 20C11 20.5523 10.5523 21 10 21C9.44772 21 9 20.5523 9 20C9 19.4477 9.44772 19 10 19C10.5523 19 11 19.4477 11 20Z"/><path d="M19 20C19 20.5523 18.5523 21 18 21C17.4477 21 17 20.5523 17 20C17 19.4477 17.4477 19 18 19C18.5523 19 19 19.4477 19 20Z"/></svg>
  </button>
</nav>
</div>

`;
