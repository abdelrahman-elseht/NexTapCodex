// Owns the letter-roll intro's CSS (the #preloader rules and @keyframes pl-*), emitted inline with the preloader markup
// (site-body-preloader.ts) so the intro can start the moment the HTML arrives, not when site.css (a separate request) applies.
// Excludes the intro's markup and gate script (site-body-preloader.ts) and the page CSS (site.css). It uses no site.css
// variable: the panels' colour is the page colour from site-page-color.ts, and the font, size and ink are set on #preloader itself.
// The 6 s timeline (panels open from 4.48 s for 1.04 s) is held at its pre-open frame by the gate until site.css applies.
import { sitePageColor } from "./site-page-color";

export const sitePreloaderStyle = "<style>" + String.raw`
#preloader {
    --font: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace; /* replace with your own font; a monospace keeps the digits on one grid */
    --fs: min(15vh, 17vw); /* the same as 15vh on a landscape screen; smaller on a phone */
    --cy: calc(50% + var(--fs) * 1.1 + 1px); /* the rule's centre: the opening starts from this exact point */
    --intro-ink: #F7F4EB; /* the letters and rule, as in the prototype (not the page's secondary colour) */
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100vw;
    height: 100vh;
    height: 100dvh;
    background-color: transparent; /* the four panels carry the colour and open from it, so the page shows underneath */
    position: fixed;
    top: 0;
    left: 0;
    z-index: 1000;   /* above the page, which is laid out below it */
    animation: pl-hide 0s linear 6s forwards; /* the intro is hidden at 6 s (final-next's timeline x 0.8); the gate removes the markup after this */
}

#preloader p {
    position: relative;
    z-index: 1; /* above the four panels */
    font-family: var(--font);
    font-weight: 600;
    font-size: var(--fs);
    line-height: 2ch;
    display: flex;
    justify-content: center;
    height: 2ch;
    overflow: clip;
    color: var(--intro-ink);
}
/* Arabic pages set Tajawal on every element (the Arabic stylesheet); the intro keeps its own font in both languages. The id selector and !important outrank that rule. */
#preloader * { font-family: var(--font) !important; }
#preloader .pl-col {
    display: block;
    width: 1ch;
    height: 2ch;
    overflow: hidden;
}
#preloader .pl-letter .pl-rows {
    animation-name: pl-roll;
}

#preloader .pl-lift {
    display: block;
    animation: pl-lift .64s cubic-bezier(.76,0,.24,1) calc(3.52s + var(--i) * 48ms) forwards;
}

#preloader .pl-rows {
    display: block;
    animation-duration: 6s;
    animation-fill-mode: forwards;
    animation-timing-function: linear;
}

#preloader .pl-rows i {
    display: block;
    font-style: normal;
    height: 2ch;
    line-height: 2ch;
}

#preloader .pl-hundreds .pl-rows { animation-name: pl-hundreds; }
#preloader .pl-tens .pl-rows { animation-name: pl-tens; }
#preloader .pl-ones .pl-rows { animation-name: pl-ones; }
#preloader .pl-rule {
    position: absolute;
    left: calc(50% - var(--fs) * 2.1);
    width: calc(var(--fs) * 4.2);
    top: calc(50% + var(--fs) * 1.1);
    height: 2px;
    background: var(--intro-ink);
    z-index: 1;
    transform-origin: center;
    transform: scaleX(0.4286);
    animation: pl-rule 6s linear forwards;
}

/* The four panels (final-next): they hold the page colour until 4.48 s, then each slides out of the screen for 1.04 s (final-next's timeline x 0.8). */
#preloader .pl-shade {
    position: absolute;
    background-color: var(--primary, ${sitePageColor}); /* the page colour (site-page-color.ts matches it; a café palette sets --primary on the html tag) */
    animation-duration: 1.04s;
    animation-timing-function: cubic-bezier(.65,.05,0,1);
    animation-delay: 4.48s;
    animation-fill-mode: forwards;
}
#preloader .pl-up    { left: 0; top: 0; width: 100%; height: calc(var(--cy) + 1px); animation-name: pl-open-up; }
#preloader .pl-down  { left: 0; top: var(--cy); width: 100%; bottom: 0; animation-name: pl-open-down; }
#preloader .pl-left  { left: 0; top: 0; width: calc(50% + 1px); height: 100%; animation-name: pl-open-left; }
#preloader .pl-right { left: calc(50% - 1px); top: 0; width: calc(50% + 1px); height: 100%; animation-name: pl-open-right; }

/* Counter: each row is 2ch. The ones track passes 100 digits, the tens 10 and the hundreds 1, in 1.6 s. Then it settles into l, c, o. */
@keyframes pl-ones {
    0%      { transform: translateY(0); animation-timing-function: linear; }
    26.67%  { transform: translateY(-200ch); }
    34.67%  { transform: translateY(-200ch); animation-timing-function: cubic-bezier(.65,.05,0,1); }
    42.67%  { transform: translateY(-202ch); }
    100%    { transform: translateY(-202ch); }
}

@keyframes pl-tens {
    0%      { transform: translateY(0); animation-timing-function: linear; }
    26.67%  { transform: translateY(-20ch); }
    34.67%  { transform: translateY(-20ch); animation-timing-function: cubic-bezier(.65,.05,0,1); }
    42.67%  { transform: translateY(-22ch); }
    100%    { transform: translateY(-22ch); }
}

@keyframes pl-hundreds {
    0%      { transform: translateY(0); animation-timing-function: cubic-bezier(.65,.05,0,1); }
    26.67%  { transform: translateY(-2ch); }
    34.67%  { transform: translateY(-2ch); animation-timing-function: cubic-bezier(.65,.05,0,1); }
    42.67%  { transform: translateY(-4ch); }
    100%    { transform: translateY(-4ch); }
}

/* Letters roll up into view from under the window, like the original reveal. */
@keyframes pl-roll {
    0%, 34.67%  { transform: translateY(0); animation-timing-function: cubic-bezier(.65,.05,0,1); }
    42.67%      { transform: translateY(-2ch); }
    100%        { transform: translateY(-2ch); }
}

/* Each letter lifts up out of its window and is gone (same easing as the reference, 60 ms apart). */
@keyframes pl-lift {
    to { transform: translateY(-2ch); }
}

/* The rule: 3/7 wide under the counter, widens with the word, then closes together into the centre. */
@keyframes pl-rule {
    0%, 34.67%  { transform: scaleX(0.4286); animation-timing-function: cubic-bezier(.65,.05,0,1); }
    42.67%      { transform: scaleX(1); }
    58.67%      { transform: scaleX(1); animation-timing-function: cubic-bezier(.65,.05,0,1); }
    74.13%      { transform: scaleX(0); }
    100%        { transform: scaleX(0); }
}

@keyframes pl-open-up    { to { transform: translateY(-102dvh); } }
@keyframes pl-open-down  { to { transform: translateY(102dvh); } }
@keyframes pl-open-left  { to { transform: translateX(-51vw); } }
@keyframes pl-open-right { to { transform: translateX(51vw); } }
@keyframes pl-hide { to { visibility: hidden; } }

/* people who ask for less motion get no preloader */
@media (prefers-reduced-motion: reduce) {
    #preloader { display: none; }
}
#preloader[hidden] { display: none; }
` + "</style>";
