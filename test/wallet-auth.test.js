import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";
import {
  createWalletLoginLink,
  decodeBase58,
  isSolanaSecretKey,
  issueWalletChallenge,
  verifyWalletChallenge,
} from "../wallet-auth.js";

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

function createTestWallet() {
  const pair = generateKeyPairSync("ed25519");
  const der = pair.publicKey.export({ format: "der", type: "spki" });
  const publicKeyBytes = Buffer.from(der.subarray(-32));
  const publicKey = encodeBase58(publicKeyBytes);
  return { ...pair, publicKey, publicKeyBytes };
}

test("base58 decodes a valid 32-byte Solana public key", () => {
  assert.equal(decodeBase58("11111111111111111111111111111111").length, 32);
  assert.throws(() => decodeBase58("0not-base58"));
});

test("recognizes a 64-byte Solana secret key without exporting it", () => {
  const wallet = createTestWallet();
  const privateKeyDer = wallet.privateKey.export({ format: "der", type: "pkcs8" });
  const seed = privateKeyDer.subarray(-32);
  const secretKey = encodeBase58(Buffer.concat([seed, wallet.publicKeyBytes]));
  assert.equal(isSolanaSecretKey(secretKey), true);
  assert.equal(isSolanaSecretKey(wallet.publicKey), false);
});

test("wallet login verifies an exact one-time signed challenge", () => {
  const wallet = createTestWallet();
  const linkToken = createWalletLoginLink({
    chatId: "100",
    userId: "200",
    userLabel: "Test user",
  });
  const challenge = issueWalletChallenge({
    linkToken,
    publicKey: wallet.publicKey,
    origin: "https://example.test",
  });
  assert.match(challenge.message, /does not authorize transactions or spending/);

  const signature = sign(null, Buffer.from(challenge.message, "utf8"), wallet.privateKey).toString("base64");
  const identity = verifyWalletChallenge({ linkToken, publicKey: wallet.publicKey, signature });
  assert.equal(identity.walletAddress, wallet.publicKey);
  assert.equal(identity.userId, "200");
  assert.throws(() => verifyWalletChallenge({ linkToken, publicKey: wallet.publicKey, signature }));
});

test("a signature from a different wallet is rejected", () => {
  const owner = createTestWallet();
  const other = createTestWallet();
  const linkToken = createWalletLoginLink({
    chatId: "101",
    userId: "201",
    userLabel: "Another user",
  });
  issueWalletChallenge({
    linkToken,
    publicKey: owner.publicKey,
    origin: "https://example.test",
  });
  const signature = sign(null, Buffer.from("not the issued challenge"), other.privateKey).toString("base64");
  assert.throws(() =>
    verifyWalletChallenge({ linkToken, publicKey: other.publicKey, signature }),
  );
});
