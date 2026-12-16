/**
 * 报价编辑器 `/app/new` 与 `/app/quotes/:id`（ux.md §5）。
 * - 金额输入为元、比例输入为百分数；提交前换算为整数分 / bps，8 个字段全部显式提交。
 * - 实时体检使用 shared computeQuoteMetrics；保存成功后以服务端返回的 Quote.metrics 为准。
 * - 校验复用 shared validateQuoteInput，文案按 ux §8.2；422 fields 按 JSON path 映射到字段/条目行。
 * - accepted 只读；dirty 时站内离开确认 + beforeunload；移动端固定底栏唯一保存入口。
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router-dom';
import { LIMITS, computeQuoteMetrics } from '../../shared/quote.js';
import type {
  FieldErrors,
  Quote,
  QuoteMetrics,
  ShareInfo,
  Template,
} from '../../shared/types.js';
import { ApiRequestError, api, mapServerFields } from '../lib/api.js';
import { useDocumentTitle, useMediaQuery } from '../lib/hooks.js';
import { fmtHourly, fmtMoney } from '../lib/format.js';
import {
  createDefaultDraft,
  createEmptyItem,
  draftFingerprint,
  draftFromInput,
  draftLineTotal,
  draftSubtotalCents,
  normalizeAmountInput,
  normalizeHoursInput,
  normalizePercentInput,
  validateDraft,
  type QuoteDraft,
} from '../lib/draft.js';
import { SiteHeader } from '../components/SiteHeader.js';
import { HEALTH_LABEL, HealthBadge, StatusBadge } from '../components/Badge.js';
import { ConfirmDialog } from '../components/ConfirmDialog.js';
import { ErrorBar, ErrorSummary, Spinner } from '../components/Feedback.js';
import { ReportPanel, type ReportLevel } from '../components/ReportPanel.js';
import { SharePanel } from '../components/SharePanel.js';
import { useToast } from '../components/Toast.js';
import { AlertIcon, LockIcon, TrashIcon } from '../components/Icon.js';

type LoadState = 'loading' | 'ready' | 'notFound' | 'error';

type TemplatesState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; templates: Template[] };

type FormError = {
  kind: 'generic' | 'validation' | 'accepted' | 'deleted';
  message: string;
};

type NumericDraftField =
  | 'discountCents'
  | 'estimatedHours'
  | 'directCostCents'
  | 'taxRateBps'
  | 'platformFeeRateBps'
  | 'targetHourlyCents';

function FieldError({ id, message }: { id: string; message?: string | null }) {
  if (!message) return null;
  return (
    <p className="field__error" id={id}>
      <AlertIcon size={14} className="field__error-icon" />
      <span>{message}</span>
    </p>
  );
}

function describedBy(inputId: string, hasHelper: boolean, hasError: boolean): string | undefined {
  const ids: string[] = [];
  if (hasHelper) ids.push(`${inputId}-helper`);
  if (hasError) ids.push(`${inputId}-error`);
  return ids.length > 0 ? ids.join(' ') : undefined;
}

function TemplateStrip({
  state,
  onPick,
  onRetry,
}: {
  state: TemplatesState;
  onPick: (template: Template) => void;
  onRetry: () => void;
}) {
  return (
    <section className="template-strip" aria-labelledby="template-title">
      <div className="template-strip__head">
        <h2 className="template-strip__title" id="template-title">
          没有头绪？从模板开始
        </h2>
        <p className="template-strip__hint">套用后可继续修改</p>
      </div>

      {state.status === 'loading' ? (
        <div className="template-strip__loading" aria-busy="true">
          <p className="template-strip__loading-text" role="status">
            正在加载模板…
          </p>
          <div className="template-strip__grid" aria-hidden="true">
            {[0, 1, 2].map((index) => (
              <div className="template-card template-card--skeleton" key={index}>
                <span className="skeleton skeleton--template-title" />
                <span className="skeleton skeleton--template-desc" />
              </div>
            ))}
          </div>
        </div>
      ) : state.status === 'error' ? (
        <p className="template-strip__error">
          <span>模板加载失败</span>
          <button type="button" className="text-button" onClick={onRetry}>
            重试
          </button>
        </p>
      ) : (
        <div className="template-strip__grid">
          {state.templates.map((template) => (
            <button
              type="button"
              className="template-card"
              key={template.id}
              onClick={() => onPick(template)}
            >
              <span className="template-card__name">{template.name}</span>
              <span className="template-card__desc">{template.description}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function EditorSkeleton() {
  return (
    <div className="editor-grid editor-skeleton" aria-busy="true">
      <span className="sr-only" role="status">
        正在加载报价…
      </span>
      <div className="editor-col editor-col--form">
        <div className="form-sheet form-sheet--skeleton" aria-hidden="true">
          {[0, 1, 2].map((group) => (
            <div className="editor-sk-group" key={group}>
              <span className="skeleton skeleton--section-title" />
              <span className="skeleton skeleton--field" />
              <span className="skeleton skeleton--field" />
              <span className="skeleton skeleton--field" />
            </div>
          ))}
        </div>
      </div>
      <div className="editor-col editor-col--side" aria-hidden="true">
        <div className="report report--skeleton">
          <div className="report__head">
            <span className="skeleton skeleton--bar-title" />
          </div>
          <div className="report__body">
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <span
                key={index}
                className={`skeleton ${index === 0 ? 'skeleton--report-hero' : 'skeleton--report-row'}`}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function EditorPage({ mode = 'edit' }: { mode?: 'new' | 'edit' }) {
  const isNew = mode === 'new';
  const params = useParams();
  const id = isNew ? '' : (params.id ?? '');
  const navigate = useNavigate();
  const { showToast } = useToast();
  const isMobile = useMediaQuery('(max-width: 767px)');

  const [loadState, setLoadState] = useState<LoadState>(isNew ? 'ready' : 'loading');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [draft, setDraft] = useState<QuoteDraft>(() => createDefaultDraft());
  const [baselineFingerprint, setBaselineFingerprint] = useState<string>(() =>
    draftFingerprint(createDefaultDraft()),
  );
  const [authoritativeMetrics, setAuthoritativeMetrics] = useState<QuoteMetrics | null>(null);

  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [serverFieldErrors, setServerFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<FormError | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const [templatesState, setTemplatesState] = useState<TemplatesState>({ status: 'loading' });
  const [templateAttempt, setTemplateAttempt] = useState(0);
  const [pendingTemplate, setPendingTemplate] = useState<Template | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [focusRequest, setFocusRequest] = useState<string | null>(null);
  const bypassBlockerRef = useRef(false);
  const dirtyRef = useRef(false);

  // -------------------------------------------------------------------------
  // 派生：校验、实时体检、dirty
  // -------------------------------------------------------------------------
  const validation = useMemo(() => validateDraft(draft), [draft]);
  const previewMetrics = useMemo(
    () => (validation.computeValue ? computeQuoteMetrics(validation.computeValue) : null),
    [validation.computeValue],
  );
  const dirty = useMemo(
    () => draftFingerprint(draft) !== baselineFingerprint,
    [draft, baselineFingerprint],
  );
  const problems = useMemo(
    () =>
      Object.entries(validation.errors)
        .filter(([key]) => key !== 'title')
        .map(([key, text]) => ({ key, text })),
    [validation.errors],
  );
  const allErrors = useMemo<FieldErrors>(() => {
    const merged: FieldErrors = { ...validation.errors };
    for (const [key, message] of Object.entries(serverFieldErrors)) {
      if (!(key in merged)) merged[key] = message;
    }
    return merged;
  }, [validation.errors, serverFieldErrors]);

  const readOnly = quote?.status === 'accepted';
  const hasErrors = Object.keys(allErrors).length > 0;
  const summaryCount = submitAttempted ? Object.keys(allErrors).length : 0;

  const displayMetrics = !dirty && authoritativeMetrics ? authoritativeMetrics : previewMetrics;
  const reportLevel: ReportLevel = displayMetrics ? displayMetrics.healthLevel : 'pending';
  const reportTargetHourly =
    !dirty && authoritativeMetrics
      ? quote
        ? quote.targetHourlyCents
        : null
      : validation.computeValue
        ? validation.computeValue.targetHourlyCents
        : null;

  const subtotalCents = useMemo(() => draftSubtotalCents(draft), [draft]);

  const pageTitle = isNew
    ? '新建报价 · 报价有底'
    : quote
      ? `${quote.title} · 编辑 · 报价有底`
      : '编辑报价 · 报价有底';
  useDocumentTitle(pageTitle);

  // -------------------------------------------------------------------------
  // 载入：编辑页 GET /api/quotes/:id；新建页重置空白草稿
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (isNew) {
      const fresh = createDefaultDraft();
      setLoadState('ready');
      setQuote(null);
      setDraft(fresh);
      setBaselineFingerprint(draftFingerprint(fresh));
      setAuthoritativeMetrics(null);
      setTouched(new Set());
      setSubmitAttempted(false);
      setServerFieldErrors({});
      setFormError(null);
      setDeleteOpen(false);
      setDeleting(false);
      setDeleteError(null);
      return;
    }

    let cancelled = false;
    setLoadState('loading');
    setQuote(null);
    setAuthoritativeMetrics(null);
    setTouched(new Set());
    setSubmitAttempted(false);
    setServerFieldErrors({});
    setFormError(null);

    api
      .getQuote(id)
      .then((loaded) => {
        if (cancelled) return;
        const loadedDraft = draftFromInput(loaded);
        setQuote(loaded);
        setDraft(loadedDraft);
        setBaselineFingerprint(draftFingerprint(loadedDraft));
        setAuthoritativeMetrics(loaded.metrics);
        setLoadState('ready');
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiRequestError && error.status === 404) setLoadState('notFound');
        else setLoadState('error');
      });

    return () => {
      cancelled = true;
    };
  }, [isNew, id, loadAttempt]);

  // 新建页模板：GET /api/templates（失败不阻塞手动填写，可重试）
  useEffect(() => {
    if (!isNew) return;
    let cancelled = false;
    setTemplatesState({ status: 'loading' });
    api
      .getTemplates()
      .then((payload) => {
        if (cancelled) return;
        setTemplatesState({ status: 'ready', templates: payload.templates });
      })
      .catch(() => {
        if (cancelled) return;
        setTemplatesState({ status: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [isNew, templateAttempt]);

  // 模板请求重新加载 / 切换路由后清除「绕过离开确认」标记
  useEffect(() => {
    bypassBlockerRef.current = false;
  }, [isNew, id]);

  // 离开确认：dirty 时拦截站内导航（链接、品牌、面包屑、浏览器后退）
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (loadState !== 'ready') return false;
    if (!dirty || bypassBlockerRef.current) return false;
    return currentLocation.pathname !== nextLocation.pathname;
  });

  // 关闭/刷新标签页：浏览器离开确认
  dirtyRef.current = loadState === 'ready' && dirty;
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  // 添加条目 / 删除条目后的焦点落点
  useEffect(() => {
    if (!focusRequest) return;
    const element = document.getElementById(focusRequest);
    if (element instanceof HTMLElement) element.focus();
    setFocusRequest(null);
  }, [focusRequest]);

  // -------------------------------------------------------------------------
  // 工具：字段错误、聚焦、触摸、更新草稿
  // -------------------------------------------------------------------------
  function errorFor(key: string): string | null {
    if (!(key in allErrors)) return null;
    if (submitAttempted || touched.has(key)) return allErrors[key] ?? null;
    return null;
  }

  function domIdForErrorKey(key: string): string | null {
    if (key === 'title') return 'field-title';
    if (key === 'items') {
      return draft.items.length > 0 ? `item-${draft.items[0].key}-name` : 'add-item-button';
    }
    const match = /^items\[(\d+)\]\.(name|quantity|unitPriceCents)$/.exec(key);
    if (match) {
      const index = Number(match[1]);
      const item = draft.items[index] ?? draft.items[0];
      if (!item) return 'add-item-button';
      if (match[2] === 'name') return `item-${item.key}-name`;
      if (match[2] === 'quantity') return `item-${item.key}-quantity`;
      return `item-${item.key}-price`;
    }
    switch (key) {
      case 'discountCents':
        return 'field-discount';
      case 'estimatedHours':
        return 'field-hours';
      case 'directCostCents':
        return 'field-directCost';
      case 'taxRateBps':
        return 'field-taxRate';
      case 'platformFeeRateBps':
        return 'field-platformRate';
      case 'targetHourlyCents':
        return 'field-targetHourly';
      default:
        return null;
    }
  }

  function focusField(key: string) {
    const domId = domIdForErrorKey(key);
    if (!domId) return;
    const element = document.getElementById(domId);
    if (!element) return;
    if (typeof element.scrollIntoView === 'function') {
      element.scrollIntoView({ block: 'center' });
    }
    if (element instanceof HTMLElement) element.focus({ preventScroll: true });
  }

  function markTouched(key: string) {
    setTouched((previous) => {
      if (previous.has(key)) return previous;
      const next = new Set(previous);
      next.add(key);
      return next;
    });
  }

  function clearServerFieldErrors() {
    setServerFieldErrors((previous) => (Object.keys(previous).length > 0 ? {} : previous));
  }

  function updateTextField(field: 'title', value: string) {
    setDraft((previous) => ({ ...previous, [field]: value }));
    clearServerFieldErrors();
  }

  function updateNumericField(field: NumericDraftField, value: string) {
    setDraft((previous) => ({ ...previous, [field]: value }));
    clearServerFieldErrors();
  }

  function normalizeNumericOnBlur(field: NumericDraftField) {
    setDraft((previous) => {
      let nextValue = previous[field];
      if (field === 'discountCents' || field === 'directCostCents') {
        nextValue = normalizeAmountInput(previous[field], true);
      } else if (field === 'targetHourlyCents') {
        nextValue = normalizeAmountInput(previous[field], false);
      } else if (field === 'taxRateBps' || field === 'platformFeeRateBps') {
        nextValue = normalizePercentInput(previous[field]);
      } else {
        nextValue = normalizeHoursInput(previous[field]);
      }
      if (nextValue === previous[field]) return previous;
      return { ...previous, [field]: nextValue };
    });
  }

  function updateItem(index: number, patch: Partial<{ name: string; quantity: string; unitPriceCents: string }>) {
    setDraft((previous) => ({
      ...previous,
      items: previous.items.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    }));
    clearServerFieldErrors();
  }

  function normalizeItemPriceOnBlur(index: number) {
    setDraft((previous) => {
      const item = previous.items[index];
      if (!item) return previous;
      const normalized = normalizeAmountInput(item.unitPriceCents, false);
      if (normalized === item.unitPriceCents) return previous;
      return {
        ...previous,
        items: previous.items.map((entry, itemIndex) =>
          itemIndex === index ? { ...entry, unitPriceCents: normalized } : entry,
        ),
      };
    });
  }

  function addItem() {
    if (readOnly || draft.items.length >= LIMITS.itemsMax) return;
    const item = createEmptyItem();
    setDraft((previous) => ({ ...previous, items: [...previous.items, item] }));
    clearServerFieldErrors();
    setFocusRequest(`item-${item.key}-name`);
  }

  function removeItem(index: number) {
    if (readOnly) return;
    const nextItem = draft.items[index + 1] ?? draft.items[index - 1] ?? null;
    setDraft((previous) => ({
      ...previous,
      items: previous.items.filter((_, itemIndex) => itemIndex !== index),
    }));
    setTouched(new Set());
    clearServerFieldErrors();
    setFocusRequest(nextItem ? `item-${nextItem.key}-name` : 'add-item-button');
  }

  // -------------------------------------------------------------------------
  // 模板
  // -------------------------------------------------------------------------
  function applyTemplate(template: Template) {
    const applied = draftFromInput(template.input);
    setDraft(applied);
    setTouched(new Set());
    setSubmitAttempted(false);
    setServerFieldErrors({});
    setFormError(null);
    setPendingTemplate(null);
    showToast(`已套用「${template.name}」模板，可继续修改`);
    setFocusRequest('field-title');
  }

  function handlePickTemplate(template: Template) {
    if (dirty) {
      setPendingTemplate(template);
      return;
    }
    applyTemplate(template);
  }

  // -------------------------------------------------------------------------
  // 保存
  // -------------------------------------------------------------------------
  function handleSaveError(error: unknown) {
    if (!(error instanceof ApiRequestError)) {
      setFormError({ kind: 'generic', message: '保存失败，请稍后重试。你的修改还在，请重试。' });
      return;
    }

    if (error.status === 422 && error.fields) {
      const { mapped, unmapped } = mapServerFields(error.fields);
      if (Object.keys(mapped).length > 0) {
        setSubmitAttempted(true);
        setServerFieldErrors(mapped);
        const firstKey = Object.keys(mapped)[0];
        if (firstKey) focusField(firstKey);
      }
      if (unmapped.length > 0 || Object.keys(mapped).length === 0) {
        setFormError({
          kind: 'validation',
          message: `保存失败：${unmapped.length > 0 ? unmapped.join('；') : error.message}。你的修改还在，请重试。`,
        });
      } else {
        setFormError(null);
      }
      return;
    }

    if (error.status === 409 && error.code === 'QUOTE_ACCEPTED') {
      setFormError({
        kind: 'accepted',
        message: '客户已确认这份报价，你的修改未保存。请刷新查看最新状态。',
      });
      return;
    }

    if (error.status === 404) {
      setFormError({ kind: 'deleted', message: '这份报价已被删除，无法保存。' });
      return;
    }

    if (error.kind === 'timeout') {
      setFormError({ kind: 'generic', message: '保存超时，请重试。你的修改还在。' });
      return;
    }

    if (error.kind === 'network') {
      setFormError({ kind: 'generic', message: '保存失败：网络异常。你的修改还在，请重试。' });
      return;
    }

    setFormError({
      kind: 'generic',
      message: `保存失败：${error.message || '服务暂时不可用'}。你的修改还在，请重试。`,
    });
  }

  async function handleSave() {
    if (savingRef.current || saving || readOnly || loadState !== 'ready') return;

    const result = validateDraft(draft);
    if (result.value === null) {
      setSubmitAttempted(true);
      clearServerFieldErrors();
      setFormError(null);
      const firstKey = result.firstErrorKey;
      if (firstKey) focusField(firstKey);
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setServerFieldErrors({});
    setFormError(null);

    try {
      if (isNew) {
        const created = await api.createQuote(result.value);
        const savedDraft = draftFromInput(created);
        setQuote(created);
        setDraft(savedDraft);
        setBaselineFingerprint(draftFingerprint(savedDraft));
        setAuthoritativeMetrics(created.metrics);
        setTouched(new Set());
        setSubmitAttempted(false);
        showToast('报价已保存，可生成客户分享链接');
        bypassBlockerRef.current = true;
        navigate(`/app/quotes/${created.id}`, { replace: true });
      } else {
        const updated = await api.updateQuote(id, result.value);
        const savedDraft = draftFromInput(updated);
        setQuote(updated);
        setDraft(savedDraft);
        setBaselineFingerprint(draftFingerprint(savedDraft));
        setAuthoritativeMetrics(updated.metrics);
        setTouched(new Set());
        setSubmitAttempted(false);
        showToast('已保存');
      }
    } catch (error) {
      handleSaveError(error);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  // -------------------------------------------------------------------------
  // 分享 / 删除
  // -------------------------------------------------------------------------
  function handleShareChange(share: ShareInfo) {
    setQuote((previous) => {
      if (!previous) return previous;
      return {
        ...previous,
        share,
        status: share.status === 'accepted' ? 'accepted' : 'shared',
      };
    });
  }

  function openDeleteDialog() {
    setDeleteError(null);
    setDeleting(false);
    setDeleteOpen(true);
  }

  function closeDeleteDialog() {
    if (deleting) return;
    setDeleteOpen(false);
    setDeleteError(null);
  }

  async function confirmDelete() {
    if (!quote || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.deleteQuote(quote.id);
      setDeleteOpen(false);
      showToast('报价已删除');
      bypassBlockerRef.current = true;
      navigate('/app');
    } catch (error) {
      if (error instanceof ApiRequestError && (error.status === 404 || error.code === 'QUOTE_NOT_FOUND')) {
        setDeleteOpen(false);
        showToast('这份报价已不存在');
        bypassBlockerRef.current = true;
        navigate('/app');
      } else {
        setDeleteError('删除失败，请重试。');
      }
    } finally {
      setDeleting(false);
    }
  }

  function handleMobileSummary() {
    if (submitAttempted) {
      const firstKey = Object.keys(allErrors)[0];
      if (firstKey) {
        focusField(firstKey);
        return;
      }
    }
    const report = document.getElementById('report-panel');
    if (report && typeof report.scrollIntoView === 'function') {
      report.scrollIntoView({ block: 'start' });
    }
  }

  // -------------------------------------------------------------------------
  // 渲染
  // -------------------------------------------------------------------------
  const errorBarActions =
    formError?.kind === 'accepted' ? (
      <>
        <button
          type="button"
          className="btn btn--secondary"
          onClick={() => window.location.reload()}
        >
          刷新页面
        </button>
        <button
          type="button"
          className="btn btn--secondary"
          onClick={() => {
            bypassBlockerRef.current = true;
            navigate('/app');
          }}
        >
          返回工作台
        </button>
      </>
    ) : formError?.kind === 'deleted' ? (
      <button
        type="button"
        className="btn btn--secondary"
        onClick={() => {
          bypassBlockerRef.current = true;
          navigate('/app');
        }}
      >
        返回工作台
      </button>
    ) : undefined;

  const ready = loadState === 'ready';

  return (
    <div className="page editor-page">
      <SiteHeader variant="app" />

      <main id="main" className="container container--editor editor-main">
        <nav className="breadcrumb" aria-label="面包屑">
          <Link to="/app">工作台</Link>
          <span className="breadcrumb__sep" aria-hidden="true">
            /
          </span>
          <span aria-current="page">{isNew ? '新建报价' : '编辑报价'}</span>
        </nav>

        <div className="editor-heading">
          <h1 className="editor-title">{isNew ? '新建报价' : '编辑报价'}</h1>
          {!isNew && quote ? <StatusBadge status={quote.status} /> : null}
        </div>

        {readOnly ? (
          <div className="lock-banner">
            <LockIcon size={16} className="lock-banner__icon" />
            <p className="lock-banner__text">客户已确认这份报价，报价已锁定。如需调整，请新建报价。</p>
            <Link to="/app/new" className="text-link lock-banner__link">
              新建报价
            </Link>
          </div>
        ) : null}

        {!isNew && loadState === 'loading' ? <EditorSkeleton /> : null}

        {!isNew && loadState === 'notFound' ? (
          <div className="panel-state panel-state--notfound">
            <h2 className="panel-state__title">这份报价不存在或已被删除</h2>
            <p className="panel-state__text">请返回工作台，或新建一份报价。</p>
            <div className="panel-state__actions">
              <Link to="/app" className="btn btn--primary">
                返回工作台
              </Link>
              <Link to="/app/new" className="btn btn--secondary">
                新建报价
              </Link>
            </div>
          </div>
        ) : null}

        {!isNew && loadState === 'error' ? (
          <div className="panel-state panel-state--error">
            <AlertIcon size={28} className="panel-state__icon" />
            <h2 className="panel-state__title">报价加载失败</h2>
            <p className="panel-state__text">请检查网络或本地服务是否在运行，然后重试。</p>
            <div className="panel-state__actions">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => setLoadAttempt((value) => value + 1)}
              >
                重试
              </button>
              <Link to="/app" className="btn btn--secondary">
                返回工作台
              </Link>
            </div>
          </div>
        ) : null}

        {ready ? (
          <form
            className="editor-form"
            noValidate
            aria-label={isNew ? '新建报价表单' : '编辑报价表单'}
            onSubmit={(event) => {
              event.preventDefault();
            }}
          >
            <div className="editor-grid">
              <div className="editor-col editor-col--form">
                {isNew ? (
                  <TemplateStrip
                    state={templatesState}
                    onPick={handlePickTemplate}
                    onRetry={() => setTemplateAttempt((value) => value + 1)}
                  />
                ) : null}

                <div className="form-sheet">
                  <ErrorSummary count={summaryCount} />
                  {formError ? (
                    <ErrorBar className="editor-error-bar" actions={errorBarActions}>
                      {formError.message}
                    </ErrorBar>
                  ) : null}

                  <section className="form-group" aria-labelledby="group-content">
                    <h2 className="form-group__title" id="group-content">
                      报价内容
                    </h2>

                    <div className="field">
                      <label className="field__label" htmlFor="field-title">
                        报价名称
                        <span className="field__required" aria-hidden="true">
                          *
                        </span>
                      </label>
                      <input
                        id="field-title"
                        className="input"
                        type="text"
                        value={draft.title}
                        readOnly={readOnly}
                        required
                        placeholder="如：官网改版报价"
                        autoComplete="off"
                        onChange={(event) => updateTextField('title', event.target.value)}
                        onBlur={() => markTouched('title')}
                        aria-invalid={errorFor('title') ? true : undefined}
                        aria-describedby={describedBy('field-title', true, !!errorFor('title'))}
                      />
                      <p className="field__helper" id="field-title-helper">
                        客户会在分享页看到这个名称。
                      </p>
                      <FieldError id="field-title-error" message={errorFor('title')} />
                    </div>

                    <div className="items-group">
                      <div className="items-group__head">
                        <p className="field__label">
                          报价条目
                          <span className="field__required" aria-hidden="true">
                            *
                          </span>
                        </p>
                        <p className="field__helper">客户分享页只展示条目、优惠和总价。</p>
                      </div>

                      {draft.items.length === 0 ? (
                        <p className="items-empty">还没有条目</p>
                      ) : (
                        <ul className="item-list">
                          {draft.items.map((item, index) => {
                            const prefix = `items[${index}]`;
                            const nameError = errorFor(`${prefix}.name`);
                            const quantityError = errorFor(`${prefix}.quantity`);
                            const priceError = errorFor(`${prefix}.unitPriceCents`);
                            const lineTotal = draftLineTotal(item);
                            const nameId = `item-${item.key}-name`;
                            const quantityId = `item-${item.key}-quantity`;
                            const priceId = `item-${item.key}-price`;

                            return (
                              <li key={item.key}>
                                <fieldset
                                  className={`item-row${readOnly ? ' item-row--readonly' : ''}`}
                                >
                                  <legend className="sr-only">条目 {index + 1}</legend>

                                  <div className="item-row__field item-row__field--name">
                                    <label className="field__label" htmlFor={nameId}>
                                      名称
                                    </label>
                                    <input
                                      id={nameId}
                                      className="input"
                                      type="text"
                                      value={item.name}
                                      readOnly={readOnly}
                                      required
                                      placeholder="如：页面设计"
                                      autoComplete="off"
                                      aria-label={`条目 ${index + 1} 名称`}
                                      onChange={(event) =>
                                        updateItem(index, { name: event.target.value })
                                      }
                                      onBlur={() => markTouched(`${prefix}.name`)}
                                      aria-invalid={nameError ? true : undefined}
                                      aria-describedby={nameError ? `${nameId}-error` : undefined}
                                    />
                                    <FieldError id={`${nameId}-error`} message={nameError} />
                                  </div>

                                  <div className="item-row__field item-row__field--qty">
                                    <label className="field__label" htmlFor={quantityId}>
                                      数量
                                    </label>
                                    <input
                                      id={quantityId}
                                      className="input"
                                      type="text"
                                      inputMode="numeric"
                                      value={item.quantity}
                                      readOnly={readOnly}
                                      required
                                      autoComplete="off"
                                      aria-label={`条目 ${index + 1} 数量`}
                                      onChange={(event) =>
                                        updateItem(index, { quantity: event.target.value })
                                      }
                                      onBlur={() => markTouched(`${prefix}.quantity`)}
                                      aria-invalid={quantityError ? true : undefined}
                                      aria-describedby={
                                        quantityError ? `${quantityId}-error` : undefined
                                      }
                                    />
                                    <FieldError
                                      id={`${quantityId}-error`}
                                      message={quantityError}
                                    />
                                  </div>

                                  <div className="item-row__field item-row__field--price">
                                    <label className="field__label" htmlFor={priceId}>
                                      单价
                                    </label>
                                    <div className="control">
                                      <span className="control__prefix" aria-hidden="true">
                                        ¥
                                      </span>
                                      <input
                                        id={priceId}
                                        className="input input--has-prefix"
                                        type="text"
                                        inputMode="decimal"
                                        value={item.unitPriceCents}
                                        readOnly={readOnly}
                                        required
                                        placeholder="0.00"
                                        autoComplete="off"
                                        aria-label={`条目 ${index + 1} 单价`}
                                        onChange={(event) =>
                                          updateItem(index, { unitPriceCents: event.target.value })
                                        }
                                        onBlur={() => {
                                          markTouched(`${prefix}.unitPriceCents`);
                                          normalizeItemPriceOnBlur(index);
                                        }}
                                        aria-invalid={priceError ? true : undefined}
                                        aria-describedby={priceError ? `${priceId}-error` : undefined}
                                      />
                                    </div>
                                    <FieldError id={`${priceId}-error`} message={priceError} />
                                  </div>

                                  <div className="item-row__field item-row__total">
                                    <span className="field__label">小计</span>
                                    <span className="item-row__total-value num">
                                      {lineTotal === null ? '—' : fmtMoney(lineTotal)}
                                    </span>
                                  </div>

                                  {!readOnly ? (
                                    <button
                                      type="button"
                                      className="btn btn--danger-ghost icon-btn item-row__remove"
                                      onClick={() => removeItem(index)}
                                      aria-label={`删除条目 ${index + 1}`}
                                      title="删除条目"
                                    >
                                      <TrashIcon size={16} />
                                    </button>
                                  ) : null}
                                </fieldset>
                              </li>
                            );
                          })}
                        </ul>
                      )}

                      {!readOnly ? (
                        <button
                          type="button"
                          id="add-item-button"
                          className="btn btn--secondary btn--block add-item"
                          onClick={addItem}
                          disabled={draft.items.length >= LIMITS.itemsMax}
                        >
                          ＋ 添加条目
                        </button>
                      ) : null}
                      {draft.items.length >= LIMITS.itemsMax ? (
                        <p className="items-hint">最多添加 {LIMITS.itemsMax} 条</p>
                      ) : null}

                      {errorFor('items') ? (
                        <p className="field__error items-group__error" id="items-error">
                          <AlertIcon size={14} className="field__error-icon" />
                          <span>{errorFor('items')}</span>
                        </p>
                      ) : null}

                      <div className="items-subtotal">
                        <span className="items-subtotal__label">条目合计</span>
                        <span className="items-subtotal__value num">
                          {subtotalCents === null ? '—' : fmtMoney(subtotalCents)}
                        </span>
                      </div>
                    </div>

                    <div className="field">
                      <label className="field__label" htmlFor="field-discount">
                        优惠
                      </label>
                      <div className="control">
                        <span className="control__prefix" aria-hidden="true">
                          ¥
                        </span>
                        <input
                          id="field-discount"
                          className="input input--has-prefix"
                          type="text"
                          inputMode="decimal"
                          value={draft.discountCents}
                          readOnly={readOnly}
                          placeholder="0.00"
                          autoComplete="off"
                          onChange={(event) =>
                            updateNumericField('discountCents', event.target.value)
                          }
                          onBlur={() => {
                            markTouched('discountCents');
                            normalizeNumericOnBlur('discountCents');
                          }}
                          aria-invalid={errorFor('discountCents') ? true : undefined}
                          aria-describedby={describedBy(
                            'field-discount',
                            true,
                            !!errorFor('discountCents'),
                          )}
                        />
                      </div>
                      <p className="field__helper" id="field-discount-helper">
                        给客户的总价减免，会直接减少利润；必须小于条目合计。
                      </p>
                      <FieldError id="field-discount-error" message={errorFor('discountCents')} />
                    </div>
                  </section>

                  <section className="form-group" aria-labelledby="group-delivery">
                    <h2 className="form-group__title" id="group-delivery">
                      交付与成本
                    </h2>

                    <div className="field-row">
                      <div className="field">
                        <label className="field__label" htmlFor="field-hours">
                          预估工时
                          <span className="field__required" aria-hidden="true">
                            *
                          </span>
                        </label>
                        <div className="control">
                          <input
                            id="field-hours"
                            className="input input--has-suffix"
                            type="text"
                            inputMode="decimal"
                            value={draft.estimatedHours}
                            readOnly={readOnly}
                            required
                            placeholder="40"
                            autoComplete="off"
                            onChange={(event) =>
                              updateNumericField('estimatedHours', event.target.value)
                            }
                            onBlur={() => {
                              markTouched('estimatedHours');
                              normalizeNumericOnBlur('estimatedHours');
                            }}
                            aria-invalid={errorFor('estimatedHours') ? true : undefined}
                            aria-describedby={describedBy(
                              'field-hours',
                              true,
                              !!errorFor('estimatedHours'),
                            )}
                          />
                          <span className="control__suffix" aria-hidden="true">
                            小时
                          </span>
                        </div>
                        <p className="field__helper" id="field-hours-helper">
                          含沟通、改稿、返工与联调；真实时薪 = 利润 ÷ 预估工时。
                        </p>
                        <FieldError id="field-hours-error" message={errorFor('estimatedHours')} />
                      </div>

                      <div className="field">
                        <label className="field__label" htmlFor="field-directCost">
                          直接成本
                        </label>
                        <div className="control">
                          <span className="control__prefix" aria-hidden="true">
                            ¥
                          </span>
                          <input
                            id="field-directCost"
                            className="input input--has-prefix"
                            type="text"
                            inputMode="decimal"
                            value={draft.directCostCents}
                            readOnly={readOnly}
                            placeholder="0.00"
                            autoComplete="off"
                            onChange={(event) =>
                              updateNumericField('directCostCents', event.target.value)
                            }
                            onBlur={() => {
                              markTouched('directCostCents');
                              normalizeNumericOnBlur('directCostCents');
                            }}
                            aria-invalid={errorFor('directCostCents') ? true : undefined}
                            aria-describedby={describedBy(
                              'field-directCost',
                              true,
                              !!errorFor('directCostCents'),
                            )}
                          />
                        </div>
                        <p className="field__helper" id="field-directCost-helper">
                          为这单直接花的钱：外包、素材、软件、差旅等。
                        </p>
                        <FieldError
                          id="field-directCost-error"
                          message={errorFor('directCostCents')}
                        />
                      </div>
                    </div>
                  </section>

                  <section className="form-group" aria-labelledby="group-rates">
                    <h2 className="form-group__title" id="group-rates">
                      比例与目标
                    </h2>

                    <div className="field-row">
                      <div className="field">
                        <label className="field__label" htmlFor="field-taxRate">
                          税费比例
                          <span className="field__required" aria-hidden="true">
                            *
                          </span>
                        </label>
                        <div className="control">
                          <input
                            id="field-taxRate"
                            className="input input--has-suffix"
                            type="text"
                            inputMode="decimal"
                            value={draft.taxRateBps}
                            readOnly={readOnly}
                            required
                            placeholder="6"
                            autoComplete="off"
                            onChange={(event) =>
                              updateNumericField('taxRateBps', event.target.value)
                            }
                            onBlur={() => {
                              markTouched('taxRateBps');
                              normalizeNumericOnBlur('taxRateBps');
                            }}
                            aria-invalid={errorFor('taxRateBps') ? true : undefined}
                            aria-describedby={describedBy(
                              'field-taxRate',
                              true,
                              !!errorFor('taxRateBps'),
                            )}
                          />
                          <span className="control__suffix" aria-hidden="true">
                            %
                          </span>
                        </div>
                        <p className="field__helper" id="field-taxRate-helper">
                          按客户端总价计提的比例（%）。
                        </p>
                        <FieldError id="field-taxRate-error" message={errorFor('taxRateBps')} />
                      </div>

                      <div className="field">
                        <label className="field__label" htmlFor="field-platformRate">
                          平台抽成比例
                          <span className="field__required" aria-hidden="true">
                            *
                          </span>
                        </label>
                        <div className="control">
                          <input
                            id="field-platformRate"
                            className="input input--has-suffix"
                            type="text"
                            inputMode="decimal"
                            value={draft.platformFeeRateBps}
                            readOnly={readOnly}
                            required
                            placeholder="5"
                            autoComplete="off"
                            onChange={(event) =>
                              updateNumericField('platformFeeRateBps', event.target.value)
                            }
                            onBlur={() => {
                              markTouched('platformFeeRateBps');
                              normalizeNumericOnBlur('platformFeeRateBps');
                            }}
                            aria-invalid={errorFor('platformFeeRateBps') ? true : undefined}
                            aria-describedby={describedBy(
                              'field-platformRate',
                              true,
                              !!errorFor('platformFeeRateBps'),
                            )}
                          />
                          <span className="control__suffix" aria-hidden="true">
                            %
                          </span>
                        </div>
                        <p className="field__helper" id="field-platformRate-helper">
                          按客户端总价计提的抽成比例（%）。
                        </p>
                        <FieldError
                          id="field-platformRate-error"
                          message={errorFor('platformFeeRateBps')}
                        />
                      </div>
                    </div>

                    <div className="field">
                      <label className="field__label" htmlFor="field-targetHourly">
                        目标时薪
                        <span className="field__required" aria-hidden="true">
                          *
                        </span>
                      </label>
                      <div className="control control--target">
                        <input
                          id="field-targetHourly"
                          className="input input--has-suffix"
                          type="text"
                          inputMode="decimal"
                          value={draft.targetHourlyCents}
                          readOnly={readOnly}
                          required
                          placeholder="200"
                          autoComplete="off"
                          onChange={(event) =>
                            updateNumericField('targetHourlyCents', event.target.value)
                          }
                          onBlur={() => {
                            markTouched('targetHourlyCents');
                            normalizeNumericOnBlur('targetHourlyCents');
                          }}
                          aria-invalid={errorFor('targetHourlyCents') ? true : undefined}
                          aria-describedby={describedBy(
                            'field-targetHourly',
                            true,
                            !!errorFor('targetHourlyCents'),
                          )}
                        />
                        <span className="control__suffix" aria-hidden="true">
                          元/时
                        </span>
                      </div>
                      <p className="field__helper" id="field-targetHourly-helper">
                        你希望这单达到的时薪；低于它会提示未达标。
                      </p>
                      <FieldError
                        id="field-targetHourly-error"
                        message={errorFor('targetHourlyCents')}
                      />
                    </div>
                  </section>

                  {!readOnly && !isMobile ? (
                    <div className="editor-actions">
                      <button
                        type="button"
                        className="btn btn--primary btn--lg editor-save"
                        onClick={handleSave}
                        disabled={saving}
                        aria-busy={saving || undefined}
                      >
                        {saving ? (
                          <>
                            <Spinner />
                            保存中…
                          </>
                        ) : (
                          '保存报价'
                        )}
                      </button>
                    </div>
                  ) : null}

                  {readOnly && !isMobile ? (
                    <p className="editor-readonly-note">
                      这份报价已锁定，字段不可编辑，也没有保存按钮。
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="editor-col editor-col--side">
                <ReportPanel
                  level={reportLevel}
                  metrics={displayMetrics}
                  targetHourlyCents={reportTargetHourly}
                  problems={problems}
                  onLocate={focusField}
                />

                {!isNew && quote ? (
                  <SharePanel quote={quote} onShareChange={handleShareChange} />
                ) : null}

                {!isNew && quote ? (
                  <div className="editor-danger">
                    <button
                      type="button"
                      className="btn btn--danger-ghost editor-delete"
                      onClick={openDeleteDialog}
                    >
                      <TrashIcon size={16} />
                      删除报价
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </form>
        ) : null}
      </main>

      {isMobile && ready ? (
        readOnly ? (
          <div className="mobile-bar mobile-bar--locked" role="status">
            <StatusBadge status="accepted" />
            <span className="mobile-bar__locked-text">已确认，报价已锁定</span>
          </div>
        ) : (
          <div className="mobile-bar">
            <button
              type="button"
              className="mobile-bar__summary"
              onClick={handleMobileSummary}
              aria-label={
                displayMetrics
                  ? `查看报价体检：${HEALTH_LABEL[displayMetrics.healthLevel]}，真实时薪 ${fmtHourly(displayMetrics.trueHourlyCents)}`
                  : '查看报价体检：待完善'
              }
            >
              {displayMetrics ? <HealthBadge level={displayMetrics.healthLevel} /> : null}
              <span
                className={
                  displayMetrics
                    ? 'mobile-bar__hourly num'
                    : 'mobile-bar__hourly mobile-bar__hourly--pending'
                }
              >
                {displayMetrics ? fmtHourly(displayMetrics.trueHourlyCents) : '待完善 · 补齐后查看'}
              </span>
            </button>
            <button
              type="button"
              className="btn btn--primary mobile-bar__save"
              onClick={handleSave}
              disabled={saving}
              aria-busy={saving || undefined}
            >
              {saving ? (
                <>
                  <Spinner />
                  保存中…
                </>
              ) : (
                '保存报价'
              )}
            </button>
          </div>
        )
      ) : null}

      {/* 模板覆盖确认 */}
      <ConfirmDialog
        open={pendingTemplate !== null}
        title={pendingTemplate ? `套用「${pendingTemplate.name}」模板？` : '套用模板？'}
        safeLabel="保留当前内容"
        dangerLabel="覆盖并套用"
        onSafe={() => setPendingTemplate(null)}
        onDanger={() => {
          if (pendingTemplate) applyTemplate(pendingTemplate);
        }}
      >
        <p>套用后会覆盖你当前填写的内容，且无法撤销。</p>
      </ConfirmDialog>

      {/* 删除确认 */}
      <ConfirmDialog
        open={deleteOpen}
        title="删除这份报价？"
        safeLabel="保留报价"
        dangerLabel="删除报价"
        pendingLabel="删除中…"
        pending={deleting}
        error={deleteError}
        onSafe={closeDeleteDialog}
        onDanger={confirmDelete}
      >
        {quote ? (
          <>
            <p>删除「{quote.title}」后，报价和客户分享链接都会失效，且无法恢复。</p>
            {quote.status === 'accepted' ? <p>这份报价已被客户确认。</p> : null}
          </>
        ) : null}
      </ConfirmDialog>

      {/* 未保存修改离开确认（useBlocker） */}
      {blocker.state === 'blocked' ? (
        <ConfirmDialog
          open
          title="有未保存的修改"
          safeLabel="继续编辑"
          dangerLabel="放弃修改并离开"
          onSafe={() => {
            if (blocker.state === 'blocked') blocker.reset();
          }}
          onDanger={() => {
            if (blocker.state === 'blocked') blocker.proceed();
          }}
        >
          <p>离开后，你刚填写的修改会丢失。</p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
