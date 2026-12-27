# Checkout offers test: report

Tested commit: 9922e183 on claude/uiux-refactoring (includes 5ef9f912, Offers at checkout).
Tester: browser tests, local Worker and owner app only. No product code changed, nothing pushed, no staging touched.
Pictures are with the owner's files.

## Passed

| Area | Result |
|---|---|
| Money-off offers (10% over 300, buy 2 get 1, 50 off, both or bigger only) | Guest totals match server totals for 3, 24, 30 and 40 coffees, pickup and delivery |
| Free delivery under and over 200 | Matches server |
| Tax 14% and dine-in service 12% | Matches server (dine-in 3 coffees 2800; 40 coffees total 38783) |
| Untouched offers from the start commit, on the new build | Same totals as before, no reseed needed |
| Category offer (buy 2 get 1 on Coffee) | Latte joining Coffee gets it; leaving the category removes it from the guest menu |
| Layout 320 px and 1280 px | Offers list has no sideways scroll |
| Confirm reach, normal scroll, 390x844 / 375x667 / 320x568 | Table, pickup and delivery: button in view, not disabled, the tap reaches it, one order sent each |

Pickup and delivery send the order after a 5 second receipt countdown ("Opening WhatsApp in 5 seconds"). The order arrives at the server after the countdown, so check after about 7 seconds, not at once. The WhatsApp page itself cannot open here (api.whatsapp.com is blocked in this sandbox).

## Failed or needs a decision

1. Confirm under the bottom bar at 390x844 (owner app). The "Save offer" button sits under the owner's bottom bar when the "orders are waiting" strip is shown. Steps: open owner app at 390x844, open checkout offers with orders waiting, scroll to Save offer. Already reported to the builder (fix in the shared layout).
2. Keyboard open (approximated, NOT a real phone keyboard). Method: the viewport height is cut to half with a field focused, then the button is scrolled into view. Result: on every size and mode the Confirm hit test lands on the guest's bottom tab bar (`tab`), or the button is out of view. Table at 390x844 scrolled past the top. This must be checked on a real iPhone and Android with a real keyboard before it is called a bug.
3. Pickup and delivery need a WhatsApp number before Confirm. Without it the button stays dimmed and the field shows "Enter your WhatsApp number". This is by design in this build, not a bug; noted so the next tester does not read it as a dead button.
4. Pickup guests see "This table already has orders waiting" (HTTP 429) after about 5 waiting orders from one phone. Same wording at 24da8a90 (pager.ts line 217). The guard uses the guest's phone, so "table" is wrong for pickup and delivery. Reported earlier.
5. "On orders from" counts the cart after item offers. The spec (PAGE_EDITOR_SCREEN.md) does not say which amount counts. The code does this on purpose; the card and the spec should say so. Reported earlier.
6. A new Free delivery card starts at 200, but its hint says an empty field means every order. The hint or the default must change. Reported earlier.
7. Script budget: cart.js has 5 bytes left (11,865 of 11,870 brotli); group-cart.js has 10 bytes left (8,900 of 8,910). Raising a limit needs the owner's OK.

## Not checked

- Confirm reach against 24da8a90 (old build). The old Worker returned 503 for every pager POST, so its totals could not be compared; the Confirm position was not checked on it either.
- Confirm with a real keyboard on a real phone (item 2 above).
- Group order with friends and the waiter code, with offers. Totals must match for everyone. Not started.
- Hours and days in Cairo time with the browser in another time zone. Earlier attempt was inconclusive.
- Make your own offer and order types on the owner screens. Not started.
- Offers at checkout screen only: two phones editing at once, lost connection, unsaved changes, helper without publish access. Not started.
- Dine-in with a group order. Not started.
- Arabic digits in number fields and a big screen, for the offer card. Not started.
