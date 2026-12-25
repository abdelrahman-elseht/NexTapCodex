# Page editor ("Your page"): what the owner chose (2026-12-25, step 1 built)

Parent: [specs index](INDEX.md). Step 6 in [TASKS.md](TASKS.md). Today's editor: [inventory/editor.md](inventory/editor.md).

Map: [State](#state-of-each-choice) · [Built](#built-step-1) · [Why](#why) · [First screen](#first-screen) · [Opening hours](#opening-hours) · [Numbers and links](#numbers-links-contact-footer-payments) · [Today and new](#today-and-new) · [Where everything goes](#where-everything-goes) · [Build rules](#build-rules) · [Build order](#proposed-build-order) · [Open](#not-chosen-yet)

## State of each choice

| What | State |
|---|---|
| First screen "What do you want to change?" | Chosen. The owner answered "ok" to two drawings; read as the recommended one (the second) |
| One time for several days at once | Asked for by the owner |
| As many numbers, links and payment numbers as wanted, more icons, saved contact with notes, announcement, footer text and links, more quick buttons | Asked for by the owner |
| Quick buttons: 5 to a row; each row, the last one too, fills the full width | Chosen by the owner |
| All icons listed in groups under the add box | Asked for by the owner |
| Orange Cash: `*7115*7*number*amount#`, same window as Vodafone Cash | Chosen by the owner; **must be tried on a real Orange line before going live** |
| Arabic digits turn into English digits as they are typed | Asked for by the owner |
| Adding should be easier still | Asked for by the owner; the one box below answers it |
| First screen with "Phone and links", "Everything else", saved contact, bottom of the page, payments, the add box and the button rows, as drawn | Approved by the owner |
| Name, logo and cover: the real page picture with a list under it, made quicker, showing what is being done, with feedback | Chosen by the owner |
| How that quicker list works (below), saving by itself and Undo included | Approved by the owner |
| Photos: every photo in view with its extra photos (drawing A), several photos picked at once, saving by itself with Undo | Chosen by the owner |
| Lists, page style and words, ordering and offers | **Not drawn or not approved yet** |

Turned down first: the real page with Edit marks, a list of all parts, and the page above its fields. Reason: hard to use, buttons compete, nothing to focus on.

## Built: step 1

First screen, hours and publish states, on 2026-12-25; not live. Code: [live editor](../../../apps/owner/screens/live-editor/INDEX.md), [first screen](../../../apps/owner/screens/live-editor/home/INDEX.md). No customer page change and no migration.

- The other parts keep today's windows, opened from the lists behind "Phone and links", "Photos" and "Everything else". "Move, hide or edit on the page" opens today's page view.
- Publish shows on the first screen and its lists only while customers are behind (`unpublishedChanges` in the draft read: page content, menu, style, stamps program, Wi-Fi form). The page view keeps its Publish button at all times.
- Saving is today's: the window's one button saves. Saving by itself with Undo is approved for the name, logo and cover screen and for Photos only.

Differences from the drawings, to confirm with the owner:

- Rows show the first photo or a plain icon, not a small piece of the page.
- The hours window also has a "Time zone" line.
- Days picked together get one time. A day that already has two times keeps both unless it is picked; the window cannot add a second time.

## Why

The person is the shop owner, on a phone, changing one thing between customers. Today the style picker stays above the preview after a style is chosen (the preview is 149 px high at 390×844), many controls compete, and hours are set one day at a time.

## First screen

- Title "What do you want to change?" and big rows: Today's news, Opening hours, Photos, then **Phone and links**.
- One quiet row "Everything else". One button "See my page".
- Publish shows only after something changed.
- Every screen has one focus and one main button.

## Opening hours

- "Which days?" day chips and "All days". Then one "Opens" and one "Closes" time, and "Closed these days".
- "Your week" shows the result. "Holiday or special day" sits below.
- One button: "Save for N days".
- Built: if the picked days include a closed day, the window says so before saving opens it (task E-10).

## Numbers, links, contact, footer, payments

- **Phone and links** is one list. "+ Add" opens one box: "Type or paste a number or a link". A link is recognised and gets its icon by itself. A number is typed once, then ticked for what it is used for: calls, WhatsApp, Vodafone Cash, Orange Cash, InstaPay (more than one at once). Under the box, every icon is listed in groups, one under another, so someone who prefers to pick can scroll to it: call and message (mobile, landline, WhatsApp, Telegram, Messenger, SMS, email); social (Instagram, Facebook, TikTok, YouTube, Snapchat, X, LinkedIn, Threads, Pinterest); work (website, GitHub, Behance, Dribbble); places (location, Google reviews, menu, other link); payment (InstaPay, Vodafone Cash, Orange Cash, bank, PayPal).
- Each entry has a value, an optional name ("Delivery", "Branch 2") and three switches: buttons on your page, saved contact, bottom of your page. A new entry shows on the buttons and in the saved contact without asking; the switches are one press away.
- **Saved contact** shows what the customer's phone will save. Notes hold the opening hours, the description and the owner's own note, each optional.
- **Bottom of your page:** the big word, the owner's own text and the chosen links.
- **How customers pay:** several Vodafone Cash, Orange Cash and InstaPay entries, each with a name.
- **Announcement:** stays as "Today's news" on the first screen.
- **Quick buttons on the customer page** (chosen): one row holds up to 5. Rows fill with 5, and whatever is left in the last row shares its full width: 1 takes all of it, 2 take half each. So 6 is 5 and 1 wide, 7 is 5 and 2 halves, 9 is 5 and 4, 12 is 5, 5 and 2. This changes how today's 1 to 4 buttons look.

Where one value is needed: orders go to the first WhatsApp number (told to the owner). Proposed: the cart shows the first Vodafone Cash number.

## Name, logo and cover

The owner picked "a picture and a list" over a form, and asked for it to be better and faster, to see what they are doing, and to get feedback. Approved:

- The real top of the page sits on top and changes while the owner types or picks a photo. The part being changed is marked.
- Rows: Cover photo and Logo (small pictures), Name, Location, Rating. Pressing a row, or that part of the picture, opens it in place. No second screen.
- "Done" on the keyboard saves. No Save button. The row says "Saved", a line says customers do not see it yet, with "Undo" for that last change.
- A photo row opens "Take or upload a photo" and the owner's earlier photos. The new photo shows on the picture at once, with an upload bar; then the crop step as today.
- "Publish changes" appears only after a change. Then "Your page is live" and "Open my page".
- Rating is one typed number from 1 to 5, not stars plus ten buttons. Empty hides it.
- Open or closed comes from the hours. The manual choices show only when no hours are set.
- Guest page language moves to "Page style and words".

## Photos

- On top: the gallery as customers see it. Under it: a "Cover photo" row, then "N of 30 photos".
- Each gallery photo is a row: the photo, the photos a customer sees after pressing it, and "+" (14 extra photos at most).
- "+ Add photos" takes several at once, with an upload bar. New: today one photo is added at a time. Each is centred by itself; "Fit the picture" changes that.
- Pressing a photo opens it in place: move, change, fit, remove, and its extra photos.
- Remove, add and move save by themselves, with "Undo" for the last one. Then "Publish changes".
- Photos of services and locations, products, the logo and the bottom logo stay with their own part.

## Orange Cash

Build the same window as Vodafone Cash, with the full code `*7115*7*<wallet number>*<amount>#`.

**It must be tried on a real Orange line before going live.** The `7` is copied from Vodafone's menu and may be another number at Orange. Fallback: `#7115#`, from Orange's [own page](https://www.orange.eg/en/services/orange-financial-services) (read 2026-12-25), which opens a menu; the window then gives the wallet number to copy and a button that dials the code.

Keep the whole code in one place that is easy to change. Never ask for a PIN. Try "Open dialer" on an iPhone and an Android.

## Today and new

Read in the code, not run.

| Thing | Today | New |
|---|---|---|
| Phone | One phone and one WhatsApp, Egyptian mobiles only | Many, landline too |
| Quick buttons | Call, WhatsApp, Directions, Reviews, Wi-Fi; one of each, 5 at most | Any entry, any number |
| Saved contact | Name, one number, address | All chosen numbers and links, notes |
| Bottom of page | Big word (12 letters at most), share, save, directions, a few social icons | Own text and chosen links |
| Social icons | Instagram, Facebook, TikTok (the footer also X) | The groups above |
| Payments | InstaPay on or off, one Vodafone Cash number | Several, with names |
| Announcement | One | Same |

## Where everything goes

| Today | New place |
|---|---|
| Business name, العربية / English | App header |
| Saving, saved privately, not saved | A short line above the bottom button |
| Edit / Customer view switch | Pick from the list to edit; "See my page" shows the customer view |
| Publish, publishing, slow publish | Bottom button, only after a change |
| Published, open the live page, refused with links to missing parts | First screen, above the button |
| "Orders will follow your hours" question | Same window |
| Save failed, changed on another phone (keep mine / use the other) | Same, on the screen being edited |
| Loading, failed to load | Same |
| Name, location, open state, rating, logo, cover | Everything else → Name, logo and cover (cover also under Photos) |
| Today's news, closed today or other hours | Today's news |
| Opening hours, same every day, special dates | Opening hours ("same every day" becomes "All days") |
| Time zone | Everything else → Page style and words |
| Gallery | Photos |
| Call, WhatsApp, directions, reviews link, social links | Phone and links |
| Save contact button | Everything else → Saved contact |
| Footer logo | Everything else → Bottom of your page |
| About, payment options, Wi-Fi button | Everything else → About, Payments, Wi-Fi |
| Services, reviews, locations, questions: add, change, delete, reorder | Everything else → that part |
| Top picks and offers | Everything else → Top picks |
| Move up, move down, hide, show | Everything else → Move or hide parts |
| "Example" marks on sample parts | On the part's row and screen |
| Done, cancel, delete, wait for photo, Arabic and English text | Same, inside each screen |
| Page style picker, guest page language, button and title text, button messages | Everything else → Page style and words |
| Order types and times, charges and checkout offers (today behind the cart) | Everything else → Ordering (row not in the drawing) |
| Wi-Fi setup and visitor form | Everything else → Wi-Fi |
| "Show me this page", first-visit tour | Help ("?") |
| Menu categories, products, sold out, menu import | Products page. Menu import needs a place there |

Not in today's editor and not added: older versions, taking the page offline. Undo is approved on the name, logo and cover screen and on Photos, for the last change.

## Build rules

- Older published pages keep working: keep today's `phone`, `whatsapp` and `vodafoneCash` fields as the first of each.
- No database migration is expected (page content is stored as JSON). Confirm before building; ask if one is needed.
- An icon file loads only when the page shows that icon.
- Raising any customer script or stylesheet size limit needs the owner's own OK. Quick button rows, more icons and longer saved contacts may need it.
- Numbers typed in the editor: Arabic and Persian digits become 0-9 as typed, with the rule in `apps/owner/number-text.ts`. Read in the code: most amount boxes use it already; the phone and WhatsApp boxes do not, so an Arabic-typed number is refused. On the customer page, the Vodafone Cash amount box deletes Arabic digits; fix it with the payment work.
- Publishing still needs a mobile or WhatsApp number (today's rule). Whether a landline alone is enough was not asked.
- Never drop or re-time a customer page animation.
- English and Arabic are equal. Lessons and Help change with the screens.

## Proposed build order

1. First screen, opening hours, publish states. No customer page change.
2. Phone and links, saved contact, bottom of page, payments.
3. Quick button rows on the customer page, as its own step, with tests of older pages.

After step 1 and before step 2: the name, logo and cover screen, then Photos, then services, reviews, locations and questions (coordinator's order, 2026-12-25).

## Not chosen yet

The screens for photos, lists (services, reviews, locations, questions), page style and words, ordering and offers.

The app can tell that unpublished changes wait: see [Built](#built-step-1).
