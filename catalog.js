export const packages = {
  everywhere: {
    id: "everywhere",
    serviceId: "trending",
    title: "Boost Everywhere",
    priceUsd: 1600,
  },
  dex_trending: {
    id: "dex_trending",
    serviceId: "trending",
    title: "DEX Screener Trending",
    priceUsd: 1200,
  },
  gecko_trending: {
    id: "gecko_trending",
    serviceId: "trending",
    title: "GeckoTerminal Trending",
    priceUsd: 200,
  },
  volume_iron: { id: "volume_iron", serviceId: "volume", title: "Iron", priceUsd: 300 },
  volume_bronze: { id: "volume_bronze", serviceId: "volume", title: "Bronze", priceUsd: 500 },
  volume_silver: { id: "volume_silver", serviceId: "volume", title: "Silver", priceUsd: 700 },
  volume_gold: { id: "volume_gold", serviceId: "volume", title: "Gold", priceUsd: 1000 },
  volume_platinum: { id: "volume_platinum", serviceId: "volume", title: "Platinum", priceUsd: 1500 },
  volume_diamond: { id: "volume_diamond", serviceId: "volume", title: "Diamond", priceUsd: 2500 },
  bump: { id: "bump", serviceId: "bump", title: "Bump Booster", priceUsd: 75 },
  organic: { id: "organic", serviceId: "organic", title: "Organic Make", priceUsd: 200 },
  holder: { id: "holder", serviceId: "holder", title: "Holder Booster", priceUsd: 250 },
  smart_sell: { id: "smart_sell", serviceId: "smart_sell", title: "Smart Sell", priceUsd: 150 },
  reaction: { id: "reaction", serviceId: "reaction", title: "Reaction Booster", priceUsd: 75 },
};

const mainMenu = {
  inline_keyboard: [
    [{ text: "🔥 Trending (DEXs + Padre + GMGN)", callback_data: "menu:trending" }],
    [
      { text: "💣 Volume Boost", callback_data: "menu:volume" },
      { text: "⚡ Bump Booster", callback_data: "menu:bump" },
    ],
    [
      { text: "🌱 Organic Make", callback_data: "menu:organic" },
      { text: "⛽ Holder Booster", callback_data: "menu:holder" },
    ],
    [
      { text: "📊 Smart Sell", callback_data: "menu:smart_sell" },
      { text: "🔥 Reaction Booster", callback_data: "menu:reaction" },
    ],
    [
      { text: "📕 Active Orders", callback_data: "menu:orders" },
      { text: "🧑‍🤝‍🧑 Referral", callback_data: "menu:referral" },
    ],
    [{ text: "🔐 Link Wallet (Optional)", callback_data: "auth:connect" }],
    [
      { text: "🪙 Token Info — from $299", url: "https://marketplace.dexscreener.com/product/token-info/order" },
    ],
  ],
};

const menuContent = {
  trending: {
    text:
      "🔥 Trending on Base\n\n" +
      "Boost your token across the screeners and wallets traders watch. Pay from your bot wallet in stablecoin, or convert at the live rate.\n\n" +
      "🚀 BOOST EVERYWHERE — $1,600\n" +
      "All 3 boosts below in one tap.\n\n" +
      "🔥 DEX Screener Trending — from $1,200\n" +
      "Put your token on DEX Screener's trending list — the first place traders look for what is moving.\n\n" +
      "🦎 GeckoTerminal Trending — from $200\n" +
      "Push your pool up GeckoTerminal's trending page and search.",
    keyboard: {
      inline_keyboard: [
        [{ text: "🚀 BOOST EVERYWHERE — $1,600", callback_data: "buy:everywhere" }],
        [{ text: "🔥 DEX Screener Trending — $1,200", callback_data: "buy:dex_trending" }],
        [{ text: "🦎 GeckoTerminal Trending — $200", callback_data: "buy:gecko_trending" }],
        [
          { text: "🔄 Refresh", callback_data: "menu:trending" },
          { text: "⬅️ Back", callback_data: "menu:main" },
        ],
      ],
    },
  },
  volume: {
    text: "⚡ Trending Tier Packages\n\nBoost your token to King of Hill.",
    keyboard: {
      inline_keyboard: [
        [
          { text: "⛓️ Iron — $300", callback_data: "buy:volume_iron" },
          { text: "🥉 Bronze — $500", callback_data: "buy:volume_bronze" },
        ],
        [
          { text: "🥈 Silver — $700", callback_data: "buy:volume_silver" },
          { text: "🥇 Gold — $1,000", callback_data: "buy:volume_gold" },
        ],
        [
          { text: "💎 Platinum — $1,500", callback_data: "buy:volume_platinum" },
          { text: "👑 Diamond — $2,500", callback_data: "buy:volume_diamond" },
        ],
        [{ text: "⬅️ Back", callback_data: "menu:main" }],
      ],
    },
  },
  bump: {
    text: "⚡ Bump Booster\n\nBump campaign package — $75 USD.",
    packageId: "bump",
  },
  organic: {
    text: "🌱 Organic Make\n\nOrganic promotion package — $200 USD.",
    packageId: "organic",
  },
  holder: {
    text: "⛽ Holder Booster\n\nHolder engagement package — $250 USD.",
    packageId: "holder",
  },
  smart_sell: {
    text: "📊 Smart Sell\n\nSmart Sell campaign setup — $150 USD.",
    packageId: "smart_sell",
  },
  reaction: {
    text: "🔥 Reaction Booster\n\nReaction campaign package — $75 USD.",
    packageId: "reaction",
  },
  orders: {
    text: "📕 Active Orders\n\nUse /orders to check your recent order status.",
    keyboard: { inline_keyboard: [[{ text: "⬅️ Back", callback_data: "menu:main" }]] },
  },
  referral: {
    text: "🧑‍🤝‍🧑 Referral\n\nReferral information is available from the admin.",
    keyboard: { inline_keyboard: [[{ text: "⬅️ Back", callback_data: "menu:main" }]] },
  },
};

export function formatUsd(amount) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function getMainMenu() {
  return mainMenu;
}

export function getServiceMenu(serviceId) {
  const item = menuContent[serviceId];
  if (!item) return null;
  if (item.keyboard) return item;
  if (item.packageId) {
    const product = packages[item.packageId];
    return {
      text: item.text,
      keyboard: {
        inline_keyboard: [
          [{ text: `🛒 Order — ${formatUsd(product.priceUsd)} USD`, callback_data: `buy:${product.id}` }],
          [{ text: "⬅️ Back", callback_data: "menu:main" }],
        ],
      },
    };
  }
  return {
    text: item.text,
    keyboard: {
      inline_keyboard: [
        [{ text: "⬅️ Back", callback_data: "menu:main" }],
      ],
    },
  };
}
