"use client";

import { useEffect, useMemo, useState } from "react";
import {
  useAccount,
  useReadContract,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { sepolia } from "wagmi/chains";
import { isAddress } from "viem";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { Navbar } from "@/components/Navbar";
import { bridgeAbi, erc20Abi } from "@/lib/abi";
import {
  encodeStellarRecipient,
  getBridgeAddress,
  isStellarAddressShape,
  newDepositNonce,
  parseTokenAmount,
} from "@/lib/bridge";

function errorMessage(err: unknown): string {
  const e = err as { shortMessage?: string; message?: string };
  return e.shortMessage ?? e.message ?? "Something went wrong";
}

export default function EthToStellarPage() {
  const { address: account, isConnected } = useAccount();
  const bridge = getBridgeAddress();

  const [token, setToken] = useState("");
  const [amount, setAmount] = useState("");
  const [stellarRecipient, setStellarRecipient] = useState("");

  const tokenAddress = isAddress(token) ? token : undefined;
  const recipientValid = isStellarAddressShape(stellarRecipient);

  // ── Chain reads ────────────────────────────────────────────────────────────
  const { data: decimals } = useReadContract({
    address: tokenAddress,
    abi: erc20Abi,
    functionName: "decimals",
    query: { enabled: !!tokenAddress },
  });
  const { data: symbol } = useReadContract({
    address: tokenAddress,
    abi: erc20Abi,
    functionName: "symbol",
    query: { enabled: !!tokenAddress },
  });
  const { data: supported } = useReadContract({
    address: bridge,
    abi: bridgeAbi,
    functionName: "supportedTokens",
    args: tokenAddress ? [tokenAddress] : undefined,
    query: { enabled: !!bridge && !!tokenAddress },
  });
  const { data: allowance, refetch: refetchAllowance } = useReadContract({
    address: tokenAddress,
    abi: erc20Abi,
    functionName: "allowance",
    args: account && bridge ? [account, bridge] : undefined,
    query: { enabled: !!tokenAddress && !!account && !!bridge },
  });

  const parsedAmount = useMemo(
    () => (decimals === undefined ? undefined : parseTokenAmount(amount, decimals)),
    [amount, decimals]
  );
  const needsApproval =
    parsedAmount !== undefined && allowance !== undefined && allowance < parsedAmount;

  // ── Transactions ───────────────────────────────────────────────────────────
  const approveTx = useWriteContract();
  const approveReceipt = useWaitForTransactionReceipt({ hash: approveTx.data });
  const depositTx = useWriteContract();
  const depositReceipt = useWaitForTransactionReceipt({ hash: depositTx.data });

  // Re-read the allowance once the approval is mined so the button flips to "Deposit".
  const approveMined = approveReceipt.data?.status === "success";
  useEffect(() => {
    if (approveMined) void refetchAllowance();
  }, [approveMined, refetchAllowance]);

  const approving = approveTx.isPending || approveReceipt.isLoading;
  const depositing = depositTx.isPending || depositReceipt.isLoading;
  const busy = approving || depositing;

  const blocker = (() => {
    if (!bridge) return "Bridge address is not configured (set NEXT_PUBLIC_ETH_BRIDGE_ADDRESS).";
    if (!tokenAddress) return token ? "Enter a valid ERC-20 token address." : "Enter an ERC-20 token address.";
    if (supported === false) return "This token is not supported by the bridge.";
    if (decimals === undefined || supported === undefined) return "Reading token details…";
    if (!amount) return "Enter an amount.";
    if (parsedAmount === undefined)
      return `Enter a positive amount with at most ${decimals} decimal places.`;
    if (!recipientValid) return "Enter a valid Stellar address (56 characters, starts with G).";
    return null;
  })();

  function handleApprove() {
    if (!tokenAddress || !bridge || parsedAmount === undefined) return;
    approveTx.writeContract({
      address: tokenAddress,
      abi: erc20Abi,
      functionName: "approve",
      args: [bridge, parsedAmount], // exact amount, not an unlimited allowance
      chainId: sepolia.id,
    });
  }

  function handleDeposit() {
    if (!tokenAddress || !bridge || parsedAmount === undefined) return;
    depositTx.writeContract({
      address: bridge,
      abi: bridgeAbi,
      functionName: "deposit",
      args: [tokenAddress, parsedAmount, encodeStellarRecipient(stellarRecipient), newDepositNonce()],
      chainId: sepolia.id,
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (blocker || busy) return;
    if (needsApproval) handleApprove();
    else handleDeposit();
  }

  function reset() {
    approveTx.reset();
    depositTx.reset();
    setAmount("");
  }

  // A mined-but-reverted transaction still resolves the receipt query, so check
  // the receipt's own status rather than the query's isSuccess.
  const approveReverted = approveReceipt.data?.status === "reverted";
  const depositReverted = depositReceipt.data?.status === "reverted";
  const error =
    approveTx.error ??
    approveReceipt.error ??
    depositTx.error ??
    depositReceipt.error ??
    (approveReverted ? new Error("The approval transaction reverted on-chain.") : undefined) ??
    (depositReverted ? new Error("The deposit transaction reverted on-chain.") : undefined);
  const done = depositReceipt.data?.status === "success";

  const buttonLabel = approving
    ? "Approving…"
    : depositing
      ? "Depositing…"
      : needsApproval
        ? `Approve ${symbol ?? "token"}`
        : "Deposit & Bridge";

  return (
    <>
      <Navbar />
      <main className="max-w-lg mx-auto px-6 py-16">
        <h1 className="text-2xl font-bold mb-2">ETH → Stellar</h1>
        <p className="text-gray-500 text-sm mb-8">
          Lock an ERC-20 token on Ethereum. The relayer will release the
          equivalent SEP-41 token to your Stellar address.
        </p>

        {!isConnected ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-gray-600">Connect your Ethereum wallet to continue.</p>
            <ConnectButton />
          </div>
        ) : done ? (
          <div role="status" className="flex flex-col items-start gap-3 text-sm">
            <p className="font-medium text-green-700">
              Deposit confirmed. The relayer will release your tokens on Stellar shortly.
            </p>
            <a
              className="font-mono underline break-all"
              href={`https://sepolia.etherscan.io/tx/${depositTx.data}`}
              target="_blank"
              rel="noreferrer"
            >
              {depositTx.data}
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
              <label className="block text-sm font-medium mb-1">ERC-20 Token Address</label>
              <input
                type="text"
                placeholder="0x..."
                value={token}
                onChange={(e) => setToken(e.target.value.trim())}
                className="w-full border rounded-lg px-3 py-2 text-sm font-mono"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">
                Amount{symbol ? ` (${symbol})` : ""}
              </label>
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
              <label className="block text-sm font-medium mb-1">Stellar Recipient Address</label>
              <input
                type="text"
                placeholder="G..."
                value={stellarRecipient}
                onChange={(e) => setStellarRecipient(e.target.value.trim())}
                className="w-full border rounded-lg px-3 py-2 text-sm font-mono"
                required
              />
            </div>

            {blocker && !busy && <p className="text-xs text-gray-500">{blocker}</p>}
            {needsApproval && !blocker && !busy && (
              <p className="text-xs text-gray-500">
                Step 1 of 2: approve the bridge to move exactly this amount, then deposit.
              </p>
            )}
            {error && (
              <p role="alert" className="text-xs text-red-600 break-words">
                {errorMessage(error)}
              </p>
            )}

            <button
              type="submit"
              disabled={!!blocker || busy}
              className="mt-2 w-full bg-black text-white py-3 rounded-xl hover:bg-gray-800 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {buttonLabel}
            </button>
          </form>
        )}
      </main>
    </>
  );
}
