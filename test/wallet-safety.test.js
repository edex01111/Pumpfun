import assert from "node:assert/strict";
import test from "node:test";
import { looksLikeWalletSecretMessage } from "../wallet-safety.js";

test("blocks messages that explicitly mention wallet secrets", () => {
  assert.equal(looksLikeWalletSecretMessage("Here is my private key"), true);
  assert.equal(looksLikeWalletSecretMessage("I have a recovery phrase"), true);
});

test("blocks common seed and raw private-key formats", () => {
  assert.equal(
    looksLikeWalletSecretMessage("alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima"),
    true,
  );
  assert.equal(looksLikeWalletSecretMessage("a".repeat(64)), true);
  assert.equal(looksLikeWalletSecretMessage(`[${Array(64).fill(7).join(",")}]`), true);
});

test("does not classify a normal Solana public address as a secret", () => {
  assert.equal(looksLikeWalletSecretMessage("11111111111111111111111111111111"), false);
  assert.equal(looksLikeWalletSecretMessage("What services are available today?"), false);
});
