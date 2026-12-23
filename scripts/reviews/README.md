# 揭榜复盘与名单外选手补录

主站读取根目录的 [official.json](../../official.json)。[揭榜日历](https://www.hltv.org/news/46291/top-20-players-of-2026-introduction)和 HLTV 单人文章提供名次与入选理由。GitHub Actions 单独追加名次。此目录用来准备中文复盘，支持一次补齐多个名次，只需要 Node.js 18 或更新版本。

## 复盘口径

- [reference.json](reference.json) 从站内固定的预测数据提取。前 20 人有名次，另 9 人是候选。每人原评语在 `note`，全年全对手 Rating 为 `r`，对前十为 `v10`，淘汰赛的估算图数和 Rating 为 `pm` 和 `ap`。原网页有完整的逐站和逐场记录。
- 24 站比赛的 `ord` 依次列出 MVP 和各 EVP，`g` 是相应的群星荣誉分，乘以赛事权重 `w` 后按人求和得到 `wp`。VP 不计入 EVP。全年数据包括非授奖赛事。Major 冠军包含在冠军总数中。
- [playoffs.json](playoffs.json) 保留 159 个淘汰赛系列的对阵、来源和原名单以外的选手数据。补录时按图数加权估算淘汰赛 Rating。官方文章的数字单独保留。

## 准备增量

以 [dem0n 样例](example.json) 为格式参考，创建新的 JSON 数组。每条至少包括 `rank`、`name`、`source` 和 `review`。使用原文的选手拼写和官方单人文章链接。逐篇核对年、名次、选手以及正文的排名理由。

1. 用简体中文撰写标题 `headline`、官方理由编译 `why` 和群星复盘 `compare`。后两者为段落数组。只在有原文依据时填 `officialPlayoffs` 和 `vp`，后者用站内赛事编号数组。可用 `focus` 和 `context` 补充关键表现和统计口径。
2. 原 29 人直接引用现有资料。仅当新人缺少资料时，另附 `playerData`，按其 HLTV 统计页核实 2026 年 CS2 全部比赛和对前 5、10、20、30、50 的数据。逐站 `es` 内的 `k`、`d` 为每回合数据，`diff` 为净击杀。全年 `kd` 是净击杀，全年 `diff` 为每 24 回合净击杀。非授奖赛事或另列的预选阶段使用空 `id`。核实战队、赛果、图数、MVP 和 EVP。无可靠来源的可选值留空。
3. 保留已发布的条目。仅补缺失资料时可省略已存在的 `review`。缺少证据时先保留待补状态，不猜数值。

从仓库根目录执行，输入、增量和输出使用不同文件。

```sh
node scripts/reviews/merge.mjs official.json changes.json updated.json
```

核实差异后，用读取快照时的文件 SHA 把结果仅写回 `official.json`。如果远端有更新，重读最新版本，剔除已完成项再合并。没有新增就无需提交。发布后在[官方对照](https://reicardo.github.io/Astra-hltv-top20-2026/#official)核对名次、编译和补录资料。原预测和 Excel 保持不变。
