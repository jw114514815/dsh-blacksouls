# dsh-blacksouls

> 献给心爱的你的不思议之主题。

给 **DeepSeek Harness**（DSH）换上一套 BLACK SOULS II 风格的皮肤，并在输入框旁边挂一个
会说话的角色浮窗：玫瑰九切对话框、扑克牌背、三套配色、可切换头像，还有 50 份人设卡
（语气、口癖、称呼、关系、社区评价）喂给「点评」浮窗。

<!-- 截图：素材自备后自己截一张放上来即可（仓库不含含游戏画面的截图） -->

## 这是什么

- **主题皮肤**：侧边栏、输入区、消息气泡全套换皮；`skin` 三档——`souls`（魂红，默认）、
  `candle`（烛火）、`ashen`（灰烬）；游戏原字体 `lolita` 按 unicode 区间切成两片 woff2 加载。
- **角色头像**：输入框左侧的胶囊按钮，点开是 48＋1 张头像的选择面板，选中后 Host 端记住，
  重启仍在。
- **人设注入**：点「点评」时，把当前角色的身份、口吻、口癖、称呼拼进系统提示词，
  让批注带一点那个角色的语气（只借语速与用词习惯，不扮演、不写剧情）。
- **旁注点评浮窗**：可拖动、可缩放的独立小窗，三档语气（评论 / 摘要 / 挖苦），
  按段摘一段对话给出一句点评。

## 前提

| 要求 | 说明 |
| --- | --- |
| DeepSeek Harness `>= 0.2.2-rc.3` | 插件靠它的 client slot 与 bundle 机制 |
| Node.js `>= 20` | 检查脚本与开发链要跑 |
| 想要完整体验 | 素材已随仓库提供；想从头重建或替换成自己的素材见「素材准备」 |

> **不要指望 `npm install` 装完就能用。** DSH 的 bundle 不解析 npm registry 上的
> 同名包，请按下面的本地 link 安装。

## 安装

```bash
git clone https://github.com/jw114514815/dsh-blacksouls.git
```

然后在 DSH 的插件配置里把它加进 profile（`cordis.yml` 的 bundles，或用插件管理面板的
「安装 bundle」→ 填入本地目录的 `link:` 路径）：

```yaml
- link:C:/path/to/dsh-blacksouls
```

重启 DSH（或在插件面板里关一次再开），侧边栏就会变成黑魂样式。

## 素材准备（可选）

仓库里已经带了从游戏导出的字体、50 张立绘、九切边框与牌背，clone 下来就能用。
下面这套只在两种情况下需要跑：想从自己那份游戏重新生成，或者想换成别的素材。

```bash
# 1) 字体：把游戏 Fonts/lolita.ttf 拷到 assets/fonts/，再切分
cp "<游戏目录>/Fonts/lolita.ttf" assets/fonts/
py -u tools/build_font.py assets/fonts/lolita.ttf
#   → assets/fonts/lolita-main.woff2 + lolita-ext.woff2

# 2) 头像：从解包出的 Graphics/Faces 裁 96×96
py -u tools/build_faces.py --src "<解包目录>/Graphics/Graphics/Faces" --out assets/faces

# 3) 九切边框与牌背
py -u tools/build_assets.py "<游戏目录>/Graphics/System/Window.png" assets

# 4) 台词档：解 Game.rgss3a 并抽出每角色台词
py -u tools/extract_lines.py --arc "<游戏目录>/Game.rgss3a" --out "<台词输出目录>"
```

第 4 步的输出目录默认写在 `tools/build_personas.py` 的 `DEFAULT_LINES` 常量上，如果你放在
别处，改那一行即可。

素材版权属原作者，本仓库只是随插件一起分发，详见 [NOTICE.md](./NOTICE.md)。

## 配置

`cordis.patch.yml` 会在装载时插一条行：

```yaml
- insert:
    - id: blacksouls-theme
      name: dsh-blacksouls
      config:
        skin: souls        # souls | candle | ashen
        showSkins: true    # 是否在界面上显示配色切换
```

改完重启生效；运行中的切换走 `window.dshBlackSouls.setSkin('candle')`，会写回 Host 保存。

## 用起来

- **换皮肤**：界面底部的「✦ 点击切换主题皮肤」三个胶囊。
- **换角色**：输入框左侧头像胶囊 → 选择面板；点一下头像即换。
- **看点评**：头像下方「点评」按钮打开浮窗；浮窗左上角 `…` 里可重写 / 设置语气 / 关闭，
  拖标题栏移动，拖右下角斜纹改大小。

## 仓库里有什么

| 内容 | 位置 |
| --- | --- |
| 插件源码 | `index.js` `client.js` `lib/` `cordis.patch.yml` `icon.svg` `locale/` |
| 皮肤素材 | `assets/fonts/` 两片 woff2、`assets/faces/` 50 张头像、`assets/*.png` 九切边框与牌背 |
| 人设卡库 | `assets/personas/index.json`、底稿 `tools/personas_src.json` |
| 台词档 | `assets/lines/index.json`、全文页 `docs/lines.html` |
| 生成链与闸门 | `tools/` 里的 builder、report、check 脚本；`docs/DETAIL.md` 是逐轮开发记录 |

`docs/preview-*` 那批预览截图（28 MB）没有进仓库，要看效果直接装插件。

## 开发

改完数据或代码后按固定顺序重建（全部 `py -u`，Electron 不认 `.py`）：

```bash
py -u tools/build_personas.py          # 卡库 JSON
py -u tools/report_schema.py           # 字段表
py -u tools/build_persona_viewer.py    # docs/personas.html
py -u tools/report_depth.py            # 内容厚度
py -u tools/report_relation_graph.py   # 关系图
py -u tools/verify_personas.py         # 十五步流水线
```

然后跑两套检查（四百多条数据闸门 + 客户端/Host 检查）：

```bash
node tools/check_data.mjs
node tools/check.mjs
```

## 致谢与声明

- **BLACK SOULS II** © とろとろレジスタンス / 寿司勇者トロ。本插件与其作者无关，
  不隶属于、也未获授权。仓库内的字体、立绘、界面图与台词摘录**均来自该游戏**，
  版权归原权利方所有；此处随插件一并提供，仅作非商业的同人用途，
  权利人若要求移除，会立即下架相关文件。
- 角色资料与社区评价参考了 rekowiki、萌娘百科、2DFan 与 B 站专栏的公开条目，
  出处写在卡片相应栏目内。
- 本仓库**代码**以 [MIT](./LICENSE) 授权；素材与文本的版权归原权利方，
  详见 [NOTICE.md](./NOTICE.md)。

如果你喜欢这个游戏，请去买一份。
