import type { ReactNode } from 'react';
import { AlertIcon, CheckCircleIcon, InfoCircleIcon } from './Icon.js';

/** 区域级错误条：bg seal-tint、左边 4px seal-strong、role=alert、持久显示。 */
export function ErrorBar({
  children,
  actions,
  className,
}: {
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`error-bar${className ? ` ${className}` : ''}`} role="alert">
      <AlertIcon size={16} className="error-bar__icon" />
      <div className="error-bar__body">
        <div className="error-bar__text">{children}</div>
        {actions ? <div className="error-bar__actions">{actions}</div> : null}
      </div>
    </div>
  );
}

/** 表单顶部错误摘要：role=alert、可聚焦（tabIndex=-1），标题「还有 N 项需要修正」。 */
export function ErrorSummary({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <div className="error-bar error-summary" role="alert" tabIndex={-1}>
      <AlertIcon size={16} className="error-bar__icon" />
      <div className="error-bar__body">
        <p className="error-summary__title">还有 {count} 项需要修正</p>
        <p className="error-summary__text">请检查下方标出的字段，修改后再次保存。</p>
      </div>
    </div>
  );
}

export type FeedbackKind = 'success' | 'duplicate' | 'error';

/** 候补表单等处的内联状态提示（成功=healthy 浅底；重复=中性；错误=seal-strong）。 */
export function InlineFeedback({ kind, children }: { kind: FeedbackKind; children: ReactNode }) {
  const role = kind === 'error' ? 'alert' : 'status';
  return (
    <p className={`inline-feedback inline-feedback--${kind}`} role={role}>
      {kind === 'success' ? (
        <CheckCircleIcon size={14} className="inline-feedback__icon" />
      ) : kind === 'duplicate' ? (
        <InfoCircleIcon size={14} className="inline-feedback__icon" />
      ) : (
        <AlertIcon size={14} className="inline-feedback__icon" />
      )}
      <span>{children}</span>
    </p>
  );
}

/** 行内加载小环（按钮内）。 */
export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}
