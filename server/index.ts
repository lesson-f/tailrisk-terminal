import { createApp } from './app.js';
import { getApiConfig } from './coingecko.js';
import { getSolanaRpcUrl } from './solana.js';

const app = createApp();
const PORT = Number(process.env.PORT || '3001');

app.listen(PORT, () => {
  const cfg = getApiConfig();
  console.log(
    `[TailRisk API] Listening on http://localhost:${PORT} | CoinGecko Tier: ${cfg.tier.toUpperCase()} | Solana RPC: ${getSolanaRpcUrl()}`,
  );
});
