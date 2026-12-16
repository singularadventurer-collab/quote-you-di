/** 状态徽标：健康度四档 / 客户状态三态 / 待完善。文字 + 形状图标 + 成组颜色三重编码。 */

import type { HealthLevel, QuoteStatus } from '../../shared/types.js';
import { HealthIcon, PendingIcon, StatusIcon } from './Icon.js';

export const HEALTH_LABEL: Record<HealthLevel, string> = {
  healthy: '健康',
  tight: '偏紧',
  danger: '危险',
  loss: '亏损',
};

export const STATUS_LABEL: Record<QuoteStatus, string> = {
  draft: '未分享',
  shared: '待客户确认',
  accepted: '已确认',
};

export function HealthBadge({ level, className }: { level: HealthLevel; className?: string }) {
  return (
    <span className={`badge badge--${level}${className ? ` ${className}` : ''}`} data-level={level}>
      <HealthIcon level={level} size={14} />
      <span>{HEALTH_LABEL[level]}</span>
    </span>
  );
}

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: QuoteStatus;
  label?: string;
  className?: string;
}) {
  return (
    <span className={`badge badge--status-${status}${className ? ` ${className}` : ''}`} data-status={status}>
      <StatusIcon status={status} size={12} />
      <span>{label ?? STATUS_LABEL[status]}</span>
    </span>
  );
}

export function PendingBadge({ className }: { className?: string }) {
  return (
    <span className={`badge badge--pending${className ? ` ${className}` : ''}`}>
      <PendingIcon size={14} />
      <span>待完善</span>
    </span>
  );
}
