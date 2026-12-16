# 知识候选分诊 — 20261216-quote-you-di

日期：2026-12-16/17｜分诊人：coordinator（lead）｜依据：`memory/README.md` 的「证据 + 可泛化 + 可执行」三条标准。

本轮 6 个角色共提交 **18 条**候选；处理结果：**7 条正式条目**（由 9 条候选合并/转写）、**0 条下沉**、**9 条丢弃**（已写入 `agents-guild/memory/rejected.md`）。角色 inbox 中本轮新增行在晋升/丢弃后清理，历史未处理候选保持原样。

## 晋升（7 条）

| 正式条目 | 来源候选 | 归并/转换说明 |
|---|---|---|
| architect R-007 跨端计算与校验共用一个纯函数源 | architect #1、#2 | 把「共享纯函数」与「整数最小单位 + 显式舍入」合并成一条；本项目 A4 夹具与单测证明 |
| backend R-025 公开投影必须独立白名单序列化 | architect #3 | 安全要求归入服务端规则；公开投影是服务端出口 |
| backend P-012 pnpm 12 的构建脚本批准 | backend #1 | 候选标注 protocol，经判断是工具链打法而非团队协议，转 playbook |
| backend P-013 唯一键幂等写入用原子 INSERT | backend #3 | 证据：waitlist 首次 201/重复 200/重启仍 200/一行；可泛化到其他唯一键写接口 |
| frontend R-013 GET 即计数的页面对 effect 去重 | frontend #1 | StrictMode 双 effect 会使 viewCount +2；有单测证据；必需请求去重以保留首个结果 |
| visual-designer R-007 多档状态不要只靠颜色 | visual #2 | 四重编码：文字 + 形状 + 成组色 + 角度；灰度可读 |
| data-expert R-007 演示数据与预付余额快照不要当商业证据 | data #2、#3 | 合并「种子≠traction」与「余额快照≠成本流水」，给验证方式「事实/假设/种子分层」 |

## 丢弃（9 条）

| 来源候选 | 丢弃原因 |
|---|---|
| backend #2 updatedAt 单调时间戳 | 已测可用的实现技巧，但适用面窄、可用「PUT 后 updatedAt 变化」测试直接覆盖；暂不足以成为跨项目硬规则 |
| frontend #2 sticky 侧栏 flex-shrink 裁切 | 真实 bug，已修并有证据；更像具体实现细节，现有布局/溢出走查可覆盖 |
| frontend #3 字符串草稿 + parseScaled + 语义指纹 | 有效实践，但与 architect R-007「整数最小单位」和项目契约重叠；未新增独立触发条件 |
| visual #1 品牌强调色与危险色分离 | 偏品牌调性；R-002/R-006 已覆盖对比度与层级，不外推成角色规则 |
| visual #3 控件边框/focus 按用途分档实测对比度 | 与已有 R-002 有重叠；非文本对比度可留作后续独立候选 |
| data #1 付费意向 ≠ 候补 | 目前只是待验证框架，缺真实用户数据；先保留在商业备忘录的项目知识中 |
| interaction #1 预览表单「服务端权威 + 保存后覆盖」 | 已由 architect R-007 与项目契约覆盖，重复 |
| interaction #2 健康度四档边界与「达标总价」措辞 | 属于本项目指标口径，已冻结在 `contracts/api.md`；跨项目泛化不足 |
| interaction #3 公开分享页白名单 + 不可见清单 | 与 backend R-025 重复 |

## 证据与后续验证

- 新规则的真实证据位置：本任务 `.team/tasks/20261216-quote-you-di/handoffs/*.md`、`contracts/api.md` §3–§5、`contracts/design.md` §8、`tests/` 与浏览器手册。
- 未跑 `evals/matrix.md` 的完整黄金任务集；本轮是单次真实项目演练而非规则库大改版，下一轮若继续晋升/改 skill 必须补黄金任务。
- 下一步学习验证（建议）：在下一个新项目里观察是否命中：architect R-007（共享公式）、frontend R-013（StrictMode GET 去重）、backend P-012（pnpm 12 构建批准）、backend R-025（白名单），并记录命中与节省的返工。
