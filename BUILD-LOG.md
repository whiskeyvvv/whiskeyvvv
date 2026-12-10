# token-radar-01 参赛作品构建日志

构建时间：2026-12-10（北京时间）。状态：**本地构建 + 文件级自检全部完成，未提交**（未运行任何 submit/claim/login/register 类命令，未花钱，未动 keypair 与 ~/.makefun/）。

## 做了什么

1. 以 kit 的 starter 为起点建 `entry/`（main.ts、lib/model.ts、vendor/makefun-board.ts、dashboard/、screenshots/、LICENSE）。
2. 把 starter 的扁平模型（0.25×TVL）换成 **radar-2** 可比锚模型（见下），榜单从 200 行扩到 **226 行**（watchlist 40 + 门槛以下早期协议 186，EARLY_ROWS=200 上限内实际可排 186 个）。
3. farm_steps 升级为 v2：每行 6 步，按 category 生成核心动作 + 第二动作分散、按首链区分 gas 成本（Ethereum 约 $6–12，其余约 $0.10–2）、按 TVL 分档资金量（$500/$250/$150/$100/$50）、按年龄定持有天数（60/45/30/21 天）、每周节奏、最后一步为安全申领 + 记录留痕。每步以 `Cost: … Time: …` 结尾。
4. 仪表盘重做为深色主题（深墨蓝底 #0a0f14 + 青绿 #2dd4bf 点缀、等宽数字），功能：可排序表头、搜索、类别筛选、Pre-token/Live token 切换、**Watchlist only 开关**、watchlist 行 WL 徽章、详情抽屉（dialog）展示完整估值等式与 farm plan、Live token 对照表、模型说明面板。源码三件套合计 **35,854 字节**（上限 65,536）。
5. 用本机 Chromium（CDP 驱动，1440×1024）对生成的 dashboard 实拍 3 张截图并逐张肉眼核对。
6. 构建跑两遍 diff 验证确定性：输出逐字节一致。
7. 构建中发现并修复一处诚实性问题：类别可比样本 <3 个时锚回退全局中位数，但详情页原先把同行类别的 1 个样本写成锚的来源。现 board 与 data.js 均带 `model.anchor_source`（category/global），回退时 peers 显示全局样本数（128），详情页标签改为 “Global anchor (category too thin)”。

## 估值模型（radar-2，只用快照字段）

```
implied_value = round( TVL × anchor × momentum × maturity × reach )
```

- **anchor（可比锚）**：取快照内已发币且 mcap>0、TVL>0 的 128 个协议，ratio = mcap/TVL 先 winsorize 到 [0.01, 5]；全局锚 = winsorize 后中位数 0.2138（页面显示 0.214x）；按 category 取中位数再向全局锚收缩，先验权重 4；category 样本 <3 个时直接用全局锚。已发币与未发币严格分开：已发币不进榜，只作锚的样本与仪表盘对照表。
- **momentum** = 1 + clamp(change_7d, −50, +100)/100 × 0.6；change_7d 缺失记 0。
- **maturity** = 0.55 + 0.45 × min(age_days, 1460)/1460；年龄未知按 365 天。
- **reach** = 1 + 0.025 × min(chains − 1, 8)。
- implied 由 **round4 舍入后的因子** 计算，仪表盘用行内因子重算并自报是否与 board.json 一致——页面与榜单不可能漂移。
- 排名：implied 降序，同值按 TVL、slug 决胜，保证 rank 1..N 唯一、implied 随 rank 不增。

## 七道门自检结果（文件级，脚本 entry/selfcheck.mjs）

| 门 | 结果 | 证据 |
|---|---|---|
| dashboard_files | PASS | 3 文件（index.html/app.css/app.js），合计 35,854 B ≤ 4 MiB；HTML 属性/CSS/JS import 无任何 http(s) 远程引用 |
| board_file | PASS | 226 行（100–4000 区间内），slug/name/implied 均在上限内，implied 为正安全整数 |
| sorted_by_value | PASS | rank 恰为 1..226，implied 随 rank 单调不增 |
| coverage | PASS | watchlist 40/40 全部在榜 |
| farm_steps | PASS | 每行 6 步，每步 trim 后 20–600 字符 |
| screenshots | PASS | 3 张 PNG 均完整（IEND 齐全）：1-board 175,691 B、2-detail 262,931 B、3-filtered 160,097 B；均为 1440×1024（长边 =1440 ≤1440，短边 1024 ≥800），每张 ≤512 KiB |
| dossier_matches | PASS | 用 vendor buildDossier 以 main.ts 相同参数复算，与 out/dossier.json **逐字节一致**；dossier 835,542 B ≤ 1.5 MiB；仪表盘文本 35,854 B ≤ 65,536 B |

注：截图体积低于官方建议的 300–350 KB 区间——该建议是为防三张顶格 512 KiB 撑爆 dossier 上限，体积更小只会让 dossier 更安全（现 0.84 MB），门的硬指标（≤512 KiB、尺寸）全部满足。

本地校验说明：kit CLI 没有纯本地 grade 命令（`check` 需要 transcript 且可能联网），按红线只做了文件级自检，未运行任何联网/提交类命令。

## 还差什么才能正式提交

1. **公开 GitHub 仓库 + commit SHA**：交付物要求公开仓库 URL 与 40 位 commit。用谁的 GitHub 账号托管未定，需主人拍板/提供。
2. **transcript bundle**：提交需附 AI 会话记录包；且规则注明 handed_over_places 为 none——由交接会话导出构建的条目可以排名但**不占付费名次**，这是本参赛方式的已知风险，提交前应让主人知情决定。
3. **主人批准提交**：本次只做本地构建与自检，submit 动作未执行。
4. 截止时间：**2026-12-14T10:00:00Z**。

## 文件清单

- `entry/main.ts`、`entry/lib/model.ts` — 入口与 radar-2 模型
- `entry/dashboard/{index.html,app.css,app.js}` — 离线仪表盘（35,854 B）
- `entry/screenshots/{1-board,2-detail,3-filtered}.png` — 实拍截图
- `entry/out/` — 本地构建产物（board.json / data.js / dashboard / screenshots / dossier.json）
- `entry/selfcheck.mjs` — 七道门文件级自检脚本（只读，可复跑）
- `entry/vendor/makefun-board.ts` — kit 自带 dossier 构建库（未改）
