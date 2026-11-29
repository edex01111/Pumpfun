import assert from "node:assert/strict";
import test from "node:test";
import {
  decimalToUnits,
  getPaymentInstructionKeyboard,
  paymentNetworks,
} from "../payment-verification.js";

test("USD stablecoin amounts convert exactly to base units", () => {
  assert.equal(decimalToUnits("1600.00", 6), 1_600_000_000n);
  assert.equal(decimalToUnits("0.000000001", 9), 1n);
  assert.throws(() => decimalToUnits("1.0000001", 6));
  assert.throws(() => decimalToUnits("-1", 6));
});

test("supported payment networks contain the configured recipient and expected assets", () => {
  assert.equal(paymentNetworks.solana.recipient, "31pmmd4qZkdtGiVdX8bUzneccTPLG3qiFqiCXFx7JxkB");
  assert.equal(paymentNetworks.solana.stablecoin.symbol, "USDC");
  assert.equal(paymentNetworks.ethereum.stablecoin.symbol, "USDC");
  assert.equal(paymentNetworks.base.stablecoin.symbol, "USDC");
  assert.equal(paymentNetworks.robinhood.stablecoin, undefined);
  assert.equal(paymentNetworks.bsc.native.symbol, "BNB");
});

test("payment instructions copy only the selected network address", () => {
  const keyboard = getPaymentInstructionKeyboard({
    id: "ORDER1",
    quote: {
      networkKey: "solana",
      recipient: paymentNetworks.solana.recipient,
    },
  });
  const buttons = keyboard.inline_keyboard.flat();
  const copyButton = buttons.find((button) => button.copy_text);
  assert.equal(copyButton.copy_text.text, paymentNetworks.solana.recipient);
  assert.equal(buttons.filter((button) => button.copy_text).length, 1);
});
