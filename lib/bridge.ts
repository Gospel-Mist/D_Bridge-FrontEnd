import { type Address, type Hex, isAddress, parseUnits, stringToHex } from "viem";

/**
 * Address of the deployed StellarBridge contract (Sepolia), from
 * NEXT_PUBLIC_ETH_BRIDGE_ADDRESS. Undefined when unset or malformed so the UI
 * can explain what is missing instead of sending to a placeholder.
 */
export function getBridgeAddress(): Address | undefined {
  const raw = process.env.NEXT_PUBLIC_ETH_BRIDGE_ADDRESS;
  return raw && isAddress(raw) ? raw : undefined;
}

/**
 * A Stellar account address is "G" + 55 base32 characters (56 total). This is a
 * shape check only — the contract and relayer enforce the same shape, and
 * checksum validation is tracked separately.
 */
const STELLAR_G_ADDRESS = /^G[A-Z2-7]{55}$/;

export function isStellarAddressShape(value: string): boolean {
  return STELLAR_G_ADDRESS.test(value);
}

/**
 * Encode a G-address as the 56 raw bytes StellarBridge.deposit expects
 * (the ASCII/UTF-8 bytes of the address string).
 */
export function encodeStellarRecipient(address: string): Hex {
  if (!isStellarAddressShape(address)) {
    throw new Error("Invalid Stellar address: expected 56 characters starting with G");
  }
  return stringToHex(address);
}

const UINT64_MAX = BigInt("18446744073709551615"); // 2^64 - 1

/**
 * Per-deposit nonce. The contract only requires that a sender never reuses a
 * nonce, so combine the millisecond clock with a random 0–9999 suffix. That is
 * unique in practice and always fits in a uint64 (~1.7e12 * 1e4 ≈ 1.7e16).
 */
export function newDepositNonce(now: number = Date.now(), random: () => number = Math.random): bigint {
  const nonce = BigInt(now) * BigInt(10000) + BigInt(Math.floor(random() * 10000));
  if (nonce > UINT64_MAX) throw new Error("nonce overflow");
  return nonce;
}

/**
 * Parse a user-entered decimal amount into base units for a token with
 * `decimals`. Returns undefined for anything that is not a plain positive
 * decimal, or that has more fractional digits than the token supports (viem's
 * parseUnits would silently round those). No exponent notation, no sign.
 */
export function parseTokenAmount(value: string, decimals: number): bigint | undefined {
  const trimmed = value.trim();
  if (!/^(\d+\.?\d*|\.\d+)$/.test(trimmed)) return undefined;
  const fraction = trimmed.split(".")[1] ?? "";
  if (fraction.length > decimals) return undefined;
  const parsed = parseUnits(trimmed, decimals);
  return parsed > BigInt(0) ? parsed : undefined;
}
