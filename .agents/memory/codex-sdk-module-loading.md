---
name: Codex SDK module loading
description: Node runtime compatibility note for the Codex JavaScript SDK
---

The installed Codex SDK’s ESM entry currently imports an extensionless directory and fails under this Node runtime. Loading the package through its CommonJS entry point avoids the startup failure.

**Why:** The Telegram service must start even when Codex is configured, and the ESM resolution error happens before the service can connect to Telegram.

**How to apply:** Preserve the CommonJS loading approach when importing `@codex-data/sdk` unless the SDK package or runtime is upgraded and verified.