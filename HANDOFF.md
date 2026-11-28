# 交接文档 — dsh-blacksouls

> 写给接手的会话/人。**以工作区实际文件为准**，不要相信任何旧笔记或历史摘要。
> 最后一次核对：**2026-11-28 22:0x** / 版本 `5.63.1` / 最近提交 = 第 205 轮（5.63.x，`git log -1` 查）
> / 工作树干净 / `check_data 508` + `check.mjs 1036` 双绿（本次实际跑过，不是抄的）。

---

## 0. 三十秒摘要

- 这是 **DeepSeek Harness 的一个 bundle 插件**：换皮（BLACK SOULS II 的玫瑰边框、牌背、游戏原字体、角色头像胶囊、点评浮窗）+ 把 **50 张**角色人设卡注入「点评」浮窗的 system prompt。
- 同时它是一个**有闸门的数据工程**：**50 张**卡、56 个字段、**126 条**关系，全部由 `tools/` 下的生成链从 `tools/personas_src.json` 生成，配 **508 + 1036** 条机器断言。
- 第 204 轮起它还多了一只**木抽屉**（输入框左上角）与一枚**能拖能掉的戒指**：`client.js` 里的 `startRingStage()`，几何/物理是纯函数，闸门在 `tools/check_ring_dom.mjs`（无头 Edge 里真跑）。
- 第 205 轮给这只抽屉接上了真效果：**戒指不在木盒里，浮窗里的角色就只会说乱码**（BLACK SOULS II 的 SEN 演出同款，**聊天区与点评浮窗正文都算**），已输出的文字会当场化け、放回去逐字还原；豁免 16 人（含普利凯特与小红帽）。见 §7.5。
- 三条最容易犯的错：① 直接改 `assets/personas/index.json`（产物，会被覆盖）；② 所有 Python 脚本必须 `py -u`（Electron 不认 `.py`）；③ 加渲染元素前先 grep 两个 check 脚本有没有在数那个 class。

### 0.1 本次重建改了什么（相对上一版）

上一版写于 5.62.0（第 204 轮收尾，做完抽屉与戒指）。这一版是**第 205 轮把「某个效果」做成乱码层之后**的实况：

| 项 | 上一版 | 现在（已核实） |
|---|---|---|
| 卡片 | 50 张 / 126 条关系 | 50 张 / 126 条关系（**没动**，第 205 轮只碰 `client.js` 与测试） |
| 头像 | 50 张（`g001…g050`） | 50 张（没动） |
| 台词 | 50 角色 / 5269 行 | 50 角色 / 5269 行（没动） |
| 版本 / tag | `5.62.0` / 14 个 tag | `5.63.1` / **16 个 tag**（`v5.51.0` … `v5.63.1`） |
| 新功能 | 木抽屉 + 普利凯特戒 | **乱码层**：戒指不在盒里时角色台词化け（聊天区 + 点评浮窗正文）、放回逐字还原（`startMojibakeStage()`，见 §7.5） |
| 新素材 | `assets/ring.png` 24×23、`assets/wood.png` 16×16 | 无新素材（化け层是纯文本变换，不加图） |
| 闸门 | 508 / 982 | **508 / 1036**（浏览器半区 319 → 364，真浏览器抽屉 17 → 26） |
| 数据一致性 | 508 | 508（一条没动：两轮都没碰人设数据） |

### 0.2 为什么要有这份交接

上一个会话（`session-1b6a0fe2-63c1-4953-9252-67487e805969`）在第 202 轮收尾、开始做 D（普利凯特）时，
用 `read_image` 读了 `BLACKSOULS-素材\…\Faces\プリ.png`——那是一个 **IEND CRC 损坏**的 PNG。
坏字节进了工具结果 → 之后**每一轮**请求都重放它 → provider 每次都 400，那个会话再也发不出新消息（详见 §14）。
第 203 轮从修复镜像取同一张图（`node _diag\png_fix.cjs --check` 报 bad 0）把它读完：**8 格里只有第 0 格
有内容，就是普利凯特本人**。D 已完成，不再悬着。

---

## 1. 这个仓库是什么

| 面 | 内容 |
|---|---|
| 插件 | `index.js`（Host 九组路由）、`client.js`（注入 CSS/JS）、`cordis.patch.yml`（`skin: souls` / `showSkins: true`）、`locale/`、`icon.svg` |
| 数据 | `tools/personas_src.json`（**唯一底稿**，214 KB）→ 六步生成 → `assets/personas/index.json`（约 810 KB，50 张卡 / 126 条关系）+ `docs/personas.html` |
| 素材 | `assets/frame.png` `bg.png` `suit.png` `window.png` `pattern.png`（全部从游戏 `Window.png` 切/染）、`assets/faces/g001…g050.png`、`assets/fonts/lolita-{main,ext}.woff2`、`assets/lines/index.json`（台词行数与 tag，无原文） |
| 文档 | `docs/DETAIL.md`（**15.5k+ 行**，逐轮开发记录，最大的一份）、`docs/persona_{schema,fields,matrix,audit}.md`、`docs/residue_audit.md`、`docs/lines.html`、`docs/personas.html`、`docs/preview-*.webp`（215 张预览图） |
| 物料 | `docs/promo/dsh-blacksouls-promo.mp4`（2:04）+ `dsh-blacksouls-poster.png` |

运行时状态落在 `state/`（`_state.json`、`_diag.log`、`_font.log`），**已被 gitignore，不要提交**。

---

## 2. 目录地图：什么能改、什么是产物

**手改这里：**

- `tools/personas_src.json` — 50 张卡的全部文案。顶层是 `_meta` + 每个角色一个键。
- `tools/faces_roster.json` — 头像名录（50 条）：`{sheet, cell, name, tier, note}`，`cell` 是 4×2 表情表的格号 0..7。
- `tools/glossary.json` — 43 个世界观术语（`worldterms` 与 `keywords` 的词表来源之一）。
- `tools/build_personas.py` / `build_faces.py` / `report_*.py` / `build_persona_viewer.py` — 生成器。
- `tools/check_data.mjs` / `check.mjs` — 闸门。
- `index.js` / `client.js` / `cordis.patch.yml` — 插件行为。
- `README.md` / `NOTICE.md` / `CHANGELOG.md` / `HANDOFF.md`（本文）— 对外文档。

**绝对不要手改（构建产物，会被覆盖）：**

- `assets/personas/index.json`
- `docs/personas.html`
- `docs/persona_pairs.md`、`docs/tie_pending.md`、`docs/depth_audit.md`、`docs/relation_graph.md`、`docs/persona_index.md`、`docs/community_status.md` 等派生页

**被 gitignore 的：** `node_modules/`、`state/`、`*.log`、`tools/_*`（所有一次性脚本）、`tools/*.png|txt`、`docs/preview-*`、`docs/_raw/`、`tools/personas_v3/`、`docs/_lines_snap.html`、`docs/_r186.*`。

---

## 3. 唯一的铁律：数据只改底稿

```
改文案 → tools/personas_src.json → 跑构建链 → 产物自动更新
```

**踩过 5 次**：直接改 `index.json` 或 `personas.html`，下一次构建就没了；有一次还把底稿按数组下标写成重复数据（必须从 `%TEMP%\src_backup_*.json` 还原）。改底稿时**按内容前缀定位，不要按数组下标**。

---

## 4. 构建链（六步，顺序不能乱）

```powershell
cd 'C:\Users\江帏楷\Desktop\明日方舟\dsh-blacksouls'
py -u tools/build_personas.py          # 底稿 → index.json（还会写 lines 侧数据）
py -u tools/report_schema.py           # 字段表 → docs/persona_schema.md
py -u tools/build_persona_viewer.py    # → docs/personas.html
py -u tools/report_depth.py            # → docs/depth_audit.md
py -u tools/report_relation_graph.py   # → docs/relation_graph.md
py -u tools/verify_personas.py         # 15 步流水线，写 persona_pairs.md / tie_pending.md
```

为什么要这个顺序：`report_relation_graph.py` 读 `index.json`；`verify_personas.py` 读前两步产出的派生页；`check_data.mjs` 最后跑，它同时校验数据、页面与三处版本号。

头像另有一条独立链（改 `faces_roster.json` 时跑）：

```powershell
py -u tools/build_faces.py             # Faces 表情表 → assets/faces/g0NN.png(96×96) + manifest.json
```

**全部用 `py -u`。** `& 'D:\Programs\DeepSeek Harness\DeepSeek Harness.exe' tools\build_personas.py` 会报 `ERR_UNKNOWN_FILE_EXTENSION`，而且失败后 `check_data` 会读旧 `index.json` 显示绿灯——这是假绿，最容易骗过人。

`py -u` 输出里的中文路径在 GBK 控制台会变 `C:\Users\������\...`，**不要拿输出里的路径字符串做下一步操作**。

---

## 5. 两道闸门

```powershell
$env:ELECTRON_RUN_AS_NODE = '1'
$exe = 'D:\Programs\DeepSeek Harness\DeepSeek Harness.exe'
& $exe tools\check_data.mjs     # 508 passed, 0 failed
& $exe tools\check.mjs          # 合计 982 passed
```

`check.mjs` 的五段：Host 端口 129 / 浏览器半区 364（`check_client.mjs`，含第 37–42 段抽屉、戒指与化け层）/ 真浏览器焦点 9（无头 Edge 真跑 `focusDescriptor/focusPolicy/stopIdOf`）/ 真浏览器抽屉 26（`check_ring_dom.mjs`，无头 Edge 里真跑 `startRingStage` 与 `startMojibakeStage`）/ 数据一致性 508。

**当前基线：508 / 982。** 加一张卡、加一个字段、加一条断言都会让它涨，改完记得同步更新本文与 `CHANGELOG.md`。

---

## 6. 加闸门的标准动作

1. 在 `tools/check_data.mjs` 里找**上一轮闸门段的末尾**（注释形如 `/* ===== 第 19x 轮 ===== */`），把新段插在**汇总 `console.log` 之前**。
2. 判据写成 `bad19x === 0 && checked19x >= N`，`N` 取实测值再减 2~3，防止有人批量删数据过关。判据必须指向**外部可核的事实**（台词档、页面、语料），不要指向生成器的中间量：第 126 轮那条门拿 `coBoth.mine` 当基准，等于把 27 条错数字锁死了七十轮（第 196 轮）。
3. **必须做变异验证**：故意塞一条错数据 → 确认变红并打印出「哪张卡、错在哪」→ 还原 → 确认变绿。变异没咬说明阈值太松或正则写错。
4. `old_string` 用唯一 ASCII 片段（文件里中文是 `\uXXXX` 转义），并且**原样带回汇总 `console.log`**——否则脚本 exit 0 但输出 0 字节。
5. 新增渲染 class 前先 `grep` 两个 check 脚本，看有没有闸门在数同类名（`kw-n` 撞过第 54 轮，`wt-n` 撞过一次）。

---

## 7. 字段与关系

字段清单与含义看 **`docs/persona_schema.md`**：**56 个字段，required 26 / optional 30**（第 202 轮把 `nameRule` 加进去了，optional 29 → 30）。

几个容易混的：

- `relations[].tie` 里如果出现专名，必须在该卡台词、对方台词或 `community` 里出现过，否则要显式写「设定层」。
- `relations[].direction`：`oneway-out` / `oneway-in` / `both` / `none`；`evidence` 分级 `E1`~`E4`。
- 每张卡有 `*Note` / `*Basis` 系列说明字段（`storyNote`、`coreNote`、`tabooNote`、`wantsBasis`…），**它们也是正文的一部分**，写错一样算造假。
- `nameRule` 是新加的可选字段：只给「卡名与台词档写法不一致」的卡写（目前 2 张：伊迪斯（三女）、罗莉娜（长女）），渲染在别名下面一行。
- `samples` 是手写的（50 张全部手写，`pick_samples` 的自动三段式从未执行过——那是个死分支）。
- 台词行号一律走 `tools/lines_core.py` 的 `rows(name)`，它是唯一真源。

---

## 7.5 浮层：木抽屉、戒指，与乱码层（第 204–205 轮）

`client.js` 里除了皮肤与人设卡，还有一块**与数据无关的交互浮层**，改它之前先读这一节。

| 东西 | 在哪 | 怎么改 |
|---|---|---|
| 戒指图 | `assets/ring.png`（24×23）、`assets/wood.png`（16×16） | 都由 `py -u tools/build_ring_assets.py --apply` 生成（默认 `--src` 是那张 384×1300 的原图）；改完必须跑 `py -u tools/inline_ring.py` 把新的 data URI 写回 `client.js`（`RING_URI` / `WOOD_URI` 两行），否则运行时用的还是旧图 |
| 几何 | `drawerGeom` / `drawerCavity` / `ringBounds` | 纯函数，参数是量出来的矩形；**抽屉每帧按 `composerRect()` 重算**，因为输入框高度在 168↔397 之间变 |
| 物理 | `ringStep` / `ringThrow` / `ringRescue` | 参数在 `RING_PHYS`：重力 2200、反弹 0.34、落地摩擦 3.2、静止阈值 90 / 8、空气阻力 1.1 / 0.35、速度上限 2600 |
| 状态 | `localStorage['dsh-blacksouls:ring']` | `stored` / `out`，刷新保持；默认 `stored`（外观与 5.61.0 一致） |
| 效果开关 | `<html data-dsbs-ring-mode="out">` | **不要再用 `data-dsbs-ring`**：那个名字是戒指本体元素的属性，撞名会让 `querySelector` 先命中 `<html>` |
| 乱码层 | `client.js` 的 `startMojibakeStage()`（`pointInBox()` 之后） | 戒指一离开木盒就开：观察根是 `document.body`（浮窗是后开的浮层），每帧只扫两个根——对话区 `chatRoot()` 与浮窗正文 `recapRoot()`；每个文本节点的原文存进 `WeakMap`，`mojibakeText()` 永远基于原文重算 → 化け多少次都不会二次化け，还原逐字。谁算「自己人」看 `sideOf()`：`MOJIBAKE_USER_SEL`（`[data-message-bubble]`、`[data-chat-flow-kind="user"]`、`[contenteditable]`）是用户侧（`MOJIBAKE_USER = false`，不动），`MOJIBAKE_SELF_SEL` 只列**外壳**（抽屉/戒指/picker/名牌/脸/输入框/box、浮窗的 open/face/plate/menu/settings/close/grip/chip/status）——**浮窗正文 `[data-dsbs-recap-body]` 必须化け，不许进 SELF_SEL** |
| 豁免名单 | `MOJIBAKE_KEEP_NAMES` | 16 人（玛丽·安/梅贝尔/诺登/雏鸟/紫夜/琳达梅尔/兰洁莉娜/卡纳奇/格尔达/莱登/洛德/维多利亚/尤妮丝/海因/小红帽/普利凯特）+ 用户口径别名（玛丽安/兰杰莉娜/格兰达）。名字先过 `saneKey()` 剥括号注与间隔点。**普利凯特本人必须豁免**——atwiki 的 SEN 表里她就在豁免名单里 |
| 判归属 | `sideOf(node)` + `MOJIBAKE_USER_SEL` / `MOJIBAKE_SELF_SEL` | 命中 self（抽屉/戒指/picker/recap/plate/face/composer/box）不动；命中 user（`[data-message-bubble]` / `[data-chat-flow-kind="user"]` / `[contenteditable]`）算用户侧（`MOJIBAKE_USER = false` 不化け）；其余全算角色侧。这两个属性是**翻 `app.asar` 数出来的宿主事实**，别自己发明类名（`userStack` 就踩过） |
| 闸门 | `tools/check_client.mjs` 第 37–42 段 + `tools/check_ring_dom.mjs` | 改常量会被第 40/41/42 段抓住（它从源码读 `RING_ART/DRAWER/RING_PHYS/MOJIBAKE_*`，不在测试里抄第二份） |

无头 Edge 的两个坑（`check_ring_dom.mjs` 的文件头有注释）：**没有合成器帧**（`requestAnimationFrame` 只回调一次，测试页里换成 `setTimeout(cb,16)`）、**虚拟时间里 CSS 过渡不出帧**（断言量目标值，别量 `getBoundingClientRect`）。

---

## 8. 已知坑（按踩过次数）

1. **「拿局部当全部」——第 7 次了。** 把过滤后的池子当全集（`tagged_lines` 比 `docs/lines.html` 的 `red` 更严；`sampleLines` 只用前 12 字做子串匹配，会撞前置相似句）。**先读生成器源码确认口径，再算数。**
2. **先定靶子后取证。** 想改 `pick_samples` 的算法，读完才发现那段代码不在执行路径上。**先 grep 调用点。**
3. **中文改动别用 pwsh here-string。** 会 `MissingEndParenthesisInMethodCall`、全角标点乱码。用 `write`/`edit` 工具，或写 `.py` 用 `io.open(..., encoding="utf-8", newline="\n")` 做替换。
4. **`docs/DETAIL.md` 是纯 LF**（12,407 个裸 LF）。写回必须 `newline="\n"`，用 CRLF 会整文件 diff。
5. **`bump` 要等。** `& $exe tools/bump.mjs 5.x.y 2>&1 | Out-String`，不加管道会提前返回，`client.js` 停在旧版本。
6. **抽帧质检取镜头中段。** 视频 `HOLD=125 / FADE=9 @15fps` 下第 k 帧落在哪个镜头要自己算；抽到淡化帧会误判成「叠影 bug」。
7. **Pillow 读回 GIF 不可信。** 要验画面用 `msedge --headless=new --screenshot` 打开文件截图。
8. **构建产物会「抖」。** 同一份底稿两次构建，`relations[*].why.scenes` 的「剧情/战斗」会互换（集合交集随 `PYTHONHASHSEED` 变）。看到与改动无关的 diff 先怀疑生成器。
9. `state/_state.json` 里的 `skin: candle` 是运行时状态，和代码默认值 `souls` 不是一回事。
10. **「数笔画」当判据两个方向都会错。** 判「是不是原文」只有一个可靠办法：拿 `tools/_reko_sections.json` 的语料剥掉标点逐字核。
11. **闸门也可能把错值锁死。** 第 126 轮拿生成器中间量当基准，27 条错数字绿灯活了七十轮；修完数据那条门反而报红——改判据时要一起改。
12. **没人核的字段会退化成别的字段的副本。** `community.checkedTitles` 曾 49/49 两栏完全相等、82 条「标题」全是站点名（第 197 轮）。**加字段时先问一句「这一栏有门吗」**。
13. **别名不只是展示，它同时是关系计数用的称呼词表。** 第 198 轮删 17 条「看着冗余」的别名，关系边从 122 掉到 115。「重复」不等于「可删」，先看这个字段还被谁读。
14. **显式白名单字典会静默吞字段。**（第 202 轮）`build_persona_viewer.py` 的 `build_rows()` 是个手写字典，漏了 `nameRule` → 模板 `.format()` 不报错、页面静默空白。**加字段必须同时改这里的白名单，并加一条页面级闸门盯渲染。**
15. **「该写」的名单是人工定的，门只会核名单内外。** 第 202 轮的 `NAME_RULE202` 就两张卡；别处若还有同形异写（日文名 ↔ 中文名），门自己不会发现。
16. **素材 PNG 的 IEND CRC 是坏的，别直接喂模型。** 见 §14——这条会**把整个会话砖掉**，不只是报个错。

---

## 9. 当前未完成

| 项 | 状态与说明 |
|---|---|
| ~~**D：第 50 张卡（普利凯特·赤之偶像）**~~ | **已完成（第 203 轮，5.61.0）**。实况见 §9.1；`DETAIL.md` 的「第 203 轮」写了取舍与变异验证 |
| GitHub Release | **齐**：远端 tag **16 个**（`v5.51.0` … `v5.63.1`）与网页 Release 16 个一一对应（`v5.63.1` = <https://github.com/jw114514815/dsh-blacksouls/releases/tag/v5.63.1>）。补法见 §10.1（token 从 `git credential fill` 取；正文按既有风格手写，或仿 `tools/_r203_backlog.py` 从 CHANGELOG 段生成） |
| ~~**抽屉的「某个效果」**~~ | **已实现（第 205 轮，5.63.0）**：用户 m01756 定义 = 戒指不在木盒里时，除 16 人豁免名单外，浮窗里的角色只能说乱码，且即时可逆。落地为 `startMojibakeStage()`（§7.5）。第 204 轮那个「暖光」还在（`html[data-dsbs-ring-mode="out"]` 的两条 CSS），现在降级成附带提示，真正的效果是化け |
| 真机焦点流 | `GET /api/v1/diag?tag=focus` 长期 0 条（Windows 前台锁使合成输入进不去），需要人工按 Tab/Esc 走一遍 |
| 选题池 | A（短引普查）、C（sources 同源与可达性）、B（引文代表性）、E（译名裁决）、D（第 50 张卡）已分别在第 199–203 轮完成。新选题看 `docs/DETAIL.md` 每轮末尾的「这条门查不到什么」——那里列的才是当前没有任何断言在管的角落（第 203 轮又留了 4 条） |

### 9.1 D 的实况（第 203 轮已完成，这里是可复用的结论）

| 项 | 实况 |
|---|---|
| 表情表 | **有**：`BLACKSOULS-素材-修复\03-Graphics\Graphics\Faces\プリ.png`（384×192），8 格里**只有 cell 0 有内容**（粉长发、红裙、心形眼罩、黑蝴蝶结）。上一版 §9.1 写「没有表情表、要从立绘切」是错的——那张表一直存在，只是**被 `アリス・リデル` 的 `excludeNote` 当野兽杂兵排除了**（清单里写着 `プリ`），所以名录里没有。加卡时把 `プリ` 从 excludeNote 删掉 |
| 立绘 | `Characters\プリケット.png`（384×256）是同一角色的 3 列×4 行走图，**用不上**；`プリケット2.png` 1,963 B |
| 身份锚 | 她不是杂兵：`_其他角色.md` 里 199 句全是她的台词（`## プリ（プリ，199 句）`），含 6 句战斗 |
| 台词 | 已立 `BLACKSOULS-台词\普利凯特.md`（199 句逐字、LF、`lines: 199`；`_其他角色.md` 1067–1268 已删，1223 → 1024 行） |
| 人设卡 | `tools/personas_src.json` 已有 `普利凯特` 键（16 字段） |
| 闸门 | 七处 `=== 49` 已改 50，另外第 190/195/197/198/200 轮的硬数字按实测一起改了（`bridge198` 2 → 1）。**没有新增断言**，仍 508 条 |

---

## 10. 发布流程

```powershell
# 1. 更新 CHANGELOG.md（对外可见的变化，逐轮细节写 docs/DETAIL.md）
# 2. 改版本：同时改 package.json / index.js / client.js 三处
& $exe tools/bump.mjs 5.61.0 2>&1 | Out-String
# 3. 重建 + 双 check（§4、§5），必须全绿
# 4. 提交并打 tag
git add -A
git commit -m "feat: ..."
git tag -a v5.61.0 -m "v5.61.0"
git push origin main
git push origin v5.61.0
```

版本号在 `package.json`、`index.js`、`client.js` 三处必须一致，`check.mjs` 有一条断言专门查这个。
`git push` 偶发 `Recv failure: Connection was reset`，重试一次就过——别急着改配置。

### 10.1 补 Release（API，已实测可行）

token 存在 Windows 凭据管理器里，`git credential fill` 能取到（`gho_` 开头 40 字符），**只在同一进程内用，不打印、不落盘**：

```powershell
$c   = ("protocol=https`nhost=github.com`n`n" | git credential fill) 2>$null
$tok = ($c | Where-Object { $_ -like 'password=*' }) -replace '^password=',''
$h   = @{ Authorization = "token $tok"; Accept = 'application/vnd.github+json'; 'User-Agent' = 'dsh' }

# 现有 Release / tag 一览
(Invoke-RestMethod "https://api.github.com/repos/jw114514815/dsh-blacksouls/releases?per_page=30" -Headers $h).tag_name
(Invoke-RestMethod "https://api.github.com/repos/jw114514815/dsh-blacksouls/tags?per_page=30" -Headers $h).name

# 建一个 Release（PS 5.1 中文 body 必须走字节，否则 422）
$body = @{ tag_name = 'v5.52.0'; name = 'v5.52.0'; body = (从 CHANGELOG 对应段落取); draft = $false; prerelease = $false } | ConvertTo-Json -Depth 3
$bytes = [System.Text.Encoding]::UTF8.GetBytes($body)
Invoke-RestMethod "https://api.github.com/repos/jw114514815/dsh-blacksouls/releases" -Method Post -Headers $h `
  -Body $bytes -ContentType 'application/json; charset=utf-8'
```

Release 正文沿用已有三个的写法：`### 修：…` / `### 加：…` 分段，最后一段 `### 安装` 里放 `- link:C:/path/to/dsh-blacksouls` 那行。

**第 203 轮的实际做法（更省事，已跑通 10 个版本）**：不手写，用 `tools/_r203_backlog.py`（gitignored，可照抄）——它 `git ls-remote --tags` 与 `/releases` 取差集，把 `CHANGELOG.md` 对应版本段的 `- 加：/改：/修：/门：/查：` 条目按前缀分组生成为 `### 加 / ### 改 / …` 代码块 + `### 安装`，token 走 `git credential fill` 的 `subprocess`、只在进程内用。`--dry` 先看正文。两个坑：①续行要拼接（CHANGELOG 里长条目是折行的），拼的时候若下一段以反引号或 ASCII 开头要补一个空格；②CHANGELOG 里没有独立段落的版本（如 `5.53.0`，第 195 轮，记在 `5.54.0` 段里）要在 `NOTE_ONLY` 里写一句指针，否则会被跳过。

---

## 11. 宣传物料

**视频**（14 镜头，2:04，1280×720 H.264）：

```powershell
py -u tools/_promo2_shot.py    # Edge 截 1920x15160 整页 → 切 14 张 1080p → state/_promo2/
py -u tools/_promo2_video.py   # Pillow 运镜 + 交叉淡化 → 管道喂 ffmpeg → docs/promo/*.mp4
```

- 分镜页是 `tools/_promo2.html`，改文案/换图只改它，再跑上面两条命令。
- `ffmpeg` 不在 PATH：`%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg_*\ffmpeg-9.0.2-full_build\bin\ffmpeg.exe`（脚本里写死了绝对路径）。
- 时长 = `14 × 125 + 13 × 9` 帧 ÷ 15 fps = 124.47 s。要更长就调 `HOLD`。
- **不要展示皮肤三选一**（`魂红/烛火/灰烬`）——界面上那排按钮已经删了。

---

## 12. DSH 运行时速查

| 事项 | 位置 |
|---|---|
| 皮肤 token（14 个 × 每套 × 明暗） | `client.js` `const SKINS` |
| 注入点 / 打标记 | `client.js` 的 `data-dsbs-*` 属性（`-pane` `-composer` `-recap` `-chat`…） |
| 点评浮窗的 system prompt | `index.js` `recapSystemText()`，只喂 `身份 / 口吻 / 口癖 / 称呼对方为` 四项 |
| Host 路由 | `index.js` `/api/v1/{health,state,skin,portrait,sources,diag,personas,recap,font}` |
| 诊断日志 | `state/_diag.log`，`GET /api/v1/diag?tag=xxx` 读 |
| 手动换皮肤 | 控制台 `window.dshBlackSouls.setSkin('candle')` |

**插件端口每次重启 DSH 都会变**（53404 → 61427 → 60537 …）。别记端口，扫一遍再验：

```powershell
Get-NetTCPConnection -State Listen | ForEach-Object { $_.LocalPort } | Sort-Object -Unique | ForEach-Object {
  try { $r = Invoke-RestMethod "http://127.0.0.1:$($_)/dsh-blacksouls/api/v1/health" -TimeoutSec 1
        if ($r.ok) { "PORT $_  ver=$($r.version)" } } catch {}
}
```

只认返回体是 JSON 且 `ok=true` 的端口——有的端口对任何路径都回 200，但那是 SPA 兜底 HTML。

---

## 13. 常用任务配方

- **改某张卡的一段文案**：改 `tools/personas_src.json` → 六步 → 双 check → 预览 → 记 `DETAIL.md`。
- **加一张卡**（第 203 轮刚走过一遍，配方照这个来）：底稿加键 → `tools/faces_roster.json` 加 `{sheet, cell, name, tier, note}`（并检查别的条目的 `excludeNote` 有没有把它当杂兵排除）→ `py -u tools/build_faces.py` 生成 `g0NN.png` 并登记进 `manifest.json` → 台词档 `BLACKSOULS-台词\<卡名>.md` + `_index.json` 条目（**CRLF、末尾无换行**）+ 从 `_其他角色.md` 删掉原块并改它的 `lines` → 六步 → 双 check → **把写死的人口数全改**（`=== 49` 七处，另有第 190/195/197/198/200 轮的硬数字；`grep -n '49' tools/check_data.mjs` 一条条看）→ `CHANGELOG` / `DETAIL` / 本文 / `README` 数字一起更新。
- **抽台词**：从 `_其他角色.md` / 对应 sheet 的段落里挑，按「短横线 + 反引号包裹的 tag + 正文」写成一行（tag 取 `剧情` 或 `战斗`）；front matter 的 `lines` 必须等于实际行数（有门在数）。
- **改皮肤配色**：`client.js` 的 `SKINS` 表 → `bump` → 重载插件看效果。
- **写新一轮 DETAIL**：追加 `## 第 N 轮：xxx` 小节，纯 LF；写清「改了什么 / 为什么 / 闸门怎么判 / 踩了什么坑 / 这条门查不到什么」。

---

## 14. 素材陷阱：`BLACKSOULS-素材` 里的 PNG 尾巴是坏的

**症状**（不要误判成网络问题）：

```
本卷运行失败 DeepSeek rejected normalized image "プリ.png" at message 1528, image 1
(image/png, 8-bit sRGBA, 384x192): You have uploaded an invalid image. The image data
is corrupted or truncated and could not be decoded.
```

**机制**：`…\BLACKSOULS-素材` 里 **2170 个 PNG 有 1618 个**的最后一个 chunk（IEND）CRC 被改坏，
文件本身可解码、Pillow 也读得动，但**严格的解码器会拒**。小图（≤ 尺寸/字节上限、8-bit sRGB）在
`dsh-attachment-local/src/normalization.ts` 里走 **pass-through**（原字节直传，不重编码），
于是坏字节原样发给 provider → 400。而图片一旦进了**工具结果**（`read_image`），之后每一轮请求都会
重放它，整条会话就再也发不出去。

**规则**：

1. 从 `BLACKSOULS-素材` 取图，**先验再读**（别把源图直接 `read_image`）。
2. 验/修一次搞定（工具在 `dsh-blacksouls\_diag\`，Node 写的，无依赖）：

```powershell
node _diag\png_check.cjs '<某个 png>'                    # 逐 chunk 打印，坏的那行会写 crc=BAD(stored=… calc=…)
node _diag\png_fix.cjs --check  '<某个 png>'             # 只报结论
node _diag\png_fix.cjs --out    '<输出目录>' '<目录>'      # 批量复制并修（不动源）
node _diag\png_fix.cjs --inplace '<某个 png>'            # 原地修，留 .bak
```

> 就是这张 `Faces\プリ.png` 把上个会话砖掉的。它是**普利凯特的表情表**（8 格只有 cell 0 有内容），
> 第 203 轮从修复镜像取同一张图、先 `--check`（bad 0）再 `read_image`，一次读完没有任何问题。

3. 已经修好的整套镜像在 `C:\Users\江帏楷\Desktop\明日方舟\BLACKSOULS-素材-修复`
   （2185 文件 / 483 MB / 1618 修过 / 差异只落在最后 4 字节）。**优先从这里取图。**
4. 走 `build_faces.py` 这条路是安全的（Pillow 读 → 重新编码 → 产物 CRC 是新的），
   但**别在中间步骤把源图塞给模型看**。
5. 附件库 `C:\Users\江帏楷\.dsh\attachments\v1\objects\` 里的对象以内容 sha256 命名且只读，
   **默认不要改**；只有当某条历史消息已经引用了坏对象、且整条会话被它砖住时，才做一次受控修复
   （备份 → 清只读 → 改 4 字节 → 恢复只读），并顺手清掉
   `C:\Users\江帏楷\.dsh\llm-deepseek\files-v3.json` 里对应那条上传索引（否则 provider 侧复用的是旧坏字节）。
