import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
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
import {
  createWalletLoginLink,
  issueWalletChallenge,
  verifyWalletChallenge,
} from "./wallet-auth.js";
import { looksLikeWalletSecretMessage } from "./wallet-safety.js";
import {
  getWalletForUser,
  linkWalletToUser,
  loadWalletUsers,
  saveWalletUsers,
  unlinkWalletFromUser,
} from "./wallet-store.js";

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
const welcomeMessage =
  "👋 Welcome to the Multi-service Bot!\n\n" +
  "We're thrilled to help you skyrocket your token's visibility and performance across top platforms!\n\n" +
  "✨ Supported Platforms:\n" +
  "🎯 DexScreener — Boost trending status, visibility, and trading volume\n" +
  "🎯 Pump.fun — Supercharge your Solana token with tailored boosts\n\n" +
  "💡 Whether you're launching or scaling, we've got the tools to make your project stand out.\n\n" +
  "💳 Wallet linking is optional. Place an order and pay by sending the exact quoted amount to its payment address.\n" +
  "🔐 If you link a wallet, sign-in uses a message signature only. We never ask for private keys or seed phrases.\n\n" +
  "👇 Choose a service below to get started:";
const histories = new Map();
const maxHistoryItems = 12;
let offset = 0;
let httpServer;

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

function walletLoginOrigin() {
  const configuredUrl = process.env.APP_PUBLIC_URL?.trim();
  const devDomain =
    process.env.NODE_ENV === "production" ? null : process.env.REPLIT_DEV_DOMAIN?.trim();
  const raw = configuredUrl || (devDomain ? `https://${devDomain}` : "");
  if (!raw) return null;

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.hostname !== "localhost") return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

async function sendWalletLoginLink(chatId, user) {
  const origin = walletLoginOrigin();
  if (!origin) {
    await sendMessage(
      chatId,
      "Wallet sign-in is not configured. The app owner must set APP_PUBLIC_URL to the app's HTTPS address.",
    );
    await notifyAdmin("Wallet sign-in link could not be created because APP_PUBLIC_URL is not configured.");
    return;
  }
  if (!user?.id) {
    await sendMessage(chatId, "I couldn't identify your Telegram account. Open a private chat with the bot and try again.");
    return;
  }

  const token = createWalletLoginLink({
    chatId,
    userId: user.id,
    userLabel: userLabel({ from: user, chat: { id: chatId } }),
  });
  const url = new URL("/wallet-login", origin);
  url.searchParams.set("link", token);
  await sendMessage(
    chatId,
    "Connect a compatible Solana wallet to verify ownership and sign in. Your wallet app will show a login message only—no transaction or spending approval. Never enter a seed phrase or private key.",
    {
      reply_markup: {
        inline_keyboard: [[{ text: "🔐 Connect Solana wallet", url: url.toString() }]],
      },
    },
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
  const text = message.text || "";
  const normalized = text.trim();
  if (!normalized) return;

  if (looksLikeWalletSecretMessage(normalized)) {
    await sendMessage(
      chatId,
      "Never send a wallet private key, seed phrase, or recovery phrase here. This bot will never ask for one. To pay, place an order and send only the exact quoted payment to its order address. If you already shared a wallet secret, treat that wallet as compromised and move its funds using trusted wallet software.",
    );
    return;
  }

  if (normalized === "/start") {
    await sendMessage(chatId, welcomeMessage, {
      reply_markup: getMainMenu(),
    });
    if (!isAdminChat(chatId)) {
      await notifyAdmin(`New user started the bot: ${userLabel(message)}`);
    }
    return;
  }

  if (normalized === "/help") {
    await sendMessage(
      chatId,
      "Choose a service from /start to see USD pricing. Orders require a token address, token confirmation, and an on-chain payment check.\n\n" +
        "Commands:\n" +
        "• /connect optionally links a Solana wallet using a message signature\n" +
        "• /wallet shows your linked public address\n" +
        "• /orders shows your recent orders\n" +
        "• /pay repeats payment instructions for your active order\n" +
        "• /cancel cancels your active unpaid order\n" +
        "• /logout unlinks your wallet\n" +
        "• /reset clears AI conversation history",
    );
    return;
  }

  if (normalized === "/connect") {
    await sendWalletLoginLink(chatId, message.from);
    return;
  }

  if (normalized === "/wallet") {
    const linkedWallet = getWalletForUser(message.from?.id);
    if (linkedWallet) {
      await sendMessage(
        chatId,
        `Connected Solana wallet:\n${linkedWallet.walletAddress}\n\nThis connection verifies ownership only. It does not authorize payments or transactions.`,
        { reply_markup: { inline_keyboard: [[{ text: "🔄 Change wallet", callback_data: "auth:connect" }]] } },
      );
    } else {
      await sendMessage(chatId, "No wallet is linked yet.", {
        reply_markup: { inline_keyboard: [[{ text: "🔐 Connect wallet", callback_data: "auth:connect" }]] },
      });
    }
    return;
  }

  if (normalized === "/logout") {
    const unlinked = await unlinkWalletFromUser(message.from?.id);
    await sendMessage(chatId, unlinked ? "Wallet unlinked from your Telegram account." : "You don't have a linked wallet.");
    return;
  }

  if (normalized === "/cancel") {
    const order = getActiveOrder(chatId);
    if (!order) {
      await sendMessage(chatId, "You don't have an active order to cancel.");
      return;
    }
    order.status = "cancelled";
    order.cancelledAt = Date.now();
    await saveOrderStore();
    await sendMessage(chatId, `Order ${order.id} cancelled. No payment was applied.`);
    return;
  }

  if (normalized === "/orders") {
    await sendMessage(chatId, activeOrdersMessage(chatId));
    return;
  }

  if (normalized === "/pay" || normalized === "/payment") {
    const order = getActiveOrder(chatId);
    if (order?.status === "awaiting_tx" && order.quote) {
      await sendMessage(chatId, paymentMessage(order), {
        reply_markup: {
          inline_keyboard: [
            [{ text: "🔄 Refresh quote", callback_data: `quote:refresh:${order.id}` }],
            [{ text: "✖ Cancel order", callback_data: "order:cancel" }],
          ],
        },
      });
      if (!isAdminChat(chatId)) {
        await notifyAdmin(`Payment instructions requested\n${order.userLabel}\nOrder ${order.id}: ${order.packageTitle}`);
      }
    } else {
      await sendMessage(chatId, "Payment addresses are shown only inside an order-specific verified payment request. Choose a service from /start to begin.");
    }
    return;
  }

  if (normalized === "/reset") {
    histories.delete(chatId);
    await sendMessage(chatId, "Conversation history cleared.");
    return;
  }

  const order = getActiveOrder(chatId);
  if (order?.status === "awaiting_token_address") {
    await processTokenAddress(order, normalized);
    return;
  }
  if (order?.status === "awaiting_tx") {
    await processTransactionHash(order, normalized);
    return;
  }
  if (order?.status === "awaiting_token_network") {
    await sendMessage(chatId, "Choose your token's network using the buttons above, or /cancel.");
    return;
  }
  if (order?.status === "awaiting_token_confirmation") {
    await sendMessage(chatId, "Confirm the detected token using the buttons on the token details message, or choose /cancel.");
    return;
  }
  if (order?.status === "awaiting_payment_asset") {
    await sendMessage(chatId, "Choose a payment network and asset using the buttons above, or /cancel.");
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
  if (!query.message?.chat?.id) return;
  const chatId = query.message.chat.id;
  const data = query.data || "";

  if (data === "menu:main") {
    await sendMessage(chatId, welcomeMessage, { reply_markup: getMainMenu() });
    return;
  }
  if (data === "auth:connect") {
    await sendWalletLoginLink(chatId, query.from);
    return;
  }
  if (data.startsWith("menu:")) {
    const serviceId = data.slice("menu:".length);
    if (serviceId === "orders") {
      await sendMessage(chatId, activeOrdersMessage(chatId), {
        reply_markup: { inline_keyboard: [[{ text: "⬅️ Back", callback_data: "menu:main" }]] },
      });
      return;
    }
    const menu = getServiceMenu(serviceId);
    if (menu) await sendMessage(chatId, menu.text, { reply_markup: menu.keyboard });
    return;
  }

  if (data.startsWith("buy:")) {
    const packageId = data.slice("buy:".length);
    await startOrder(query, packageId);
    return;
  }

  if (data === "order:cancel") {
    const order = getActiveOrder(chatId);
    if (!order) {
      await sendMessage(chatId, "There is no active unpaid order.");
      return;
    }
    order.status = "cancelled";
    order.cancelledAt = Date.now();
    await saveOrderStore();
    await sendMessage(chatId, `Order ${order.id} cancelled. No payment was applied.`);
    return;
  }

  if (data.startsWith("token_net:")) {
    const order = getActiveOrder(chatId);
    const networkKey = data.slice("token_net:".length);
    if (!order || order.status !== "awaiting_token_network") {
      await sendMessage(chatId, "Start a package order from /start before choosing a token network.");
      return;
    }
    if (!paymentNetworks[networkKey]) {
      await sendMessage(chatId, "That token network isn't supported.");
      return;
    }
    order.tokenNetwork = networkKey;
    await askForTokenAddress(order);
    return;
  }

  if (data.startsWith("token:")) {
    const [, action, orderId] = data.split(":");
    const order = getOrderByShortId(orderId, chatId);
    if (!order || order.status !== "awaiting_token_confirmation") {
      await sendMessage(chatId, "That token confirmation has expired. Start again from /start.");
      return;
    }
    if (action === "retry") {
      await askForTokenAddress(order);
      return;
    }
    if (action === "confirm") {
      await showPaymentMethods(order);
      return;
    }
  }

  if (data.startsWith("pay:")) {
    const [, networkKey, assetType] = data.split(":");
    const order = getActiveOrder(chatId);
    const network = paymentNetworks[networkKey];
    if (!order || order.status !== "awaiting_payment_asset") {
      await sendMessage(chatId, "Confirm your token before selecting a payment method.");
      return;
    }
    if (!network || (assetType !== "native" && assetType !== "usdc") || (assetType === "usdc" && !network.stablecoin)) {
      await sendMessage(chatId, "That payment method is not available.");
      return;
    }

    order.paymentNetwork = networkKey;
    order.paymentAsset = assetType;
    try {
      order.quote = await createPaymentQuote(order, networkKey, assetType);
      await showPaymentInstructions(order);
    } catch (error) {
      logError("Create payment quote", error);
      await sendMessage(chatId, "I couldn't get a reliable live quote for that method. No payment request was created. Choose another option or try later.");
      await notifyAdmin(`Payment quote error for ${network.label}: ${error.message}`);
    }
    return;
  }

  if (data.startsWith("quote:refresh:")) {
    const orderId = data.slice("quote:refresh:".length);
    const order = getOrderByShortId(orderId, chatId);
    if (!order || order.status !== "awaiting_tx" || !order.paymentNetwork || !order.paymentAsset) {
      await sendMessage(chatId, "This payment quote is no longer active. Start again from /start.");
      return;
    }
    try {
      await showPaymentInstructions(order, true);
    } catch (error) {
      logError("Refresh payment quote", error);
      await sendMessage(chatId, "I couldn't refresh the quote. No new payment request was created; try again later.");
    }
    return;
  }
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
  });
  response.end(JSON.stringify(payload));
}

async function readJsonBody(request) {
  const chunks = [];
  let byteCount = 0;
  for await (const chunk of request) {
    byteCount += chunk.length;
    if (byteCount > 8192) {
      const error = new Error("Request body is too large.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Error("Invalid JSON request.");
  }
}

function requestHasSameOrigin(request) {
  const origin = request.headers.origin;
  const forwardedHost = request.headers["x-forwarded-host"];
  const expectedHost = String(forwardedHost || request.headers.host || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  if (!origin || !expectedHost) return false;
  try {
    const parsed = new URL(origin);
    return (
      parsed.host.toLowerCase() === expectedHost &&
      (parsed.protocol === "https:" || parsed.hostname === "localhost")
    );
  } catch {
    return false;
  }
}

function setPageSecurityHeaders(response) {
  response.writeHead(200, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "content-security-policy":
      "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "permissions-policy": "camera=(), microphone=(), geolocation=()",
  });
}

async function handleHttpRequest(request, response) {
  const requestUrl = new URL(request.url || "/", "http://localhost");
  const path = requestUrl.pathname;

  if (request.method === "GET" && path === "/favicon.ico") {
    response.writeHead(204, { "cache-control": "no-store" });
    response.end();
    return;
  }

  if (request.method === "GET" && ["/", "/wallet-login", "/wallet-login.html"].includes(path)) {
    setPageSecurityHeaders(response);
    response.end(await readFile(new URL("./public/wallet-login.html", import.meta.url)));
    return;
  }
  if (request.method === "GET" && path === "/wallet-login.css") {
    response.writeHead(200, {
      "content-type": "text/css; charset=utf-8",
      "cache-control": "no-store",
      "content-security-policy": "default-src 'none'; style-src 'self'",
      "x-content-type-options": "nosniff",
    });
    response.end(await readFile(new URL("./public/wallet-login.css", import.meta.url)));
    return;
  }
  if (request.method === "GET" && path === "/wallet-login.js") {
    response.writeHead(200, {
      "content-type": "text/javascript; charset=utf-8",
      "cache-control": "no-store",
      "content-security-policy": "default-src 'none'",
      "x-content-type-options": "nosniff",
    });
    response.end(await readFile(new URL("./public/wallet-login.js", import.meta.url)));
    return;
  }

  if (request.method === "POST" && ["/api/wallet/challenge", "/api/wallet/verify"].includes(path)) {
    if (!requestHasSameOrigin(request)) {
      sendJson(response, 403, { error: "This request must come from the sign-in page." });
      return;
    }
    const body = await readJsonBody(request);
    if (path === "/api/wallet/challenge") {
      const challenge = issueWalletChallenge({
        linkToken: body.linkToken,
        publicKey: body.publicKey,
        origin: request.headers.origin,
      });
      sendJson(response, 200, challenge);
      return;
    }

    const identity = verifyWalletChallenge(body);
    try {
      await linkWalletToUser({
        userId: identity.userId,
        chatId: identity.chatId,
        userLabel: identity.userLabel,
        walletAddress: identity.walletAddress,
      });
    } catch (error) {
      sendJson(response, 409, { error: error.message });
      return;
    }

    try {
      await telegram("sendMessage", {
        chat_id: identity.chatId,
        text:
          `Wallet linked to your Telegram account:\n${identity.walletAddress}\n\n` +
          "This proves wallet ownership only. It does not authorize or initiate payments or transactions.",
        reply_markup: getMainMenu(),
        disable_web_page_preview: true,
      });
    } catch (error) {
      logError("Wallet link notification", error);
    }
    sendJson(response, 200, { ok: true });
    return;
  }

  response.writeHead(404, {
    "content-type": "text/plain; charset=utf-8",
    "x-content-type-options": "nosniff",
  });
  response.end("Not found");
}

async function startWebServer() {
  const port = Number(process.env.PORT || 5000);
  httpServer = createServer((request, response) => {
    handleHttpRequest(request, response).catch((error) => {
      logError("Web request", error);
      if (!response.headersSent) {
        sendJson(response, error.statusCode || 400, { error: error.message || "Request failed." });
      } else {
        response.destroy();
      }
    });
  });

  await new Promise((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(port, "0.0.0.0", () => {
      httpServer.off("error", reject);
      console.log(`Wallet sign-in page listening on port ${port}`);
      resolve();
    });
  });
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
        await handleCallbackQuery(query);
      }
    } catch (error) {
      logError("Telegram polling", error);
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
}

async function main() {
  await Promise.all([loadOrderStore(), loadWalletUsers()]);
  await startWebServer();
  await telegram("deleteWebhook", { drop_pending_updates: false });
  const bot = await telegram("getMe");
  console.log(`Telegram bot connected: @${bot.username}`);
  console.log(`Admin notifications: ${adminChatId ? "enabled" : "disabled"}`);
  console.log("Listening for Telegram messages and wallet sign-in...");
  await poll();
}

function shutdown() {
  if (httpServer?.listening) {
    httpServer.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  } else {
    process.exit(0);
  }
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

main().catch((error) => {
  logError("Startup", error);
  process.exit(1);
});