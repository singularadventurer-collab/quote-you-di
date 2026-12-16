import { useEffect, useState } from 'react';

/** 设置 document.title（ux §2.3）。 */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title;
  }, [title]);
}

/** 订阅媒体查询；SSR / jsdom（无 matchMedia）时返回 false。 */
export function useMediaQuery(query: string): boolean {
  const read = (): boolean => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia(query).matches;
  };
  const [matches, setMatches] = useState<boolean>(read);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }
    // 旧版 Safari 回退
    mql.addListener(onChange);
    return () => mql.removeListener(onChange);
  }, [query]);

  return matches;
}

/** 分享页 noindex 语义（ux §7.6）：挂载时加 meta robots，卸载时移除。 */
export function useNoindex(): void {
  useEffect(() => {
    const existing = document.head.querySelector<HTMLMetaElement>('meta[data-dsh-noindex="share"]');
    if (existing) return;
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    meta.dataset.dshNoindex = 'share';
    document.head.appendChild(meta);
    return () => {
      meta.remove();
    };
  }, []);
}
