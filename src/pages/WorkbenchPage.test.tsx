import '@testing-library/jest-dom/vitest';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeQuoteMetrics, computeQuoteStats } from '../../shared/quote.js';
import { TEMPLATES, cloneQuoteInput } from '../../shared/templates.js';
import type { Quote, QuoteInput, QuoteStats, ShareInfo } from '../../shared/types.js';
import { errorResponse, jsonResponse, renderApp, resetDocument } from '../test/renderApp.js';

const LANDING_INPUT: QuoteInput = {
  title: '活动落地页报价',
  items: [{ name: '活动落地页设计与开发', quantity: 1, unitPriceCents: 120000 }],
  discountCents: 10000,
  estimatedHours: 10,
  directCostCents: 100000,
  taxRateBps: 600,
  platformFeeRateBps: 500,
  targetHourlyCents: 20000,
};

function templateInput(id: string): QuoteInput {
  const template = TEMPLATES.find((item) => item.id === id)!;
  return cloneQuoteInput(template.input);
}

const ACCEPTED_SHARE: ShareInfo = {
  slug: 'mini-slug',
  urlPath: '/q/mini-slug',
  status: 'accepted',
  viewCount: 3,
  createdAt: '2026-12-16T15:00:00.000Z',
  acceptedAt: '2026-12-16T15:00:00.000Z',
};

const ACTIVE_SHARE: ShareInfo = {
  slug: 'website-slug',
  urlPath: '/q/website-slug',
  status: 'active',
  viewCount: 12,
  createdAt: '2026-12-16T15:00:00.000Z',
  acceptedAt: null,
};

function makeQuote(
  id: number,
  input: QuoteInput,
  options: { status?: Quote['status']; share?: ShareInfo | null; updatedAt?: string } = {},
): Quote {
  return {
    ...input,
    id,
    status: options.status ?? 'draft',
    share: options.share ?? null,
    metrics: computeQuoteMetrics(input),
    createdAt: '2026-12-16T15:00:00.000Z',
    updatedAt: options.updatedAt ?? '2026-12-16T15:20:00.000Z',
  };
}

/** 4 条种子夹具（id DESC）：活动落地页 / 品牌视觉 / 小程序 MVP / 官网改版。 */
const SEED_QUOTES: Quote[] = [
  makeQuote(4, LANDING_INPUT),
  makeQuote(3, templateInput('brand-identity')),
  makeQuote(2, templateInput('mini-program-mvp'), { status: 'accepted', share: ACCEPTED_SHARE }),
  makeQuote(1, templateInput('website-redesign'), { status: 'shared', share: ACTIVE_SHARE }),
];
const SEED_STATS: QuoteStats = computeQuoteStats(SEED_QUOTES);

const EMPTY_STATS: QuoteStats = {
  totalQuoteCents: 0,
  averageTrueHourlyCents: 0,
  riskyCount: 0,
  acceptedCount: 0,
};

function statCell(label: string): HTMLElement {
  const cell = screen.getByText(label).closest('.stat');
  if (!(cell instanceof HTMLElement)) throw new Error(`stat cell not found: ${label}`);
  return cell;
}

afterEach(() => {
  cleanup();
  resetDocument();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('报价工作台 /app', () => {
  it('种子统计与列表：总报价/平均真实时薪/风险数/已确认数、四档健康度与三态状态', async () => {
    expect(SEED_STATS).toEqual({
      totalQuoteCents: 7660000,
      averageTrueHourlyCents: 13114,
      riskyCount: 3,
      acceptedCount: 1,
    });

    const fetchMock = vi.fn(async () => jsonResponse({ quotes: SEED_QUOTES, stats: SEED_STATS }));
    vi.stubGlobal('fetch', fetchMock);

    renderApp('/app');

    expect(await screen.findByRole('heading', { level: 1, name: '报价工作台' })).toBeInTheDocument();
    expect(document.title).toBe('报价工作台 · 报价有底');
    expect(
      screen.getByText('看清每一单的真实时薪，别让辛苦活变成亏本单。'),
    ).toBeInTheDocument();

    expect(within(statCell('总报价')).getByText('¥76,600.00')).toBeInTheDocument();
    expect(within(statCell('总报价')).getByText('共 4 份')).toBeInTheDocument();
    expect(within(statCell('平均真实时薪')).getByText('¥131.14/时')).toBeInTheDocument();
    expect(within(statCell('平均真实时薪')).getByText('各报价真实时薪的算术平均')).toBeInTheDocument();
    expect(within(statCell('风险报价数')).getByText('3')).toBeInTheDocument();
    expect(within(statCell('风险报价数')).getByText('偏紧 / 危险 / 亏损')).toBeInTheDocument();
    expect(within(statCell('已确认数')).getByText('1')).toBeInTheDocument();

    // 4 行，固定 id DESC 顺序
    const rowLinks = screen.getAllByRole('link').filter((link) =>
      link.className.includes('quote-row__link'),
    );
    expect(rowLinks.map((link) => link.textContent)).toEqual([
      '活动落地页报价',
      '品牌视觉报价',
      '小程序 MVP 报价',
      '官网改版报价',
    ]);
    expect(screen.getByRole('link', { name: '官网改版报价' })).toHaveAttribute(
      'href',
      '/app/quotes/1',
    );

    // 四档健康度均有文字 + 客户三态
    for (const label of ['健康', '偏紧', '危险', '亏损']) {
      expect(screen.getAllByText(label).length).toBeGreaterThanOrEqual(1);
    }
    expect(screen.getAllByText('未分享')).toHaveLength(2);
    expect(screen.getByText('待客户确认')).toBeInTheDocument();
    expect(screen.getByText('已确认')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: '新建报价' })).toHaveAttribute('href', '/app/new');
    expect(screen.getByText('全部报价')).toBeInTheDocument();
    expect(screen.getAllByText('共 4 份')).toHaveLength(2);
    expect(screen.getByText('最新报价在前')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/quotes', expect.anything());
  });

  it('加载中显示骨架与「正在加载报价…」，不闪空状态', async () => {
    let resolveFetch!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
    vi.stubGlobal('fetch', vi.fn(() => pending));

    renderApp('/app');

    expect(await screen.findByText('正在加载报价…')).toBeInTheDocument();
    expect(screen.queryByText('还没有报价')).not.toBeInTheDocument();
    expect(document.querySelector('.stats--skeleton')).not.toBeNull();
    expect(document.querySelectorAll('.quote-skeleton__row')).toHaveLength(3);

    await act(async () => {
      resolveFetch(jsonResponse({ quotes: [], stats: EMPTY_STATS }));
    });
    expect(await screen.findByText('还没有报价')).toBeInTheDocument();
  });

  it('空状态：统计四卡显示 — 与「暂无报价」，空面板给新建 CTA', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ quotes: [], stats: EMPTY_STATS })),
    );

    renderApp('/app');

    expect(await screen.findByRole('heading', { name: '还没有报价' })).toBeInTheDocument();
    expect(
      screen.getByText('新建一份报价，或从模板开始，3 分钟看清真实时薪和达标底线。'),
    ).toBeInTheDocument();
    const values = Array.from(document.querySelectorAll('.stat__value')).map(
      (element) => element.textContent,
    );
    expect(values).toEqual(['—', '—', '—', '—']);
    expect(screen.getAllByText('暂无报价')).toHaveLength(4);
    expect(screen.getAllByRole('link', { name: '新建报价' }).every((link) => link.getAttribute('href') === '/app/new')).toBe(true);
  });

  it('加载失败显示错误面板（不显示空状态），重试成功后展示列表', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async (): Promise<Response> => {
      calls += 1;
      if (calls === 1) throw new TypeError('Failed to fetch');
      return jsonResponse({ quotes: SEED_QUOTES, stats: SEED_STATS });
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderApp('/app');

    expect(await screen.findByRole('heading', { name: '报价加载失败' })).toBeInTheDocument();
    expect(
      screen.getByText('请检查网络或本地服务是否在运行，然后重试。'),
    ).toBeInTheDocument();
    expect(screen.queryByText('还没有报价')).not.toBeInTheDocument();
    expect(document.querySelector('.stat')).toBeNull();

    await user.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByRole('link', { name: '官网改版报价' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('删除需确认：默认焦点在保留报价、Esc 关闭；确认后 DELETE、移除行、重算统计、Toast', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const url = String(input);
      if (url === '/api/quotes' && method === 'GET') {
        return jsonResponse({ quotes: SEED_QUOTES, stats: SEED_STATS });
      }
      if (url === '/api/quotes/1' && method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      throw new Error(`unexpected ${method} ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderApp('/app');
    await screen.findByRole('link', { name: '官网改版报价' });

    await user.click(screen.getByRole('button', { name: '删除报价：官网改版报价' }));
    const dialog = await screen.findByRole('dialog', { name: '删除这份报价？' });
    expect(
      within(dialog).getByText('删除「官网改版报价」后，报价和客户分享链接都会失效，且无法恢复。'),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText('这份报价已被客户确认。')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '保留报价' })).toHaveFocus();
    expect(within(dialog).getByRole('button', { name: '删除报价' })).toBeInTheDocument();
    expect(document.body).toHaveClass('no-scroll');

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(document.body).not.toHaveClass('no-scroll');
    expect(screen.getByRole('button', { name: '删除报价：官网改版报价' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '删除报价：官网改版报价' }));
    const dialog2 = await screen.findByRole('dialog', { name: '删除这份报价？' });
    await user.click(within(dialog2).getByRole('button', { name: '删除报价' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: '官网改版报价' })).not.toBeInTheDocument(),
    );
    expect(screen.getByText('报价已删除')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/quotes/1',
      expect.objectContaining({ method: 'DELETE' }),
    );

    // 剩余 3 条重算：总价 ¥66,100.00；风险 2；已确认 1
    expect(within(statCell('总报价')).getByText('¥66,100.00')).toBeInTheDocument();
    expect(within(statCell('风险报价数')).getByText('2')).toBeInTheDocument();
    expect(within(statCell('已确认数')).getByText('1')).toBeInTheDocument();
    expect(screen.getAllByText('共 3 份')).toHaveLength(2);
  });

  it('删除失败（5xx）：对话框保留并显示「删除失败，请重试。」，行不消失', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method === 'GET') return jsonResponse({ quotes: SEED_QUOTES, stats: SEED_STATS });
      return errorResponse(500, 'INTERNAL_ERROR', '服务器内部错误');
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderApp('/app');
    await screen.findByRole('link', { name: '官网改版报价' });

    await user.click(screen.getByRole('button', { name: '删除报价：官网改版报价' }));
    const dialog = await screen.findByRole('dialog', { name: '删除这份报价？' });
    await user.click(within(dialog).getByRole('button', { name: '删除报价' }));

    expect(await within(dialog).findByText('删除失败，请重试。')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: '删除这份报价？' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '官网改版报价' })).toBeInTheDocument();
    // 按钮恢复可点
    expect(within(dialog).getByRole('button', { name: '删除报价' })).toBeEnabled();
  });
});
