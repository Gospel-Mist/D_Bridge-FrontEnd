import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Stellar → ETH",
  description: "Lock SEP-41 tokens on Stellar and receive ERC-20 tokens on Ethereum",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}