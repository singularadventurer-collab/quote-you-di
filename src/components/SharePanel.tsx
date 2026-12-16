/**
 * 编辑页「客户分享」面板（ux.md §5.7）：
 * - draft / share=null：生成分享链接（POST /api/quotes/:id/share，幂等）
 * - shared：只读链接 + 复制 / 打开客户页 + 已查看 N 次
 * - accepted：已确认、确认时间；复制链接升为主操作
 */

import { useRef, useState } from 'react';
import type { Quote, ShareInfo } from '../../shared/types.js';
import { api } from '../lib/api.js';
import { formatDateTime } from '../lib/format.js';
import { StatusBadge } from './Badge.js';
import { AlertIcon } from './Icon.js';
import { Spinner } from './Feedback.js';
import { useToast } from './Toast.js';

type SharePanelProps = {
  quote: Quote;
  onShareChange: (share: ShareInfo) => void;
};

export function SharePanel({ quote, onShareChange }: SharePanelProps) {
  const { showToast } = useToast();
  const linkRef = useRef<HTMLInputElement>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const accepted = quote.status === 'accepted';
  const share = quote.share;
  const shareUrl = share ? `${window.location.origin}${share.urlPath}` : '';

  async function handleGenerate() {
    if (generating) return;
    setGenerating(true);
    setError(null);
    try {
      const created = await api.createShare(quote.id);
      onShareChange(created);
      showToast('分享链接已生成');
    } catch {
      setError('生成分享链接失败，请重试。');
    } finally {
      setGenerating(false);
    }
  }

  async function handleCopy() {
    if (!shareUrl) return;
    try {
      if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
        throw new Error('clipboard unavailable');
      }
      await navigator.clipboard.writeText(shareUrl);
      showToast('链接已复制');
    } catch {
      const input = linkRef.current;
      if (input) {
        input.focus();
        input.select();
      }
      showToast('复制失败，请手动选择链接复制');
    }
  }

  return (
    <section className="share-panel" aria-labelledby="share-panel-title">
      <h2 className="share-panel__title" id="share-panel-title">
        客户分享
      </h2>
      <p className="share-panel__desc">
        生成一条不可猜的链接。客户打开后只能看到报价明细与总价，看不到你的成本、工时、利润和目标时薪。
      </p>

      {!share ? (
        <div className="share-panel__empty">
          <p className="share-panel__empty-title">还没有客户分享链接</p>
          <p className="share-panel__hint">生成后，客户打开链接就能看懂报价并在线确认。</p>
          <button
            type="button"
            className="btn btn--secondary share-panel__generate"
            onClick={handleGenerate}
            disabled={generating}
            aria-busy={generating || undefined}
          >
            {generating ? (
              <>
                <Spinner />
                生成中…
              </>
            ) : (
              '生成分享链接'
            )}
          </button>
          {error ? (
            <p className="share-panel__error" role="alert">
              <AlertIcon size={14} className="share-panel__error-icon" />
              <span>{error}</span>
            </p>
          ) : null}
        </div>
      ) : (
        <>
          <div className="share-panel__status">
            <StatusBadge status={quote.status} />
            {accepted && share.acceptedAt ? (
              <span className="share-panel__accepted">
                客户已于 {formatDateTime(share.acceptedAt)} 确认
              </span>
            ) : null}
          </div>

          <div className="share-panel__link-block">
            <label className="field__label" htmlFor="share-link">
              客户报价链接
            </label>
            <input
              id="share-link"
              ref={linkRef}
              className="share-link"
              type="text"
              readOnly
              value={shareUrl}
              onFocus={(event) => event.currentTarget.select()}
              onClick={(event) => event.currentTarget.select()}
            />
            <p className="share-panel__views">
              已查看 {share.viewCount} 次 · 打开链接即计 1 次，含你本人预览
            </p>
          </div>

          <div className="share-panel__actions">
            <button
              type="button"
              className={`btn ${accepted ? 'btn--primary' : 'btn--secondary'} share-panel__copy`}
              onClick={handleCopy}
            >
              复制链接
            </button>
            <a
              className="btn btn--secondary share-panel__open"
              href={share.urlPath}
              target="_blank"
              rel="noopener noreferrer"
            >
              打开客户页
            </a>
          </div>
        </>
      )}

      <p className="share-panel__privacy">拿到链接的人都能查看这份报价，请只发给你的客户。</p>
      {share && error ? (
        <p className="share-panel__error" role="alert">
          <AlertIcon size={14} className="share-panel__error-icon" />
          <span>{error}</span>
        </p>
      ) : null}
    </section>
  );
}
