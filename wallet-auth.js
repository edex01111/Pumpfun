import {
  createPrivateKey,
  createPublicKey,
  randomBytes,
  verify as verifyEd25519,
} from "node:crypto";

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_INDEX = new Map([...BASE58_ALPHABET].map((char, index) => [char, BigInt(index)]));
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
const ED25519_PKCS8_SEED_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const LINK_TTL_MS = 10 * 60 * 1000;
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

const loginLinks = new Map();
const challenges = new Map();

export function decodeBase58(value) {
  if (typeof value !== "string" || !value || ![...value].every((char) => BASE58_INDEX.has(char))) {
    throw new Error("Invalid Solana wallet address.");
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

export function isSolanaSecretKey(value) {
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

function cleanupExpiredEntries() {
  const now = Date.now();
  for (const [token, link] of loginLinks) {
    if (link.expiresAt <= now) {
      loginLinks.delete(token);
      challenges.delete(token);
    }
  }
  for (const [token, challenge] of challenges) {
    if (challenge.expiresAt <= now) challenges.delete(token);
  }
}

export function createWalletLoginLink({ chatId, userId, userLabel }) {
  cleanupExpiredEntries();
  if (loginLinks.size >= 5000) throw new Error("Too many active sign-in links. Try again shortly.");

  const token = randomBytes(32).toString("base64url");
  loginLinks.set(token, {
    chatId: String(chatId),
    userId: String(userId),
    userLabel,
    expiresAt: Date.now() + LINK_TTL_MS,
  });
  return token;
}

export function issueWalletChallenge({ linkToken, publicKey, origin }) {
  cleanupExpiredEntries();
  const link = loginLinks.get(linkToken);
  if (!link || link.expiresAt <= Date.now()) throw new Error("This sign-in link expired. Request a new one from the bot.");

  const decodedKey = decodeBase58(publicKey);
  if (decodedKey.length !== 32) throw new Error("Invalid Solana wallet address.");

  const parsedOrigin = new URL(origin);
  if (parsedOrigin.protocol !== "https:" && parsedOrigin.hostname !== "localhost") {
    throw new Error("Wallet sign-in requires a secure HTTPS page.");
  }
  const issuedAt = new Date().toISOString();
  const expiresAt = Date.now() + CHALLENGE_TTL_MS;
  const nonce = randomBytes(18).toString("base64url");
  const message = [
    "Multi-service Bot wallet sign-in",
    "",
    `Origin: ${parsedOrigin.origin}`,
    `Wallet: ${publicKey}`,
    "Purpose: Link this wallet to your Telegram account.",
    "This is a login message only. It does not authorize transactions or spending.",
    `Nonce: ${nonce}`,
    `Issued at: ${issuedAt}`,
    `Expires at: ${new Date(expiresAt).toISOString()}`,
  ].join("\n");

  challenges.set(linkToken, {
    publicKey,
    message,
    expiresAt,
  });
  return { message, expiresAt };
}

function decodeSignature(signature) {
  if (
    typeof signature !== "string" ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(signature)
  ) {
    throw new Error("Invalid wallet signature encoding.");
  }
  const bytes = Buffer.from(signature, "base64");
  if (bytes.length !== 64 || bytes.toString("base64") !== signature) {
    throw new Error("Invalid wallet signature.");
  }
  return bytes;
}

export function verifyWalletChallenge({ linkToken, publicKey, signature }) {
  cleanupExpiredEntries();
  const link = loginLinks.get(linkToken);
  const challenge = challenges.get(linkToken);
  if (!link || !challenge || challenge.expiresAt <= Date.now()) {
    throw new Error("This sign-in request expired. Request a new one from the bot.");
  }
  if (publicKey !== challenge.publicKey) throw new Error("The connected wallet changed. Start sign-in again.");

  const rawPublicKey = decodeBase58(publicKey);
  if (rawPublicKey.length !== 32) throw new Error("Invalid Solana wallet address.");
  const signatureBytes = decodeSignature(signature);
  const publicKeyObject = createPublicKey({
    key: Buffer.concat([ED25519_SPKI_PREFIX, rawPublicKey]),
    format: "der",
    type: "spki",
  });
  const valid = verifyEd25519(null, Buffer.from(challenge.message, "utf8"), publicKeyObject, signatureBytes);
  if (!valid) throw new Error("Wallet signature could not be verified. Nothing was linked.");

  loginLinks.delete(linkToken);
  challenges.delete(linkToken);
  return { ...link, walletAddress: publicKey };
}
