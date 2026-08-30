import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";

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
const paymentAddresses = {
  solana: "G5TmLSjif3u69ZVwLALW9AmZL82EjBc9qx2P6Cb1AdG",
  evm: "0x82CeC249f8F276bCF911cadCF83C93Bb025E37bE",
};
const welcomeImageUrl = new URL(
  "./attached_assets/IMG_4405_1788051902828.jpeg",
  import.meta.url,
);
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
const serviceKeyboard = {
  inline_keyboard: [
    [{ text: "🔥 Trending (DEXs + Padre + GMGN)", callback_data: "service_trending" }],
    [
      { text: "💣 Volume Boost", callback_data: "service_volume" },
      { text: "⚡ Bump Booster", callback_data: "service_bump" },
    ],
    [
      { text: "🌱 Organic Make", callback_data: "service_organic" },
      { text: "⛽ Holder Booster", callback_data: "service_holder" },
    ],
    [
      { text: "📊 Smart Sell", callback_data: "service_smart_sell" },
      { text: "🔥 Reaction Booster", callback_data: "service_reaction" },
    ],
    [
      { text: "📕 Active Orders", callback_data: "service_orders" },
      { text: "🧑‍🤝‍🧑 Referral", callback_data: "service_referral" },
    ],
    [
      { text: "🪙 Token Info", url: tokenInfoUrl },
      { text: "🛒 Order Token Info", url: tokenInfoOrderUrl },
    ],
  ],
};
const serviceDescriptions = {
  service_trending: "🔥 Trending selected.\n\nTell us your token address and preferred network to continue.",
  service_volume: "💣 Volume Boost selected.\n\nTell us your token address and preferred network to continue.",
  service_bump: "⚡ Bump Booster selected.\n\nTell us your token address and preferred network to continue.",
  service_organic: "🌱 Organic Make selected.\n\nTell us your token address and preferred network to continue.",
  service_holder: "⛽ Holder Booster selected.\n\nTell us your token address and preferred network to continue.",
  service_smart_sell: "📊 Smart Sell selected.\n\nTell us your token address and preferred network to continue.",
  service_reaction: "🔥 Reaction Booster selected.\n\nTell us your token address and preferred network to continue.",
  service_orders: "📕 Active Orders selected.\n\nYour active orders will appear here once an order is created.",
  service_referral: "🧑‍🤝‍🧑 Referral selected.\n\nReferral details will be available after your first order.",
};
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

async function sendWelcome(chatId) {
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append(
    "photo",
    new Blob([await readFile(welcomeImageUrl)], { type: "image/jpeg" }),
    "welcome-menu.jpg",
  );
  form.append("caption", welcomeMessage);
  form.append("reply_markup", JSON.stringify(serviceKeyboard));

  const response = await fetch(`${telegramApi}/sendPhoto`, {
    method: "POST",
    body: form,
  });
  const payload = await response.json();
  if (!response.ok || !payload.ok) {
    throw new Error(payload.description || `Telegram sendPhoto failed (${response.status})`);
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

async function handleText(message) {
  const chatId = message.chat.id;
  const text = message.text;
  const normalized = text.trim();
  if (!normalized) return;

  if (normalized === "/start") {
    await sendWelcome(chatId);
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