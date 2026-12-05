import {
  Address,
  BASE_FEE,
  Contract,
  StrKey,
  Transaction,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  xdr,
} from "@stellar/stellar-sdk";
import { Buffer } from "buffer";
import { hexToBytes, isAddress } from "viem";

export type StellarConfig = {
  rpcUrl: string;
  networkPassphrase: string;
  bridgeContractId: string;
  tokenDecimals: number;
};

const DEFAULT_RPC_URL = "https://soroban-testnet.stellar.org";
const DEFAULT_PASSPHRASE = "Test SDF Network ; September 2015";

/**
 * Read the public Stellar settings. Returns undefined when the bridge contract
 * id is unset or malformed so the UI can explain what is missing; the RPC URL,
 * passphrase and decimals default to Stellar testnet / 7 decimals.
 */
export function getStellarConfig(): StellarConfig | undefined {
  const bridgeContractId = process.env.NEXT_PUBLIC_STELLAR_BRIDGE_CONTRACT_ID;
  if (!bridgeContractId || !StrKey.isValidContract(bridgeContractId)) return undefined;

  const decimals = Number(process.env.NEXT_PUBLIC_STELLAR_TOKEN_DECIMALS ?? "7");
  return {
    rpcUrl: process.env.NEXT_PUBLIC_STELLAR_RPC_URL || DEFAULT_RPC_URL,
    networkPassphrase: process.env.NEXT_PUBLIC_STELLAR_NETWORK_PASSPHRASE || DEFAULT_PASSPHRASE,
    bridgeContractId,
    tokenDecimals: Number.isInteger(decimals) && decimals >= 0 ? decimals : 7,
  };
}

/**
 * The 20 raw bytes of an Ethereum address. The Soroban contract rejects any other
 * length, so validate first. Mixed-case input must carry a valid checksum.
 */
export function ethRecipientBytes(address: string): Uint8Array {
  if (!isAddress(address)) throw new Error("Invalid Ethereum address");
  return hexToBytes(address);
}

/** The slice of the Soroban RPC server the deposit flow uses (easy to fake in tests). */
export interface SorobanServer {
  getAccount(address: string): Promise<ConstructorParameters<typeof TransactionBuilder>[0]>;
  prepareTransaction(tx: Transaction): Promise<Transaction>;
  sendTransaction(tx: Transaction): Promise<{ status: string; hash: string }>;
  getTransaction(hash: string): Promise<{ status: string }>;
}

export function createSorobanServer(cfg: StellarConfig): SorobanServer {
  return new rpc.Server(cfg.rpcUrl, {
    allowHttp: cfg.rpcUrl.startsWith("http://"),
  }) as unknown as SorobanServer;
}

/** stellar.expert link for a transaction on the configured network. */
export function stellarExplorerTxUrl(cfg: StellarConfig, hash: string): string {
  const net = cfg.networkPassphrase.startsWith("Public Global") ? "public" : "testnet";
  return `https://stellar.expert/explorer/${net}/tx/${hash}`;
}

export type DepositParams = {
  /** Stellar G-address of the depositor (also the transaction source). */
  from: string;
  /** Amount in the token's base units (e.g. 7 decimals). */
  amount: bigint;
  /** 0x-prefixed Ethereum recipient. */
  ethRecipient: string;
  nonce: bigint;
};

/**
 * Build and simulate a `deposit(from, amount, eth_recipient, nonce)` call on
 * the bridge, returning the prepared transaction XDR ready for the wallet to
 * sign. Simulation failures (insufficient balance, bad recipient, ...) throw
 * with the contract's message.
 */
export async function buildDepositXdr(
  server: SorobanServer,
  cfg: StellarConfig,
  params: DepositParams
): Promise<string> {
  const account = await server.getAccount(params.from);
  const built = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: cfg.networkPassphrase,
  })
    .addOperation(
      new Contract(cfg.bridgeContractId).call(
        "deposit",
        new Address(params.from).toScVal(),
        nativeToScVal(params.amount, { type: "i128" }),
        xdr.ScVal.scvBytes(Buffer.from(ethRecipientBytes(params.ethRecipient))),
        nativeToScVal(params.nonce, { type: "u64" })
      )
    )
    .setTimeout(120)
    .build();

  const prepared = await server.prepareTransaction(built);
  return prepared.toXDR();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Submit a signed transaction and wait for it to be included. Returns the
 * transaction hash on success; throws if the network rejects it, it fails
 * on-chain, or it is not confirmed in time.
 */
export async function submitSignedXdr(
  server: SorobanServer,
  cfg: StellarConfig,
  signedXdr: string,
  opts: { pollMs?: number; maxPolls?: number } = {}
): Promise<string> {
  const tx = TransactionBuilder.fromXDR(signedXdr, cfg.networkPassphrase) as Transaction;
  const sent = await server.sendTransaction(tx);
  if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
    throw new Error(`Stellar network rejected the transaction (${sent.status})`);
  }

  const pollMs = opts.pollMs ?? 1500;
  for (let i = 0; i < (opts.maxPolls ?? 40); i++) {
    const res = await server.getTransaction(sent.hash);
    if (res.status === "SUCCESS") return sent.hash;
    if (res.status === "FAILED") throw new Error(`Transaction ${sent.hash} failed on-chain`);
    await sleep(pollMs); // NOT_FOUND: still pending
  }
  throw new Error(`Transaction ${sent.hash} was not confirmed in time`);
}
