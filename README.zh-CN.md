# AI Harness Engineering — 随书开源工程包（Starter Kit）

[English](./README.md) | **简体中文**

> **《The Art of AI Harness Engineering》中英文版共同配套开源仓库**
> 为保持工程规范与中英两版书稿同源，本仓库中的源码、工作流技能（`.agents/skills/`）、规则细则与模板统一采用英文维护；中文版书稿中的少量展示代码片段为便于阅读保留了中文注释，其逻辑、规则码、文件路径与命令行脚本与本仓库保持完全一致。
> 本仓库中的每一份技能文件、编码规范与检查脚本，均源自作者在多款真实商业项目（以 `Stellmeet`、`Wildseen` 为主线并经后续项目持续打磨）开发过程中，为约束 AI 写出稳健代码而踩坑反哺积累的实战样本。请将其作为高复用种子库按需裁剪，并在自己的项目中持续沉淀专属规范与门禁。

> **英文版官网与亚马逊出版页：** [*The Art of AI Harness Engineering* 官方网站与架构速览](https://helsonzhao.github.io/ai-harness-engineering/)（《The Art of Engineering Series》系列卷，Amazon KDP 电子书与 7"×10" 彩印纸质书上线后将在此补充直达链接）。

## 1. 模块全景（核心必配与进阶可选分层）

1. **第一支柱：上下文管理（Context Management，第 2～3 章）**
   - `templates/AGENTS.md.template`【核心必配】：控制在 100 行以内的 L1 全局协作导航（支持多工具统一分发与 L1→L2→L3 按动作路由）。
   - `templates/ARCHITECTURE.md.template`【核心必配】：采用结构化五要素编写的 L2 全栈架构总则（模块内三层职责分离与 300/450 行粒度管控）。
   - `templates/architecture-quickref.md`【核心必配】：客户端 `features/` 与服务端 `contexts/` 双端三层单向依赖速查卡，涵盖状态单一数据源、登出与删号边界、`local-media://` 沙盒无关媒体路径及 1:1 界面还原与静默成功六条准则。
   - `.agents/skills/sync-upstream/SKILL.md`【核心必配】：改前源头先行同步技能，先同步上游需求/方案、交互画板共享资源包及数据协议（越界改动先用 `git restore` 回滚），并严守核对至底部验收清单的“禁半截更新”纪律。
   - `.agents/rules/code-cleanliness.md`【核心必配】：按源码路径通配符自动挂载的上下文降噪细则。
   - `.agents/rules/completion-check.md`【核心必配】：任务结案仓库卫生扫描与上下文零漂移三问反向核对规程（与 `verification-before-completion` 各司其职）。
   - `scripts/scaffold-context.ts`【核心必配】：端云双层业务模块目录脚手架（支持 `--layer server|client` 自动写入分层边界文件头注释与唯一出口 `index.ts`）。
   - `scripts/sync-agent-adapters.ts`【核心必配】：多 AI 编程工具单源配置分发与跨项目治理层增量同步器，既以 `AGENTS.md` 与 `.agents/skills/` 为唯一源头幂等生成 `CLAUDE.md`、`GEMINI.md`、`.claude/skills/` 与 `.cursor/rules/`，也支持通过 `--from-template <dir>` 将公共模板的 `.agents/` 与 `packages/tooling/` 无损增量同步至存量项目。
   - `packages/tooling/src/doc-gardener.ts`【核心必配】：仓库卫生扫描与防篡改守卫，覆盖断链（`[DOC-DRIFT]`）、`.harness-lock.json` 防私改（`[HARNESS-LOCK-DRIFT]`）与轻量废弃导出示意（`[DEAD-EXPORT]`）。
2. **第二支柱：行为管理（Behavioral Management，第 4～6 章）**
   - `.agents/skills/product-design/SKILL.md`【核心必配】：产品需求总纲与单页面需求拆解评估技能（含禁令清单定界）。
   - `.agents/skills/github-reuse-scout/SKILL.md`【核心必配】：立项与选型前双层拆解检索 GitHub 开源替代方案、远端验货与协议排雷技能。
   - `.agents/skills/ui-design-system/SKILL.md`【核心必配】：全局设计规范、两级视口标尺（`390×844` 与 `375×667`）、弹窗/抽屉/右箭头组件语法、模块化交互画板与共享主题/词条资源包提炼技能。
   - `.agents/skills/architecture-design/SKILL.md`【核心必配】：全栈技术总纲、单页面方案细化与多智能体交叉评审技能。
   - `.agents/skills/brainstorming/SKILL.md`【核心必配】：编码前边界澄清与多方案比选闸门技能。
   - `harness.config.json` & `packages/tooling/src/run-gates.ts`【核心必配】：配置驱动的统一门禁引擎，预留 `CUSTOM_GATE_PLUGINS` 扩展口并内置 `REFERENCE_CLIENT_GATE_PLUGINS`（拦截 `MEDIA-01`、`UX-01`、`LOG-01`、`COMPAT-01`）。
   - `packages/tooling/src/arch-check.ts`【核心必配】：基于 TypeScript 语法树的双端分层边界检查器。
   - `packages/tooling/src/check-i18n.ts`【核心必配】：基于语法树的硬编码文案扫描器与窄/中/宽三档（`12/22/32` 视觉单位）多语言宽度预算检查器。
   - `packages/tooling/src/check-ui-tokens.ts`【核心必配】：拦截硬编码 `#hex` / `rgb()` / `hsl()` 色值的静态门禁，并强制校验行级豁免理由（`HARNESS-IGNORE-NO-REASON`）。
   - `packages/tooling/src/check-zod-json.ts`【核心必配】：拦截缺少 schema 运行时校验的裸 `JSON.parse()` 静态门禁。
   - `.agents/skills/prd-acceptance/SKILL.md`【核心必配】：逻辑健壮性四项自检、视口四区 `File:Line` 核查、只读子智能体对抗式盲审与测试反盲区四项核查技能。
   - `.agents/skills/verification-before-completion/SKILL.md`【核心必配】：末次改码后强制重跑完整命令并核对退出码的完工验证技能。
   - `test/simulations/sim-harness.ts` & `test/simulations/example-5d-sim.ts`【核心必配】：直连真实测试后端的五类场景接口实测框架与反同值更新断言演示。
   - `test/evals/eval-benchmark.ts`【核心必配】：AI 业务能力离线基准评测骨架。
   - `.agents/skills/scientific-debugging/SKILL.md`【核心必配】：四步循证排障与连续受阻止损熔断技能。
   - `scripts/query-telemetry.ts`【进阶/结构化日志参考】：本地 JSONL 遥测日志按三态阶段（`start` / `ok` / `fail`）、`+Δms` 耗时差检索与敏感信息脱敏工具。
3. **第三支柱：状态管理与规约驱动（State Management & SDD，第 7～8 章）**
   - `.agents/skills/spec-plan/SKILL.md`【核心必配】：单次变更目录五份文件立项、五项动工前静态冲突预检、计划三步自检与完工归档隔离技能。
   - `.agents/skills/task-relay/SKILL.md`【核心必配】：基于本地文件路径的单任务轻量交接、完整提交区间独立审查与 3/5 轮升级熔断技能。
   - `scripts/verify-features-lock.ts`【进阶/高合规可选】：剥离 `passes` 字段计算 `SHA-256` 指纹的验收条款防篡改锁。
   - `scripts/boot-worktree-sandbox.ts`【进阶/多路并行模板】：为并行子智能体一键分配独立端口、隔离本地库与测试命名空间的沙箱脚本。
4. **端云协同与商业化交付（第五部分，第 9～10 章）**
   - `packages/tooling/src/check-schema-usage.ts`【核心必配】：比对数据库声明清单 `manifest.ts` 与查询字段的静态对账门禁。
   - `scripts/verify-release-readiness.ts`【核心必配】：零依赖商业发布前通用体检脚本（生产 HTTPS、测试密钥前缀、PNG 无透明通道、合规链接、个人账号分类与敏感声明红线锁及禁止权限）。
   - `scripts/cdp-store-submit.ts`【进阶/无官方 API 网页表单兜底】：基于 CDP 与原生 WebSocket 的商店草稿填报、`R4` 人工终审安全锁与长截图留证脚本。

## 2. 快速自检与常用命令

### 2.1 零依赖自检（Node.js 22.18+ / v24+ 原生运行，无需 `npm install`；低版本可用 `npx tsx`）

```bash
node packages/tooling/src/check-schema-usage.ts
node packages/tooling/src/doc-gardener.ts --self-test
node packages/tooling/src/check-ui-tokens.ts --self-test
node packages/tooling/src/check-zod-json.ts --self-test
node packages/tooling/src/run-gates.ts --self-test
node scripts/scaffold-context.ts --self-test
node scripts/sync-agent-adapters.ts --self-test
node scripts/verify-features-lock.ts --self-test
node scripts/boot-worktree-sandbox.ts --self-test
node scripts/verify-release-readiness.ts --self-test
node scripts/cdp-store-submit.ts --self-test
node scripts/query-telemetry.ts --self-test
node test/simulations/example-5d-sim.ts
node test/evals/eval-benchmark.ts --self-test
```

### 2.2 TypeScript 语法树门禁（需先执行 `npm install` 安装 `typescript` 与 `tsx`）

```bash
npm install
npx tsx packages/tooling/src/arch-check.ts --self-test
npm run check:arch
npx tsx packages/tooling/src/check-i18n.ts --self-test
npm run check:i18n
```

### 2.3 日常脚手架、多工具同步与体检命令

```bash
# 生成服务端领域上下文 / 客户端特性模块目录骨架
node scripts/scaffold-context.ts discoveries --layer server
node scripts/scaffold-context.ts capture --layer client

# 以 AGENTS.md 与 .agents/skills/ 为源头同步 Claude / Gemini / Cursor 入口
node scripts/sync-agent-adapters.ts --dry-run
node scripts/sync-agent-adapters.ts
node scripts/sync-agent-adapters.ts --from-template ../ai-harness-template --dry-run

# 运行仓库卫生巡检、统一门禁引擎与发布前体检
node packages/tooling/src/doc-gardener.ts
npm run check:gates
node scripts/verify-release-readiness.ts --config release-readiness.json

# 为并行子智能体分配独立端口与隔离存储的工作树沙箱（进阶）
node scripts/boot-worktree-sandbox.ts report feat/discoveries-report
```

## 开源协议

[MIT](./LICENSE)
