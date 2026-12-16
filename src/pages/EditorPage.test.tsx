import '@testing-library/jest-dom/vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeQuoteMetrics } from '../../shared/quote.js';
import { TEMPLATES, listTemplates } from '../../shared/templates.js';
import type { Quote, QuoteInput } from '../../shared/types.js';
import { errorResponse, jsonResponse, renderApp, resetDocument } from '../test/renderApp.js';

const TEMPLATE = TEMPLATES.find((item) => item.id === 'website-redesign')!;
const A4_INPUT: QuoteInput = TEMPLATE.input;

function makeQuote(
  id: number,
  input: QuoteInput,
  overrides: Partial<Pick<Quote, 'status' | 'share'>> = {},
): Quote {
  return {
    ...input,
    id,
    status: overrides.status ?? 'draft',
    share: overrides.share ?? null,
    metrics: computeQuoteMetrics(input),
    createdAt: '2026-12-16T15:00:00.000Z',
    updatedAt: '2026-12-16T15:30:00.000Z',
  };
}

afterEach(() => {
  cleanup();
  resetDocument();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('报价编辑器 /app/new', () => {
  it('保存时本地校验失败：错误摘要 + 字段错误 + 聚焦第一项，不发 POST', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/templates') return jsonResponse({ templates: listTemplates() });
      throw new Error(`unexpected ${String(input)}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderApp('/app/new');

    expect(await screen.findByRole('button', { name: /官网改版/ })).toBeInTheDocument();
    expect(screen.getByLabelText(/报价名称/)).toHaveValue('未命名报价');

    await user.click(screen.getByRole('button', { name: '保存报价' }));

    expect(await screen.findByText('还有 2 项需要修正')).toBeInTheDocument();
    expect(screen.getByText('请检查下方标出的字段，修改后再次保存。')).toBeInTheDocument();

    const nameInput = screen.getByLabelText('条目 1 名称');
    const priceInput = screen.getByLabelText('条目 1 单价');
    await waitFor(() => expect(nameInput).toHaveFocus());
    expect(nameInput).toHaveAttribute('aria-invalid', 'true');
    expect(priceInput).toHaveAttribute('aria-invalid', 'true');

    const nameField = nameInput.closest('.item-row__field') as HTMLElement;
    const priceField = priceInput.closest('.item-row__field') as HTMLElement;
    expect(within(nameField).getByText('第 1 条：请填写条目名称。')).toBeInTheDocument();
    expect(within(priceField).getByText('第 1 条：请填写单价。')).toBeInTheDocument();

    // 只有模板 GET；没有 POST /api/quotes
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/templates');
  });

  it('套用模板 → A4 体检（实时）→ 加/删条目 → 保存换算为分/bps → replace 进入编辑页', async () => {
    const created = makeQuote(101, A4_INPUT);
    let postedBody: unknown = null;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url === '/api/templates' && method === 'GET') {
        return jsonResponse({ templates: listTemplates() });
      }
      if (url === '/api/quotes' && method === 'POST') {
        postedBody = JSON.parse(String(init?.body));
        return jsonResponse(created, 201);
      }
      if (url === '/api/quotes/101' && method === 'GET') return jsonResponse(created);
      throw new Error(`unexpected ${method} ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    const { router } = renderApp('/app/new');

    const templateButton = await screen.findByRole('button', { name: /官网改版/ });
    await user.click(templateButton);
    expect(await screen.findByText('已套用「官网改版」模板，可继续修改')).toBeInTheDocument();
    expect(screen.getByLabelText(/报价名称/)).toHaveValue('官网改版报价');

    // A4 体检结果（实时预览，来自 shared computeQuoteMetrics）
    const report = document.querySelector('.report') as HTMLElement;
    await waitFor(() => expect(within(report).getByText('¥170.90/时')).toBeInTheDocument());
    expect(within(report).getByText('偏紧')).toBeInTheDocument();
    expect(within(report).getByText('目标 ¥200.00/时')).toBeInTheDocument();
    expect(within(report).getByText('¥10,500.00')).toBeInTheDocument();
    expect(within(report).getByText('¥9,345.00')).toBeInTheDocument();
    expect(within(report).getByText('¥8,545.00')).toBeInTheDocument();
    expect(within(report).getByText('81.4%')).toBeInTheDocument();
    expect(within(report).getByText('-¥1,455.00')).toBeInTheDocument();
    expect(within(report).getByText('¥12,134.84')).toBeInTheDocument();
    expect(within(report).getByText('还差 ¥1,634.84 达标')).toBeInTheDocument();
    expect(within(report).getByText('离目标还差一点：小幅提价或缩短工时即可达标。')).toBeInTheDocument();
    expect(
      within(report).getByText('达标总价至少 ¥12,134.84；当前还差 ¥1,634.84。'),
    ).toBeInTheDocument();
    expect(
      within(report).getByText('税费与平台费合计 ¥1,155.00，需从总价中预留。'),
    ).toBeInTheDocument();

    // 加条目：报告回到「待完善」，焦点落到新行名称
    await user.click(screen.getByRole('button', { name: '＋ 添加条目' }));
    const newNameInput = await screen.findByLabelText('条目 3 名称');
    await waitFor(() => expect(newNameInput).toHaveFocus());
    await waitFor(() => expect(within(report).getByText('待完善')).toBeInTheDocument());
    expect(within(report).getByText('补齐必填项后显示体检结果')).toBeInTheDocument();
    expect(within(report).queryByText('¥170.90/时')).not.toBeInTheDocument();

    // 删条目：恢复 A4
    await user.click(screen.getByRole('button', { name: '删除条目 3' }));
    await waitFor(() => expect(within(report).getByText('¥170.90/时')).toBeInTheDocument());
    expect(screen.getAllByLabelText(/^条目 \d+ 名称$/)).toHaveLength(2);

    // 保存：8 个字段显式为分 / bps，等于模板 input
    await user.click(screen.getByRole('button', { name: '保存报价' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/app/quotes/101'));
    expect(postedBody).toEqual(A4_INPUT);
    expect(postedBody).toMatchObject({
      discountCents: 50000,
      estimatedHours: 50,
      directCostCents: 80000,
      taxRateBps: 600,
      platformFeeRateBps: 500,
      targetHourlyCents: 20000,
    });

    // 保存成功后进入编辑页并从服务端加载；toast 保留
    expect(await screen.findByRole('heading', { level: 1, name: '编辑报价' })).toBeInTheDocument();
    expect(await screen.findByText('报价已保存，可生成客户分享链接')).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('官网改版报价 · 编辑 · 报价有底'));
    expect(await screen.findByRole('heading', { name: '客户分享' })).toBeInTheDocument();
    expect(screen.getByText('还没有客户分享链接')).toBeInTheDocument();
    // 编辑页不再显示模板条
    expect(screen.queryByRole('heading', { name: '没有头绪？从模板开始' })).not.toBeInTheDocument();
  });

  it('模板加载失败给出重试；不阻塞手动填写', async () => {
    let templateCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/templates') {
        templateCalls += 1;
        if (templateCalls === 1) return errorResponse(500, 'INTERNAL_ERROR', '服务器内部错误');
        return jsonResponse({ templates: listTemplates() });
      }
      throw new Error(`unexpected ${String(input)}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderApp('/app/new');

    expect(await screen.findByText('模板加载失败')).toBeInTheDocument();
    expect(screen.getByLabelText(/报价名称/)).toBeEnabled();

    await user.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByRole('button', { name: /官网改版/ })).toBeInTheDocument();
  });
});

describe('报价编辑器 /app/quotes/:id', () => {
  it('422 fields 映射到条目行（0-based → 第 N 条）与字段，聚焦第一个错误，保留输入', async () => {
    const baseQuote = makeQuote(5, A4_INPUT);
    let putBody: unknown = null;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url === '/api/quotes/5' && method === 'GET') return jsonResponse(baseQuote);
      if (url === '/api/quotes/5' && method === 'PUT') {
        putBody = JSON.parse(String(init?.body));
        return errorResponse(422, 'VALIDATION_ERROR', '报价校验失败', {
          'items[1].unitPriceCents': '必须是 1–999,999,999 的整数',
          estimatedHours: '必须大于 0 且最多两位小数',
          _body: '请求体必须是 JSON 对象',
        });
      }
      throw new Error(`unexpected ${method} ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderApp('/app/quotes/5');

    expect(await screen.findByDisplayValue('官网改版报价')).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('官网改版报价 · 编辑 · 报价有底'));

    await user.click(screen.getByRole('button', { name: '保存报价' }));

    expect(await screen.findByText('还有 2 项需要修正')).toBeInTheDocument();

    const secondPrice = screen.getByLabelText('条目 2 单价');
    await waitFor(() => expect(secondPrice).toHaveFocus());
    expect(secondPrice).toHaveAttribute('aria-invalid', 'true');
    const priceField = secondPrice.closest('.item-row__field') as HTMLElement;
    expect(
      within(priceField).getByText('第 2 条：必须是 1–999,999,999 的整数'),
    ).toBeInTheDocument();

    const hoursInput = screen.getByLabelText(/预估工时/);
    expect(hoursInput).toHaveAttribute('aria-invalid', 'true');
    const hoursField = hoursInput.closest('.field') as HTMLElement;
    expect(within(hoursField).getByText('必须大于 0 且最多两位小数')).toBeInTheDocument();

    // 无法映射的 error（_body）进入顶部错误条
    expect(
      screen.getByText('保存失败：请求体必须是 JSON 对象。你的修改还在，请重试。'),
    ).toBeInTheDocument();

    // 输入保留
    expect(screen.getByDisplayValue('官网改版报价')).toBeInTheDocument();
    expect(screen.getByLabelText('条目 2 单价')).toHaveValue('1500.00');
    expect(putBody).toEqual(A4_INPUT);

    // 修改任意字段后清除服务端字段错误（输入保留）
    await user.type(screen.getByLabelText('条目 2 单价'), '0');
    await waitFor(() => expect(screen.queryByText('还有 2 项需要修正')).not.toBeInTheDocument());
    expect(screen.queryByText('保存失败：请求体必须是 JSON 对象。你的修改还在，请重试。')).toBeInTheDocument();
  });

  it('accepted 只读：锁定提示、无保存/加删条目、复制链接升为主操作', async () => {
    const acceptedQuote = makeQuote(5, A4_INPUT, {
      status: 'accepted',
      share: {
        slug: 'accepted-slug',
        urlPath: '/q/accepted-slug',
        status: 'accepted',
        viewCount: 3,
        createdAt: '2026-12-16T15:00:00.000Z',
        acceptedAt: '2026-12-16T15:00:00.000Z',
      },
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/quotes/5') return jsonResponse(acceptedQuote);
      throw new Error(`unexpected ${String(input)}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderApp('/app/quotes/5');

    expect(
      await screen.findByText('客户已确认这份报价，报价已锁定。如需调整，请新建报价。'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/报价名称/)).toHaveAttribute('readonly');
    expect(screen.getByLabelText(/预估工时/)).toHaveAttribute('readonly');
    expect(screen.getByLabelText('条目 1 名称')).toHaveAttribute('readonly');

    expect(screen.queryByRole('button', { name: '保存报价' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '＋ 添加条目' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /删除条目/ })).not.toBeInTheDocument();

    expect(screen.getAllByText('已确认').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/客户已于 \d{4}-\d{2}-\d{2} \d{2}:\d{2} 确认/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '复制链接' })).toHaveClass('btn--primary');
    expect(screen.getByRole('link', { name: '打开客户页' })).toHaveAttribute(
      'href',
      '/q/accepted-slug',
    );
    // 仍可删除
    expect(screen.getByRole('button', { name: '删除报价' })).toBeInTheDocument();
  });

  it('报价不存在（404）：空状态「这份报价不存在或已被删除」+ 返回/新建入口', async () => {
    const fetchMock = vi.fn(async () =>
      errorResponse(404, 'QUOTE_NOT_FOUND', '报价不存在'),
    );
    vi.stubGlobal('fetch', fetchMock);

    renderApp('/app/quotes/999');

    expect(
      await screen.findByRole('heading', { name: '这份报价不存在或已被删除' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '返回工作台' })).toHaveAttribute('href', '/app');
    expect(screen.getByRole('link', { name: '新建报价' })).toHaveAttribute('href', '/app/new');
    expect(screen.queryByRole('button', { name: '保存报价' })).not.toBeInTheDocument();
  });

  it('加载失败：错误面板 + 重试恢复', async () => {
    const baseQuote = makeQuote(5, A4_INPUT);
    let calls = 0;
    const fetchMock = vi.fn(async (): Promise<Response> => {
      calls += 1;
      if (calls === 1) throw new TypeError('Failed to fetch');
      return jsonResponse(baseQuote);
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderApp('/app/quotes/5');

    expect(await screen.findByRole('heading', { name: '报价加载失败' })).toBeInTheDocument();
    expect(
      screen.getByText('请检查网络或本地服务是否在运行，然后重试。'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByDisplayValue('官网改版报价')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
