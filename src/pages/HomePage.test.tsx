import '@testing-library/jest-dom/vitest';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorResponse, jsonResponse, renderApp, resetDocument } from '../test/renderApp.js';

afterEach(() => {
  cleanup();
  resetDocument();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('首页 /', () => {
  it('Hero、三条痛点、三步走、误区、定价与候补；CTA 指向真实路由，示例数字为 A4 口径', async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error('首页静态内容不应发请求');
    });
    vi.stubGlobal('fetch', fetchMock);

    renderApp('/');

    expect(screen.getByRole('heading', { level: 1, name: /别让辛苦活/ })).toBeInTheDocument();
    expect(document.title).toBe('报价有底 — 别让辛苦活，变成亏本单');
    expect(
      screen.getByText('给独立开发者、设计师和小工作室的报价体检'),
    ).toBeInTheDocument();

    expect(screen.getByRole('link', { name: '免费体检我的报价' })).toHaveAttribute('href', '/app');
    expect(screen.getByRole('link', { name: '看看怎么算' })).toHaveAttribute('href', '#how');
    for (const link of screen.getAllByRole('link', { name: '打开工作台' })) {
      expect(link).toHaveAttribute('href', '/app');
    }
    expect(screen.getByText('无需注册 · 数据保存在本机 · 首版不接支付')).toBeInTheDocument();

    // 示例体检单：数字来自官网改版模板的真实计算（A4）
    expect(screen.getByText('体检示例')).toBeInTheDocument();
    expect(screen.getByText('¥170.90/时')).toBeInTheDocument();
    expect(screen.getByText('¥10,500.00')).toBeInTheDocument();
    expect(screen.getByText('¥12,134.84')).toBeInTheDocument();
    expect(screen.getByText('还差 ¥1,634.84 达标')).toBeInTheDocument();

    // 三条痛点
    expect(screen.getByRole('heading', { name: '报价时最常踩的三个坑' })).toBeInTheDocument();
    expect(screen.getByText('工时只算了「做」的时间')).toBeInTheDocument();
    expect(screen.getByText('总价看着还行，到手没多少')).toBeInTheDocument();
    expect(screen.getByText('报多少全凭感觉，让步没有底线')).toBeInTheDocument();

    // 三步走
    expect(screen.getByRole('heading', { name: '三步，给报价一个底' })).toBeInTheDocument();
    expect(screen.getByText('填报价')).toBeInTheDocument();
    expect(screen.getByText('看体检')).toBeInTheDocument();
    expect(screen.getByText('发给客户')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: '开始体检，看看这单值不值 →' }),
    ).toHaveAttribute('href', '/app');

    // 误区
    expect(screen.getByRole('heading', { name: '越忙越穷，往往是这三个误区' })).toBeInTheDocument();
    expect(screen.getByText('「报总价就够了」')).toBeInTheDocument();
    expect(screen.getByText('总价是客户看的数，真实时薪才是你拿到的数。')).toBeInTheDocument();

    // 定价：Free 全部真实可用；Pro 候补中、当前不收费、价格待定
    expect(screen.getByRole('heading', { name: '定价' })).toBeInTheDocument();
    expect(screen.getByText('Free')).toBeInTheDocument();
    expect(screen.getByText('Pro')).toBeInTheDocument();
    expect(screen.getByText('候补中 · 当前不收费')).toBeInTheDocument();
    expect(screen.getByText('待定')).toBeInTheDocument();
    expect(screen.getAllByText('规划中')).toHaveLength(3);
    expect(screen.getByRole('link', { name: '免费开始' })).toHaveAttribute('href', '/app');
    expect(screen.getByRole('link', { name: '加入候补' })).toHaveAttribute('href', '#waitlist');
    for (const term of ['立即购买', '付费解锁', '已收款', '已发送邮件', 'AI 智能报价', '客户评价']) {
      expect(document.body.textContent ?? '').not.toContain(term);
    }

    // 候补区
    expect(screen.getByRole('heading', { name: '加入 Pro 候补名单' })).toBeInTheDocument();
    expect(screen.getByLabelText('邮箱')).toHaveAttribute('placeholder', 'name@example.com');
    expect(screen.getByRole('button', { name: '加入候补' })).toBeInTheDocument();
    expect(
      screen.getByText('留下邮箱，记录你对 Pro 的需求。首版不发送邮件，邮箱只保存在本机候补名单中。'),
    ).toBeInTheDocument();

    // 首页静态内容，除候补提交外不发请求
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('候补：空/非法校验不发请求；合法提交成功并清空输入；重复邮箱给中性提示', async () => {
    let waitlistCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url === '/api/pricing/waitlist' && method === 'POST') {
        waitlistCalls += 1;
        const body = JSON.parse(String(init?.body)) as { email: string };
        if (waitlistCalls === 1) {
          return jsonResponse(
            { status: 'joined', email: body.email, message: '已加入候补名单。' },
            201,
          );
        }
        return jsonResponse(
          { status: 'already_joined', email: body.email, message: '这个邮箱已经在候补名单里了。' },
          200,
        );
      }
      throw new Error(`unexpected ${method} ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderApp('/');

    const emailInput = screen.getByLabelText('邮箱');
    const submit = screen.getByRole('button', { name: '加入候补' });

    await user.click(submit);
    expect(await screen.findByText('请填写邮箱地址。')).toBeInTheDocument();
    expect(emailInput).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.type(emailInput, 'not-an-email');
    await user.click(submit);
    expect(
      await screen.findByText('请输入有效的邮箱地址，例如 name@example.com。'),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.clear(emailInput);
    await user.type(emailInput, 'QA@Example.com');
    await user.click(submit);
    expect(
      await screen.findByText('已加入候补名单。首版不发送邮件，你的邮箱已保存在本机候补名单中。'),
    ).toBeInTheDocument();
    expect(emailInput).toHaveValue('');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ email: 'qa@example.com' });

    await user.type(emailInput, 'qa@example.com');
    await user.click(submit);
    expect(
      await screen.findByText('这个邮箱已经在候补名单里了，无需重复提交。'),
    ).toBeInTheDocument();
    expect(emailInput).toHaveValue('qa@example.com');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('候补提交失败：不假成功、保留输入、按钮恢复', async () => {
    const fetchMock = vi.fn(async () => errorResponse(500, 'INTERNAL_ERROR', '服务器内部错误'));
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    renderApp('/');

    const emailInput = screen.getByLabelText('邮箱');
    await user.type(emailInput, 'keep@example.com');
    await user.click(screen.getByRole('button', { name: '加入候补' }));

    expect(
      await screen.findByText('提交失败，请稍后重试。你填写的内容已保留。'),
    ).toBeInTheDocument();
    expect(emailInput).toHaveValue('keep@example.com');
    expect(
      screen.queryByText('已加入候补名单。首版不发送邮件，你的邮箱已保存在本机候补名单中。'),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '加入候补' })).toBeEnabled();
  });
});
