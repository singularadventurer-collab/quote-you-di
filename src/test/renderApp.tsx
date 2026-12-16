/** 客户端测试工具：用与生产相同的路由表 + 内存路由渲染整页；不自动清理，测试文件自行 afterEach。 */

import { StrictMode } from 'react';
import { render } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { appRoutes } from '../App.js';

export function renderApp(initialPath: string, options: { strict?: boolean } = {}) {
  const router = createMemoryRouter(appRoutes, { initialEntries: [initialPath] });
  const element = <RouterProvider router={router} />;
  const utils = render(options.strict ? <StrictMode>{element}</StrictMode> : element);
  return { ...utils, router };
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export function errorResponse(
  status: number,
  code: string,
  message: string,
  fields?: Record<string, string>,
): Response {
  return jsonResponse({ error: { code, message, ...(fields ? { fields } : {}) } }, status);
}

/** 清理 DOM 残留（body class、noindex meta、toast 等）。 */
export function resetDocument(): void {
  document.body.className = '';
  document.body.innerHTML = '';
  document.head.querySelectorAll('meta[data-dsh-noindex]').forEach((element) => element.remove());
  document.title = '';
}

export type FetchMock = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
