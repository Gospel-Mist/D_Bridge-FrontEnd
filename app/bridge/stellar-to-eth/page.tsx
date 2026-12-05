"use client";

import { useState } from "react";
import { getNetworkDetails, signTransaction } from "@stellar/freighter-api";
import { isAddress } from "viem";
import { FreighterButton } from "@/components/FreighterButton";
import { Navbar } from "@/components/Navbar";
import { newDepositNonce, parseTokenAmount } from "@/lib/bridge";
import {
  buildDepositXdr,
  createSorobanServer,
  getStellarConfig,
  stellarExplorerTxUrl,
  submitSignedXdr,
} from "@/lib/stellar";

type Status = "idle" | "preparing" | "signing" | "submitting" | "done" | "error";

const STATUS_LABEL: Record<Status, string> = {
  idle: "Deposit & Bridge",
  preparing: "Preparing transaction…",
  signing: "Confirm in Freighter…",
  submitting: "Submitting…",
  done: "Deposit & Bridge",
  error: "Deposit & Bridge",
};

export default function StellarToEthPage() {
  const cfg = getStellarConfig();

  const [address, setAddress] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [ethRecipient, setEthRecipient] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);

  const parsedAmount = cfg ? parseTokenAmount(amount, cfg.tokenDecimals) : undefined;
  const busy = status === "preparing" || status === "signing" || status === "submitting";

  const blocker = (() => {
    if (!cfg) return "Bridge contract is not configured (set NEXT_PUBLIC_STELLAR_BRIDGE_CONTRACT_ID).";
    if (!address) return "Connect your Freighter wallet first.";
    if (!amount) return "Enter an amount.";
    if (parsedAmount === undefined)
      return `Enter a positive amount with at most ${cfg.tokenDecimals} decimal places.`;
    if (!isAddress(ethRecipient)) return "Enter a valid Ethereum address (0x…, 42 characters).";
    return null;
  })();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (blocker || busy || !cfg || !address || parsedAmount === undefined) return;

    setError(null);
    setTxHash(null);
    try {
      setStatus("preparing");
      const net = await getNetworkDetails();
      if (net.error) throw new Error(net.error.message ?? "Could not read Freighter's network");
      if (net.networkPassphrase !== cfg.networkPassphrase) {
        throw new Error(
          `Freighter is on "${net.network}". Switch it to the network this bridge uses.`
        );
      }

      const server = createSorobanServer(cfg);
      const xdr = await buildDepositXdr(server, cfg, {
        from: address,
        amount: parsedAmount,
        ethRecipient,
        nonce: newDepositNonce(),
      });

      setStatus("signing");
      const signed = await signTransaction(xdr, {
        networkPassphrase: cfg.networkPassphrase,
        address,
      });
      if (signed.error) throw new Error(signed.error.message ?? "Signing was cancelled");

      setStatus("submitting");
      setTxHash(await submitSignedXdr(server, cfg, signed.signedTxXdr));
      setStatus("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setStatus("error");
    }
  }

  function reset() {
    setStatus("idle");
    setError(null);
    setTxHash(null);
    setAmount("");
  }

  return (
    <>
      <Navbar />
      <main className="max-w-lg mx-auto px-6 py-16">
        <h1 className="text-2xl font-bold mb-2">Stellar → ETH</h1>
        <p className="text-gray-500 text-sm mb-8">
          Lock a SEP-41 token on Stellar. The relayer will release the
          equivalent ERC-20 token to your Ethereum address.
        </p>

        <div className="flex items-center gap-3 mb-8">
          <span className="text-sm text-gray-600">Stellar wallet:</span>
          <FreighterButton onAddressChange={setAddress} />
        </div>

        {status === "done" && txHash && cfg ? (
          <div role="status" className="flex flex-col items-start gap-3 text-sm">
            <p className="font-medium text-green-700">
              Deposit confirmed. The relayer will release your tokens on Ethereum shortly.
            </p>
            <a
              className="font-mono underline break-all"
              href={stellarExplorerTxUrl(cfg, txHash)}
              target="_blank"
              rel="noreferrer"
            >
              {txHash}
            </a>
            <button
              type="button"
              onClick={reset}
              className="mt-2 px-4 py-2 rounded-lg border border-gray-300 hover:bg-gray-50"
            >
              Make another deposit
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Amount</label>
              <input
                type="text"
                inputMode="decimal"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full border rounded-lg px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Ethereum Recipient Address</label>
              <input
                type="text"
                placeholder="0x..."
                value={ethRecipient}
                onChange={(e) => setEthRecipient(e.target.value.trim())}
                className="w-full border rounded-lg px-3 py-2 text-sm font-mono"
                required
              />
            </div>

            {blocker && !busy && <p className="text-xs text-gray-500">{blocker}</p>}
            {error && (
              <p role="alert" className="text-xs text-red-600 break-words">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={!!blocker || busy}
              className="mt-2 w-full bg-black text-white py-3 rounded-xl hover:bg-gray-800 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {STATUS_LABEL[status]}
            </button>
          </form>
        )}
      </main>
    </>
  );
}
