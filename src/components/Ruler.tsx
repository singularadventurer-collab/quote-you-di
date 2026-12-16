/** 底线尺（design.md §6.2）：只在体检单（含首页示例体检单）出现；信息已由文字完整给出，故 aria-hidden。 */

import type { CSSProperties } from 'react';
import { fmtCny } from '../../shared/quote.js';
import type { QuoteMetrics } from '../../shared/types.js';

type CssVars = CSSProperties & Record<'--now' | '--target', string>;

type RulerProps = {
  metrics: Pick<QuoteMetrics, 'totalCents' | 'requiredTotalCents' | 'meetsTarget'>;
};

export function Ruler({ metrics }: RulerProps) {
  const max = Math.max(metrics.totalCents, metrics.requiredTotalCents, 1);
  const nowPct = Math.min(100, Math.max(0, (metrics.totalCents / max) * 100));
  const targetPct = Math.min(100, Math.max(0, (metrics.requiredTotalCents / max) * 100));
  const style: CssVars = {
    '--now': `${nowPct.toFixed(3)}%`,
    '--target': `${targetPct.toFixed(3)}%`,
  };
  const showGap = !metrics.meetsTarget && targetPct > nowPct;

  return (
    <div className="ruler" data-met={metrics.meetsTarget ? 'true' : 'false'} aria-hidden="true" style={style}>
      <div className="ruler__track">
        <span className="ruler__fill" />
        {showGap ? <span className="ruler__gap" /> : null}
        <span className="ruler__marker ruler__marker--target" />
        <span className="ruler__marker ruler__marker--now" />
      </div>
      <div className="ruler__labels">
        <span>已报 {fmtCny(metrics.totalCents)}</span>
        <span className={`ruler__label-target${metrics.meetsTarget ? ' ruler__label-target--met' : ''}`}>
          底线 {fmtCny(metrics.requiredTotalCents)}
        </span>
      </div>
    </div>
  );
}
