import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../lib/hooks.js';
import { SiteHeader } from '../components/SiteHeader.js';

/** 未定义路由的 404 页：不自动跳转，给明确返回入口（ux §2.1 / §8.1）。 */
export function NotFoundPage() {
  useDocumentTitle('页面不存在 · 报价有底');

  return (
    <div className="page notfound-page">
      <SiteHeader variant="notfound" />
      <main id="main" className="container container--share state-main">
        <div className="state-card state-card--invalid">
          <h1 className="state-card__title">页面不存在</h1>
          <p className="state-card__text">
            你访问的地址不存在，可能是链接写错了，或页面已被移动。
          </p>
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
