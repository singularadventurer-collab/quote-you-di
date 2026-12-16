/**
 * 确认对话框（删除报价 / 放弃修改 / 覆盖模板共用）。
 * 自绘遮罩与焦点管理：role=dialog + aria-modal、默认焦点在安全操作、Tab 循环、Esc/点遮罩关闭、关闭后归还焦点。
 * 破坏性按钮只在这里使用 danger-solid；按钮文案必须具体（不用「确定/取消」）。
 */

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertIcon } from './Icon.js';
import { Spinner } from './Feedback.js';

export type ConfirmDialogProps = {
  open: boolean;
  title: string;
  children: ReactNode;
  safeLabel: string;
  dangerLabel: string;
  pendingLabel?: string;
  pending?: boolean;
  error?: string | null;
  onSafe: () => void;
  onDanger: () => void;
};

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function ConfirmDialog({
  open,
  title,
  children,
  safeLabel,
  dangerLabel,
  pendingLabel,
  pending = false,
  error,
  onSafe,
  onDanger,
}: ConfirmDialogProps) {
  const titleId = useId();
  const bodyId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const safeRef = useRef<HTMLButtonElement>(null);
  const onSafeRef = useRef(onSafe);
  const pendingRef = useRef(pending);
  onSafeRef.current = onSafe;
  pendingRef.current = pending;

  // 打开时记住原焦点 → 聚焦安全操作；关闭时归还焦点并解除滚动锁。
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.classList.add('no-scroll');
    safeRef.current?.focus();
    return () => {
      document.body.classList.remove('no-scroll');
      if (previous && document.contains(previous)) previous.focus();
    };
  }, [open]);

  // Esc 关闭 + Tab 焦点陷阱（pending 时不允许关闭）。
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (pendingRef.current) return;
        event.preventDefault();
        onSafeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const root = dialogRef.current;
      if (!root) return;
      const focusable = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusable.length === 0) {
        event.preventDefault();
        root.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !root.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !root.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div
      className="dialog-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !pending) onSafe();
      }}
    >
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        ref={dialogRef}
        tabIndex={-1}
      >
        <h2 className="dialog__title" id={titleId}>
          {title}
        </h2>
        <div className="dialog__body" id={bodyId}>
          {children}
        </div>

        {error ? (
          <p className="dialog__error" role="alert">
            <AlertIcon size={14} className="dialog__error-icon" />
            <span>{error}</span>
          </p>
        ) : null}

        <div className="dialog__actions">
          <button type="button" className="btn btn--secondary" onClick={onSafe} disabled={pending} ref={safeRef}>
            {safeLabel}
          </button>
          <button
            type="button"
            className="btn btn--danger-solid"
            onClick={onDanger}
            disabled={pending}
            aria-busy={pending || undefined}
          >
            {pending ? (
              <>
                <Spinner />
                {pendingLabel ?? dangerLabel}
              </>
            ) : (
              dangerLabel
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
