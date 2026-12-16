# 报价有底 — 协作约定（给 agent）

本项目由 team-mode 协调模式推进，源码在 `/Users/xuean/Projects/quote-you-di`。

- 先读 `.team/knowledge/INDEX.md` 和当前任务卡 `.team/tasks/<id>/task.md`、`plan.md`，再按合同/契约与你的角色卡开工。
- 你的写入范围以分派 prompt 与 plan.md 为准；不要改其他角色的文件。
- DSH 的共享任务（task_id 在 prompt 中）按 `team:policy` 走：`team_task_get` 取最新状态与 revision；pending 且就绪才 `claim`；已是 in_progress 且 owner 是你则直接开工；完成 `complete`，做不下去 `release` 并返回 blocked。
- 不 spawn 子 agent；不要在未获授权时 push/部署/外发；完成交付单 + 知识候选到角色 inbox。
- 产品口径、契约、决策以 `.team/` 文件为准；代码与契约不一致时先报告。
