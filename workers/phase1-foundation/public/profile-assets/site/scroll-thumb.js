
  /* Scroll thumb: a thin bar on the right that shows only while a page is being scrolled, then fades out.
     It sits on top of the page, so showing it never changes the layout. */
  (() => {
    const stage = document.querySelector('.stage');
    const thumb = document.createElement('div');
    thumb.className = 'scroll-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    stage.appendChild(thumb);
    let hideTimer = null, tall = 0;

    const showThumb = page => {
      const H = page.clientHeight;
      const max = page.scrollHeight - H;
      if (max <= 0) { thumb.classList.remove('is-visible'); return; }
      const h = Math.max(40, H * H / page.scrollHeight);
      if (h !== tall) thumb.style.height = `${tall = h}px`;   // written only when it changes: a new height made the next read lay the page out
      thumb.style.transform = `translateY(${(page.scrollTop / max) * (H - h)}px)`;
      thumb.classList.add('is-visible');
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => thumb.classList.remove('is-visible'), 900);
    };

    document.querySelectorAll('.page').forEach(page =>
      page.addEventListener('scroll', () => showThumb(page), { passive: true }));
  })();
