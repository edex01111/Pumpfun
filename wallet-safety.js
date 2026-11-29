import { createPrivateKey, createPublicKey } from "node:crypto";

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_INDEX = new Map([...BASE58_ALPHABET].map((char, index) => [char, BigInt(index)]));
const ED25519_PKCS8_SEED_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");

function decodeBase58(value) {
  if (typeof value !== "string" || !value || ![...value].every((char) => BASE58_INDEX.has(char))) {
    throw new Error("Invalid base58 data.");
  }
  let number = 0n;
  for (const char of value) number = number * 58n + BASE58_INDEX.get(char);
  const bytes = [];
  while (number > 0n) {
    bytes.unshift(Number(number & 0xffn));
    number >>= 8n;
  }
  for (const char of value) {
    if (char !== "1") break;
    bytes.unshift(0);
  }
  return Buffer.from(bytes);
}

function isSolanaSecretKey(value) {
  try {
    const secretKey = decodeBase58(value);
    if (secretKey.length !== 64) return false;
    const privateKey = createPrivateKey({
      key: Buffer.concat([ED25519_PKCS8_SEED_PREFIX, secretKey.subarray(0, 32)]),
      format: "der",
      type: "pkcs8",
    });
    const derivedPublicKey = createPublicKey(privateKey)
      .export({ format: "der", type: "spki" })
      .subarray(-32);
    return derivedPublicKey.equals(secretKey.subarray(32));
  } catch {
    return false;
  }
}

export function looksLikeWalletSecretMessage(text) {
  if (typeof text !== "string") return false;
  if (/\b(seed phrase|recovery phrase|private key|secret key|mnemonic)\b/i.test(text)) return true;
  if (/^(?:0x)?[a-f0-9]{64}$/i.test(text.trim())) return true;
  if (isSolanaSecretKey(text.trim())) return true;

  const words = text.trim().split(/\s+/);
  if ([12, 24].includes(words.length) && words.every((word) => /^[a-z]+$/i.test(word))) {
    return true;
  }
  return /^\s*\[?\s*\d{1,3}(?:\s*,\s*\d{1,3}){63,}\s*\]?\s*$/.test(text);
}
