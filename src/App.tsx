/**
 * 路由表（ux.md §2.1）：`/`、`/app`、`/app/new`、`/app/quotes/:id`、`/q/:slug`、`*`。
 * 使用 data router（createBrowserRouter / 测试用 createMemoryRouter），以支持编辑页的 useBlocker 离开确认。
 */

import { useEffect } from 'react';
import {
  Link,
  Outlet,
  RouterProvider,
  createBrowserRouter,
  useLocation,
  type RouteObject,
} from 'react-router-dom';
import { ToastProvider } from './components/Toast.js';
import { SiteHeader } from './components/SiteHeader.js';
import { HomePage } from './pages/HomePage.js';
import { WorkbenchPage } from './pages/WorkbenchPage.js';
import { EditorPage } from './pages/EditorPage.js';
import { SharePage } from './pages/SharePage.js';
import { NotFoundPage } from './pages/NotFoundPage.js';

/** 路由切换滚动：有 hash 滚到锚点；否则回顶部（测试环境跳过，避免 jsdom 未实现 scrollTo 的噪声）。 */
function ScrollManager() {
  const location = useLocation();
  useEffect(() => {
    if (import.meta.env.MODE === 'test') return;
    if (location.hash) {
      const target = document.getElementById(location.hash.slice(1));
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView();
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [location.pathname, location.hash]);
  return null;
}

function RootLayout() {
  return (
    <ToastProvider>
      <ScrollManager />
      <a className="skip-link" href="#main">
        跳到主要内容
      </a>
      <Outlet />
    </ToastProvider>
  );
}

function RouteError() {
  return (
    <div className="page">
      <SiteHeader variant="notfound" />
      <main id="main" className="container container--share state-main">
        <div className="state-card">
          <h1 className="state-card__title">页面出了点问题</h1>
          <p className="state-card__text">请刷新页面重试，或回到首页重新开始。</p>
          <div className="state-card__actions">
            <Link to="/" className="btn btn--primary btn--block">
              回到首页
            </Link>
            <Link to="/app" className="btn btn--secondary btn--block">
              去工作台
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}

export const appRoutes: RouteObject[] = [
  {
    element: <RootLayout />,
    errorElement: <RouteError />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/app', element: <WorkbenchPage /> },
      { path: '/app/new', element: <EditorPage mode="new" /> },
      { path: '/app/quotes/:id', element: <EditorPage /> },
      { path: '/q/:slug', element: <SharePage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

let browserRouter: ReturnType<typeof createBrowserRouter> | null = null;

function getBrowserRouter() {
  if (browserRouter === null) browserRouter = createBrowserRouter(appRoutes);
  return browserRouter;
}

export function App() {
  return <RouterProvider router={getBrowserRouter()} />;
}
