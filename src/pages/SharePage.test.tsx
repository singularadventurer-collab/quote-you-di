import '@testing-library/jest-dom/vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublicShare } from '../../shared/types.js';
import { errorResponse, jsonResponse, renderApp, resetDocument } from '../test/renderApp.js';

const ACTIVE_SHARE: PublicShare = {
  status: 'active',
  title: '官网改版报价',
  items: [
    { name: '品牌官网设计与开发', quantity: 1, unitPriceCents: 800000, lineTotalCents: 800000 },
    { name: '内容录入与上线培训', quantity: 2, unitPriceCents: 150000, lineTotalCents: 300000 },
  ],
  discountCents: 50000,
  totalCents: 1050000,
  acceptedAt: null,
};

const ACCEPTED_SHARE: PublicShare = {
  ...ACTIVE_SHARE,
  status: 'accepted',
  acceptedAt: '2026-12-16T15:00:00.000Z',
};

const FORBIDDEN_TERMS = [
  '预估工时',
  '直接成本',
  '税费',
  '平台抽成',
  '平台费',
  '目标时薪',
  '利润',
  '真实时薪',
  '健康度',
  '达标底线',
  '查看',
  '建议',
];

afterEach(() => {
  cleanup();
  resetDocument();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('客户分享页 /q/:slug', () => {
  it('StrictMode 下也只 GET 一次，并只渲染 PublicShare 白名单字段', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe('/api/share/slug_abc');
      expect(init?.method ?? 'GET').toBe('GET');
      return jsonResponse(ACTIVE_SHARE);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderApp('/q/slug_abc', { strict: true });

    expect(await screen.findByRole('heading', { level: 1, name: '官网改版报价' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/share/slug_abc');

    expect(screen.getByText('报价单')).toBeInTheDocument();
    expect(screen.getByText('待确认')).toBeInTheDocument();
    expect(screen.getByText('以下为报价明细，请核对后确认。')).toBeInTheDocument();
    expect(screen.getByText('品牌官网设计与开发')).toBeInTheDocument();
    expect(screen.getByText('内容录入与上线培训')).toBeInTheDocument();
    expect(screen.getAllByText('¥10,500.00').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('-¥500.00')).toBeInTheDocument();
    expect(screen.getByText('条目合计')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '确认报价' })).toBeInTheDocument();
    expect(
      screen.getByText('点击「确认报价」即表示你接受以上报价与总价（¥10,500.00）。'),
    ).toBeInTheDocument();

    const text = document.body.textContent ?? '';
    for (const term of FORBIDDEN_TERMS) {
      expect(text).not.toContain(term);
    }
    // 没有请求 owner 接口
    for (const call of fetchMock.mock.calls) {
      expect(String(call[0])).not.toContain('/api/quotes');
    }

    expect(document.title).toBe('报价单 · 官网改版报价 · 报价有底');
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, nofollow',
    );
  });

  it('确认报价：POST 后被接受、无确认按钮、焦点移到成功标题、显示确认时间', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const url = String(input);
      if (url === '/api/share/slug_abc' && method === 'GET') return jsonResponse(ACTIVE_SHARE);
      if (url === '/api/share/slug_abc/accept' && method === 'POST') return jsonResponse(ACCEPTED_SHARE);
      throw new Error(`unexpected ${method} ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderApp('/q/slug_abc');

    const confirm = await screen.findByRole('button', { name: '确认报价' });
    await user.click(confirm);

    const successHeading = await screen.findByRole('heading', { name: '你已确认这份报价' });
    await waitFor(() => expect(successHeading).toHaveFocus());
    expect(screen.queryByRole('button', { name: '确认报价' })).not.toBeInTheDocument();
    expect(screen.getByText('报价方会在工作台看到你的确认结果。')).toBeInTheDocument();
    expect(screen.getByText(/确认时间：\d{4}-\d{2}-\d{2} \d{2}:\d{2}/)).toBeInTheDocument();
    expect(screen.getByText('以下是你已确认的报价明细。')).toBeInTheDocument();
    // 待确认态的确认说明不再出现
    expect(screen.queryByText(/点击「确认报价」即表示你接受/)).not.toBeInTheDocument();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toBe('/api/share/slug_abc/accept');
    expect(fetchMock.mock.calls[1][1]?.method).toBe('POST');
    expect(document.title).toBe('报价单 · 官网改版报价 · 报价有底');

    const text = document.body.textContent ?? '';
    for (const term of FORBIDDEN_TERMS) {
      expect(text).not.toContain(term);
    }
  });

  it('404 SHARE_NOT_FOUND → 「这份报价链接无效」，不显示任何报价数据', async () => {
    const fetchMock = vi.fn(async () =>
      errorResponse(404, 'SHARE_NOT_FOUND', '分享链接不存在'),
    );
    vi.stubGlobal('fetch', fetchMock);

    renderApp('/q/does-not-exist');

    expect(
      await screen.findByRole('heading', { level: 1, name: '这份报价链接无效' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('链接可能不完整、已被删除，或从未生成过。请向报价方确认后重试。'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '了解报价有底' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: '我是报价方，进入工作台' })).toHaveAttribute(
      'href',
      '/app',
    );
    expect(screen.queryByRole('button', { name: '确认报价' })).not.toBeInTheDocument();
    expect(screen.queryByText('官网改版报价')).not.toBeInTheDocument();
    expect(document.title).toBe('链接无效 · 报价有底');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('加载失败显示「报价加载失败」并可重试；重试成功渲染报价', async () => {
    let calls = 0;
    const fetchMock = vi.fn(async (): Promise<Response> => {
      calls += 1;
      if (calls === 1) throw new TypeError('Failed to fetch');
      return jsonResponse(ACTIVE_SHARE);
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderApp('/q/slug_abc');

    expect(await screen.findByRole('heading', { level: 1, name: '报价加载失败' })).toBeInTheDocument();
    expect(
      screen.getByText('请检查网络后重试；如果多次失败，请联系报价方重新发送链接。'),
    ).toBeInTheDocument();
    expect(screen.queryByText('这份报价链接无效')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByRole('heading', { level: 1, name: '官网改版报价' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('确认时链接已失效（404）→ 切到链接无效，不显示已确认', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method === 'GET') return jsonResponse(ACTIVE_SHARE);
      return errorResponse(404, 'SHARE_NOT_FOUND', '分享链接不存在');
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderApp('/q/slug_abc');

    await user.click(await screen.findByRole('button', { name: '确认报价' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: '这份报价链接无效' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('你已确认这份报价')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '确认报价' })).not.toBeInTheDocument();
    expect(document.title).toBe('链接无效 · 报价有底');
  });
});
