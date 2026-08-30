---
name: Admin notifications
description: Notification behavior for the Telegram bot administrator
---

Admin notifications cover new user starts, payment-address requests, and bot response errors. Messages from the admin chat are excluded to prevent notification loops.

**Why:** This provides useful operational and payment-intent visibility without echoing every user conversation or creating a self-triggering admin loop.

**How to apply:** Keep the admin destination in project configuration and preserve the exclusion when adding new notification events.