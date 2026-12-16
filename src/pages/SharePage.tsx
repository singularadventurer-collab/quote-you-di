/**
 * 客户分享页 `/q/:slug`（ux.md §7）。
 * - 只请求 GET /api/share/:slug 与 POST /api/share/:slug/accept；绝不请求 owner 接口。
 * - 只渲染 PublicShare 白名单 6 个顶层字段；不展示查看次数、成本、工时、目标时薪、利润、健康度、建议。
 * - GET 只发一次：用 (slug, attempt) 作为 startedRef 的键，StrictMode 的二次 effect 不会重复请求。
 */

import { useEffect, useRef, useState, type RefObject } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { PublicShare } from '../../shared/types.js';
import { ApiRequestError, api } from '../lib/api.js';
import { useDocumentTitle, useMediaQuery, useNoindex } from '../lib/hooks.js';
import { fmtMoney, formatDateTime } from '../lib/format.js';
import { SiteHeader } from '../components/SiteHeader.js';
import { Seal } from '../components/Seal.js';
import { StatusBadge } from '../components/Badge.js';
import { ErrorBar, Spinner } from '../components/Feedback.js';
import { useToast } from '../components/Toast.js';

type ShareState =
  | { kind: 'loading' }
  | { kind: 'ready'; data: PublicShare }
  | { kind: 'invalid' }
  | { kind: 'error' };

function ShareSkeleton() {
  return (
    <div className="share-card share-card--skeleton" aria-busy="true">
      <span className="sr-only" role="status">
        正在加载报价单…
      </span>
      <div aria-hidden="true">
        <span className="skeleton skeleton--share-label" />
        <span className="skeleton skeleton--share-title" />
        <span className="skeleton skeleton--share-sub" />
        <div className="share-skeleton__items">
          {[0, 1, 2].map((index) => (
            <div className="share-skeleton__row" key={index}>
              <span className="skeleton skeleton--share-item" />
              <span className="skeleton skeleton--share-amount" />
            </div>
          ))}
        </div>
        <span className="skeleton skeleton--share-total" />
      </div>
    </div>
  );
}

export function SharePage() {
  const { slug = '' } = useParams();
  const isMobile = useMediaQuery('(max-width: 767px)');
  const { showToast } = useToast();
  useNoindex();

  const [state, setState] = useState<ShareState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);

  const startedRef = useRef<string | null>(null);
  const latestKeyRef = useRef<string>('');
  const acceptingRef = useRef(false);
  const justAcceptedRef = useRef(false);
  const successHeadingRef = useRef<HTMLHeadingElement>(null);

  // GET /api/share/:slug —— 每次 (slug, attempt) 只发一次；StrictMode 二次调用直接跳过。
  useEffect(() => {
    const key = `${slug}#${attempt}`;
    if (startedRef.current === key) return;
    startedRef.current = key;
    latestKeyRef.current = key;

    setState({ kind: 'loading' });
    setAcceptError(null);
    setAccepting(false);
    acceptingRef.current = false;
    justAcceptedRef.current = false;

    api
      .getShare(slug)
      .then((data) => {
        if (latestKeyRef.current !== key) return;
        setState({ kind: 'ready', data });
      })
      .catch((error: unknown) => {
        if (latestKeyRef.current !== key) return;
        if (error instanceof ApiRequestError && (error.status === 404 || error.code === 'SHARE_NOT_FOUND')) {
          setState({ kind: 'invalid' });
        } else {
          setState({ kind: 'error' });
        }
      });
  }, [slug, attempt]);

  const accepted = state.kind === 'ready' && state.data.status === 'accepted';

  useDocumentTitle(
    state.kind === 'ready'
      ? `报价单 · ${state.data.title} · 报价有底`
      : state.kind === 'invalid'
        ? '链接无效 · 报价有底'
        : '报价单 · 报价有底',
  );

  // 确认成功后把焦点移到成功标题（仅由用户确认触发；直接打开已确认页不抢焦点）。
  useEffect(() => {
    if (accepted && justAcceptedRef.current) {
      justAcceptedRef.current = false;
      successHeadingRef.current?.focus();
    }
  }, [accepted]);

  async function handleAccept() {
    if (acceptingRef.current || state.kind !== 'ready' || state.data.status !== 'active') return;
    acceptingRef.current = true;
    setAccepting(true);
    setAcceptError(null);
    try {
      const updated = await api.acceptShare(slug);
      justAcceptedRef.current = true;
      setState({ kind: 'ready', data: updated });
      showToast('已确认报价');
    } catch (error) {
      if (error instanceof ApiRequestError && (error.status === 404 || error.code === 'SHARE_NOT_FOUND')) {
        setState({ kind: 'invalid' });
        setAcceptError(null);
      } else {
        setAcceptError('确认未成功，请检查网络后重试。');
      }
    } finally {
      acceptingRef.current = false;
      setAccepting(false);
    }
  }

  function retry() {
    setAttempt((value) => value + 1);
  }

  return (
    <div className="page share-page">
      <SiteHeader variant="share" />

      <main id="main" className="container container--share share-main">
        {state.kind === 'loading' ? <ShareSkeleton /> : null}

        {state.kind === 'invalid' ? (
          <div className="state-card state-card--invalid">
            <h1 className="state-card__title">这份报价链接无效</h1>
            <p className="state-card__text">
              链接可能不完整、已被删除，或从未生成过。请向报价方确认后重试。
            </p>
            <div className="state-card__actions">
              <Link to="/" className="btn btn--primary btn--block">
                了解报价有底
              </Link>
              <Link to="/app" className="btn btn--secondary btn--block">
                我是报价方，进入工作台
              </Link>
            </div>
          </div>
        ) : null}

        {state.kind === 'error' ? (
          <div className="state-card">
            <h1 className="state-card__title">报价加载失败</h1>
            <p className="state-card__text">
              请检查网络后重试；如果多次失败，请联系报价方重新发送链接。
            </p>
            <div className="state-card__actions">
              <button type="button" className="btn btn--primary btn--block" onClick={retry}>
                重试
              </button>
            </div>
          </div>
        ) : null}

        {state.kind === 'ready' ? (
          <ShareCard
            data={state.data}
            isMobile={isMobile}
            accepting={accepting}
            acceptError={acceptError}
            onAccept={handleAccept}
            successHeadingRef={successHeadingRef}
          />
        ) : null}
      </main>

      {state.kind === 'ready' && state.data.status === 'active' && isMobile ? (
        <div className="share-confirm-bar no-print">
          {acceptError ? <ErrorBar className="share-accept-error">{acceptError}</ErrorBar> : null}
          <button
            type="button"
            className="btn btn--primary btn--lg btn--block"
            onClick={handleAccept}
            disabled={accepting}
            aria-busy={accepting || undefined}
          >
            {accepting ? (
              <>
                <Spinner />
                确认中…
              </>
            ) : (
              '确认报价'
            )}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ShareCard({
  data,
  isMobile,
  accepting,
  acceptError,
  onAccept,
  successHeadingRef,
}: {
  data: PublicShare;
  isMobile: boolean;
  accepting: boolean;
  acceptError: string | null;
  onAccept: () => void;
  successHeadingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const accepted = data.status === 'accepted';
  const subtotalCents = data.items.reduce((sum, item) => sum + item.lineTotalCents, 0);

  return (
    <article className="share-card" aria-labelledby="share-title">
      {accepted ? (
        <div className="share-success">
          <div className="share-success__text">
            <h2 className="share-success__title" ref={successHeadingRef} tabIndex={-1}>
              你已确认这份报价
            </h2>
            <p className="share-success__desc">报价方会在工作台看到你的确认结果。</p>
            {data.acceptedAt ? (
              <p className="share-success__time">确认时间：{formatDateTime(data.acceptedAt)}</p>
            ) : null}
          </div>
          <Seal level="accepted" />
        </div>
      ) : null}

      <div className="share-card__top">
        <span className="share-label">报价单</span>
        <StatusBadge status={accepted ? 'accepted' : 'shared'} label={accepted ? '已确认' : '待确认'} />
      </div>

      <h1 className="share-title" id="share-title">
        {data.title}
      </h1>
      <p className="share-sub">
        {accepted ? '以下是你已确认的报价明细。' : '以下为报价明细，请核对后确认。'}
      </p>

      <table className="share-table">
        <caption className="sr-only">报价明细</caption>
        <thead>
          <tr>
            <th scope="col" className="share-table__col-item">
              项目
            </th>
            <th scope="col" className="is-right">
              数量
            </th>
            <th scope="col" className="is-right">
              单价
            </th>
            <th scope="col" className="is-right">
              小计
            </th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((item, index) => (
            <tr key={`${index}-${item.name}`}>
              <th scope="row" className="share-table__item">
                <span className="share-item__name">{item.name}</span>
                <span className="share-item__mobile-meta num">
                  {item.quantity} × {fmtMoney(item.unitPriceCents)}
                </span>
              </th>
              <td className="share-table__qty num is-right">{item.quantity}</td>
              <td className="share-table__price num is-right">{fmtMoney(item.unitPriceCents)}</td>
              <td className="share-table__line num is-right">{fmtMoney(item.lineTotalCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="share-totals">
        <div className="share-totals__row">
          <span>条目合计</span>
          <span className="num">{fmtMoney(subtotalCents)}</span>
        </div>
        {data.discountCents > 0 ? (
          <div className="share-totals__row share-totals__row--discount">
            <span>优惠</span>
            <span className="num">-{fmtMoney(data.discountCents)}</span>
          </div>
        ) : null}

        <div className="share-total">
          <div className="share-total__label">报价总额</div>
          <div className="share-total__amount num">{fmtMoney(data.totalCents)}</div>
        </div>
      </div>

      {!accepted ? (
        <div className="share-confirm">
          <p className="share-confirm__note">
            点击「确认报价」即表示你接受以上报价与总价（{fmtMoney(data.totalCents)}）。
          </p>
          {!isMobile ? (
            <>
              {acceptError ? (
                <ErrorBar className="share-accept-error">{acceptError}</ErrorBar>
              ) : null}
              <button
                type="button"
                className="btn btn--primary btn--lg btn--block share-confirm-inline"
                onClick={onAccept}
                disabled={accepting}
                aria-busy={accepting || undefined}
              >
                {accepting ? (
                  <>
                    <Spinner />
                    确认中…
                  </>
                ) : (
                  '确认报价'
                )}
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      <p className="share-footnote">这份报价由「报价有底」生成。如有疑问，请直接联系报价方。</p>
    </article>
  );
}
