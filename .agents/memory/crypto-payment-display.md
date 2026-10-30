---
name: Crypto payment display
description: Verification requirements for crypto payments in the Telegram bot
---

Mark an order paid only after verifying the chain, asset contract or mint, destination, required amount, quote time window, confirmation/finality threshold, and transaction uniqueness against that order's stored quote. A displayed address or user-submitted transaction claim is never proof by itself.

**Why:** On-chain transfers and submitted transaction references are untrusted inputs; weak checks can misattribute payment, accept underpayment, or replay one transfer across orders.

**How to apply:** Create an expiring quote for each order, fail closed when RPC checks fail, and keep fulfillment separate from payment verification unless an explicit fulfillment system is defined.