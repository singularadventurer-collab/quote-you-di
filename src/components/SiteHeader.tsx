import { Link, useLocation } from 'react-router-dom';
import { BrandSeal } from './Icon.js';

export type HeaderVariant = 'home' | 'app' | 'share' | 'notfound';

function Brand() {
  return (
    <Link to="/" className="brand">
      <span className="brand__word">报价有底</span>
      <BrandSeal />
    </Link>
  );
}

/** 全站头部：首页（锚点导航+CTA）/ 工作台 / 分享页（仅品牌）/ 404。 */
export function SiteHeader({ variant = 'home' }: { variant?: HeaderVariant }) {
  const { pathname } = useLocation();
  const onWorkbench = pathname === '/app';

  return (
    <header className={`site-header site-header--${variant}`}>
      <div className="container site-header__inner">
        <Brand />

        {variant === 'home' ? (
          <nav className="site-nav site-nav--home" aria-label="首页导航">
            <a href="#pain" className="site-nav__link">
              报价的坑
            </a>
            <a href="#how" className="site-nav__link">
              三步算清
            </a>
            <a href="#pricing" className="site-nav__link">
              定价
            </a>
          </nav>
        ) : null}

        {variant === 'app' ? (
          <nav className="site-nav site-nav--app" aria-label="工作台导航">
            <Link
              to="/app"
              className={`site-nav__link${onWorkbench ? ' is-current' : ''}`}
              aria-current={onWorkbench ? 'page' : undefined}
            >
              工作台
            </Link>
          </nav>
        ) : null}

        <span className="site-header__spacer" aria-hidden="true" />

        {variant === 'home' ? (
          <Link to="/app" className="btn btn--secondary site-header__cta">
            打开工作台
          </Link>
        ) : null}
        {variant === 'notfound' ? (
          <Link to="/" className="btn btn--secondary site-header__cta">
            回到首页
          </Link>
        ) : null}
      </div>
    </header>
  );
}
