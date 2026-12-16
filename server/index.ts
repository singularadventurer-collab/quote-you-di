/**
 * 唯一进程入口：读 env → openDb（PRAGMA + 幂等 DDL）→ seed → createApp → listen。
 * 默认 127.0.0.1:8787；数据默认 data/quote-you-di.sqlite（相对 cwd）。
 */

import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { DEFAULT_DB_PATH, openDb, seedIfNeeded } from './db.js';

function readEnv(name: string, fallback: string): string {
  const value = process.env[name];
  return value === undefined || value.trim() === '' ? fallback : value;
}

function main(): void {
  // 可选：加载 cwd 下的 .env（不存在则忽略；已存在的环境变量优先于 .env）
  try {
    process.loadEnvFile('.env');
  } catch {
    // 没有 .env 属正常情况
  }

  const rawPort = readEnv('PORT', '8787');
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(`[fatal] 非法 PORT: ${rawPort}`);
    process.exit(1);
  }
  const host = readEnv('HOST', '127.0.0.1');
  const dbPath = readEnv('DB_PATH', DEFAULT_DB_PATH);
  const seedEnabled = readEnv('SEED_DEMO', '1') !== '0';

  let db;
  try {
    db = openDb(dbPath);
  } catch (err) {
    console.error(`[fatal] 无法打开数据库：${err instanceof Error ? err.message : '未知错误'}`);
    process.exit(1);
  }

  const seed = seedIfNeeded(db, { enabled: seedEnabled });
  const app = createApp(db);

  const server = app.listen(port, host, () => {
    const address = server.address();
    const actualPort =
      typeof address === 'object' && address !== null ? (address as AddressInfo).port : port;
    console.log(
      `[server] 报价有底已启动 http://${host}:${actualPort}（数据库：${dbPath}；本次写入种子 ${seed.inserted} 条）`,
    );
  });

  server.on('error', (err: Error) => {
    console.error(`[fatal] HTTP 服务启动失败：${err.message}`);
    try {
      db.close();
    } catch {
      // ignore close failure
    }
    process.exit(1);
  });

  let closing = false;
  const shutdown = (signal: string): void => {
    if (closing) return;
    closing = true;
    console.log(`[server] 收到 ${signal}，正在关闭…`);
    server.close(() => {
      try {
        db.close();
      } catch {
        // ignore close failure
      }
      process.exit(0);
    });
    server.closeIdleConnections?.();
    // 兜底：3 秒内没关干净也退出
    setTimeout(() => process.exit(0), 3000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main();
