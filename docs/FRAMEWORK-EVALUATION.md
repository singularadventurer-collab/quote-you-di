# team-mode 实战评估 — 2026-12-16 夜

> 问题：这套基于 agents-guild 的多角色团队框架，在 DSH 下真的能把一个项目推好吗？它是否真的「越用越好用、越用越聪明」？

## 0. 一句话结论

**协作工程有效；长期自进化只看到了机制闭环，还没有拿到复利证据。**

- 这一夜 6 个角色、6 个共享任务、5 个交付角色全部一次验收；从选题到可运行全栈 + 测试 + 截图 + 商业分析，约 50 分钟。
- 18 条真实候选 → 6 个角色共同评审 → 7 条正式规则/打法晋升、9 条丢弃。**「候选→复盘→正式知识」机制跑通。**
- 但就一个项目、一次运行，无法证明下一次会更快/更少错；**「越用越聪明」目前是假设 + 先导证据，不是已证事实。**

## 1. 这次怎么用的

1. 读 `agents/coordinator.md`、coordinator rules/INDEX，按 `team-mode` skill 走启动序列。
2. DSH「智能体团队协作」共享任务板：`team_task_create` → 角色 `claim` → `team_task_update(complete)`，共 6 个 task（含 blocked_by 依赖）。全部按状态机走通。
3. 角色顺序：interaction-designer + architect 并行 → 冻结契约 → visual-designer + backend 并行 → frontend → coordinator QA + data-expert 商业分析。
4. 每份交付：读交付单 → 对 task.md AC → 重跑其证据 → 不通过退回；本次无退回轮次。
5. 复盘：写 `.team/runs/20261216-quote-you-di.md`，处理 6 个 inbox（晋升/丢弃/清理），更新 `memory/<role>` 与 INDEX。

## 2. 量化结果

| 指标 | 结果 |
|---|---:|
| 非协调者角色 | 6（交互、架构、视觉、后端、前端、数据） |
| DSH shared tasks | 6/6 claim→complete，0 卡住 |
| 角色交付单 | 6 |
| 人工退回轮次 | 0 |
| 首次验收率（coordinator 口径） | 6/6 = 100% |
| 总测试 | 154（server 122 + client 32），8 文件 |
| 路由/页面 | 5 条（`/`、`/app`、`/app/new`、`/app/quotes/:id`、`/q/:slug`）+ 404 |
| API 端点 | 11 |
| 截图 | 13 张（1440 与 390，含 accepted / 只读 / full page） |
| 新知识候选 | 18（每角色 3） |
| 晋升 / 下沉 / 丢弃 | 7 / 0 / 9 |
| 新增规则/打法 | architect R-007、backend R-025、backend P-012、backend P-013、frontend R-013、visual R-007、data R-007 |
| 账户余额观测 | 23:22 约 ¥83.05 → 00:04 前后 约 ¥75.91（差约 ¥7.14，余额快照差，不是账单） |
| 真实收入 | ¥0（未接支付、未外发） |

`python3 scripts/team-metrics.py <project>` 实测：`Runs: 1 | first-pass 100.0% | avg rework 0.0 | escalated 0 | protocol issues 2 | Knowledge: promoted 7 / sunk 0 / discarded 9`。
注意：这 100% 是协调者按交付证据自评，子 agent 在交付前做过多轮自我测试；没有外部对照，因此有乐观偏差。

## 3. 哪几件事真的起了作用

1. **冻结契约后并行，避免猜接口**。architect 的 api.md 给了精确到分的计算/校验/错误码；visual 和 backend 同时开工、frontend 随后照契约实现。lead 独立核对的 A4 和浏览器结果与契约逐字段一致。
2. **共享任务板让「谁在做/卡在哪」可见**。6 个 task 都有 owner/status/revision；所有角色按 `team:policy` 自行 claim，完成时 complete；协调者可以 list 看状态。写作用域为空（项目在 DSH workspace 外）没有破坏流程（见 §4 问题 2）。
3. **角色分工产出真实，不是角色扮演**。交互出了状态矩阵，视觉给了可剪贴 token，后端 122 tests，前端 32 tests，数据专家做了带 URL 的竞品与回本计算。它们不是「做做样子」。
4. **交付单要求证据**。每份 handoff 都带命令、数字、路径；lead 能独立复跑，不靠「已完成」三个字。这降低了假完成。
5. **知识闭环从候选开始就要求证据**。18 条候选里只有 9 条进入正式条目（合并成 7 条），9 条被拒，没有把所有心得当规则堆进知识库。

## 4. 这次暴露的框架弱点

1. **契约膨胀**。`contracts/ux.md` 1352 行、122 KB；内容不差，但人类和其他角色要花很多 token 才能进入工作。模板里没有文档长度预算/摘要层。下次应先写 1 页决策摘要 + 状态队列，详细表格放附录。
2. **DSH shared task 的 write_scopes 不适用于外部项目**。本项目在 `/Users/xuean/Projects/quote-you-di`（不在 session workspace），只能把 `write_scopes` 留空，真实写入范围写进 description/prompt；advisory overlap warnings 因此帮不到这类任务。skill 需要明确这一约定。
3. **首次验收率无法衡量真正效率**。没有「不用 team-mode 的对照组」，也没有计时到单个步骤；「一次通过」部分因为角色在交付前自己 QA，不能全部归功于协调流程。
4. **没有复利测试**。今天只是把规则写进 memory；下一次同类任务是否真的命中、是否少错，需要至少再跑 2–3 次并记录引用/返工变化。本次没有 golden-task 复跑（`evals/matrix.md`）。
5. **商业化缺失**。仅验证了计算/产品闭环，真实需求、付费意愿、渠道转化都是 0 数据。产品可以演示，但「能挣钱」尚未验证。

## 5. 「越用越聪明」的证据等级

| 声明 | 本次证据 | 判断 |
|---|---|---|
| 知识会被记录 | 18 条带任务证据的候选 | 有 |
| 知识会被筛选，不是照单全收 | 7 正式 / 9 丢弃，有理由 | 有 |
| 新知识来自真实证据 | A4 夹具、StrictMode 单测、pnpm 安装报错、显式种子/余额核对 | 有 |
| 下一轮会用上这些知识 | 已写进角色 rules/playbooks 与 INDEX；下一次开工会被要求读 | 机制有，**命中未测** |
| 下一轮因此更快/更少错 | 无对照、无重复任务 | **未证明** |

**结论：框架的「学习管道」是通的；「复利」还只是承诺，需要多轮实验证明。** 我不把本次结果称作「越用越聪明已达成」，只能说是「可验证的起步」。

**晋升后的召回检查（2026-12-17）**：让 frontend 角色重读刚晋升的 R-013，再只读核对 `SharePage.tsx` 与 `SharePage.test.tsx`。它准确指出 `startedRef` 的 `slug#attempt` 去重、无 cleanup 取消首个请求、StrictMode 测试只 GET 一次——说明新规则能被再次读到并正确映射到实现。注意：这是「知识可召回」测试，不是「结果变好」的对照实验。

## 6. 下一次怎么验（具体、可执行）

1. 立刻再来一个**小任务**（类似报价工具的导出或筛选），看职责子 agent 的交付单是否**引用 R-013/R-025/P-012/R-007** 中的至少一条，并记录是否避免了本轮遇到的问题（例如 StrictMode 双 GET、公开白名单）。
2. 将「契约长度」纳入复盘指标：`contracts/ux.md` ≤ 300 行；超了必须拆附录。对比下一份契约阅读/返工是否下降。
3. 记录每轮：一次验收率、平均返工、协议问题、候选晋升率、**被命中使用的规则数**。连续 3 轮看趋势，而不是看单轮。
4. 商业：醒来后做 7 天无支付验证（`business-model.md`）——200 访客 → 40 体检 → 8 候补 → ≥4 可信价格意向；未达就先改定位或渠道，不先加功能。

## 7. 参考证据

- 任务卡：`.team/tasks/20261216-quote-you-di/task.md`
- 计划/冻结：`plan.md`；契约：`contracts/api.md`、`contracts/architecture.md`、`contracts/ux.md`、`contracts/design.md`
- 交付单：`handoffs/*.md`；QA：`docs/QA-REPORT.md`；商业：`.team/knowledge/business-model.md`
- 复盘：`.team/runs/20261216-quote-you-di.md`；分诊：`.team/knowledge/knowledge-triage.md`
- 实际指标：`/Users/xuean/Projects/agents-guild/scripts/team-metrics.py <project>`
