# tools 目录

这里全是「生成素材 / 校验 / 预览」用的脚本，**不随插件分发**（`package.json` 的 `files` 里没有 `tools`）。
游戏素材的原始路径按当前机器写死在脚本默认值里，换机器要改参数。

## 一、从游戏解包素材

| 脚本 | 作用 | 常用命令 |
| --- | --- | --- |
| `rgssa.py` | 读写 RGSSAD v3 归档（`list` / `probe` / `extract`） | `py tools/rgssa.py list "…\Game.rgss3a" out.txt` |
| `slice_window.py` | 把 `Graphics\System\Window.png` 切成四象限并放大 | `py tools/slice_window.py <Window.png> <outdir>` |
| `build_assets.py` | 由窗口皮肤生成 `assets/` 里的 `frame/pattern/suit/bg/window.png` | `py tools/build_assets.py <Window.png> assets` |
| `build_faces.py` | 按名录把表情表切成 96×96 头像，写 `assets/faces/` + `manifest.json` | `py tools/build_faces.py` |
| `faces_roster.json` | 头像名录（`sheet` / `cell` / `name` / `tier` / `note`），改角色名单就改这里 | — |

## 二、从游戏解包台词

四个脚本串成一条管线，产物在 `..\BLACKSOULS-台词\`：

```powershell
py tools/extract_lines.py --only all --out <暂存目录>   # 公共事件/战斗/地图的结构化解析
py tools/extract_map_lines.py --out <暂存目录>          # 地图台词（引号启发式，补结构化漏掉的部分）
py tools/merge_lines.py --dir <暂存目录>                # 一人一档合并
py tools/clean_lines.py --dir <暂存目录>                # 去控制码、去 Shift-JIS 乱码
py tools/check_lines.py --fix                           # 体检 + 修可修的脏行
```

`extract_lines.py` 自带一个 Ruby Marshal 读取器；里面有两个坑值得记：
`fixnum` 的 1..4 字节档是**无符号**的（读成有符号会让 `RPG::Table` 的长度变成负数、指针倒退），
以及编码 ivar 的 `I` 在字符串**前面**。

## 三、人设卡

| 脚本 | 作用 |
| --- | --- |
| `persona_stats.py` | 统计每人的句数/均长/自称/句尾/符号，写 `_persona_stats.json` 与 `_persona_digest.md` |
| `personas_src.json` | 人工底稿（身份/内核/口吻/口癖/称呼/禁忌/confidence），改文案改这里 |
| `build_personas.py` | 生成 `assets/personas/index.json`（插件读它）+ `docs/personas.md`（人读总表）；含色情词过滤与 `sampleNote` |

重建：

```powershell
py tools/build_personas.py
py -c "import json;d=json.load(open(r'assets/personas/index.json',encoding='utf-8'));print(len(d))"
```

## 四、字体

```powershell
py tools/build_font.py "D:\…\BLACK SOULS II\fonts\lolita.ttf"
```

产出 `assets/fonts/lolita-main.woff2`（常用字，990 KB）与 `lolita-ext.woff2`（生僻字，4.6 MB）。
浏览器按 `font-family` 串联回退，首屏只付主片。

## 五、校验与预览

| 脚本 | 作用 | 常用命令 |
| --- | --- | --- |
| `check.mjs` | **跑全部回归**，一条命令给汇总表（smoke + client + data） | `node tools/check.mjs [--json] [--only=data] [--verbose]` |
| `smoke.mjs` | Host 端口回归（101 条断言，假 ctx 直接派发请求） | `node tools/smoke.mjs` |
| `check_data.mjs` | 数据对账：头像/台词/人设/打包清单 + 色情词 + 控制字节（18 条） | `node tools/check_data.mjs` |
| `check_client.mjs` | 抠出 client.js 里的纯函数真跑（分组过滤、safeSrc、placeRecap），22 条 | `node tools/check_client.mjs [--src <file>]` |
| `shots.mjs` | 一次渲染全部组件特写（composer / recap / recap-light / picker）到临时目录 | `node tools/shots.mjs [--variant picker]` |
| `shrink_shots.py` | 把上面那批 PNG 压成 `docs/preview-*.webp`（q84） | `py tools/shrink_shots.py` |
| `check_lines.py` | 台词档体检（空档/极薄/可疑行/front-matter） | `py tools/check_lines.py --fix` |
| `sync_lines_index.py` | 汇总每人台词行数 → `assets/lines/index.json` | `py tools/sync_lines_index.py` |
| `gen_preview.mjs` | 从 `client.js` 抽 CSS 生成离线预览页 | `node tools/gen_preview.mjs` |
| `recap_fidelity.mjs` | 逐角色跑点评，检查是否有编造/数字换位 | `node tools/recap_fidelity.mjs` |
| `bump.mjs` | 一次改三处版本号 | `node tools/bump.mjs 0.31.0` |

## 六、截图（Windows，无额外依赖）

离线预览页用 Edge 无头模式出图：

```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" `
  --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 `
  --window-size=900,1300 "--screenshot=tools\_css_preview.png" `
  "file:///<绝对路径>/tools/_css_preview.html"
```

> 真机窗口截图（`PrintWindow` / `CopyFromScreen`）抓不到 `popover` 顶层内容，
> 判断浮窗位置要用 DOM 命中测试 + `state/_diag.log`，不要只信截图。

## 七、诊断

插件运行时把现场写到 `state/_diag.log`（`POST /api/v1/diag`，Host 侧还有 `persona` 事件）。
超 256 KB 会轮转成最后 64 KB。常用查法：

```powershell
Get-Content state\_diag.log -Tail 5 -Encoding UTF8
```
