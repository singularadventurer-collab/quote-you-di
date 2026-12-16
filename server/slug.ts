/**
 * 分享 slug：128 bit 随机数 → 22 位 base64url（`[A-Za-z0-9_-]`），不可猜、不用自增 id。
 * 仅首次发布分享时生成；已有分享幂等不换 slug。
 */

import { randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export const SLUG_LENGTH = 22;
export const SLUG_PATTERN = /^[A-Za-z0-9_-]{22}$/;

/** `crypto.randomBytes(16).toString('base64url')`：恰为 22 个 `[A-Za-z0-9_-]` 字符。 */
export function generateSlug(): string {
  return randomBytes(16).toString('base64url');
}

/** 生成一个尚未出现在 shares.slug 中的随机 slug；极少见的冲突会重新生成。 */
export function generateUniqueSlug(db: DatabaseSync, maxAttempts = 8): string {
  const exists = db.prepare('SELECT 1 AS found FROM shares WHERE slug = ?');
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const slug = generateSlug();
    if (exists.get(slug) === undefined) return slug;
  }
  throw new Error('无法生成唯一的分享 slug');
}
