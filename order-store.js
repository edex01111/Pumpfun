import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const storePath = fileURLToPath(new URL("./.data/orders.json", import.meta.url));

export const orderStore = {
  orders: new Map(),
  usedTransactions: new Set(),
};

export async function loadOrderStore() {
  await mkdir(dirname(storePath), { recursive: true });
  try {
    const saved = JSON.parse(await readFile(storePath, "utf8"));
    orderStore.orders = new Map((saved.orders || []).map((order) => [order.id, order]));
    orderStore.usedTransactions = new Set(saved.usedTransactions || []);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    await saveOrderStore();
  }
}

export async function saveOrderStore() {
  await mkdir(dirname(storePath), { recursive: true });
  const serialized = JSON.stringify(
    {
      orders: [...orderStore.orders.values()],
      usedTransactions: [...orderStore.usedTransactions],
    },
    null,
    2,
  );
  await writeFile(storePath, serialized, { mode: 0o600 });
}

export function getActiveOrder(chatId) {
  return [...orderStore.orders.values()]
    .filter((order) => String(order.chatId) === String(chatId) && !["paid", "cancelled"].includes(order.status))
    .sort((a, b) => b.createdAt - a.createdAt)[0] || null;
}

export function getOrderByShortId(shortId, chatId) {
  const order = orderStore.orders.get(shortId);
  if (!order || String(order.chatId) !== String(chatId)) return null;
  return order;
}
