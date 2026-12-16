/**
 * 报价工作台 `/app`（ux.md §4）：统计账头 + 全部报价列表（账本行 / 移动卡片）+ 删除确认。
 * 加载骨架 ≠ 空状态 ≠ 错误面板；统计口径直接使用服务端 stats；删除后用 shared computeQuoteStats 重算。
 */

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { computeQuoteStats } from '../../shared/quote.js';
import type { Quote, QuoteStats } from '../../shared/types.js';
import { ApiRequestError, api } from '../lib/api.js';
import { useDocumentTitle } from '../lib/hooks.js';
import { fmtHourly, fmtMoney, fmtPercentFromBps, formatUpdatedAt } from '../lib/format.js';
import { SiteHeader } from '../components/SiteHeader.js';
import { HealthBadge, StatusBadge } from '../components/Badge.js';
import { ConfirmDialog } from '../components/ConfirmDialog.js';
import { useToast } from '../components/Toast.js';
import { AlertIcon, TrashIcon } from '../components/Icon.js';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; error: unknown }
  | { status: 'ready'; quotes: Quote[]; stats: QuoteStats };

function StatsSkeleton() {
  return (
    <div className="stats stats--skeleton" aria-hidden="true">
      {[0, 1, 2, 3].map((index) => (
        <div className="stat" key={index}>
          <span className="skeleton stat__sk-label" />
          <span className="skeleton stat__sk-value" />
          <span className="skeleton stat__sk-sub" />
        </div>
      ))}
    </div>
  );
}

function StatsPanel({
  stats,
  count,
  empty,
}: {
  stats: QuoteStats;
  count: number;
  empty: boolean;
}) {
  const cells = [
    {
      label: '总报价',
      value: empty ? '—' : fmtMoney(stats.totalQuoteCents),
      sub: empty ? '暂无报价' : `共 ${count} 份`,
    },
    {
      label: '平均真实时薪',
      value: empty ? '—' : fmtHourly(stats.averageTrueHourlyCents),
      sub: empty ? '暂无报价' : '各报价真实时薪的算术平均',
    },
    {
      label: '风险报价数',
      value: empty ? '—' : String(stats.riskyCount),
      sub: empty ? '暂无报价' : '偏紧 / 危险 / 亏损',
    },
    {
      label: '已确认数',
      value: empty ? '—' : String(stats.acceptedCount),
      sub: empty ? '暂无报价' : '客户已确认',
    },
  ];

  return (
    <dl className="stats" aria-label="报价统计">
      {cells.map((cell) => (
        <div className="stat" key={cell.label}>
          <dt className="stat__label">{cell.label}</dt>
          <dd className="stat__value num">{cell.value}</dd>
          <dd className="stat__sub">{cell.sub}</dd>
        </div>
      ))}
    </dl>
  );
}

function QuoteRow({ quote, onDelete }: { quote: Quote; onDelete: (quote: Quote) => void }) {
  return (
    <li className="quote-row">
      <div className="quote-row__identity">
        <Link to={`/app/quotes/${quote.id}`} className="quote-row__link" title={quote.title}>
          {quote.title}
        </Link>
        <span className="quote-row__updated">{formatUpdatedAt(quote.updatedAt)}</span>
      </div>

      <div className="quote-row__health">
        <HealthBadge level={quote.metrics.healthLevel} />
      </div>

      <div className="quote-row__total num">
        <span className="quote-row__cell-label">客户端总价</span>
        <span>{fmtMoney(quote.metrics.totalCents)}</span>
      </div>

      <div className="quote-row__hourly num">
        <span className="quote-row__cell-label">真实时薪</span>
        <span>{fmtHourly(quote.metrics.trueHourlyCents)}</span>
      </div>

      <div className="quote-row__margin num">
        <span className="quote-row__cell-label">利润率</span>
        <span>{fmtPercentFromBps(quote.metrics.profitMarginBps)}</span>
      </div>

      <div className="quote-row__status">
        <StatusBadge status={quote.status} />
      </div>

      <div className="quote-row__actions">
        <button
          type="button"
          className="btn btn--danger-ghost icon-btn quote-row__delete"
          onClick={() => onDelete(quote)}
          aria-label={`删除报价：${quote.title}`}
          title="删除报价"
        >
          <TrashIcon size={16} />
        </button>
      </div>
    </li>
  );
}

export function WorkbenchPage() {
  useDocumentTitle('报价工作台 · 报价有底');
  const { showToast } = useToast();

  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  const [deleteTarget, setDeleteTarget] = useState<Quote | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    api
      .getQuotes()
      .then((payload) => {
        if (cancelled) return;
        setState({ status: 'ready', quotes: payload.quotes, stats: payload.stats });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setState({ status: 'error', error });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  function retry() {
    setAttempt((value) => value + 1);
  }

  function openDelete(quote: Quote) {
    setDeleteTarget(quote);
    setDeleteError(null);
    setDeleting(false);
  }

  function closeDelete() {
    if (deleting) return;
    setDeleteTarget(null);
    setDeleteError(null);
  }

  function removeQuoteFromList(id: number) {
    setState((previous) => {
      if (previous.status !== 'ready') return previous;
      const quotes = previous.quotes.filter((quote) => quote.id !== id);
      return { status: 'ready', quotes, stats: computeQuoteStats(quotes) };
    });
  }

  async function confirmDelete() {
    const target = deleteTarget;
    if (!target || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.deleteQuote(target.id);
      removeQuoteFromList(target.id);
      setDeleteTarget(null);
      showToast('报价已删除');
    } catch (error) {
      if (error instanceof ApiRequestError && (error.status === 404 || error.code === 'QUOTE_NOT_FOUND')) {
        removeQuoteFromList(target.id);
        setDeleteTarget(null);
        showToast('这份报价已不存在，已从列表移除');
      } else {
        setDeleteError('删除失败，请重试。');
      }
    } finally {
      setDeleting(false);
    }
  }

  const ready = state.status === 'ready';
  const readyEmpty = ready && state.quotes.length === 0;

  return (
    <div className="page workbench-page">
      <SiteHeader variant="app" />

      <main id="main" className="container workbench-main">
        <div className="workbench-head">
          <div className="workbench-head__copy">
            <h1 className="workbench-title">报价工作台</h1>
            <p className="workbench-sub">看清每一单的真实时薪，别让辛苦活变成亏本单。</p>
          </div>
          <Link to="/app/new" className="btn btn--primary workbench-new">
            新建报价
          </Link>
        </div>

        {state.status === 'loading' ? (
          <div className="workbench-loading" aria-busy="true">
            <span className="sr-only" role="status">
              正在加载报价…
            </span>
            <StatsSkeleton />
            <div className="quote-panel quote-panel--skeleton" aria-hidden="true">
              <div className="quote-panel__bar">
                <span className="skeleton skeleton--bar-title" />
              </div>
              <div className="quote-skeleton">
                {[0, 1, 2].map((index) => (
                  <div className="quote-skeleton__row" key={index}>
                    <span className="skeleton skeleton--name" />
                    <span className="skeleton skeleton--badge" />
                    <span className="skeleton skeleton--num" />
                    <span className="skeleton skeleton--num" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {state.status === 'error' ? (
          <div className="panel-state panel-state--error">
            <AlertIcon size={28} className="panel-state__icon" />
            <h2 className="panel-state__title">报价加载失败</h2>
            <p className="panel-state__text">
              {state.error instanceof ApiRequestError && state.error.kind === 'timeout'
                ? '请求超时，请检查网络后重试。'
                : '请检查网络或本地服务是否在运行，然后重试。'}
            </p>
            <button type="button" className="btn btn--primary" onClick={retry}>
              重试
            </button>
          </div>
        ) : null}

        {ready ? (
          <>
            <StatsPanel stats={state.stats} count={state.quotes.length} empty={readyEmpty} />

            {readyEmpty ? (
              <div className="empty-panel">
                <h2 className="empty-panel__title">还没有报价</h2>
                <p className="empty-panel__text">
                  新建一份报价，或从模板开始，3 分钟看清真实时薪和达标底线。
                </p>
                <Link to="/app/new" className="btn btn--primary">
                  新建报价
                </Link>
              </div>
            ) : (
              <section className="quote-panel" aria-labelledby="quotes-heading">
                <div className="quote-panel__bar">
                  <h2 className="quote-panel__title" id="quotes-heading">
                    全部报价
                  </h2>
                  <p className="quote-panel__meta">
                    <span>共 {state.quotes.length} 份</span>
                    <span aria-hidden="true">·</span>
                    <span>最新报价在前</span>
                  </p>
                </div>

                <div className="quote-list__head" aria-hidden="true">
                  <span>报价</span>
                  <span>健康度</span>
                  <span className="is-right">客户端总价</span>
                  <span className="is-right">真实时薪</span>
                  <span className="is-right quote-list__margin-col">利润率</span>
                  <span>客户状态</span>
                  <span />
                </div>

                <ul className="quote-list">
                  {state.quotes.map((quote) => (
                    <QuoteRow key={quote.id} quote={quote} onDelete={openDelete} />
                  ))}
                </ul>
              </section>
            )}
          </>
        ) : null}
      </main>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="删除这份报价？"
        safeLabel="保留报价"
        dangerLabel="删除报价"
        pendingLabel="删除中…"
        pending={deleting}
        error={deleteError}
        onSafe={closeDelete}
        onDanger={confirmDelete}
      >
        {deleteTarget ? (
          <>
            <p>
              删除「{deleteTarget.title}」后，报价和客户分享链接都会失效，且无法恢复。
            </p>
            {deleteTarget.status === 'accepted' ? <p>这份报价已被客户确认。</p> : null}
          </>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
