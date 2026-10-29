const tokenNetworks = {
  solana: { label: "Solana", dexChainId: "solana", addressType: "solana" },
  ethereum: { label: "Ethereum", dexChainId: "ethereum", addressType: "evm" },
  base: { label: "Base", dexChainId: "base", addressType: "evm" },
  robinhood: { label: "Robinhood Chain", dexChainId: "robinhood", addressType: "evm" },
  bsc: { label: "BNB Smart Chain", dexChainId: "bsc", addressType: "evm" },
};

export function getTokenNetworkOptions() {
  return {
    inline_keyboard: [
      [
        { text: "Solana", callback_data: "token_net:solana" },
        { text: "Ethereum", callback_data: "token_net:ethereum" },
      ],
      [
        { text: "Base", callback_data: "token_net:base" },
        { text: "Robinhood", callback_data: "token_net:robinhood" },
        { text: "BSC", callback_data: "token_net:bsc" },
      ],
      [{ text: "✖ Cancel order", callback_data: "order:cancel" }],
    ],
  };
}

export function getPaymentNetworkName(networkKey) {
  return tokenNetworks[networkKey]?.label || networkKey;
}

export function validateTokenAddress(address, networkKey) {
  const network = tokenNetworks[networkKey];
  if (!network) return false;
  if (network.addressType === "evm") return /^0x[a-fA-F0-9]{40}$/.test(address);
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address);
}

async function fetchJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(`Token data service returned HTTP ${response.status}`);
  }
  return payload;
}

export async function lookupToken(address, networkKey) {
  const network = tokenNetworks[networkKey];
  if (!network) throw new Error("Choose a supported token network.");

  const payload = await fetchJson(
    `https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(address)}`,
  );
  const pairs = Array.isArray(payload.pairs) ? payload.pairs : [];
  const matchingPairs = pairs.filter((pair) => {
    if (pair.chainId !== network.dexChainId) return false;
    const baseAddress = pair.baseToken?.address?.toLowerCase();
    const quoteAddress = pair.quoteToken?.address?.toLowerCase();
    return baseAddress === address.toLowerCase() || quoteAddress === address.toLowerCase();
  });
  matchingPairs.sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0));
  const pair = matchingPairs[0];
  if (!pair) {
    throw new Error(
      `No DEX Screener pair was found for that address on ${network.label}. Check the network and address, then try again.`,
    );
  }

  const token =
    pair.baseToken?.address?.toLowerCase() === address.toLowerCase()
      ? pair.baseToken
      : pair.quoteToken;
  return {
    networkKey,
    networkLabel: network.label,
    address,
    name: token.name || "Unknown token",
    symbol: token.symbol || "Unknown",
    pairAddress: pair.pairAddress || null,
    dexName: pair.dexId || "Unknown DEX",
    pairUrl: pair.url || null,
    priceUsd: pair.priceUsd ? Number(pair.priceUsd) : null,
    liquidityUsd: pair.liquidity?.usd ? Number(pair.liquidity.usd) : null,
    marketCapUsd: pair.marketCap ? Number(pair.marketCap) : null,
    fdvUsd: pair.fdv ? Number(pair.fdv) : null,
    baseToken: pair.baseToken,
    quoteToken: pair.quoteToken,
  };
}

export function formatTokenDetails(token) {
  const money = (value) =>
    value === null || value === undefined || !Number.isFinite(value)
      ? "Not available"
      : new Intl.NumberFormat("en-US", {
          style: "currency",
          currency: "USD",
          maximumFractionDigits: value < 1 ? 8 : 2,
        }).format(value);

  return (
    `Token found on ${token.networkLabel}\n\n` +
    `Name: ${token.name}\n` +
    `Symbol: ${token.symbol}\n` +
    `Contract/mint: ${token.address}\n` +
    `DEX: ${token.dexName}\n` +
    `Price: ${money(token.priceUsd)}\n` +
    `Liquidity: ${money(token.liquidityUsd)}\n` +
    `Market cap: ${money(token.marketCapUsd)}\n` +
    `FDV: ${money(token.fdvUsd)}` +
    (token.pairAddress ? `\nPair: ${token.pairAddress}` : "")
  );
}
