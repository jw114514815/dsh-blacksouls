# 交接文档 — dsh-blacksouls

> 写给接手的会话/人。**以工作区实际文件为准**，不要相信任何旧笔记或历史摘要。
> 最后一次核对：5.57.0 / HEAD `f5fa81b` / `check_data 499` + `check.mjs 888` 双绿。

---

## 0. 三十秒摘要

- 这是 **DeepSeek Harness 的一个 bundle 插件**：换皮（BLACK SOULS II 的玫瑰边框、牌背、游戏原字体、角色头像胶囊、点评浮窗）+ 把 49 张角色人设卡注入到「点评」浮窗的 system prompt 里。
- 同时它是一个**有闸门的数据工程**：49 张卡、55 个字段、122 条关系、136 条台词样例，全部由 `tools/` 下的生成链从 `tools/personas_src.json` 生成，配 499 + 888 条机器断言。
- 三条最容易犯的错：① 直接改 `assets/personas/index.json`（产物，会被覆盖）；② 所有 Python 脚本必须 `py -u`（Electron 不认 `.py`）；③ 加渲染元素前先 grep 两个 check 脚本有没有在数那个 class。

---

## 1. 这个仓库是什么

| 面 | 内容 |
|---|---|
| 插件 | `index.js`（Host 九组路由）、`client.js`（注入 CSS/JS）、`cordis.patch.yml`（`skin: souls` / `showSkins: true`）、`locale/`、`icon.svg` |
| 数据 | `tools/personas_src.json`（**唯一底稿**，212 KB）→ 六步生成 → `assets/personas/index.json`（815 KB）+ `docs/personas.html`（909 KB） |
| 素材 | `assets/frame.png` `bg.png` `suit.png` `window.png` `pattern.png`（全部从游戏 `Window.png` 切/染）、`assets/faces/g001…g049.png`、`assets/fonts/lolita-{main,ext}.woff2`、`assets/lines/index.json`（台词行数与 tag，无原文） |
| 文档 | `docs/DETAIL.md`（657 KB / 15,062 行，逐轮开发记录，最大的一份）、`docs/persona_{schema,fields,matrix,audit}.md`、`docs/residue_audit.md`、`docs/lines.html`、`docs/personas.html`、`docs/preview-*.webp`（215 张预览图） |
| 物料 | `docs/promo/dsh-blacksouls-promo.mp4`（2:04）+ `dsh-blacksouls-poster.png` |

运行时状态落在 `state/`（`_state.json`、`_diag.log`、`_font.log`），**已被 gitignore，不要提交**。

---

## 2. 目录地图：什么能改、什么是产物

**手改这里：**

- `tools/personas_src.json` — 49 张卡的全部文案。顶层是 `_meta` + 每个角色一个键。
- `tools/glossary.json` — 43 个世界观术语（`worldterms` 与 `keywords` 的词表来源之一）。
- `tools/build_personas.py` / `report_*.py` / `build_persona_viewer.py` — 生成器。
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

**全部用 `py -u`。** `& 'D:\Programs\DeepSeek Harness\DeepSeek Harness.exe' tools\build_personas.py` 会报 `ERR_UNKNOWN_FILE_EXTENSION`，而且失败后 `check_data` 会读旧 `index.json` 显示绿灯——这是假绿，最容易骗过人。

`py -u` 输出里的中文路径在 GBK 控制台会变 `C:\Users\������\...`，**不要拿输出里的路径字符串做下一步操作**。

---

## 5. 两道闸门

```powershell
$env:ELECTRON_RUN_AS_NODE = '1'
$exe = 'D:\Programs\DeepSeek Harness\DeepSeek Harness.exe'
& $exe tools\check_data.mjs     # 499 passed, 0 failed
& $exe tools\check.mjs          # 合计 888 passed（含真浏览器焦点 9 + 数据一致性 499）
```

`check.mjs` 里的「真浏览器焦点 9 条」会用无头 Edge 真跑 `focusDescriptor/focusPolicy/stopIdOf`，不是 mock。

**当前基线：499 / 888。** 加一张卡、加一个字段、加一条断言都会让 499 涨，改完记得同步更新本文与 `CHANGELOG.md`。

---

## 6. 加闸门的标准动作

1. 在 `tools/check_data.mjs` 里找**上一轮闸门段的末尾**（注释形如 `/* ===== 第 19x 轮 ===== */`），把新段插在**汇总 `console.log` 之前**。
2. 判据写成 `bad19x === 0 && checked19x >= N`，`N` 取实测值再减 2~3，防止有人批量删数据过关。判据必须指向**外部可核的事实**（台词档、页面、语料），不要指向生成器的中间量：第 126 轮那条门拿 `coBoth.mine` 当基准，等于把 27 条错数字锁死了七十轮（第 196 轮）。
3. **必须做变异验证**：故意塞一条错数据 → 确认变红并打印出「哪张卡、错在哪」→ 还原 → 确认变绿。变异没咬说明阈值太松或正则写错。
4. `old_string` 用唯一 ASCII 片段（文件里中文是 `\uXXXX` 转义），并且**原样带回汇总 `console.log`**——否则脚本 exit 0 但输出 0 字节。
5. 新增渲染 class 前先 `grep` 两个 check 脚本，看有没有闸门在数同类名（`kw-n` 撞过第 54 轮，`wt-n` 撞过一次）。

---

## 7. 字段与关系

字段清单与含义看 **`docs/persona_schema.md`**（55 个字段，required 26 / optional 29），不要在这里重复维护。

几个容易混的：

- `relations[].tie` 里如果出现专名，必须在该卡台词、对方台词或 `community` 里出现过，否则要显式写「设定层」。
- `relations[].direction`：`oneway-out` / `oneway-in` / `both` / `none`；`evidence` 分级 `E1`~`E4`。
- 每张卡有 `*Note` / `*Basis` 系列说明字段（`storyNote`、`coreNote`、`tabooNote`、`wantsBasis`…），**它们也是正文的一部分**，写错一样算造假。
- `samples` 是手写的（49 张全部手写，`pick_samples` 的自动三段式从未执行过——那是个死分支）。
- 台词行号一律走 `tools/lines_core.py` 的 `rows(name)`，它是唯一真源。

---

## 8. 已知坑（按踩过次数）

1. **「拿局部当全部」——第 7 次了。** 把过滤后的池子当全集（`tagged_lines` 比 `docs/lines.html` 的 `red` 更严；`sampleLines` 只用前 12 字做子串匹配，会撞前置相似句）。**先读生成器源码确认口径，再算数。**
2. **先定靶子后取证。** 想改 `pick_samples` 的算法，读完才发现那段代码不在执行路径上。**先 grep 调用点。**
3. **中文改动别用 pwsh here-string。** 会 `MissingEndParenthesisInMethodCall`、全角标点乱码。用 `write`/`edit` 工具，或写 `.py` 用 `io.open(..., encoding="utf-8", newline="\n")` 做替换。
4. **`docs/DETAIL.md` 是纯 LF**（15,062 个裸 LF）。写回必须 `newline="\n"`，用 CRLF 会整文件 diff。
5. **`bump` 要等。** `& $exe tools/bump.mjs 5.x.y 2>&1 | Out-String`，不加管道会提前返回，`client.js` 停在旧版本。
6. **抽帧质检取镜头中段。** 视频 `HOLD=125 / FADE=9 @15fps` 下第 k 帧落在哪个镜头要自己算；抽到淡化帧会误判成「叠影 bug」（为此白试过三组 GIF `disposal` 参数）。
7. **Pillow 读回 GIF 不可信。** 要验画面用 `msedge --headless=new --screenshot` 打开文件截图，或在保存前 `frames[k].save()` dump 真帧。
8. **构建产物会「抖」。** 同一份底稿两次构建，`index.json` 里会出现 `relations[*].why.scenes` 的「剧情/战斗」互换——集合交集迭代随 `PYTHONHASHSEED` 变（第 194 轮修掉，改按台词档出现顺序取）。看到与改动无关的 diff 先怀疑生成器，别当成自己改坏了。
9. `state/_state.json` 里的 `skin: candle` 是运行时状态，和代码里的默认值 `souls` 不是一回事。
10. **「数笔画」当判据两个方向都会错。** 用「非 GB 汉字 >= 3 个」判一条社区条目是不是照抄原文，结果漏标 4 条（繁体只剩一两个字）、误标 2 条（我们自己写的归纳偏偏用了繁体）。判「是不是原文」只有一个可靠办法：拿 `tools/_reko_sections.json` 的语料剥掉标点逐字核。
11. **闸门也可能把错值锁死。** 第 126 轮的门拿生成器的中间量 `coBoth.mine` 当基准，生成器写错、门照着错的那份比，两边一致，于是 27 条错数字（拿段落数当「提了几次」）一路绿灯活了七十轮。修完数据那条门反而会报红——改判据时要一起改。
12. **没人核的字段会退化成别的字段的副本。** `community.checkedTitles` 在 check 脚本里 0 处引用，生成器干脆写成 `"checkedTitles": list(_checked)`——产物里 49/49 张卡两栏完全相等，这一栏 82 条「标题」全是站点名（`rekowiki`／`百度贴吧`／`已剔除成年向原文段`），而底稿里手写的 39 条真标题一条都没进产物（第 197 轮）。**加字段时先问一句「这一栏有门吗」**；没有，就当它已经被写坏了。
13. **别名不只是展示，它同时是关系计数用的称呼词表。** 第 198 轮试过删掉 17 条「已被 title 覆盖、看着是检索冗余」的别名，结果关系边从 122 掉到 115、9 条闸门变红——台词里那个人被叫的是「白兔」「列车长」「公爵夫人」「白之女王诺登」，不是他的卡名，删掉别名就少一种数法。同理 `title` 不能从第 182 轮的出处池里拿掉（拿掉立刻有 6 条别名无处可核）。**「重复」不等于「可删」，先看这个字段还被谁读。**

---

## 9. 当前未完成

| 项 | 说明 |
|---|---|
| 后续选题 | HANDOFF 排期里记过的五项（第 194 轮 `storyBasisNote`、第 195 轮繁体收口、第 196 轮 `relations` 交叉核、第 197 轮 `checkedTitles` 与 sources 抽查、第 198 轮名字归属）已全部完成。第 199 轮（短引普查）已完成：结论是短引一直有门（第 176 轮），真正松的是 `titleHit173` 兜底，已删。剩余四项 A/C/B/E/D 里的 C/B/E/D 见下表；新选题另见 `docs/DETAIL.md` 每轮末尾「这条门查不到什么」——那里列的都是当前没有任何断言在管的角落 |
| GitHub Release | 远端有 8 个 tag（`v5.51.0` … `v5.57.0`），但**网页 Release 只建到 `v5.51.2`**：`v5.52.0`/`v5.53.0`/`v5.54.0`/`v5.55.0`/`v5.56.0`/`v5.57.0` 六个 tag 没有 Release 页。本机没有 `gh`、也没有 `GITHUB_TOKEN`，只能网页建：`https://github.com/jw114514815/dsh-blacksouls/releases/new`（正文从 `CHANGELOG.md` 对应段落取）。`git push` 偶发 `Recv failure: Connection was reset`，重试一次就过——别急着改配置 |
| 真机焦点流 | `GET /api/v1/diag?tag=focus` 长期 0 条（Windows 前台锁使合成输入进不去），需要人工按 Tab/Esc 走一遍 |
| C：sources 同源与可达性 | 加一条「凡 `community.sources` 里有某站链接，`checked` 里就得有该站条目标题」的校验；另做一次全量链接存活抽查（结果只写进 DETAIL，网络不进闸门） |
| B：引文代表性 | 审核 45 条带 `quote` 的关系，确认引的是不是最贴那句（现在只核「这一行里有没有这句话」） |
| E：译名裁决 | 伊迪丝/伊迪斯（19:5）、罗丽娜/罗莉娜（49:2）两套写法定成一套，或把「卡名取哪套」写进卡面而不是只写 notes |
| D：第 50 张卡 | 普利凯特·赤之偶像：要台词档、名录、头像、refs 一串一起动 |

---

## 10. 发布流程

```powershell
# 1. 更新 CHANGELOG.md（对外可见的变化，逐轮开发细节写 docs/DETAIL.md）
# 2. 改版本：会同时改 package.json / index.js / client.js 三处
& $exe tools/bump.mjs 5.57.0 2>&1 | Out-String
# 3. 重建 + 双 check（见第 4、5 节），必须全绿
# 4. 提交并打 tag
git add -A
git commit -m "feat: ..."
git tag -a v5.57.0 -m "v5.57.0"
git push origin main
git push origin v5.57.0
```

版本号在 `package.json`、`index.js`、`client.js` 三处必须一致，`check.mjs` 有一条断言专门查这个。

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
- **不要展示皮肤三选一**（`魂红/烛火/灰烬`）——界面上那排按钮已经删了。素材里带这行字的截图（`preview-chat.webp`、`preview-chat-light.webp`）都已换掉或裁掉。

---

## 12. DSH 运行时速查

| 事项 | 位置 |
|---|---|
| 皮肤 token（14 个 × 每套 × 明暗） | `client.js` `const SKINS` |
| 注入点 / 打标记 | `client.js` `data-dsbs-*` 属性（`-pane` `-composer` `-recap` `-chat`…） |
| 点评浮窗的 system prompt | `index.js` `recapSystemText()`，只喂 `身份 / 口吻 / 口癖 / 称呼对方为` 四项 |
| Host 路由 | `index.js` `/api/v1/{health,state,skin,portrait,sources,diag,personas,recap,font}` |
| 诊断日志 | `state/_diag.log`，`GET /api/v1/diag?tag=xxx` 读 |
| 手动换皮肤 | 控制台 `window.dshBlackSouls.setSkin('candle')` |

**不要用 `http://127.0.0.1:56891/dsh-blacksouls/config` 探活**（那个端口不稳），看 `state/_diag.log` 更可靠。

---

## 13. 常用任务配方

- **改某张卡的一段文案**：改 `tools/personas_src.json` → 跑六步 → 双 check → 预览 → 记 `DETAIL.md`。
- **加一张卡**：底稿加键 → `assets/faces/` 放 `g0NN.png` 并在 `faces/manifest.json` 登记 → 六步 → 断言数字会涨。
- **改皮肤配色**：`client.js` 的 `SKINS` 表 → `bump` → 重载插件看效果。
- **写新一轮 DETAIL**：追加 `## 第 N 轮：xxx` 小节，纯 LF；写清「改了什么 / 为什么 / 闸门怎么判 / 踩了什么坑」。
