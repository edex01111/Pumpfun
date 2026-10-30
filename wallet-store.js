import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const storePath = fileURLToPath(new URL("./.data/wallet-users.json", import.meta.url));

export const walletUsers = new Map();

export async function loadWalletUsers() {
  await mkdir(dirname(storePath), { recursive: true });
  try {
    const saved = JSON.parse(await readFile(storePath, "utf8"));
    walletUsers.clear();
    for (const record of saved.users || []) {
      if (record.userId && record.walletAddress) {
        walletUsers.set(String(record.userId), { ...record, userId: String(record.userId) });
      }
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    await saveWalletUsers();
  }
}

export async function saveWalletUsers() {
  await mkdir(dirname(storePath), { recursive: true });
  await writeFile(
    storePath,
    JSON.stringify({ users: [...walletUsers.values()] }, null, 2),
    { mode: 0o600 },
  );
}

export function getWalletForUser(userId) {
  return walletUsers.get(String(userId)) || null;
}

export async function linkWalletToUser({ userId, chatId, userLabel, walletAddress }) {
  const normalizedUserId = String(userId);
  const existingOwner = [...walletUsers.values()].find(
    (record) =>
      record.walletAddress === walletAddress &&
      record.userId !== normalizedUserId,
  );
  if (existingOwner) throw new Error("This wallet is already linked to another Telegram account.");

  walletUsers.set(normalizedUserId, {
    userId: normalizedUserId,
    chatId: String(chatId),
    userLabel,
    walletAddress,
    linkedAt: Date.now(),
  });
  await saveWalletUsers();
}

export async function unlinkWalletFromUser(userId) {
  const removed = walletUsers.delete(String(userId));
  if (removed) await saveWalletUsers();
  return removed;
}
