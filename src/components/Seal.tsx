/** 朱红图章（design.md §6.1）：只出现在首页示例卡、编辑器体检单、已确认分享页。装饰性，语义由周围文字承担。 */

import type { HealthLevel } from '../../shared/types.js';
import { CheckIcon, HealthIcon } from './Icon.js';

export type SealLevel = HealthLevel | 'accepted';

const SEAL_LABEL: Record<SealLevel, string> = {
  healthy: '健康',
  tight: '偏紧',
  danger: '危险',
  loss: '亏损',
  accepted: '已确认',
};

export function Seal({
  level,
  live = false,
  className,
}: {
  level: SealLevel;
  live?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`seal${live ? ' seal--live' : ''}${className ? ` ${className}` : ''}`}
      data-level={level}
      aria-hidden="true"
    >
      {level === 'accepted' ? (
        <CheckIcon size={16} className="seal__icon" />
      ) : (
        <HealthIcon level={level} size={16} className="seal__icon" />
      )}
      <span className="seal__label">{SEAL_LABEL[level]}</span>
    </span>
  );
}
