/**
 * 首页 `/`（ux.md §3）：Hero → 三条痛点 → 三步走 → 常见误区 → 定价 → 候补 → Footer。
 * 静态内容 + 唯一动态区域候补表单；所有进入后台的 CTA 都指向 /app。
 * 示例卡数字由 shared computeQuoteMetrics 从官网改版模板真实计算，不手写假数。
 */

import { Fragment, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { computeQuoteMetrics, validateWaitlistInput } from '../../shared/quote.js';
import { TEMPLATES, cloneQuoteInput } from '../../shared/templates.js';
import type { QuoteMetrics } from '../../shared/types.js';
import { ApiRequestError, api } from '../lib/api.js';
import { useDocumentTitle } from '../lib/hooks.js';
import { fmtHourly, fmtMoney } from '../lib/format.js';
import { SiteHeader } from '../components/SiteHeader.js';
import { HomeFooter } from '../components/SiteFooter.js';
import { Seal } from '../components/Seal.js';
import { Ruler } from '../components/Ruler.js';
import { InlineFeedback, Spinner, type FeedbackKind } from '../components/Feedback.js';
import { CheckIcon, CrossIcon } from '../components/Icon.js';

const PAINS = [
  {
    mark: '漏',
    title: '工时只算了「做」的时间',
    body: '沟通、改稿、返工、联调都没算进去，真实时薪被悄悄腰斩。',
  },
  {
    mark: '扣',
    title: '总价看着还行，到手没多少',
    body: '税费、平台抽成、外包和软件成本一扣，利润薄得可怜，甚至是倒贴。',
  },
  {
    mark: '让',
    title: '报多少全凭感觉，让步没有底线',
    body: '不知道至少该报多少才达标、哪一单在赔钱，客户一砍价就只能凭感觉让。',
  },
] as const;

const STEPS = [
  {
    title: '填报价',
    body: '条目、优惠、预估工时、直接成本、税费、平台抽成、目标时薪；也可以一键套用模板，从零到有只要几秒。',
  },
  {
    title: '看体检',
    body: '立刻算出真实时薪、可落袋、利润、利润率和健康度；没达标会直接告诉你「至少该报多少」。',
  },
  {
    title: '发给客户',
    body: '生成一条不可猜的客户报价链接。客户打开就能看懂、在线确认，状态自动回写你的工作台。',
  },
] as const;

const PITFALLS = [
  { wrong: '「报总价就够了」', right: '总价是客户看的数，真实时薪才是你拿到的数。' },
  { wrong: '「这单我没花什么成本」', right: '你的时间就是最大的成本；漏算工时，等于给自己降薪。' },
  { wrong: '「先低价接单，后面再涨价」', right: '没有达标底线的低价单，做得越多亏得越多。' },
] as const;

const FREE_FEATURES = [
  '不限次报价体检与保存',
  '3 个模板：官网改版 / 小程序 MVP / 品牌视觉',
  '真实时薪、可落袋、利润、利润率、健康度与达标底线',
  '客户分享链接与在线确认',
] as const;

const PRO_FEATURES = ['更多行业模板', '客户确认回执（可导出留档）', '历史报价对比与趋势'] as const;

/** 首页示例卡 = 官网改版模板（A4 夹具）的真实计算结果。 */
const SAMPLE_TEMPLATE = TEMPLATES.find((template) => template.id === 'website-redesign') ?? TEMPLATES[0];
const SAMPLE_INPUT = cloneQuoteInput(SAMPLE_TEMPLATE.input);
const SAMPLE_METRICS: QuoteMetrics = computeQuoteMetrics(SAMPLE_INPUT);

type WaitlistFeedback = {
  kind: FeedbackKind;
  message: string;
};

function WaitlistForm() {
  const [email, setEmail] = useState('');
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<WaitlistFeedback | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingRef = useRef(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) return;

    if (email.trim() === '') {
      setFeedback({ kind: 'error', message: '请填写邮箱地址。' });
      inputRef.current?.focus();
      return;
    }
    const validation = validateWaitlistInput({ email });
    if (!validation.ok) {
      setFeedback({ kind: 'error', message: '请输入有效的邮箱地址，例如 name@example.com。' });
      inputRef.current?.focus();
      return;
    }

    pendingRef.current = true;
    setPending(true);
    setFeedback(null);
    try {
      const response = await api.joinWaitlist(validation.value.email);
      if (response.status === 'already_joined') {
        setFeedback({ kind: 'duplicate', message: '这个邮箱已经在候补名单里了，无需重复提交。' });
      } else {
        setFeedback({
          kind: 'success',
          message: '已加入候补名单。首版不发送邮件，你的邮箱已保存在本机候补名单中。',
        });
        setEmail('');
      }
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 422) {
        setFeedback({ kind: 'error', message: '请输入有效的邮箱地址，例如 name@example.com。' });
        inputRef.current?.focus();
      } else {
        setFeedback({ kind: 'error', message: '提交失败，请稍后重试。你填写的内容已保留。' });
      }
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  return (
    <form className="waitlist-form" onSubmit={handleSubmit} noValidate aria-labelledby="waitlist-title">
      <label className="waitlist-form__label" htmlFor="waitlist-email">
        邮箱
      </label>
      <div className="waitlist-form__row">
        <input
          id="waitlist-email"
          ref={inputRef}
          className="input waitlist-form__input"
          type="email"
          name="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="name@example.com"
          value={email}
          required
          aria-invalid={feedback?.kind === 'error' ? true : undefined}
          aria-describedby={feedback ? 'waitlist-feedback' : undefined}
          onChange={(event) => {
            setEmail(event.target.value);
            if (feedback?.kind === 'error') setFeedback(null);
          }}
          onFocus={() => {
            if (feedback?.kind === 'success' || feedback?.kind === 'duplicate') setFeedback(null);
          }}
        />
        <button
          type="submit"
          className="btn btn--primary waitlist-form__submit"
          disabled={pending}
          aria-busy={pending || undefined}
        >
          {pending ? (
            <>
              <Spinner />
              提交中…
            </>
          ) : (
            '加入候补'
          )}
        </button>
      </div>
      {feedback ? (
        <div id="waitlist-feedback" className="waitlist-form__feedback">
          <InlineFeedback kind={feedback.kind}>{feedback.message}</InlineFeedback>
        </div>
      ) : null}
    </form>
  );
}

function HeroSample() {
  return (
    <div className="sample-sheet" role="group" aria-label="体检示例">
      <div className="sample-sheet__head">
        <span className="sample-sheet__eyebrow">体检示例</span>
        <span className="sample-sheet__project">{SAMPLE_INPUT.title}</span>
      </div>

      <div className="sample-sheet__top">
        <div className="sample-sheet__metric">
          <p className="sample-sheet__label">真实时薪</p>
          <p className="sample-sheet__hourly num">{fmtHourly(SAMPLE_METRICS.trueHourlyCents)}</p>
          <p className="sample-sheet__target">目标 {fmtHourly(SAMPLE_INPUT.targetHourlyCents)}</p>
        </div>
        <Seal level="tight" />
      </div>

      <dl className="sample-sheet__rows">
        <div className="sample-sheet__row">
          <dt>客户端总价</dt>
          <dd className="num">{fmtMoney(SAMPLE_METRICS.totalCents)}</dd>
        </div>
        <div className="sample-sheet__row">
          <dt>达标底线</dt>
          <dd className="num">{fmtMoney(SAMPLE_METRICS.requiredTotalCents)}</dd>
        </div>
      </dl>

      <p className="sample-sheet__gap">还差 {fmtMoney(SAMPLE_METRICS.gapToTargetCents)} 达标</p>
      <Ruler metrics={SAMPLE_METRICS} />
      <p className="sample-sheet__hint">示例数字由官网改版模板真实计算得出。</p>
    </div>
  );
}

export function HomePage() {
  useDocumentTitle('报价有底 — 别让辛苦活，变成亏本单');

  return (
    <div className="page home-page">
      <SiteHeader variant="home" />

      <main id="main" className="home-main">
        <section className="home-hero" aria-labelledby="hero-title">
          <div className="container home-hero__grid">
            <div className="home-hero__copy">
              <p className="eyebrow">给独立开发者、设计师和小工作室的报价体检</p>
              <h1 className="home-hero__title" id="hero-title">
                别让辛苦活，
                <br />
                变成亏本单。
              </h1>
              <p className="home-hero__sub">
                把工时、成本、税费、平台抽成和优惠摊开算。3 分钟看清一单的真实时薪、可落袋金额，以及你至少该报多少才达标。
              </p>
              <div className="home-hero__actions">
                <Link to="/app" className="btn btn--primary btn--lg home-hero__primary">
                  免费体检我的报价
                </Link>
                <a href="#how" className="text-link home-hero__secondary">
                  看看怎么算
                </a>
              </div>
              <p className="home-hero__trust">无需注册 · 数据保存在本机 · 首版不接支付</p>
            </div>

            <div className="home-hero__sample">
              <HeroSample />
            </div>
          </div>
        </section>

        <section id="pain" className="section" aria-labelledby="pain-title">
          <div className="container">
            <div className="section-head">
              <h2 id="pain-title">报价时最常踩的三个坑</h2>
              <p className="section-head__sub">不是你不会算，是报价时少算了这几笔。</p>
            </div>
            <ul className="pain-grid">
              {PAINS.map((pain) => (
                <li className="pain-card" key={pain.mark}>
                  <span className="pain-card__mark" aria-hidden="true">
                    {pain.mark}
                  </span>
                  <h3 className="pain-card__title">{pain.title}</h3>
                  <p className="pain-card__body">{pain.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="how" className="section section--how" aria-labelledby="how-title">
          <div className="container">
            <div className="section-head">
              <h2 id="how-title">三步，给报价一个底</h2>
              <p className="section-head__sub">不用记账，也不用学财务。把数字填进去，答案自己出来。</p>
            </div>
            <ol className="how-grid">
              {STEPS.map((step, index) => (
                <li className="how-step" key={step.title}>
                  <span className="how-step__num num" aria-hidden="true">
                    {index + 1}
                  </span>
                  <h3 className="how-step__title">
                    <span className="sr-only">第 {index + 1} 步：</span>
                    {step.title}
                  </h3>
                  <p className="how-step__body">{step.body}</p>
                </li>
              ))}
            </ol>
            <p className="how-cta">
              <Link to="/app" className="text-link">
                开始体检，看看这单值不值 →
              </Link>
            </p>
          </div>
        </section>

        <section id="pitfalls" className="section section--pitfalls" aria-labelledby="pitfalls-title">
          <div className="container">
            <div className="section-head">
              <h2 id="pitfalls-title">越忙越穷，往往是这三个误区</h2>
            </div>
            <div className="pitfalls">
              {PITFALLS.map((pitfall) => (
                <Fragment key={pitfall.wrong}>
                  <div className="pitfall pitfall--wrong">
                    <CrossIcon size={14} className="pitfall__x" />
                    <p className="pitfall__quote">{pitfall.wrong}</p>
                  </div>
                  <div className="pitfall pitfall--right">
                    <p>{pitfall.right}</p>
                  </div>
                </Fragment>
              ))}
            </div>
          </div>
        </section>

        <section id="pricing" className="section section--pricing" aria-labelledby="pricing-title">
          <div className="container">
            <div className="section-head section-head--center">
              <h2 id="pricing-title">定价</h2>
              <p className="section-head__sub">先用 Free 把每一单算清楚；Pro 候补中，当前不收费。</p>
            </div>

            <div className="pricing-grid">
              <article className="price-card price-card--free" aria-labelledby="free-name">
                <h3 className="price-card__name" id="free-name">
                  Free
                </h3>
                <p className="price-card__price num">¥0</p>
                <p className="price-card__tagline">先把报价算清楚</p>
                <ul className="price-card__features">
                  {FREE_FEATURES.map((feature) => (
                    <li key={feature}>
                      <CheckIcon size={14} className="price-card__check" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
                <Link to="/app" className="btn btn--primary btn--block price-card__cta">
                  免费开始
                </Link>
              </article>

              <article className="price-card price-card--pro" aria-labelledby="pro-name">
                <div className="price-card__head">
                  <h3 className="price-card__name" id="pro-name">
                    Pro
                  </h3>
                  <span className="badge badge--neutral">候补中 · 当前不收费</span>
                </div>
                <p className="price-card__price price-card__price--tbd">待定</p>
                <p className="price-card__tagline">给接单更多的你</p>
                <ul className="price-card__features price-card__features--planned">
                  {PRO_FEATURES.map((feature) => (
                    <li key={feature}>
                      <span className="price-card__planned-text">{feature}</span>
                      <span className="plan-tag">规划中</span>
                    </li>
                  ))}
                </ul>
                <a href="#waitlist" className="btn btn--secondary btn--block price-card__cta">
                  加入候补
                </a>
              </article>
            </div>
          </div>
        </section>

        <section id="waitlist" className="section section--waitlist" aria-labelledby="waitlist-title">
          <div className="container">
            <div className="waitlist-sheet">
              <div className="waitlist-sheet__copy">
                <h2 id="waitlist-title">加入 Pro 候补名单</h2>
                <p>留下邮箱，记录你对 Pro 的需求。首版不发送邮件，邮箱只保存在本机候补名单中。</p>
              </div>
              <WaitlistForm />
            </div>
          </div>
        </section>
      </main>

      <HomeFooter />
    </div>
  );
}
