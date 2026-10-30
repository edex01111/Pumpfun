# Telegram AI + Codex Bot

This project runs a Telegram bot and a small wallet sign-in page that:

- answers general questions with an AI model;
- enriches messages containing an EVM token address with Codex token data;
- shows service packages with USD prices from `/start`;
- optionally links a Solana wallet with a message signature; users can also order without linking one;
- looks up the submitted token and asks the user to confirm its identity;
- quotes payment in USDC or the network's native coin and checks submitted transactions on-chain;
- provides a Token Info button linking to the official DexScreener order page;
- keeps a short in-memory conversation history per chat;
- uses Telegram long polling, so no Telegram webhook URL is required.

Optional wallet sign-in requests a one-time Ed25519 message signature from a compatible Solana browser wallet. It does not request a seed phrase, private key, transaction, token approval, or spending permission. The linked wallet proves account ownership; it is not necessarily the wallet used to pay. Users can place an order and pay directly to its order-specific address without linking a wallet.

This is sign-in to the Telegram bot, not to a Pump.fun account. Pump.fun's browser-wallet sign-in was retired on September 25, 2026; only use Pump.fun's own official account-linking flow for Pump.fun account access.

## Secrets

Add these to Replit Secrets:

- `TELEGRAM_BOT_TOKEN` — a newly rotated token from BotFather;
- `ADMIN_CHAT_ID` — the numeric Telegram chat ID for admin notifications;
- `CODEX_API_KEY` — the key from the Codex dashboard;
- `OPENAI_API_KEY` — the key for the general AI responses.

Optional:

- `OPENAI_MODEL` — defaults to `gpt-4o-mini`;
- `CODEX_DEFAULT_NETWORK_ID` — defaults to Ethereum mainnet (`1`).
- `APP_PUBLIC_URL` — the HTTPS app origin used in Telegram wallet-login links; in development, `REPLIT_DEV_DOMAIN` is used automatically.
- `SOLANA_RPC_URL`, `ETHEREUM_RPC_URL`, `BASE_RPC_URL`, `ROBINHOOD_RPC_URL`, `BSC_RPC_URL` — dedicated RPC endpoints for payment checks. Public endpoints are configured as a development fallback and may be rate-limited or unavailable.

Start it with:

```bash
npm start
```

In Telegram, send `/start`. Use **Connect Solana Wallet** or `/connect`, approve the wallet connection, and sign the displayed login message. No transaction is requested. The wallet link expires after ten minutes. `/wallet` shows the linked public address and `/logout` unlinks it.

Select a service to start an order, choose the token network, submit the token address, and confirm the token details. Then choose USDC or the native coin. `/pay` repeats the active order's exact payment instructions, `/orders` shows recent order statuses, and `/cancel` cancels an unpaid order.

Payments are not marked paid until the submitted transaction meets the configured asset, recipient, amount, quote-time, network, and confirmation checks. Verified orders notify the admin for manual fulfillment; the bot does not perform any promotion service automatically. The listed public RPC fallbacks are not suitable as a production reliability guarantee—configure dedicated RPC URLs before accepting live payments.

When configured, the admin receives notifications for new users, payment-instruction requests, order starts, verified payments, and bot response errors.