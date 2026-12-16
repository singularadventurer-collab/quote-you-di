/** 内联 SVG 图标（不引外链图标库 / CDN）。全部装饰性，aria-hidden。 */

import type { HealthLevel } from '../../shared/types.js';

type BaseProps = {
  size?: number;
  className?: string;
};

function base(size: number, className?: string) {
  return {
    width: size,
    height: size,
    viewBox: '0 0 14 14',
    'aria-hidden': true as const,
    focusable: 'false' as const,
    className,
  };
}

/** 健康度四档形状（design.md §8）：● / ◐ / ▲ / ✕ —— 文字之外的第二重编码。 */
export function HealthIcon({ level, size = 14, className }: BaseProps & { level: HealthLevel }) {
  const props = base(size, className);
  switch (level) {
    case 'healthy':
      return (
        <svg {...props} fill="currentColor">
          <circle cx="7" cy="7" r="5.5" />
        </svg>
      );
    case 'tight':
      return (
        <svg {...props} fill="currentColor">
          <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M7 2a5 5 0 0 1 0 10z" />
        </svg>
      );
    case 'danger':
      return (
        <svg {...props} fill="currentColor">
          <path d="M7 1.5 13 12.5H1z" />
        </svg>
      );
    case 'loss':
      return (
        <svg {...props} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square">
          <path d="M2.2 2.2 11.8 11.8M11.8 2.2 2.2 11.8" />
        </svg>
      );
  }
}

/** 待完善：三点。 */
export function PendingIcon({ size = 14, className }: BaseProps) {
  return (
    <svg {...base(size, className)} fill="currentColor">
      <circle cx="2.5" cy="7" r="1.3" />
      <circle cx="7" cy="7" r="1.3" />
      <circle cx="11.5" cy="7" r="1.3" />
    </svg>
  );
}

/** 客户状态三态图标：未分享=空心圆；待客户确认=时钟；已确认=对勾。 */
export function StatusIcon({
  status,
  size = 12,
  className,
}: BaseProps & { status: 'draft' | 'shared' | 'accepted' }) {
  const props = base(size, className);
  if (status === 'draft') {
    return (
      <svg {...props} fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="7" cy="7" r="4.6" />
      </svg>
    );
  }
  if (status === 'shared') {
    return (
      <svg {...props} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <circle cx="7" cy="7" r="5.3" />
        <path d="M7 3.8v3.4l2.3 1.3" />
      </svg>
    );
  }
  return (
    <svg {...props} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.2 7.4 5.6 10.6 11.8 3.5" />
    </svg>
  );
}

/** 圆形感叹号（错误）。 */
export function AlertIcon({ size = 14, className }: BaseProps) {
  return (
    <svg {...base(size, className)} fill="none" stroke="currentColor" strokeWidth="1.4">
      <circle cx="7" cy="7" r="5.6" />
      <path d="M7 4v3.6" strokeLinecap="round" />
      <circle cx="7" cy="10" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** 圆形对勾（成功）。 */
export function CheckCircleIcon({ size = 14, className }: BaseProps) {
  return (
    <svg {...base(size, className)} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="7" cy="7" r="5.6" />
      <path d="M4.2 7.2 6.3 9.3 9.9 4.9" />
    </svg>
  );
}

/** 圆形信息图标（重复提交等中性提示）。 */
export function InfoCircleIcon({ size = 14, className }: BaseProps) {
  return (
    <svg {...base(size, className)} fill="none" stroke="currentColor" strokeWidth="1.4">
      <circle cx="7" cy="7" r="5.6" />
      <path d="M7 6.4v3.2" strokeLinecap="round" />
      <circle cx="7" cy="4.2" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** 对勾（列表项小标记）。 */
export function CheckIcon({ size = 14, className }: BaseProps) {
  return (
    <svg {...base(size, className)} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.4 7.4 5.5 10.4 11.7 3.6" />
    </svg>
  );
}

export function TrashIcon({ size = 16, className }: BaseProps) {
  return (
    <svg {...base(size, className)} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2.6 4h8.8M5.4 4V2.6h3.2V4M3.8 4l.5 7.2h5.4L10.2 4M5.8 6.2v3.2M8.2 6.2v3.2" />
    </svg>
  );
}

export function LockIcon({ size = 16, className }: BaseProps) {
  return (
    <svg {...base(size, className)} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="6.2" width="8" height="5.6" rx="1" />
      <path d="M4.8 6.2V4.6a2.2 2.2 0 0 1 4.4 0v1.6" />
    </svg>
  );
}

/** 误区前的叉号（design.md：seal-strong + 引用）。 */
export function CrossIcon({ size = 14, className }: BaseProps) {
  return (
    <svg {...base(size, className)} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square">
      <path d="M2.6 2.6 11.4 11.4M11.4 2.6 2.6 11.4" />
    </svg>
  );
}

/** 品牌方印的「底」字（纯文本，由 CSS 画方印）。 */
export function BrandSeal() {
  return (
    <span className="brand__seal" aria-hidden="true">
      底
    </span>
  );
}
