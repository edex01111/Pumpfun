const statusNode = document.querySelector("#status");
const walletNode = document.querySelector("#wallet");
const connectButton = document.querySelector("#connect-button");
const returnLink = document.querySelector("#return-link");
const loginLink = new URLSearchParams(window.location.search).get("link");

function setStatus(message, kind = "") {
  statusNode.textContent = message;
  statusNode.className = `status ${kind}`.trim();
}

function toBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function postJson(path, payload) {
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Sign-in request failed.");
  return result;
}

function getSolanaProvider() {
  return window.phantom?.solana || window.solana || null;
}

async function connectWallet() {
  if (!loginLink) {
    setStatus("Open this page from the Connect Wallet button in your Telegram bot.", "error");
    return;
  }

  const provider = getSolanaProvider();
  if (!provider?.connect || !provider?.signMessage) {
    setStatus("No compatible Solana browser wallet was found. Open this link in a wallet-compatible browser.", "error");
    return;
  }

  connectButton.disabled = true;
  setStatus("Approve the wallet connection, then review the sign-in message. Do not approve a transaction.");
  try {
    const connection = await provider.connect();
    const publicKey = connection.publicKey?.toString() || provider.publicKey?.toString();
    if (!publicKey) throw new Error("The wallet did not provide a public address.");

    const challenge = await postJson("/api/wallet/challenge", { linkToken: loginLink, publicKey });
    const signed = await provider.signMessage(new TextEncoder().encode(challenge.message), "utf8");
    const signature = signed.signature || signed;
    if (!(signature instanceof Uint8Array) && !ArrayBuffer.isView(signature)) {
      throw new Error("The wallet returned an unsupported signature format.");
    }

    await postJson("/api/wallet/verify", {
      linkToken: loginLink,
      publicKey,
      signature: toBase64(new Uint8Array(signature)),
    });

    history.replaceState(null, "", window.location.pathname);
    walletNode.textContent = `Connected wallet: ${publicKey}`;
    walletNode.hidden = false;
    returnLink.hidden = false;
    connectButton.hidden = true;
    setStatus("Wallet linked to your Telegram account. You can return to the bot.", "success");
  } catch (error) {
    setStatus(error.message || "Wallet sign-in failed. Request a fresh link from the bot.", "error");
  } finally {
    connectButton.disabled = false;
  }
}

connectButton.addEventListener("click", connectWallet);

if (!loginLink) {
  connectButton.disabled = true;
  setStatus("Open this page from the Connect Wallet button in your Telegram bot.", "error");
}
