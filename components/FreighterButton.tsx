"use client";

import { useState } from "react";
import { isConnected, requestAccess } from "@stellar/freighter-api";

export function FreighterButton({
  onAddressChange,
}: {
  /** Called with the connected address once Freighter grants access. */
  onAddressChange?: (address: string) => void;
}) {
  const [stellarAddress, setStellarAddress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function connect() {
    setError(null);
    try {
      const status = await isConnected();
      if (status.error || !status.isConnected) {
        setError("Freighter not found. Install the extension and try again.");
        return;
      }
      const access = await requestAccess();
      if (access.error) {
        setError(access.error.message ?? "Freighter access was denied.");
        return;
      }
      setStellarAddress(access.address);
      onAddressChange?.(access.address);
    } catch {
      setError("Could not reach Freighter. Is the extension enabled?");
    }
  }

  if (stellarAddress) {
    return (
      <span className="text-sm font-mono bg-gray-100 px-3 py-1 rounded-full">
        {stellarAddress.slice(0, 6)}…{stellarAddress.slice(-4)}
      </span>
    );
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        onClick={connect}
        className="text-sm px-4 py-2 rounded-lg border border-gray-300 hover:bg-gray-50"
      >
        Connect Freighter
      </button>
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
