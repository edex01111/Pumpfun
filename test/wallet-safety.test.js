import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import test from "node:test";
import { looksLikeWalletSecretMessage } from "../wallet-safety.js";

const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function encodeBase58(bytes) {
  let number = BigInt(`0x${Buffer.from(bytes).toString("hex")}`);
  let encoded = "";
  while (number > 0n) {
    const remainder = Number(number % 58n);
    encoded = alphabet[remainder] + encoded;
    number /= 58n;
  }
  for (const byte of bytes) {
    if (byte !== 0) break;
    encoded = `1${encoded}`;
  }
  return encoded;
}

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

test("recognizes a 64-byte Solana secret key", () => {
  const pair = generateKeyPairSync("ed25519");
  const privateDer = pair.privateKey.export({ format: "der", type: "pkcs8" });
  const publicDer = pair.publicKey.export({ format: "der", type: "spki" });
  const secret = encodeBase58(Buffer.concat([privateDer.subarray(-32), publicDer.subarray(-32)]));
  assert.equal(looksLikeWalletSecretMessage(secret), true);
});
