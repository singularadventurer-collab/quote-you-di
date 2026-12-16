import { Link } from 'react-router-dom';
import { BrandSeal } from './Icon.js';

/** 首页页脚：顶部 2px ink + 1px rule 双线；真实、不虚构的信任文案。 */
export function HomeFooter() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="site-footer__top">
          <div className="site-footer__brand">
            <Link to="/" className="brand">
              <span className="brand__word">报价有底</span>
              <BrandSeal />
            </Link>
            <p className="site-footer__tagline">别让辛苦活，变成亏本单。</p>
          </div>
          <nav className="site-footer__nav" aria-label="页脚导航">
            <a href="#pain">报价的坑</a>
            <a href="#how">三步算清</a>
            <a href="#pricing">定价</a>
            <Link to="/app">打开工作台</Link>
          </nav>
        </div>
        <p className="site-footer__note">首版为本地演示：无需注册，数据保存在本机；不接真实支付，不发送邮件。</p>
        <p className="site-footer__copy">© 2026 报价有底</p>
      </div>
    </footer>
  );
}
