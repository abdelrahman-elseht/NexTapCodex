# Telegram operations bot

Purpose: The Telegram bot one person per business (the owner, or one collaborator the owner hands it to) uses for daily page changes, following the AI design of 2026-12-19 (code decides and executes; models only choose from closed lists or write new wording).

Boundary: The bot is another client of the owner app's rules. It never writes to D1 except its own link and conversation state; changes go through the same domain functions, grants (`links.ts` `botMay`, which runs `security/authorization.ts` `authorizeOwnerPage` with the current fences) and tier limits as the owner app. HTTP lives in `routes/telegram-webhook.ts` and `routes/owner-telegram.ts`.

Important files: `links.ts` (one-use link codes, the one linked person per business, closing the link, the per-command permission check, the cron's housekeeping), `updates.ts` (Telegram update JSON into one typed event), `conversation.ts` (`/start <code>`, `/revoke`, strangers get no answer, then the command layers), `telegram-api.ts` (send, answer a button, download a voice note; `TELEGRAM_API` replaces the public API in tests), and `texts.ts` (fixed Egyptian Arabic replies). Schema: migration `0052_telegram_bot.sql`.

Navigation: Parent [source index](../INDEX.md); related [routes index](../routes/INDEX.md).
