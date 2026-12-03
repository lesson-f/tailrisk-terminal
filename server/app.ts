import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import {
  getApiConfig,
  getMarketBenchmark,
  getPoolByAddress,
  getPoolOhlcv,
  getPoolTrades,
  getTokenTopPools,
  getTrendingSolanaPools,
  searchSolanaPools,
} from './coingecko.js';
import { auditSplMint, getSolanaRpcUrl, inspectSolanaWalletRisk } from './solana.js';
import { registerSolanaActions } from './actions.js';
import { computePoolRisk, simulateExecutionCurve } from '../shared/quant.js';

export function createApp(): express.Express {
  const app = express();
  app.use(cors());
  app.use(express.json());

  // Spec-compliant Solana Actions / Dialect Blinks endpoints
  registerSolanaActions(app);

  app.get('/api/health', async (_req, res) => {
    const cfg = getApiConfig();
    try {
      const benchmark = await getMarketBenchmark();
      res.json({
        status: 'ok',
        dataTier: cfg.tier,
        hasApiKey: cfg.hasKey,
        solanaRpc: getSolanaRpcUrl(),
        benchmark,
      });
    } catch (err) {
      res.json({
        status: 'degraded',
        dataTier: cfg.tier,
        hasApiKey: cfg.hasKey,
        solanaRpc: getSolanaRpcUrl(),
        error: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  });

  app.get('/api/pools/trending', async (_req, res) => {
    try {
      const result = await getTrendingSolanaPools(1);
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to load trending pools' });
    }
  });

  app.get('/api/pools/search', async (req, res) => {
    try {
      const q = String(req.query.q || '');
      const result = await searchSolanaPools(q);
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Search failed' });
    }
  });

  app.get('/api/pools/:address/bundle', async (req, res) => {
    const address = req.params.address.trim();
    const timeframe = (['hour', 'day', 'minute'].includes(String(req.query.timeframe))
      ? String(req.query.timeframe)
      : 'hour') as 'hour' | 'day' | 'minute';
    const limit = Math.min(336, Math.max(24, Number(req.query.limit || '168')));
    const aggregate = Math.max(1, Math.min(15, Number(req.query.aggregate || '1')));

    try {
      const poolRes = await getPoolByAddress(address);
      const pool = poolRes.pool;

      const [ohlcvRes, tradesRes, compPoolsRes, mintAudit] = await Promise.all([
        getPoolOhlcv(address, timeframe, aggregate, limit),
        getPoolTrades(address).catch(() => ({
          trades: [],
          provenance: poolRes.provenance,
        })),
        getTokenTopPools(pool.baseToken.address).catch(() => ({
          pools: [pool],
          provenance: poolRes.provenance,
        })),
        auditSplMint(pool.baseToken.address),
      ]);

      const riskAudit = computePoolRisk(pool, tradesRes.trades, mintAudit);
      const defaultExecution = simulateExecutionCurve(pool.reserveUsd, pool.estimatedFeeBps, 100);

      res.json({
        pool,
        candles: ohlcvRes.candles,
        trades: tradesRes.trades.slice(0, 120),
        comparablePools: compPoolsRes.pools.slice(0, 10),
        mintAudit,
        riskAudit,
        defaultExecution,
        provenance: {
          pool: poolRes.provenance,
          ohlcv: ohlcvRes.provenance,
          trades: tradesRes.provenance,
          comparablePools: compPoolsRes.provenance,
        },
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to load pool analytics bundle',
      });
    }
  });

  app.get('/api/wallet/:address', async (req, res) => {
    try {
      const report = await inspectSolanaWalletRisk(req.params.address);
      res.json(report);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Wallet inspection failed';
      const status = msg.includes('Invalid Solana') ? 400 : 502;
      res.status(status).json({ error: msg });
    }
  });

  // Serve production Vite build when present (Render / Railway / Docker / local npm start)
  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path === '/actions.json') return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}
