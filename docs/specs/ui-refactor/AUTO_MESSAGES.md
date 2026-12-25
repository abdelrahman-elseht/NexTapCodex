# Automatic WhatsApp messages with the café's own Meta account (proposed, not to be built yet)

Parent: [specs index](INDEX.md). The free way in [SALES_SCREEN.md](SALES_SCREEN.md) (the owner presses send, one person at a time) comes first. This is a later second step, suggested by the owner on 2026-12-24: a café with its own Meta account connects it, and NexTap sends the message to the chosen people.

## What exists today

No Meta or WhatsApp Business connection, and no place to keep a café's own key. The Telegram bot uses one NexTap key. Worth reusing: the AES-256-GCM encryption and the send-with-status records of invitation emails (`domain/invitation-delivery.ts`).

## What it needs

| Need | Detail |
|---|---|
| A safe place for each café's access key | New table, encrypted with a Worker secret, never shown again or logged. **A database change: needs the owner's yes.** |
| The café's side | A Meta business account, a WhatsApp number registered for the business service, a payment method, and a message text Meta has approved |
| Customers' OK, and a way to stop | A tick on the guest page (page size may need the owner's OK) and a stop list shared by the owner's phones (new table) |
| A daily limit | A new Meta account may reach 250 different people a day. NexTap also limits how often one person gets a message |
| Clear results | Per person: sent, delivered, failed and why. Delivery reports need a webhook from Meta. Meta may also hold back marketing messages; do not retry them in a loop |

## Cost

The café pays Meta directly: $0.0644 per delivered marketing message to Egypt ([Meta rate card](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing), from 2026-10-01). NexTap's cost is one outgoing request and a few rows per message, close to nothing on the current Cloudflare plan (estimate, not measured).

## Connecting: recommendation

| Way | For the café | For NexTap |
|---|---|---|
| **A "Connect WhatsApp" button (recommended)** | Signs in to Meta and confirms; no key to copy | Registers once with Meta as a tech provider: business verification and app review ([steps](https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/get-started-for-tech-providers)) |
| Paste an access key | Must make a Meta app and key themselves, hard for most owners | No registration, but it is not Meta's documented way for software; check Meta's terms first |

Build it when a café asks for it, after the free way is live and used. Never ask anyone for a real key before then.
