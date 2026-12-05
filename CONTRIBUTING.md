# Contributing to Stellar Bridge — Frontend

Thanks for your interest! This is the Next.js frontend for the
[Stellar Bridge](https://github.com/Gospel-Mist/D_Bridge).

## Quick start

```bash
cp .env.example .env.local   # fill in your keys
npm ci
npm run dev
```

## Before you open a PR

All of these must pass (CI runs lint and build):

```bash
npm run lint
npx tsc --noEmit
npm run build
```

## How to contribute

1. Pick an open issue and comment to say you're working on it.
2. Branch from `main`: `feat/<short-name>` or `fix/<short-name>`.
3. Keep PRs focused — one issue per PR, referencing it with `Closes #N`.
4. Fill in the PR template, including what you tested and how.

## Code standards

- TypeScript strict mode; no `any` without a short justification.
- Wallet and chain interactions live in `lib/`, not inline in pages.
- Validate user input (addresses, amounts) before sending any transaction.
- Never log or commit private keys, `.env*` files, or WalletConnect IDs.

## Commit style

```
<type>(<scope>): <short description>

Types: feat, fix, docs, test, refactor, chore, ci
```

## Questions?

Open a GitHub Discussion or comment on the issue.
