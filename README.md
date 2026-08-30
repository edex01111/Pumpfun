# Telegram AI + Codex Bot

This project runs a server-only Telegram bot that:

- answers general questions with an AI model;
- enriches messages containing an EVM token address with Codex token data;
- exposes `/pay`, `/payment`, and `/wallet` commands with the configured SOL and EVM payment addresses;
- sends the supplied welcome image with an inline service menu from `/start`;
- provides a Token Info button linking to the official DexScreener product and order pages;
- keeps a short in-memory conversation history per chat;
- uses long polling, so no public webhook URL is required.

## Secrets

Add these to Replit Secrets:

- `TELEGRAM_BOT_TOKEN` — a newly rotated token from BotFather;
- `ADMIN_CHAT_ID` — the numeric Telegram chat ID for admin notifications;
- `CODEX_API_KEY` — the key from the Codex dashboard;
- `OPENAI_API_KEY` — the key for the general AI responses.

Optional:

- `OPENAI_MODEL` — defaults to `gpt-4o-mini`;
- `CODEX_DEFAULT_NETWORK_ID` — defaults to Ethereum mainnet (`1`).

Start it with:

```bash
npm start
```

In Telegram, send `/start`, then ask a question. Include a `0x` token address to attach Codex data to the AI response.

Send `/pay` to display the configured crypto payment addresses. The current flow is display-only; it does not verify transactions or grant access.

When configured, the admin receives notifications for new users, payment-address requests, and bot response errors.

The `/start` menu also notifies the admin when a user selects a service.