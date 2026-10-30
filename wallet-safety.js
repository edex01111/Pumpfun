import { isSolanaSecretKey } from "./wallet-auth.js";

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
