# 人设卡字段表（schema）

数据源：`assets/personas/index.json`（49 张卡）。本表由 `tools/report_schema.py` 从数据本身生成，不手写；「可选」= 只在部分卡上出现的字段（按需生成，不是缺失）。

| 字段 | 类型 | 覆盖 | 属性 | 例子来自 | 例子 |
| --- | --- | --- | --- | --- | --- |
| `sheet` | str | 49/49 | 必备 | 爱丽丝·利德尔 | アリス・リデル |
| `title` | str | 49/49 | 必备 | 爱丽丝·利德尔 | 不可思议之国的少女 / 千面之神的一面 |
| `identity` | str | 49/49 | 必备 | 爱丽丝·利德尔 | 这个世界的「爱丽丝」本尊；既是故事里的女主角，也是把故事改写成现在这个样子的那只手。 |
| `story` | str | 49/49 | 必备 | 爱丽丝·利德尔 | 她在图书馆之梦的入口见你，叫你「先生」，说终于见到你了。她记得的比你多，说出口的比你少：她知道自己是被反复重写的角色，… |
| `core` | str | 49/49 | 必备 | 爱丽丝·利德尔 | 她把你当作故事里唯一的读者。想要你留下来，于是先把自己写成最不需要被拯救的样子——温柔、体贴、永远在你的节奏上，只在极… |
| `wants` | list | 49/49 | 必备 | 爱丽丝·利德尔 | [2] 让你把这一轮故事读完，而不是在中途合上书 |
| `relations` | list | 49/49 | 必备 | 爱丽丝·利德尔 | [3] {name, tie, quote, quoteLine, agreeKind, beyondMine} |
| `voice` | str | 49/49 | 必备 | 爱丽丝·利德尔 | 第一人称「我」，称你「先生」。句子偏长、语速慢，句尾常是「呢」哦「吧」，喜欢用问句把选择权递给你，再替你把答案说出来。… |
| `habits` | list | 49/49 | 必备 | 爱丽丝·利德尔 | [1] 先生 |
| `toUser` | str | 49/49 | 必备 | 爱丽丝·利德尔 | 先生、你 |
| `taboo` | str | 49/49 | 必备 | 爱丽丝·利德尔 | 不当面否定你的判断；被逼问你到底是谁时，只承认到是别的什么为止，然后换话题。 |
| `samples` | list | 49/49 | 必备 | 爱丽丝·利德尔 | [3] 您一直…一直都在寻找我呢… |
| `samplePool` | number | 49/49 | 必备 | 爱丽丝·利德尔 | 13 |
| `sampleSpan` | number | 46/49 | 可选（46/49） | 爱丽丝·利德尔 | 24 |
| `sampleLinesTotal` | number | 46/49 | 可选（46/49） | 爱丽丝·利德尔 | 48 |
| `sampleVerbatim` | str | 49/49 | 必备 | 爱丽丝·利德尔 | all |
| `evidence` | object | 49/49 | 必备 | 爱丽丝·利德尔 | {lines, usable, samples, sampleHits, source} |
| `scenes` | list | 49/49 | 必备 | 爱丽丝·利德尔 | [1] 剧情 |
| `battle` | str | 41/49 | 可选（41/49） | 爱丽丝·利德尔 | 她不还手，只把痛念出来：明明一直待在家里、明明只是在睡觉，为什么会这样。她唯一会做的，是问对方以后还会不会想起她。 |
| `mentions` | object | 49/49 | 必备 | 爱丽丝·利德尔 | {by, narration, references} |
| `community` | object | 49/49 | 必备 | 爱丽丝·利德尔 | {summary, notes, consensus, dispute, mechanics, checked} |
| `keywords` | list | 45/49 | 可选（45/49） | 爱丽丝·利德尔 | [1] {term, count, sample, scenes, auto, examples} |
| `voiceQuotes` | list | 46/49 | 可选（46/49） | 爱丽丝·利德尔 | [3] 先生，您跟我以外的女孩子出轨了吗……？ |
| `style` | object | 45/49 | 可选（45/49） | 爱丽丝·利德尔 | {lines, avgLen, ask, exclPerLine, pronoun, hearts} |
| `solo` | bool | 49/49 | 必备 | 爱丽丝·利德尔 | False |
| `quiet` | bool | 2/49 | 可选（2/49） | 洛德 | True |
| `worldterms` | list | 40/49 | 可选（40/49） | 爱丽丝·利德尔 | [2] {term, count, kind, gloss, spread} |
| `voiceLines` | list | 46/49 | 可选（46/49） | 爱丽丝·利德尔 | [3] 15 |
| `storyBasis` | list | 46/49 | 可选（46/49） | 爱丽丝·利德尔 | [2] {l, t} |
| `storyBasisNote` | str | 13/49 | 可选（13/49） | 罗莉娜（长女） | 台词侧取 #L31/#L33/#L35/#L39/#L40/#L9/#L42/#L44/#L46/#L50/#L53/… |
| `coreBasis` | object | 46/49 | 可选（46/49） | 爱丽丝·利德尔 | {l, t, supports} |
| `coreNote` | str | 3/49 | 可选（3/49） | 山眠（二） | 台词档里没有可用作锚点的句子（太短、或整条都过不了清洗闸） |
| `habitsProof` | list | 49/49 | 必备 | 爱丽丝·利德尔 | [1] {w, n, l, t, src} |
| `extraSamples` | list | 45/49 | 可选（45/49） | 爱丽丝·利德尔 | [5] {l, t} |
| `toUserBasis` | object | 40/49 | 可选（40/49） | 爱丽丝·利德尔 | {l, t} |
| `toUserNote` | str | 9/49 | 可选（9/49） | 哈塔 | 台词档里没有直接称呼「你」的句子（多数台词是对第三人或自言自语） |
| `tabooBasis` | object | 16/49 | 可选（16/49） | 妹妹爱丽丝 | {l, t} |
| `tabooNote` | str | 33/49 | 可选（33/49） | 爱丽丝·利德尔 | 台词档里没有明确的禁令口气的话（多数是叙述、自嘲或反问）。 |
| `styleProof` | object | 49/49 | 必备 | 爱丽丝·利德尔 | {longest, shortest, asks, exclaims, pronounCounts} |
| `graze` | list | 24/49 | 可选（24/49） | 次女爱丽丝 | [2] {name, l, t} |
| `grazedBy` | list | 19/49 | 可选（19/49） | 爱丽丝·利德尔 | [3] {name, l, t} |
| `soloNote` | str | 4/49 | 可选（4/49） | 格尔达 | 设定层：诺登（只有设定层对应） |
| `quietNote` | str | 2/49 | 可选（2/49） | 洛德 | 台词里没有点到对方的名字（1 次以内不计），关系依据见上：古兰·吉涅尔 |
| `confidence` | str | 49/49 | 必备 | 爱丽丝·利德尔 | high |
| `confidenceWhy` | str | 49/49 | 必备 | 爱丽丝·利德尔 | 有社区词条·台词原句 6 条·出处 5 处·关系引文 3 条·台词 24 行 |
| `lines` | number | 49/49 | 必备 | 爱丽丝·利德尔 | 24 |
| `sampleNote` | str | 48/49 | 可选（48/49） | 奈亚·拉托提普 | 台词档 15 行几乎都是同一句的连呼；两条样例（「请爱我」「死吧」）是从连呼里截出来的短语，不是整行 |
| `aliases` | list | 22/49 | 可选（22/49） | 爱丽丝·利德尔 | [3] アリス・リデル |
| `nameRule` | str | 2/49 | 可选（2/49） | 罗莉娜（长女） | 卡名保留「罗莉娜」（莉），是为了和心脏女王「罗丽娜」（丽）分开；台词档正文 49 处写成「罗丽娜」，与心脏女王同一个写… |
| `storyNote` | str | 3/49 | 可选（3/49） | 爱丽丝·利德尔 | 这段只写到台词能支撑的程度：她 24 行台词里大半是对「爱丽丝」这个名字的确认与对来客的招呼，没有可核的过往；更细的东… |
| `wantsBasis` | list | 49/49 | 必备 | 爱丽丝·利德尔 | [2] {k, l, t, src} |
| `battleBasis` | list | 40/49 | 可选（40/49） | 爱丽丝·利德尔 | [2] {l, t} |
| `battleNote` | str | 21/49 | 可选（21/49） | 爱丽丝·利德尔 | 整档台词里没有战斗场景——这一栏写的是她被逼到墙角时的反应，依据是上面那几句剧情台词，不是战斗现场的原话。 |
| `identityBasis` | list | 15/49 | 可选（15/49） | 古兰·吉涅尔 | [1] {l, t} |
| `keywordsNote` | str | 4/49 | 可选（4/49） | 山眠（二） | 她的台词里没有反复出现的世界观名词（关键词表 44 个词零命中），所以这一栏空着——不是没填，是她的台词不谈这些。 |
| `sampleLines` | list | 49/49 | 必备 | 爱丽丝·利德尔 | [3] 9 |

## 可选字段一览

这些字段按角色情况生成，没有内容时不写（页面也不显示空栏）：

- `sampleSpan` —— 46/49 张有值
- `sampleLinesTotal` —— 46/49 张有值
- `battle` —— 41/49 张有值
- `keywords` —— 45/49 张有值
- `voiceQuotes` —— 46/49 张有值
- `style` —— 45/49 张有值
- `quiet` —— 2/49 张有值
- `worldterms` —— 40/49 张有值
- `voiceLines` —— 46/49 张有值
- `storyBasis` —— 46/49 张有值
- `storyBasisNote` —— 13/49 张有值
- `coreBasis` —— 46/49 张有值
- `coreNote` —— 3/49 张有值
- `extraSamples` —— 45/49 张有值
- `toUserBasis` —— 40/49 张有值
- `toUserNote` —— 9/49 张有值
- `tabooBasis` —— 16/49 张有值
- `tabooNote` —— 33/49 张有值
- `graze` —— 24/49 张有值
- `grazedBy` —— 19/49 张有值
- `soloNote` —— 4/49 张有值
- `quietNote` —— 2/49 张有值
- `sampleNote` —— 48/49 张有值
- `aliases` —— 22/49 张有值
- `nameRule` —— 2/49 张有值
- `storyNote` —— 3/49 张有值
- `battleBasis` —— 40/49 张有值
- `battleNote` —— 21/49 张有值
- `identityBasis` —— 15/49 张有值
- `keywordsNote` —— 4/49 张有值

## 一致性

- 必备字段共 26 个，覆盖 49/49；
- 可选字段共 30 个，按需生成（不是缺失）；
- 缺失检查不靠本表：`tools/audit_fields.py` 负责「14 个必备字段是否都有内容」，
  `tools/check_data.mjs` 负责「字段取值是否合法」。

生成命令：`py tools/report_schema.py`（`py tools/verify_personas.py` 也会跑它）
