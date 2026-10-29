import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { formatUsd as formatPriceUsd, getMainMenu, getServiceMenu, packages } from "./catalog.js";
import {
  createPaymentQuote,
  getPaymentMethodsKeyboard,
  paymentNetworks,
  verifyOrderPayment,
} from "./payment-verification.js";
import {
  getActiveOrder,
  getOrderByShortId,
  loadOrderStore,
  orderStore,
  saveOrderStore,
} from "./order-store.js";
import {
  formatTokenDetails,
  getPaymentNetworkName,
  getTokenNetworkOptions,
  lookupToken,
  validateTokenAddress,
} from "./token-lookup.js";

const require = createRequire(import.meta.url);
const { Codex } = require("@codex-data/sdk");

const requiredSecrets = ["TELEGRAM_BOT_TOKEN"];

function missingSecrets() {
  return requiredSecrets.filter((name) => !process.env[name]);
}

const missing = missingSecrets();
if (missing.length > 0) {
  console.error(`Missing required secrets: ${missing.join(", ")}`);
  console.error("Add them to Replit Secrets, then restart the bot.");
  process.exit(1);
}

const telegramToken = process.env.TELEGRAM_BOT_TOKEN;
const telegramApi = `https://api.telegram.org/bot${telegramToken}`;
const adminChatId = process.env.ADMIN_CHAT_ID?.trim() || null;
const codex = process.env.CODEX_API_KEY ? new Codex(process.env.CODEX_API_KEY) : null;
const defaultNetworkId = Number(process.env.CODEX_DEFAULT_NETWORK_ID || 1);
const tokenInfoUrl = "https://marketplace.dexscreener.com/product/token-info";
const tokenInfoOrderUrl = "https://marketplace.dexscreener.com/product/token-info/order";
const welcomeMessage =
  "👋 Welcome to the Multi-service Bot!\n\n" +
  "We're thrilled to help you skyrocket your token's visibility and performance across top platforms!\n\n" +
  "✨ Supported Platforms:\n" +
  "🎯 DexScreener — Boost trending status, visibility, and trading volume\n" +
  "🎯 Pump.fun — Supercharge your Solana token with tailored boosts\n\n" +
  "💡 Whether you're launching or scaling, we've got the tools to make your project stand out.\n\n" +
  "👇 Choose a service below to get started:";
const histories = new Map();
const maxHistoryItems = 12;
let offset = 0;

function logError(context, error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[${context}] ${message}`);
}

async function telegram(method, body = {}) {
  const response = await fetch(`${telegramApi}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

  const payload = await response.json();
  if (!response.ok || !payload.ok) {
    throw new Error(payload.description || `Telegram ${method} failed (${response.status})`);
  }
  return payload.result;
}

async function sendMessage(chatId, text, extra = {}) {
  const chunks = text.match(/[\s\S]{1,3900}/g) || ["I couldn't generate a response."];
  for (const [index, chunk] of chunks.entries()) {
    await telegram("sendMessage", {
      chat_id: chatId,
      text: chunk,
      disable_web_page_preview: true,
      ...(index === chunks.length - 1 ? extra : {}),
    });
  }
}

async function notifyAdmin(text) {
  if (!adminChatId) return;
  try {
    await telegram("sendMessage", {
      chat_id: adminChatId,
      text: `Admin notification\n\n${text}`,
      disable_web_page_preview: true,
    });
  } catch (error) {
    logError("Admin notification", error);
  }
}

function userLabel(message) {
  const user = message.from;
  const name = [user?.first_name, user?.last_name].filter(Boolean).join(" ");
  const username = user?.username ? `@${user.username}` : "no username";
  return `${name || "Unknown user"} (${username}, chat ${message.chat.id})`;
}

function historyFor(chatId) {
  if (!histories.has(chatId)) histories.set(chatId, []);
  return histories.get(chatId);
}

function remember(chatId, role, content) {
  const history = historyFor(chatId);
  history.push({ role, content });
  while (history.length > maxHistoryItems) history.shift();
}

function networkIdFromText(text) {
  const value = text.toLowerCase();
  if (/\b(base)\b/.test(value)) return 8453;
  if (/\b(arbitrum|arb)\b/.test(value)) return 42161;
  if (/\b(polygon|matic)\b/.test(value)) return 137;
  if (/\b(bnb|bsc)\b/.test(value)) return 56;
  if (/\b(avalanche|avax)\b/.test(value)) return 43114;
  if (/\b(optimism|op)\b/.test(value)) return 10;
  return defaultNetworkId;
}

function addressFromText(text) {
  return text.match(/0x[a-fA-F0-9]{40}/)?.[0];
}

function formatUsd(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 8,
  }).format(Number(value));
}

async function fetchCodexContext(text) {
  if (!codex) return null;
  const address = addressFromText(text);
  if (!address) return null;

  const networkId = networkIdFromText(text);
  const result = await codex.queries.token({
    input: { address, networkId },
  });
  const token = result?.data?.token || result?.token || result;
  if (!token || typeof token !== "object") return null;

  const name = token.name || token.symbol || "This token";
  const symbol = token.symbol ? ` (${token.symbol})` : "";
  const price = formatUsd(token.priceUSD ?? token.priceUsd ?? token.price);
  const liquidity = formatUsd(token.liquidity ?? token.liquidityUSD);
  const lines = [`Codex data for ${name}${symbol} on network ${networkId}:`];
  if (price) lines.push(`- Price: ${price}`);
  if (liquidity) lines.push(`- Liquidity: ${liquidity}`);
  if (token.address) lines.push(`- Address: ${token.address}`);
  return lines.join("\n");
}

async function askAI(chatId, userText, codexContext) {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY is not configured");
  }
  const history = historyFor(chatId);
  const context = codexContext
    ? `\n\nVerified crypto-data context from Codex:\n${codexContext}`
    : "";

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      temperature: 0.3,
      messages: [
        {
          role: "system",
          content:
            "You are a helpful Telegram assistant. Answer clearly and concisely. " +
            "For investment-related questions, provide information and uncertainty, not personalized financial advice." +
            context,
        },
        ...history,
        { role: "user", content: userText },
      ],
    }),
  });

  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error?.message || `AI request failed (${response.status})`);
  }
  return payload.choices?.[0]?.message?.content?.trim() || "I couldn't generate a response.";
}

function newOrderId() {
  return randomUUID().slice(0, 8).toUpperCase();
}

function paymentMessage(order) {
  const network = paymentNetworks[order.quote.networkKey];
  const expiry = new Date(order.quote.expiresAt).toISOString().replace("T", " ").slice(0, 16) + " UTC";
  const assetAddress =
    order.quote.assetType === "usdc"
      ? `\nUSDC contract/mint: ${network.stablecoin.address}`
      : "";
  return (
    `Order ${order.id} — payment request\n\n` +
    `Service: ${order.packageTitle}\n` +
    `Token: ${order.token.name} (${order.token.symbol})\n` +
    `Token address: ${order.token.address}\n` +
    `Price: ${formatPriceUsd(order.priceUsd)} USD\n` +
    `Pay exactly: ${order.quote.amount} ${order.quote.symbol}\n` +
    `Network: ${network.label}\n` +
    `Send to: ${network.recipient}` +
    assetAddress +
    `\n\nQuote expires: ${expiry}\n` +
    "After sending, reply with the transaction hash (EVM) or signature (Solana). " +
    "The bot verifies the network, destination, asset, amount, and confirmations before marking the order paid."
  );
}

function activeOrdersMessage(chatId) {
  const recent = [...orderStore.orders.values()]
    .filter((order) => String(order.chatId) === String(chatId))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 10);
  if (recent.length === 0) return "You don't have any orders yet.";
  return (
    "Your recent orders\n\n" +
    recent
      .map((order) => {
        const tokenName = order.token ? `${order.token.name} (${order.token.symbol})` : "Token not submitted";
        return `${order.id} · ${order.packageTitle} · ${formatPriceUsd(order.priceUsd)} USD\n${tokenName} · ${order.status.replaceAll("_", " ")}`;
      })
      .join("\n\n")
  );
}

async function startOrder(query, packageId) {
  const product = packages[packageId];
  const chatId = query.message.chat.id;
  if (!product) {
    await sendMessage(chatId, "That package is unavailable. Use /start to choose a service.");
    return;
  }

  const current = getActiveOrder(chatId);
  if (current) {
    current.status = "cancelled";
    current.cancelledAt = Date.now();
  }

  const order = {
    id: newOrderId(),
    chatId,
    userId: query.from.id,
    userLabel: userLabel({ from: query.from, chat: { id: chatId } }),
    packageId: product.id,
    packageTitle: product.title,
    serviceId: product.serviceId,
    priceUsd: product.priceUsd,
    createdAt: Date.now(),
    status: "awaiting_token_network",
  };
  orderStore.orders.set(order.id, order);
  await saveOrderStore();
  await sendMessage(
    chatId,
    `Order ${order.id}: ${order.packageTitle} — ${formatPriceUsd(order.priceUsd)} USD\n\nChoose the network where your token is listed.`,
    { reply_markup: getTokenNetworkOptions() },
  );
  if (!isAdminChat(chatId)) {
    await notifyAdmin(`New order started\n${order.userLabel}\n${order.id}: ${order.packageTitle} — ${formatPriceUsd(order.priceUsd)} USD`);
  }
}

async function askForTokenAddress(order) {
  order.status = "awaiting_token_address";
  await saveOrderStore();
  await sendMessage(
    order.chatId,
    `Send the token contract/mint address on ${getPaymentNetworkName(order.tokenNetwork)}.\n\nI'll look it up on DEX Screener and show the detected token details for you to confirm.`,
    { reply_markup: { inline_keyboard: [[{ text: "✖ Cancel order", callback_data: "order:cancel" }]] } },
  );
}

async function showPaymentInstructions(order, refresh = false) {
  if (refresh) {
    order.quote = await createPaymentQuote(order, order.paymentNetwork, order.paymentAsset);
  }
  order.status = "awaiting_tx";
  await saveOrderStore();
  await sendMessage(order.chatId, paymentMessage(order), {
    reply_markup: {
      inline_keyboard: [
        [{ text: "🔄 Refresh quote", callback_data: `quote:refresh:${order.id}` }],
        [{ text: "✖ Cancel order", callback_data: "order:cancel" }],
      ],
    },
  });
}

async function showPaymentMethods(order) {
  order.status = "awaiting_payment_asset";
  await saveOrderStore();
  await sendMessage(
    order.chatId,
    `Token confirmed: ${order.token.name} (${order.token.symbol})\n` +
      `Service: ${order.packageTitle} — ${formatPriceUsd(order.priceUsd)} USD\n\n` +
      "Choose how you want to pay. Native-coin amounts use a live USD quote.",
    { reply_markup: getPaymentMethodsKeyboard() },
  );
}

async function processTokenAddress(order, text) {
  const candidates = text.trim().split(/\s+/);
  const address = candidates.find((candidate) => validateTokenAddress(candidate, order.tokenNetwork));
  if (!address) {
    await sendMessage(
      order.chatId,
      `That doesn't look like a valid ${getPaymentNetworkName(order.tokenNetwork)} token address. Send the contract/mint address again.`,
    );
    return;
  }

  await telegram("sendChatAction", { chat_id: order.chatId, action: "typing" });
  try {
    const token = await lookupToken(address, order.tokenNetwork);
    order.token = token;
    order.status = "awaiting_token_confirmation";
    await saveOrderStore();
    await sendMessage(
      order.chatId,
      `${formatTokenDetails(token)}\n\nIs this the correct token? Confirm before continuing to payment.`,
      {
        reply_markup: {
          inline_keyboard: [
            [
              { text: "✅ Confirm token", callback_data: `token:confirm:${order.id}` },
              { text: "🔄 Enter another", callback_data: `token:retry:${order.id}` },
            ],
            [{ text: "✖ Cancel order", callback_data: "order:cancel" }],
          ],
        },
      },
    );
  } catch (error) {
    logError("Token lookup", error);
    await sendMessage(order.chatId, `${error.message}\n\nSend the address again or /cancel.`);
  }
}

async function processTransactionHash(order, text) {
  order.submittedTx = text.trim();
  await sendMessage(order.chatId, "Checking the transaction on-chain…");
  try {
    const result = await verifyOrderPayment(order, orderStore.usedTransactions);
    if (result.status === "paid") {
      orderStore.usedTransactions.add(result.reference);
      order.status = "paid";
      order.paidAt = Date.now();
      order.paymentReference = result.reference;
      await saveOrderStore();
      await sendMessage(
        order.chatId,
        `Payment verified for order ${order.id}.\n\n` +
          `${order.packageTitle} for ${order.token.name} (${order.token.symbol}) is now marked paid. ` +
          "The admin has been notified for fulfillment.",
      );
      await notifyAdmin(
        `Payment verified\n${order.userLabel}\nOrder ${order.id}: ${order.packageTitle} — ${formatPriceUsd(order.priceUsd)} USD\n` +
          `Token: ${order.token.name} (${order.token.symbol})\nTransaction: ${text.trim()}`,
      );
      return;
    }

    if (result.status === "pending") {
      await sendMessage(order.chatId, `${result.message}\n\nSend the same transaction hash again to recheck.`);
      return;
    }

    await sendMessage(
      order.chatId,
      `${result.message}\n\nNo payment was applied to this order. Check the network, address, amount, and quote expiry.`,
    );
    if (result.status === "expired") {
      await notifyAdmin(`Expired payment submitted for order ${order.id}\n${order.userLabel}\n${text.trim()}`);
    }
  } catch (error) {
    logError("Payment verification", error);
    await sendMessage(
      order.chatId,
      "The chain verifier is temporarily unavailable. No payment was marked paid. Try the same transaction hash again later.",
    );
    await notifyAdmin(`Payment verification error for order ${order.id}\n${error.message}`);
  } finally {
    delete order.submittedTx;
    await saveOrderStore();
  }
}

async function handleText(message) {
  const chatId = message.chat.id;
  const text = message.text;
  const normalized = text.trim();
  if (!normalized) return;

  if (normalized === "/start") {
    await sendMessage(chatId, welcomeMessage, {
      reply_markup: serviceKeyboard,
    });
    if (!isAdminChat(chatId)) {
      await notifyAdmin(`New user started the bot: ${userLabel(message)}`);
    }
    return;
  }

  if (normalized === "/help") {
    await sendMessage(
      chatId,
      "Ask me anything, or include a 0x token address for Codex data.\n\n" +
        "Examples:\n" +
        "• What is impermanent loss?\n" +
        "• What is the current price of 0x... on Base?\n\n" +
        "Commands:\n" +
        "• /pay shows the available crypto payment addresses\n" +
        "• /reset clears this chat's short conversation history",
    );
    return;
  }

  if (normalized === "/pay" || normalized === "/payment" || normalized === "/wallet") {
    await sendMessage(
      chatId,
      "Crypto payment addresses\n\n" +
        `SOL (Solana):\n${paymentAddresses.solana}\n\n` +
        `EVM (Ethereum-compatible networks):\n${paymentAddresses.evm}\n\n` +
        "Verify the network and address before sending. This bot only displays the addresses; it does not automatically verify payments.",
    );
    if (!isAdminChat(chatId)) {
      await notifyAdmin(`Payment addresses requested by ${userLabel(message)}`);
    }
    return;
  }

  if (normalized === "/reset") {
    histories.delete(chatId);
    await sendMessage(chatId, "Conversation history cleared.");
    return;
  }

  await telegram("sendChatAction", { chat_id: chatId, action: "typing" });
  let codexContext = null;
  if (addressFromText(normalized)) {
    try {
      codexContext = await fetchCodexContext(normalized);
    } catch (error) {
      logError("Codex lookup", error);
    }
  }

  try {
    const answer = await askAI(chatId, normalized, codexContext);
    remember(chatId, "user", normalized);
    remember(chatId, "assistant", answer);
    await sendMessage(chatId, answer);
  } catch (error) {
    logError("AI response", error);
    if (!isAdminChat(chatId)) {
      await notifyAdmin(`Bot response error for ${userLabel(message)}\n${error.message}`);
    }
    await sendMessage(chatId, "I’m temporarily unable to answer. Please try again in a moment.");
  }
}

async function handleCallbackQuery(query) {
  await telegram("answerCallbackQuery", { callback_query_id: query.id });
  const description = serviceDescriptions[query.data];
  if (!description || !query.message?.chat?.id) return;

  const chatId = query.message.chat.id;
  await sendMessage(chatId, description, {
    reply_markup: {
      inline_keyboard: [
        [{ text: "🪙 Open Token Info", url: tokenInfoUrl }],
        [{ text: "💳 Show Payment Addresses", callback_data: "show_payment_addresses" }],
      ],
    },
  });

  if (!isAdminChat(chatId)) {
    await notifyAdmin(`Service selected by ${userLabel(query.message)}\n${description.split("\n")[0]}`);
  }
}

async function handleCallbackAction(query) {
  if (query.data !== "show_payment_addresses") return false;
  await telegram("answerCallbackQuery", { callback_query_id: query.id });
  const chatId = query.message?.chat?.id;
  if (!chatId) return true;
  await sendMessage(
    chatId,
    "Crypto payment addresses\n\n" +
      `SOL (Solana):\n${paymentAddresses.solana}\n\n` +
      `EVM (Ethereum-compatible networks):\n${paymentAddresses.evm}\n\n` +
      "Verify the network and address before sending. This bot only displays the addresses; it does not automatically verify payments.",
  );
  if (!isAdminChat(chatId)) {
    await notifyAdmin(`Payment addresses opened by ${userLabel(query.message)}`);
  }
  return true;
}

function isAdminChat(chatId) {
  return Boolean(adminChatId && String(chatId) === adminChatId);
}

async function poll() {
  while (true) {
    try {
      const updates = await telegram("getUpdates", {
        offset,
        timeout: 25,
        allowed_updates: ["message", "callback_query"],
      });

      for (const update of updates) {
        offset = update.update_id + 1;
        const message = update.message;
        if (message?.chat?.id && message.text && !message.from?.is_bot) {
          await handleText(message);
          continue;
        }
        const query = update.callback_query;
        if (!query || query.from?.is_bot) continue;
        if (await handleCallbackAction(query)) continue;
        await handleCallbackQuery(query);
      }
    } catch (error) {
      logError("Telegram polling", error);
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
}

async function main() {
  await telegram("deleteWebhook", { drop_pending_updates: false });
  const bot = await telegram("getMe");
  console.log(`Telegram bot connected: @${bot.username}`);
  console.log(`Admin notifications: ${adminChatId ? "enabled" : "disabled"}`);
  console.log("Listening for messages...");
  await poll();
}

process.on("SIGTERM", () => process.exit(0));
process.on("SIGINT", () => process.exit(0));

main().catch((error) => {
  logError("Startup", error);
  process.exit(1);
});