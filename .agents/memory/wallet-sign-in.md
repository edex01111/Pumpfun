---
name: Wallet sign-in
description: Security boundary for wallet-based authentication in the Telegram bot
---

Never request, collect, store, or transmit a wallet private key or seed phrase. Prove wallet ownership with a short-lived, random, single-use message challenge bound to the exact origin, wallet address, and Telegram user; verify the signature server-side and do not ask for transaction or spending approval.

**Why:** A private key grants complete control of funds, while a signed nonce proves address ownership without exposing custody or authorizing a transfer.

**How to apply:** For Telegram account linking, bind the challenge to the Telegram user who requested it, expire and consume it after success, and reject replayed or mismatched signatures.
