/**
 * 报价体检单（design.md §6）：图章 + 真实时薪 + 账本式指标行 + 达标底线/底线尺 + 建议 + 怎么算的。
 * 全部数字与建议来自受信任的 QuoteMetrics（草稿预览用 shared computeQuoteMetrics；保存后以服务端返回为准）。
 * 不展示 healthScore（v1 视觉决策）；不自行拼接/改写 advice 文案。
 */

import { useEffect, useRef, useState } from 'react';
import { fmtCny } from '../../shared/quote.js';
import type { HealthLevel, QuoteMetrics } from '../../shared/types.js';
import { fmtHourly, fmtMoney, fmtPercentFromBps } from '../lib/format.js';
import { HealthBadge, PendingBadge } from './Badge.js';
import { Seal } from './Seal.js';
import { Ruler } from './Ruler.js';

export type ReportProblem = {
  key: string;
  text: string;
};

export type ReportLevel = HealthLevel | 'pending';

type ReportPanelProps = {
  level: ReportLevel;
  metrics: QuoteMetrics | null;
  targetHourlyCents: number | null;
  problems: ReportProblem[];
  onLocate: (key: string) => void;
};

export const HOW_TEXT = [
  '客户端总价 = 条目合计 − 优惠',
  '税费 = 客户端总价 × 税费比例（四舍五入到分）；平台费 = 客户端总价 × 平台抽成比例（四舍五入到分）',
  '可落袋 = 客户端总价 − 税费 − 平台费（还没扣直接成本）',
  '利润 = 可落袋 − 直接成本',
  '利润率 = 利润 ÷ 客户端总价',
  '真实时薪 = 利润 ÷ 预估工时',
  '目标利润 = 目标时薪 × 预估工时；利润安全垫 = 利润 − 目标利润',
  '达标底线（达标总价）= 按 api.md §3.3 公式向上取整并用同一套税费舍入规则逐分校准的达标参考总价；是否达标看 meetsTarget，差距看 gapToTargetCents',
  '健康度：利润 < 0 为亏损；未达标且真实时薪低于目标时薪一半为危险；未达标且 ≥ 一半为偏紧；达到/超过目标时薪为健康',
  '金额以整数分计算，展示为人民币元；详细舍入以 api.md 为准。',
].join('\n');

function MetricRow({
  label,
  value,
  negative = false,
}: {
  label: string;
  value: string;
  negative?: boolean;
}) {
  return (
    <div className="report__row">
      <dt className="report__row-label">{label}</dt>
      <dd className={`report__row-value num${negative ? ' is-negative' : ''}`}>{value}</dd>
    </div>
  );
}

function PendingReport({
  problems,
  onLocate,
}: {
  problems: ReportProblem[];
  onLocate: (key: string) => void;
}) {
  return (
    <>
      <div className="report__pending">
        <PendingBadge />
        <p className="report__pending-text">补齐必填项后显示体检结果</p>
      </div>

      <div className="report__metric">
        <p className="report__label">真实时薪</p>
        <p className="report__hourly report__hourly--empty num">—</p>
        <p className="report__target">目标 —</p>
      </div>

      <dl className="report__rows">
        <MetricRow label="客户端总价" value="—" />
        <MetricRow label="可落袋" value="—" />
        <MetricRow label="利润" value="—" />
        <MetricRow label="利润率" value="—" />
        <MetricRow label="利润安全垫" value="—" />
      </dl>

      {problems.length > 0 ? (
        <div className="report__problems">
          <p className="report__problems-title">先补齐这几项</p>
          <ul className="report__problems-list">
            {problems.slice(0, 3).map((problem) => (
              <li key={problem.key}>
                <button type="button" className="problem-link" onClick={() => onLocate(problem.key)}>
                  {problem.text}
                </button>
              </li>
            ))}
          </ul>
          {problems.length > 3 ? (
            <p className="report__problems-more">等共 {problems.length} 项待补齐</p>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function ReadyReport({
  level,
  metrics,
  targetHourlyCents,
  live,
}: {
  level: HealthLevel;
  metrics: QuoteMetrics;
  targetHourlyCents: number | null;
  live: boolean;
}) {
  const lead = metrics.advice[0];
  const rest = metrics.advice.slice(1);
  const aboveFloor = metrics.totalCents - metrics.requiredTotalCents;

  return (
    <>
      <div className="report__top">
        <Seal key={level} level={level} live={live} />
        <div className="report__metric">
          <p className="report__label">真实时薪</p>
          <p className="report__hourly num">{fmtHourly(metrics.trueHourlyCents)}</p>
          <p className="report__target">
            目标 {targetHourlyCents === null ? '—' : fmtHourly(targetHourlyCents)}
          </p>
        </div>
      </div>

      <dl className="report__rows">
        <MetricRow label="客户端总价" value={fmtMoney(metrics.totalCents)} />
        <MetricRow label="可落袋" value={fmtMoney(metrics.takeHomeCents)} />
        <MetricRow
          label="利润"
          value={fmtMoney(metrics.profitCents)}
          negative={metrics.profitCents < 0}
        />
        <MetricRow
          label="利润率"
          value={fmtPercentFromBps(metrics.profitMarginBps)}
          negative={metrics.profitMarginBps < 0}
        />
        <MetricRow
          label="利润安全垫"
          value={fmtMoney(metrics.profitCushionCents)}
          negative={metrics.profitCushionCents < 0}
        />
      </dl>
      <p className="report__note">
        利润安全垫 = 利润 − 目标利润（目标利润 {fmtMoney(metrics.targetProfitCents)}）。
      </p>

      <div className="report__floor">
        <p className="report__floor-label">达标底线</p>
        <p className="report__floor-amount num">{fmtMoney(metrics.requiredTotalCents)}</p>
        {metrics.meetsTarget ? (
          <>
            <p className="report__floor-status report__floor-status--met">已达标</p>
            {aboveFloor > 0 ? (
              <p className="report__floor-extra">
                当前总价高于达标底线 {fmtMoney(aboveFloor)}
              </p>
            ) : aboveFloor === 0 ? (
              <p className="report__floor-extra">刚好等于达标底线</p>
            ) : null}
          </>
        ) : (
          <p className="report__floor-status report__floor-status--gap">
            还差 {fmtMoney(metrics.gapToTargetCents)} 达标
          </p>
        )}
        <Ruler metrics={metrics} />
      </div>

      <div className="report__advice">
        <h3 className="report__advice-title">建议</h3>
        <ul className="report__advice-list">
          {lead ? (
            <li className="report__advice-lead" data-level={level}>
              {lead.text}
            </li>
          ) : null}
          {rest.map((item, index) => (
            <li key={`${item.code}-${index}`} className="report__advice-item" data-code={item.code}>
              {item.text}
            </li>
          ))}
        </ul>
      </div>

      <details className="report__how">
        <summary>怎么算的？</summary>
        <div className="report__how-body">{HOW_TEXT}</div>
      </details>
    </>
  );
}

export function ReportPanel({ level, metrics, targetHourlyCents, problems, onLocate }: ReportPanelProps) {
  const previousLevel = useRef<ReportLevel>(level);
  const [live, setLive] = useState(false);

  // 图章只在等级变化时重放一次（首次加载不播）；prefers-reduced-motion 由 CSS 关闭。
  useEffect(() => {
    if (previousLevel.current === level) return;
    previousLevel.current = level;
    if (level === 'pending') {
      setLive(false);
      return;
    }
    setLive(true);
    const timer = window.setTimeout(() => setLive(false), 320);
    return () => window.clearTimeout(timer);
  }, [level]);

  return (
    <aside className="report" id="report-panel" aria-labelledby="report-title">
      <div className="report__head">
        <h2 className="report__head-title" id="report-title">
          报价体检单
        </h2>
        <span className="report__head-note">实时预览 · 保存后以服务端计算为准</span>
      </div>
      <div className="report__body">
        {level === 'pending' || metrics === null ? (
          <PendingReport problems={problems} onLocate={onLocate} />
        ) : (
          <ReadyReport level={level} metrics={metrics} targetHourlyCents={targetHourlyCents} live={live} />
        )}
      </div>
    </aside>
  );
}

/** 供工作台/分享页展示的只读体检摘要？这里不导出额外组件；健康度四档徽标见 Badge.tsx。 */
export { HealthBadge };
