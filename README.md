# TailRisk Terminal

**Solana Long-Tail Liquidity, CLMM LP Stress-Test, Slippage-Aware Backtester & Treasury Exit-Risk Terminal**

- **Live Demo:** https://tailrisk-terminal.netlify.app
- **Demo Video (2:52):** https://youtu.be/k9_SCGwVDi8
- **Solana Actions Manifest (Blink):** https://tailrisk-terminal.netlify.app/actions.json
- **Public Repository:** https://github.com/lesson-f/tailrisk-terminal

> Built for the **Superteam Earn × CoinGecko "Long Tail" Hackathon — Trading & Financial Markets Track** (Dec 1–15, 2026).  
> **Market & Onchain Pool Data by [CoinGecko API](https://www.coingecko.com/en/api).**

---

## Why TailRisk Terminal?

Traders, liquidity providers, and DAO treasuries on Solana constantly lose money to **invisible tail risks** that standard price charts hide:
1. **Headline LP APRs ignore Impermanent Loss and out-of-range downtime** on Raydium CLMM / Orca Whirlpool / Meteora pools.
2. **Paper strategy backtests ignore size-dependent AMM price impact**, making thin long-tail pools look profitable until real execution wipes out the edge.
3. **Tokenized assets & long-tail SPL tokens carry hidden on-chain risks** (active SPL Mint/Freeze authority, thin exit liquidity, anomalous MEV swaps).

**TailRisk Terminal** turns live **CoinGecko Onchain API** data and **Solana Mainnet RPC** state into four auditable, zero-hype quantitative workflows where **every assumption is visible and every number is mathematically reproducible**:

1. **CLMM & Full-Range LP Stress-Test + Cross-DEX Pool Comparator** — Replays real historical CoinGecko pool OHLCV candles through exact constant-product ($x \cdot y = k$) and concentrated-liquidity ($[P_{\text{low}}, P_{\text{high}}]$) equations, accruing fees *only* during active in-range price overlap and comparing Net LP Equity vs. Ex-Fee LP vs. 50/50 HODL.
2. **Execution Size Price-Impact Curve & Solana Action (Blink) Pre-Trade Guard** — Models baseline AMM and stressed CLMM price impact from `$500` to `$250,000`, calculates the closed-form **Max Safe Order Size** for your slippage budget, audits live pool orderflow (300 recent on-chain swaps), and exposes a spec-compliant **Solana Actions / Dialect Blink** endpoint (`/actions.json`, `/api/actions/risk-check`).
3. **Survivorship-Honest, Slippage-Aware Strategy Backtester** — Runs causal EMA Crossover, RSI Mean-Reversion, and Donchian Breakout + Trailing Stop rules on real Solana pool OHLCV history, plotting **Gross (Paper) Equity vs. Net Executable Equity** after DEX fees, size-dependent AMM slippage, and Solana priority fees — plus 1-click JSON Audit Log export.
4. **Solana Wallet & DAO Treasury Exit-Liquidity Auditor** — Connects Phantom/Solflare or inspects any public Solana wallet/multisig address via live Mainnet RPC (both SPL Token & Token-2022 programs), prices holdings in batch via CoinGecko Onchain API, and calculates **HHI concentration**, **weighted exit slippage (bps)**, and **estimated full-exit liquidation loss**.

---

## Screenshots

| LP Stress-Test & Cross-DEX Comparator | Execution Slippage & Solana Blink Guard |
| :---: | :---: |
| ![LP Stress-Test](docs/screenshots/01-lp-planner.png) | ![Execution & Blink Guard](docs/screenshots/02-execution-guard.png) |

| Slippage-Aware Backtester | Solana Wallet / Treasury Exit-Risk |
| :---: | :---: |
| ![Slippage-Aware Backtester](docs/screenshots/03-backtester.png) | ![Wallet Exit Risk](docs/screenshots/04-wallet-risk.png) |

---

## How CoinGecko API is Used

TailRisk Terminal routes all CoinGecko requests through a unified server-side client ([`server/coingecko.ts`](server/coingecko.ts)) with TTL caching, in-flight request deduplication, rate-limit backoff, and explicit data provenance timestamps.

- **Zero-config Public Onchain Mode (default):** Works immediately out of the box with no API key required so judges can run the app in one command and inspect live Solana data.
- **Complimentary Analyst / Pro Mode:** Set `COINGECKO_API_KEY` and `COINGECKO_API_TIER=pro` in `.env` to seamlessly switch to `https://pro-api.coingecko.com/api/v3/onchain/...` (`x-cg-pro-api-key`) for 500 RPM throughput and extended historical depth.

| Feature | CoinGecko Endpoint Pattern (Pro / Public Onchain) | Purpose |
| :--- | :--- | :--- |
| Live Market Benchmark | `/simple/price?ids=solana,usd-coin` | Live SOL & USDC spot price + 24h delta |
| Solana Pool Scanner | `/onchain/networks/solana/trending_pools` | Live trending Solana pools (crypto & tokenized RWAs) |
| Pool & Token Search | `/onchain/search/pools?network=solana&query=...` | Search any Solana symbol, pool address, or RWA ticker |
| Pool Metadata & Reserves | `/onchain/networks/solana/pools/{address}` | Real-time TVL, FDV, volume, 24h txns, pool age |
| Cross-DEX Comparator | `/onchain/networks/solana/tokens/{address}/pools` | Compare Raydium, Orca, Meteora & PumpSwap pools side-by-side |
| LP Stress-Test & Backtester | `/onchain/networks/solana/pools/{address}/ohlcv/{timeframe}` | Real historical hourly (7D) & daily (90D) pool OHLCV candles |
| Orderflow & Anomaly Audit | `/onchain/networks/solana/pools/{address}/trades` | Up to 300 recent on-chain swaps (buy/sell ratio, P95 size, anomalous flags) |
| Wallet / Treasury Valuation | `/onchain/simple/networks/solana/token_price/{addresses}` | Batch USD pricing of SPL & Token-2022 holdings |

All market and pool views visibly credit **Data by CoinGecko API** in accordance with the [CoinGecko Attribution Guide](https://brand.coingecko.com/resources/attribution-guide).

---

## How Solana is Used

1. **Live SPL Mint & Freeze Authority Verification (`server/solana.ts`)** — For every inspected pool, the backend calls Solana Mainnet RPC `getAccountInfo` (`jsonParsed`) on the base token mint to verify on-chain `mintAuthority`, `freezeAuthority`, `decimals`, and total supply — flagging active freeze/mint authorities directly in the Pool Risk Score.
2. **Native Wallet & Token-2022 Treasury Reader (`server/solana.ts`, `src/components/WalletRiskTab.tsx`)** — Connects Phantom / Solflare browser wallets or reads any public Solana address using `getBalance` and `getParsedTokenAccountsByOwner` across both **SPL Token** (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`) and **Token-2022** (`TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb`) programs.
3. **Spec-Compliant Solana Actions / Dialect Blinks (`server/actions.ts`)** — Exposes `GET /actions.json`, `GET /api/actions/risk-check?pool=<address>`, and `POST /api/actions/risk-check` with official Solana Actions CORS headers (`X-Action-Version: 2.1.3`, `X-Blockchain-Ids: solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`), returning a live pre-trade slippage verdict and Jupiter swap route link.

---

## Quick Start (Judges — Runs in < 60 Seconds)

### Prerequisites
- Node.js 20+ (tested on Node v24.14.1)

### 1. Install & Configure
```bash
git clone https://github.com/lesson-f/tailrisk-terminal.git
cd tailrisk-terminal
npm install
cp .env.example .env
```
> **Note:** You do **not** need to add an API key to run and verify every feature. To use your CoinGecko Analyst/Pro key, paste it into `.env` (`COINGECKO_API_KEY=...`, `COINGECKO_API_TIER=pro`). **Never commit `.env`.**

### 2. Run Unit Tests (Financial Mathematics & Invariants)
```bash
npm test
```
Verifies exact CPMM impermanent loss identities ($\text{IL}(r) = \frac{2\sqrt{r}}{1+r} - 1$), CLMM out-of-range zero-fee invariants, closed-form max safe order sizing, slippage-aware backtest cost attribution, SPL risk scoring, and HHI concentration math.

### 3. Start Full-Stack Terminal (API + UI)
```bash
npm run dev
```
- Frontend UI: `http://localhost:5173`
- Backend API & Solana Actions: `http://localhost:3001`
  - Test Solana Actions manifest: `curl http://localhost:3001/actions.json`

### 4. Production Build & Single-Process Start
```bash
npm run build
npm start
```
Serves both the Express API and the compiled frontend on `http://localhost:3001`.

---

## Quantitative Formulas & Transparency

- **CPMM Impermanent Loss:** $\text{IL}(r) = \frac{2\sqrt{r}}{1 + r} - 1$ where $r = P_t / P_0$.
- **CLMM Virtual Liquidity & Capital Efficiency:** For $P_a < P_0 < P_b$ with $s = \sqrt{P}$,
  $$L = \frac{V_0}{2s_0 - \frac{P_0}{s_b} - s_a}, \qquad E = \frac{L}{V_0 / (2s_0)}$$
  Fees accrue per candle proportionally to the candle's exact overlap with $[P_a, P_b]$ and bounded competing-LP share $\frac{V_0 \cdot E}{\text{TVL} \cdot E_{\text{avg}} + V_0 \cdot E}$.
- **Closed-Form Max Safe Order Size:** Given net price-impact budget $I_{\max} = \max(0, B - \text{fee}) / 10000$ and one-side depth $R_{\text{eff}}$,
  $$Q_{\max} = R_{\text{eff}} \cdot \frac{I_{\max}}{1 - I_{\max}}$$

---

## License

MIT
