const solanaUsdcMint = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const transferTopic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

export const paymentNetworks = {
  solana: {
    label: "Solana",
    dexChainId: "solana",
    recipient: "31pmmd4qZkdtGiVdX8bUzneccTPLG3qiFqiCXFx7JxkB",
    rpcUrl: process.env.SOLANA_RPC_URL || "https://api.mainnet.solana.com",
    native: {
      symbol: "SOL",
      decimals: 9,
      priceToken: "So11111111111111111111111111111111111111112",
    },
    stablecoin: { symbol: "USDC", address: solanaUsdcMint, decimals: 6 },
    confirmationLabel: "finalized",
  },
  ethereum: {
    label: "Ethereum",
    dexChainId: "ethereum",
    chainId: 1,
    recipient: "0xD28479c3cFbc30421C69C477a36E048Ae68fE12d",
    rpcUrl: process.env.ETHEREUM_RPC_URL || "https://ethereum-rpc.publicnode.com",
    native: {
      symbol: "ETH",
      decimals: 18,
      priceToken: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
    },
    stablecoin: {
      symbol: "USDC",
      address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      decimals: 6,
    },
    confirmations: 12,
  },
  base: {
    label: "Base",
    dexChainId: "base",
    chainId: 8453,
    recipient: "0xD28479c3cFbc30421C69C477a36E048Ae68fE12d",
    rpcUrl: process.env.BASE_RPC_URL || "https://base-rpc.publicnode.com",
    native: {
      symbol: "ETH",
      decimals: 18,
      priceToken: "0x4200000000000000000000000000000000000006",
    },
    stablecoin: {
      symbol: "USDC",
      address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
      decimals: 6,
    },
    confirmations: 10,
  },
  robinhood: {
    label: "Robinhood Chain",
    dexChainId: "robinhood",
    chainId: 4663,
    recipient: "0xD28479c3cFbc30421C69C477a36E048Ae68fE12d",
    rpcUrl: process.env.ROBINHOOD_RPC_URL || "https://rpc.mainnet.chain.robinhood.com",
    native: {
      symbol: "ETH",
      decimals: 18,
      priceToken: "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73",
    },
    confirmations: 10,
  },
  bsc: {
    label: "BNB Smart Chain",
    dexChainId: "bsc",
    chainId: 56,
    recipient: "0xD28479c3cFbc30421C69C477a36E048Ae68fE12d",
    rpcUrl: process.env.BSC_RPC_URL || "https://bsc-rpc.publicnode.com",
    native: {
      symbol: "BNB",
      decimals: 18,
      priceToken: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
    },
    confirmations: 15,
  },
};

export function getPaymentMethodsKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: "Solana · USDC", callback_data: "pay:solana:usdc" },
        { text: "Solana · SOL", callback_data: "pay:solana:native" },
      ],
      [
        { text: "Ethereum · USDC", callback_data: "pay:ethereum:usdc" },
        { text: "Ethereum · ETH", callback_data: "pay:ethereum:native" },
      ],
      [
        { text: "Base · USDC", callback_data: "pay:base:usdc" },
        { text: "Base · ETH", callback_data: "pay:base:native" },
      ],
      [
        { text: "Robinhood · ETH", callback_data: "pay:robinhood:native" },
        { text: "BSC · BNB", callback_data: "pay:bsc:native" },
      ],
      [{ text: "✖ Cancel order", callback_data: "order:cancel" }],
    ],
  };
}

export function getPaymentInstructionKeyboard(order) {
  const network = paymentNetworks[order.quote.networkKey];
  const address = order.quote.recipient || network?.recipient;
  if (!network || !address) throw new Error("Payment address configuration is missing.");

  return {
    inline_keyboard: [
      [{ text: `📋 Copy ${network.label} address`, copy_text: { text: address } }],
      [{ text: "🔄 Refresh quote", callback_data: `quote:refresh:${order.id}` }],
      [{ text: "✖ Cancel order", callback_data: "order:cancel" }],
    ],
  };
}

export function decimalToUnits(value, decimals) {
  const raw = String(value);
  if (!/^\d+(\.\d+)?$/.test(raw)) throw new Error("Invalid decimal amount.");
  const [whole, fraction = ""] = raw.split(".");
  if (fraction.length > decimals) throw new Error("Amount has too many decimal places.");
  return BigInt(whole) * 10n ** BigInt(decimals) +
    BigInt((fraction + "0".repeat(decimals)).slice(0, decimals) || "0");
}

function formatDecimal(value, decimals) {
  const factor = 10 ** decimals;
  const roundedUp = Math.ceil((value - Number.EPSILON) * factor) / factor;
  return roundedUp.toFixed(decimals).replace(/\.?0+$/, "");
}

async function fetchJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  const payload = await response.json();
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return payload;
}

async function jsonRpc(network, method, params) {
  const response = await fetch(network.rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(12000),
  });
  const payload = await response.json();
  if (!response.ok || payload.error) {
    throw new Error(payload.error?.message || `RPC HTTP ${response.status}`);
  }
  return payload.result;
}

async function nativeUsdPrice(networkKey, network) {
  const payload = await fetchJson(
    `https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(network.native.priceToken)}`,
  );
  const pair = (payload.pairs || [])
    .filter((candidate) => candidate.chainId === network.dexChainId && Number(candidate.priceUsd) > 0)
    .sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0))[0];
  if (!pair) throw new Error(`Could not get a live ${network.native.symbol}/USD price.`);
  return Number(pair.priceUsd);
}

export async function createPaymentQuote(order, networkKey, assetType) {
  const network = paymentNetworks[networkKey];
  if (!network) throw new Error("Unsupported payment network.");
  const createdAt = Date.now();
  if (assetType === "usdc" && !network.stablecoin) {
    throw new Error(`USDC is not configured for ${network.label}. Choose its native coin instead.`);
  }

  if (assetType === "usdc") {
    return {
      networkKey,
      assetType,
      symbol: "USDC",
      amount: Number(order.priceUsd).toFixed(2),
      usdPrice: 1,
      recipient: network.recipient,
      createdAt,
      expiresAt: createdAt + 2 * 60 * 60 * 1000,
    };
  }

  const usdPrice = await nativeUsdPrice(networkKey, network);
  const amount = formatDecimal(order.priceUsd / usdPrice, Math.min(network.native.decimals, 8));
  return {
    networkKey,
    assetType,
    symbol: network.native.symbol,
    amount,
    usdPrice,
    recipient: network.recipient,
    createdAt,
    expiresAt: createdAt + 15 * 60 * 1000,
  };
}

function amountMeetsTarget(received, required) {
  return received >= required;
}

async function verifyEvm(order, network) {
  const txHash = order.submittedTx;
  if (!/^0x[a-fA-F0-9]{64}$/.test(txHash)) {
    return { status: "invalid", message: "That does not look like a valid EVM transaction hash." };
  }

  const [rpcChainId, tx, receipt] = await Promise.all([
    jsonRpc(network, "eth_chainId", []),
    jsonRpc(network, "eth_getTransactionByHash", [txHash]),
    jsonRpc(network, "eth_getTransactionReceipt", [txHash]),
  ]);
  if (Number(BigInt(rpcChainId)) !== network.chainId) {
    throw new Error(`The configured RPC endpoint is not connected to ${network.label}.`);
  }
  if (!tx || !receipt || !tx.blockNumber || !receipt.blockNumber) {
    return { status: "pending", message: "Transaction not found or not yet mined. Try again shortly." };
  }
  if (receipt.status !== "0x1") {
    return { status: "invalid", message: "That transaction failed on-chain." };
  }

  const [headHex, block] = await Promise.all([
    jsonRpc(network, "eth_blockNumber", []),
    jsonRpc(network, "eth_getBlockByNumber", [tx.blockNumber, false]),
  ]);
  const confirmations = Number(BigInt(headHex) - BigInt(tx.blockNumber) + 1n);
  if (confirmations < network.confirmations) {
    return {
      status: "pending",
      message: `Waiting for confirmations (${confirmations}/${network.confirmations}). Submit the same hash again later.`,
    };
  }

  const blockTime = Number(BigInt(block.timestamp)) * 1000;
  if (blockTime < order.quote.createdAt || blockTime > order.quote.expiresAt) {
    return {
      status: "expired",
      message: "The payment was mined outside the quote window. Contact the admin before sending another payment.",
    };
  }

  if (order.quote.assetType === "native") {
    if (tx.to?.toLowerCase() !== network.recipient.toLowerCase()) {
      return { status: "invalid", message: "The transaction recipient does not match this order's payment address." };
    }
    const required = decimalToUnits(order.quote.amount, network.native.decimals);
    if (!amountMeetsTarget(BigInt(tx.value), required)) {
      return { status: "invalid", message: `The payment amount is below ${order.quote.amount} ${order.quote.symbol}.` };
    }
  } else {
    const expectedRecipientTopic =
      `0x${network.recipient.toLowerCase().replace(/^0x/, "").padStart(64, "0")}`;
    const expectedAmount = decimalToUnits(order.quote.amount, network.stablecoin.decimals);
    const matches = receipt.logs.some((log) => {
      if (log.address?.toLowerCase() !== network.stablecoin.address.toLowerCase()) return false;
      if (log.topics?.[0]?.toLowerCase() !== transferTopic) return false;
      if (log.topics?.[2]?.toLowerCase() !== expectedRecipientTopic) return false;
      return BigInt(log.data || "0x0") >= expectedAmount;
    });
    if (!matches) {
      return {
        status: "invalid",
        message: `No matching ${network.stablecoin.symbol} transfer to this order address was found.`,
      };
    }
  }

  return { status: "paid", reference: `${order.quote.networkKey}:${txHash.toLowerCase()}` };
}

function tokenBalanceMap(entries, mint) {
  const balances = new Map();
  for (const item of entries || []) {
    if (item.mint !== mint || item.owner !== paymentNetworks.solana.recipient) continue;
    const key = String(item.accountIndex);
    balances.set(key, (balances.get(key) || 0n) + BigInt(item.uiTokenAmount?.amount || "0"));
  }
  return balances;
}

async function verifySolana(order, network) {
  const signature = order.submittedTx;
  if (!/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(signature)) {
    return { status: "invalid", message: "That does not look like a valid Solana transaction signature." };
  }

  const statusPayload = await jsonRpc(network, "getSignatureStatuses", [
    [signature],
    { searchTransactionHistory: true },
  ]);
  const status = statusPayload?.value?.[0];
  if (!status) return { status: "pending", message: "Transaction not found yet. Try again shortly." };
  if (status.err) return { status: "invalid", message: "That transaction failed on Solana." };
  if (status.confirmationStatus !== "finalized") {
    return { status: "pending", message: "Waiting for Solana finality. Submit the same signature again later." };
  }

  const transaction = await jsonRpc(network, "getTransaction", [
    signature,
    { encoding: "jsonParsed", commitment: "finalized", maxSupportedTransactionVersion: 0 },
  ]);
  if (!transaction?.meta || !transaction.transaction?.message) {
    return { status: "pending", message: "Transaction details are not indexed yet. Try again shortly." };
  }
  if (transaction.meta.err) return { status: "invalid", message: "That transaction failed on Solana." };

  const blockTime = Number(transaction.blockTime || 0) * 1000;
  if (!blockTime || blockTime < order.quote.createdAt || blockTime > order.quote.expiresAt) {
    return {
      status: "expired",
      message: "The payment was finalized outside the quote window. Contact the admin before sending another payment.",
    };
  }

  let received = 0n;
  if (order.quote.assetType === "native") {
    const keys = transaction.transaction.message.accountKeys || [];
    const index = keys.findIndex((key) =>
      (typeof key === "string" ? key : key.pubkey) === network.recipient,
    );
    if (index >= 0) {
      received = BigInt(transaction.meta.postBalances[index] || 0) -
        BigInt(transaction.meta.preBalances[index] || 0);
    }
    const required = decimalToUnits(order.quote.amount, network.native.decimals);
    if (received < required) {
      return {
        status: "invalid",
        message: `The transaction did not transfer at least ${order.quote.amount} ${order.quote.symbol} to this wallet.`,
      };
    }
  } else {
    const pre = tokenBalanceMap(transaction.meta.preTokenBalances, network.stablecoin.address);
    const post = tokenBalanceMap(transaction.meta.postTokenBalances, network.stablecoin.address);
    for (const [accountIndex, postAmount] of post) {
      received += postAmount - (pre.get(accountIndex) || 0n);
    }
    const required = decimalToUnits(order.quote.amount, network.stablecoin.decimals);
    if (received < required) {
      return {
        status: "invalid",
        message: `No matching USDC transfer of at least ${order.quote.amount} USDC was found.`,
      };
    }
  }

  return { status: "paid", reference: `solana:${signature}` };
}

export async function verifyOrderPayment(order, usedTransactions) {
  const network = paymentNetworks[order.quote.networkKey];
  if (!network) throw new Error("Payment network configuration is missing.");
  const reference =
    order.quote.networkKey === "solana"
      ? `solana:${order.submittedTx}`
      : `${order.quote.networkKey}:${order.submittedTx.toLowerCase()}`;
  if (usedTransactions.has(reference)) {
    return { status: "invalid", message: "This transaction has already been applied to another order." };
  }
  return order.quote.networkKey === "solana"
    ? verifySolana(order, network)
    : verifyEvm(order, network);
}
