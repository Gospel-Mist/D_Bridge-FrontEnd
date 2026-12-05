import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ETH → Stellar",
  description: "Lock ERC-20 tokens on Ethereum and receive SEP-41 tokens on Stellar",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}