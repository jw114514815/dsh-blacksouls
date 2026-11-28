/**
 * dsh-blacksouls —— Client 半区（浏览器）
 * ============================================================================
 * 外观层：
 *   1. 全局配色：theme.overrideTokens 叠一层 14 个别名 token 的覆盖层，
 *      三套皮肤（魂红 / 烛火 / 灰烬），明暗两套值都给。基础主题不动。
 *   2. 对话框：把真正承载输入的容器打上标记，套上 BLACK SOULS II 的
 *      像素玫瑰边框 + 扑克牌背纹理（素材由 Host 半区的 /a/ 路由提供）。
 *   3. 装饰带：conversation.composer.dock 追加一条"名札 + 皮肤切换"横条。
 *   4. 文案：向 Client locale 服务注册 zh / en 两个字典。
 *
 * 素材来源：BLACK SOULS II 的 Graphics/System/Window.png（128×128 窗口皮肤），
 * 由 tools/build_assets.py 切成 frame / pattern / suit 三份。
 * ============================================================================
 */
window.__ModuleLoader__.load({
  id: 'dsh-blacksouls',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /* ── 常量 ───────────────────────────────────────────────────────────── */

    /** 与 package.json 的 name 一致；同时也是主题覆盖层的 source 身份。 */
    const PKG = 'dsh-blacksouls'
    /** 版本号：三处（package.json / index.js / client.js）由 tools/bump.mjs 一起改。 */
    const VERSION = '5.63.1'
    /** 对外接口版本：破坏性变更才 +1，只增不减。 */
    const API_VERSION = 1
    /** locale 命名空间。 */
    const NS = 'blacksouls'
    /** 皮肤偏好的 localStorage 键（只存浏览器本地，换设备不跟随）。 */
    const SKIN_KEY = 'dsh-blacksouls:skin'
    /** Host 半区挂的只读设置路由。 */
    const CONFIG_URL = '/dsh-blacksouls/config'
    /** Host 半区的素材路由前缀。 */
    const ASSET = '/dsh-blacksouls/a'
    // 素材内联成 data URI：静态 bundle 拿不到包内文件，Host 路由要重启才生效，
    // 而主题图只有几 KB，内联最稳（改素材后重跑 tools/build_assets.py 并重新生成这两行）。
    const FRAME_URI = 'data:image/png;base64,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'
    const PATTERN_URI = 'data:image/png;base64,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'
    // ── 木抽屉与「普利凯特的戒指」（第 204 轮）──────────────────────────────
    // 戒指是像素画：素材 24x23，按 2 倍显示 + image-rendering:pixelated 放大，
    // 交给浏览器的双线性插值会把它糊成一团。改素材的顺序是
    //   py -u tools/build_ring_assets.py --apply
    //   py -u tools/inline_ring.py            # 重写下面两行的 base64
    const RING_URI = 'data:image/png;base64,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'
    const WOOD_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAq0lEQVR42rVSMQ4DIQzzRR3QiSlDp1PnTv3/g5gzIcTWTlTgy3EnVc0Iju3EWZ73+MYPddMY3I9NVyQrw5vlCsZLA3P1zZYrAEBj2GGFweyiNXrEXwJ20RTPiAeCZGWw6oE9F9Irvh46BXsupFe8YpnHW/52B5y9dxfDEtkyL/RoPOEtW65IVuA58xKRxsyKZ/G1HrFcsem6U5wl0ouJxnApvqPx5MrFzcb7ALowaTn8KpSaAAAAAElFTkSuQmCC'
    /** 戒指的原生尺寸与显示倍数。 */
    const RING_ART = { w: 24, h: 23, scale: 2 }
    /** 抽屉：宽度、只露柜面的高度、完全拉开的高度、与输入框上沿留的缝。 */
    const DRAWER = { width: 108, front: 20, open: 62, gap: 2 }
    /**
     * 戒指的物理参数。重力比现实大（2200），落下来才像「掉」而不是飘；
     * 水平阻力给得比垂直大（1.1/s vs 0.35/s），抛出去才是一道弯的弧线而不是直线。
     * bounce 是撞墙后保留的速度比例，`minBounce` 以下一律归零，
     * 否则它会在底边上抖成筛子；`ground` 是贴地后的水平摩擦。
     */
    const RING_PHYS = {
      gravity: 2200, airX: 1.1, airY: 0.35, bounce: 0.34, ground: 3.2, minBounce: 90, sleep: 8, maxSpeed: 2600,
    }
    /** 「戒指收在抽屉里」还是「掉在外面」，记在本地，刷新后状态与效果都还在。 */
    const RING_KEY = 'dsh-blacksouls:ring'

    // ── 头像（对话框左上角）───────────────────────────────────────────────
    // 素材来自 BLACK SOULS II 的 Graphics/Faces（120 张 384×192 的 4×2 表情表，
    // 共 376 个非空头像），由 tools/extract_faces.py 拆成 assets/faces/*.png。
    // Host 半区在 /dsh-blacksouls/faces/ 下提供整份清单；拿不到时退回下面内联的
    // 一小撮，保证"头像永远看得见"。
    const FACE_MANIFEST_URL = '/dsh-blacksouls/faces/manifest.json'
    const FACE_BASE = '/dsh-blacksouls/faces/'
    /**
     * 可扩展端口（Host 半区 index.js 里同名实现）。Client 只认这一棵子树，
     * 别的插件/脚本要动状态也走这里，别去猜 /config 的字段。
     */
    const API = '/dsh-blacksouls/api/v1'
    /** 头像偏好的 localStorage 键。 */
    const PORTRAIT_KEY = 'dsh-blacksouls:portrait'

/** 变更类请求的自定义头：Host 用它把浏览器页面和随便一个本机程序区分开。 */
const CLIENT_ID = 'dsh-blacksouls'
    /** 侧边栏换肤开关的键（关掉就不给左右栏上牌背，出问题时的逃生阀）。 */
    const PANES_KEY = 'dsh-blacksouls:panes'
    /** 老版本的键，读到就搬到新键上再删掉。 */
    const LEGACY_KEYS = { 'blacksouls:portrait': PORTRAIT_KEY, 'blacksouls:skin': 'dsh-blacksouls:skin' }
    /** 内置分组名：外部来源不许占用，否则会把游戏素材顶掉。 */
    const RESERVED_SOURCES = ['cast', 'foe', 'builtin', 'game']
    /** 内联兜底头像：黑桃牌位一样的方框，人物取自游戏表情表。 */
    const FALLBACK_FACE = 'data:image/png;base64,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'
    /** 头像文件的同源前缀（Host 的 faces 路由）。 */
    const FACE_DIR = '/dsh-blacksouls/faces/'

    /** 允许的图片来源：内联 data:image、同源绝对路径。别的一律拒绝。 */
    const DATA_IMAGE_RE = /^data:image\/(?:png|jpe?g|webp|gif|avif);base64,[A-Za-z0-9+/=]{16,}$/u

    /** 反复解码到稳定（最多 3 轮），解不动就当作不可信返回 null。 */
    function decodeLayers(value) {
      let out = value
      for (let i = 0; i < 3; i += 1) {
        let next
        try {
          next = decodeURIComponent(out)
        } catch (error) {
          return null
        }
        if (next === out) return out
        out = next
      }
      return out
    }

    /** 路径里出现 . / .. 段就拒绝（解码之后再判，否则 %2e%2e 能绕过）。 */
    function hasDotSegment(path) {
      return path.split('/').some((segment) => segment === '.' || segment === '..')
    }

    function safeSrc(value) {
      if (typeof value !== 'string') return ''
      const raw = value.trim()
      if (!raw) return ''
      // data:image 先放行：base64 里本来就有 / 与 +，不能被后面的解码规则波及
      if (DATA_IMAGE_RE.test(raw)) return raw
      const decoded = decodeLayers(raw)
      if (decoded === null) return ''
      if (/[\u0000-\u001F\u007F]/.test(decoded)) return ''
      if (decoded.includes('\\')) return ''
      // 同源绝对路径：以单个 / 开头，解码后不能出现 . / .. 段
      if (decoded.startsWith('/')) {
        if (decoded.startsWith('//')) return ''
        if (hasDotSegment(decoded)) return ''
        return raw
      }
      // 绝对 URL 只认同源，且路径同样不许穿越
      if (typeof location !== 'undefined' && location.origin && decoded.startsWith(`${location.origin}/`)) {
        const rest = decoded.slice(location.origin.length)
        if (hasDotSegment(rest)) return ''
        return raw
      }
      return ''
    }

    /** 头像的最终 URL：内置的按 file 拼 Host 路由，外部的必须过 safeSrc。 */
    function faceSrc(face) {
      if (!face) return FALLBACK_FACE
      if (face.src) {
        const ok = safeSrc(face.src)
        if (ok) return ok
      }
      if (face.file) return FACE_DIR + face.file + '.png'
      return FALLBACK_FACE
    }

    /* 离线兜底：Host 路由没起来（webServer 未注册 / 应用正在重载）时，
     * 头像请求会 404。这里统一退回到包里自带的那张，并给页面挂「离线」角标，
     * 而不是让用户看见一片碎图标还以为插件坏了。 */
    let hostFailures = 0
    let offlineMode = false

    function setOffline(on) {
      if (offlineMode === on) return
      offlineMode = on
      const root = document.documentElement
      if (!root) return
      if (on) root.setAttribute('data-dsbs-offline', '')
      else root.removeAttribute('data-dsbs-offline')
      console.warn('[dsh-blacksouls] offline mode', on)
    }

    function noteHost(ok) {
      if (ok) {
        hostFailures = 0
        setOffline(false)
        return
      }
      hostFailures += 1
      if (hostFailures >= 3) setOffline(true)
    }

    /* 给每个头像 <img> 挂上退路：一次 404 就换成包内的兜底图，不再无限重试 */
    function guardImage(img) {
      img.addEventListener('error', function onError() {
        img.removeEventListener('error', onError)
        if (img.src !== FALLBACK_FACE) img.src = FALLBACK_FACE
        img.setAttribute('data-dsbs-fallback', '')
        noteHost(false)
      })
      return img
    }

    const BUILTIN_FACES = [{"id":"b0","label":"爱丽丝·利德尔","tier":"main","file":"g001"},{"id":"b1","label":"奈亚·拉托提普","tier":"main","file":"g002"},{"id":"b2","label":"妹妹爱丽丝","tier":"main","file":"g004"},{"id":"b3","label":"小红帽","tier":"main","file":"g010"},{"id":"b4","label":"柴郡猫","tier":"main","file":"g011"},{"id":"b5","label":"哈塔","tier":"main","file":"g013"},{"id":"b6","label":"赫伊尔","tier":"main","file":"g014"},{"id":"b7","label":"山眠","tier":"main","file":"g015"},{"id":"b8","label":"玛格丽塔","tier":"main","file":"g017"},{"id":"b9","label":"贾巴沃克","tier":"main","file":"g019"},{"id":"b10","label":"玛丽·安","tier":"main","file":"g025"},{"id":"b11","label":"梅贝尔","tier":"main","file":"g026"},{"id":"b12","label":"多萝西","tier":"main","file":"g027"},{"id":"b13","label":"伊丽莎白","tier":"main","file":"g028"},{"id":"b14","label":"福尔摩斯","tier":"main","file":"g047"},{"id":"b15","label":"巴纳伊","tier":"main","file":"g048"},{"id":"b16","label":"古兰·吉涅尔","tier":"sub","file":"g003"},{"id":"b17","label":"母亲爱丽丝","tier":"sub","file":"g005"},{"id":"b18","label":"女儿爱丽丝","tier":"sub","file":"g006"},{"id":"b19","label":"罗莉娜（长女）","tier":"sub","file":"g007"},{"id":"b20","label":"次女爱丽丝","tier":"sub","file":"g008"},{"id":"b21","label":"伊迪斯（三女）","tier":"sub","file":"g009"},{"id":"b22","label":"希夏","tier":"sub","file":"g012"},{"id":"b23","label":"山眠（二）","tier":"sub","file":"g016"},{"id":"b24","label":"海因","tier":"sub","file":"g018"},{"id":"b25","label":"贾布加布","tier":"sub","file":"g020"},{"id":"b26","label":"格里菲","tier":"sub","file":"g021"},{"id":"b27","label":"假海龟","tier":"sub","file":"g022"},{"id":"b28","label":"格尔达","tier":"sub","file":"g023"},{"id":"b29","label":"崔德尔","tier":"sub","file":"g024"},{"id":"b30","label":"弗洛伦斯","tier":"sub","file":"g029"},{"id":"b31","label":"尤妮丝","tier":"sub","file":"g030"},{"id":"b32","label":"琳达梅尔","tier":"sub","file":"g031"},{"id":"b33","label":"罗丽娜","tier":"sub","file":"g032"},{"id":"b34","label":"兰洁莉娜","tier":"sub","file":"g033"},{"id":"b35","label":"卡纳奇","tier":"sub","file":"g034"},{"id":"b36","label":"希伏契","tier":"sub","file":"g035"},{"id":"b37","label":"紫夜","tier":"sub","file":"g036"},{"id":"b38","label":"克缇","tier":"sub","file":"g037"},{"id":"b39","label":"诺登","tier":"sub","file":"g038"},{"id":"b40","label":"莱登","tier":"sub","file":"g039"},{"id":"b41","label":"洛德","tier":"sub","file":"g040"},{"id":"b42","label":"雏鸟","tier":"sub","file":"g041"},{"id":"b43","label":"班达斯奈奇","tier":"sub","file":"g042"},{"id":"b44","label":"维多利亚","tier":"sub","file":"g043"},{"id":"b45","label":"比尔","tier":"sub","file":"g044"},{"id":"b46","label":"布莱克维尔","tier":"sub","file":"g045"},{"id":"b47","label":"渡渡","tier":"sub","file":"g046"}]

    /** 兜底皮肤。 */
    const DEFAULT_SKIN = 'souls'
    /** 皮肤顺序 = 装饰带上按钮的顺序。 */
    const SKIN_ORDER = ['souls', 'candle', 'ashen']

    /** 侧边栏换肤是否启用；出问题时可关掉（localStorage 里记为 off）。 */
    let panesEnabled = true
    /** markSidebars 把它的重算函数挂上来，便于运行时开关。 */
    let panesRefresh = () => {}

    /** Host 声明的可用皮肤；null = 还没问到，按"全都可以"处理。 */
    let hostSkins = null

    /**
     * 实际可点的皮肤：以 Host 的 skins 为准（Host 是配置的权威），
     * 顺序仍由本地 SKIN_ORDER 决定，避免同一套配置在两边排得不一样。
     * Host 不认识的一律不显示 —— 点了也只会退回默认皮肤。
     */
    function availableSkins() {
      if (!Array.isArray(hostSkins) || hostSkins.length === 0) return SKIN_ORDER.slice()
      const allowed = new Set(hostSkins)
      const ordered = SKIN_ORDER.filter((id) => allowed.has(id))
      return ordered.length > 0 ? ordered : SKIN_ORDER.slice()
    }

    /* ── 配色：14 个别名 token，每套皮肤 × 明暗两种模式 ──────────────────
     * 只用 --dsw-alias-* 这些语义 token，绝不写死组件的字面颜色，
     * 这样 light / dark 切换、以及用户自己换字号换主题时都不会脱节。
     * ------------------------------------------------------------------ */
    const SKINS = {
      // 魂红：BLACK SOULS II 的深红 + 近黑 + 骨白。默认。
      souls: {
        '--dsw-alias-bg-base': { light: '#f4ece4', dark: '#0a0607' },
        '--dsw-alias-bg-layer-1': { light: '#fbf5ee', dark: '#120a0c' },
        '--dsw-alias-bg-layer-2': { light: '#ece0d5', dark: '#1a0f12' },
        '--dsw-alias-bg-overlay': { light: '#fffaf4', dark: '#221316' },
        '--dsw-alias-border-l1': { light: '#dccabc', dark: '#33191e' },
        '--dsw-alias-border-l2': { light: '#bda394', dark: '#4d2229' },
        '--dsw-alias-brand-primary': { light: '#96202f', dark: '#b3233c' },
        '--dsw-alias-label-primary': { light: '#2a1a18', dark: '#f0e3d6' },
        '--dsw-alias-label-secondary': { light: '#6d534e', dark: '#b39a92' },
        '--dsw-alias-state-error-primary': { light: '#a82338', dark: '#c8344a' },
        '--dsw-alias-state-warn-primary': { light: '#96661a', dark: '#c08a3a' },
        '--dsw-alias-state-success-primary': { light: '#4f6f45', dark: '#6f8f5f' },
        '--dsw-alias-state-idle-primary': { light: '#8a716b', dark: '#7a6a63' },
        '--dsw-specific-sidebar-fill': { light: '#eee3d8', dark: '#080506' },
      },
      // 烛火：暖黑 + 陈金。偏"黑童话"的室内烛光感
      candle: {
        '--dsw-alias-bg-base': { light: '#f6efe3', dark: '#0b0908' },
        '--dsw-alias-bg-layer-1': { light: '#fcf8f0', dark: '#14100e' },
        '--dsw-alias-bg-layer-2': { light: '#efe5d4', dark: '#1c1714' },
        '--dsw-alias-bg-overlay': { light: '#fffdf7', dark: '#221b17' },
        '--dsw-alias-border-l1': { light: '#dfd2bc', dark: '#302622' },
        '--dsw-alias-border-l2': { light: '#c2ae92', dark: '#4a3a31' },
        '--dsw-alias-brand-primary': { light: '#8a5a20', dark: '#c8a45a' },
        '--dsw-alias-label-primary': { light: '#2a1f18', dark: '#ece0c8' },
        '--dsw-alias-label-secondary': { light: '#6d5b4a', dark: '#9c8b74' },
        '--dsw-alias-state-error-primary': { light: '#a5372a', dark: '#c04a3a' },
        '--dsw-alias-state-warn-primary': { light: '#96650f', dark: '#d08a2c' },
        '--dsw-alias-state-success-primary': { light: '#4f6f45', dark: '#6f8f5f' },
        '--dsw-alias-state-idle-primary': { light: '#8a7a68', dark: '#6b5c4e' },
        '--dsw-specific-sidebar-fill': { light: '#f0e7d8', dark: '#080606' },
      },
      // 灰烬：冷石板灰 + 褪色钢色。偏"王城废墟"的清冷感
      ashen: {
        '--dsw-alias-bg-base': { light: '#eef1f4', dark: '#08090b' },
        '--dsw-alias-bg-layer-1': { light: '#f7f9fb', dark: '#101215' },
        '--dsw-alias-bg-layer-2': { light: '#e3e8ee', dark: '#171a1e' },
        '--dsw-alias-bg-overlay': { light: '#ffffff', dark: '#1c2025' },
        '--dsw-alias-border-l1': { light: '#cfd7df', dark: '#262b31' },
        '--dsw-alias-border-l2': { light: '#aeb9c4', dark: '#3a424b' },
        '--dsw-alias-brand-primary': { light: '#4a6076', dark: '#8fa3b8' },
        '--dsw-alias-label-primary': { light: '#1b2027', dark: '#dfe3e8' },
        '--dsw-alias-label-secondary': { light: '#5d6873', dark: '#8b939c' },
        '--dsw-alias-state-error-primary': { light: '#9d3a41', dark: '#b8555c' },
        '--dsw-alias-state-warn-primary': { light: '#8a6a22', dark: '#b58a4a' },
        '--dsw-alias-state-success-primary': { light: '#3f6f5f', dark: '#5f8a7a' },
        '--dsw-alias-state-idle-primary': { light: '#7d868f', dark: '#5f6871' },
        '--dsw-specific-sidebar-fill': { light: '#e8edf2', dark: '#060708' },
      },
    }

    /* ── 文案字典 ──────────────────────────────────────────────────────── */
    const TEXT = {
      zh: {
        title: '献给心爱的你的不思议之主题',
        hint: '点击切换主题皮肤',
        'skin.souls': '魂红',
        'skin.candle': '烛火',
        'skin.ashen': '灰烬',
        'face.title': '选择与你对话的人',
        'face.note': '点击头像即可更换；外部来源可以自行接入',
  'face.empty.group': '这个分类还没有人。',
  'face.import.open': '从 JSON 粘贴',
  'face.import.placeholder': '粘贴 { label, items: [{ id, label, src? }] }',
  'face.import.ok': '导入',
  'face.import.cancel': '取消',
  'face.import.badjson': '这段不是合法 JSON。',
  'face.import.badshape': '需要 { items: [...] } 这样的结构。',
  'face.import.empty': '没有任何可用的条目（每条要有 id 和 label）。',
  'face.import.failed': '注册失败，换个 label 再试。',
      'face.import.onlySession': '这个来源只在本次会话有效——没能写进 Host（刷新后会消失）。',
  'face.empty.source.lead': '还没有外部来源。在控制台执行下面这段，就能把人接进来：',
        'face.close': '关闭',
      'face.current': '当前',
    'face.repair': '头像已自动修正：{from} → {to}',
    'face.repairMore': '（另有 {count} 条修正）',
        'face.change': '换人',
        'face.source.game': '游戏素材',
        'face.group.cast': '角色',
        'face.group.foe': '敌人·首领',
        'recap.open': '点评',
        'recap.title': '旁注',
        'recap.thinking': '正在写……',
        'recap.empty': '这段对话还太短，没什么可说的。',
        'recap.offline': '连线失败。',
        'recap.nomodel': '没找到可用模型：在插件配置里写 recapProvider / recapModel。',
        'recap.rerun': '重写',
        'recap.settings': '设置',
        'recap.close': '关闭',
      'recap.hotkey': 'Ctrl+Shift+B 开关这扇窗',
      'recap.body.label': '点评正文',
      'recap.menu.label': '浮窗菜单',
        'persona.label': '人设',
        'persona.scope': '浮窗人设：',
        'persona.on': '开',
        'persona.off': '关',
      'recap.resize': '拖动这里改变大小',
      'recap.trimmed': '这段话太长，只取最后一段来分析',
        'recap.style.label': '语气',
        'recap.style.comment': '评论',
        'recap.style.summary': '摘要',
        'recap.style.taunt': '挖苦',
        'recap.sentences': '句数',
        'recap.width': '宽度',
        'face.tier.main': '角色',
        'face.tier.sub': '角色',
        'face.tier.foe': '敌人·首领',
      },
      en: {
        title: 'An Inconceivable Theme for My Beloved',
        hint: 'Switch the theme skin',
        'skin.souls': 'Souls',
        'skin.candle': 'Candle',
        'skin.ashen': 'Ashen',
        'face.title': 'Who speaks with you',
        'face.note': 'Click a portrait to switch; external sources can plug in',
  'face.empty.group': 'Nobody in this group yet.',
  'face.import.open': 'Paste JSON',
  'face.import.placeholder': 'Paste { label, items: [{ id, label, src? }] }',
  'face.import.ok': 'Import',
  'face.import.cancel': 'Cancel',
  'face.import.badjson': 'That is not valid JSON.',
  'face.import.badshape': 'Expected a shape like { items: [...] }.',
  'face.import.empty': 'No usable entries (each needs id and label).',
  'face.import.failed': 'Registration failed — try another label.',
      'face.import.onlySession': 'This source only lasts for this session — it could not be saved to the Host (it disappears after a reload).',
  'face.empty.source.lead': 'No external sources yet. Run this in the console to plug one in:',
        'face.close': 'Close',
      'face.current': 'Current',
    'face.repair': 'Portrait auto-corrected: {from} → {to}',
    'face.repairMore': ' (+{count} more)',
        'face.change': 'Change',
        'face.source.game': 'Game assets',
        'face.group.cast': 'Characters',
        'face.group.foe': 'Foes & bosses',
        'recap.open': 'Aside',
        'recap.title': 'Aside',
        'recap.thinking': 'writing…',
        'recap.empty': 'Too little to comment on yet.',
        'recap.offline': 'Request failed.',
        'recap.nomodel': 'No model route: set recapProvider / recapModel in the plugin config.',
        'recap.rerun': 'Again',
        'recap.settings': 'Settings',
        'recap.close': 'Close',
      'recap.hotkey': 'Ctrl+Shift+B toggles this window',
      'recap.body.label': 'Recap text',
      'recap.menu.label': 'Window menu',
        'persona.label': 'Persona',
        'persona.scope': 'Window persona: ',
        'persona.on': 'on',
        'persona.off': 'off',
      'recap.resize': 'Drag to resize',
      'recap.trimmed': 'Text too long - the tail is used',
        'recap.style.label': 'Tone',
        'recap.style.comment': 'Comment',
        'recap.style.summary': 'Summary',
        'recap.style.taunt': 'Taunt',
        'recap.sentences': 'Sentences',
        'recap.width': 'Width',
        'face.tier.main': 'Characters',
        'face.tier.sub': 'Characters',
        'face.tier.foe': 'Foes & bosses',
      },
    }

    /* ── 样式 ───────────────────────────────────────────────────────────
     * 只引用别名 token；字面色值仅出现在"美术"上（纹理 + 阴影 + 牌背暗角），
     * 这些位置本来就是固定画面，不随 light/dark 变化。
     * ------------------------------------------------------------------ */
    /* ── 深色美术面里的 token 钉桩 ───────────────────────────────────────
     * [data-dsbs-pane]/[data-dsbs-composer]/[data-dsbs-recap] 这三处的底色是
     * 写死的深色牌背（纹理是画，不随 light/dark 变），但 SKINS 的 light 列给的
     * 是"近黑墨色"——于是浅色方案下侧栏标题、输入框正文、旁注浮窗全成了黑字压
     * 黑底。宿主组件一律走 var(--dsw-alias-*) 取色，所以只要在这三处自己的
     * scope 里把 token 钉成该皮肤的 dark 值，宿主自带的一切文字就自动翻成亮色，
     * 不必逐个元素硬刷 color。
     * ------------------------------------------------------------------ */
    const DARK_FACES = ['[data-dsbs-pane]', '[data-dsbs-composer]', '[data-dsbs-recap]']
    /* 宿主 CSS 模块在用、但不在那 14 个 token 覆盖层里的几个（InputBar.module.css 等） */
    const EXTRA_DARK_DECLS = {
      '--dsw-alias-label-tertiary': '#c9b0a6',
      '--dsw-alias-label-caption': '#bda399',
      '--dsw-alias-label-on-color': '#1a0d10',
      '--dsw-alias-border-l4': 'rgba(150,44,60,.55)',
      '--dsw-alias-state-business-primary': '#ff96b9',
      '--dsw-alias-interactive-bg-hover': 'rgba(180,50,80,.22)',
    }

    /**
     * 生成"深色面内部"的 token 声明串：某套皮肤的 dark 列 + 补漏的几个 + 插件
     * 自己的字色变量。
     * @param {string} skinId - souls / candle / ashen
     * @returns {string} CSS 声明串
     */
    function darkFaceDecls(skinId) {
      const skin = SKINS[skinId] || SKINS[DEFAULT_SKIN] || {}
      const rows = []
      for (const [name, pair] of Object.entries(skin)) {
        const value = pair && typeof pair === 'object' ? pair.dark : null
        if (typeof value === 'string' && value) rows.push(`${name}:${value};`)
      }
      for (const [name, value] of Object.entries(EXTRA_DARK_DECLS)) rows.push(`${name}:${value};`)
      /* 插件自己写的字色变量也一起钉：否则 --dsbs-ink 仍是浅色方案那套近黑 */
      rows.push(
        '--dsbs-ink:#e9d9cd;',
        '--dsbs-ink-soft:#dcc4b8;',
        '--dsbs-head:#e8c88a;',
        '--dsbs-strong:#f6e4cf;',
        '--dsbs-code-bg:rgba(120,24,48,.28);',
        '--dsbs-code-ink:#ffd9c9;',
        '--dsbs-rule:rgba(200,60,90,.55);',
        '--dsbs-link:#ff9cbb;',
      )
      return rows.join('')
    }
    /* 兜底：没有 data-dsbs-skin 时按默认皮肤钉，免得属性没写上就退回黑字 */
    const DARK_FACE_BASE = `${DARK_FACES.join(',\n')}{${darkFaceDecls(DEFAULT_SKIN)}}`
    /* 每套皮肤一条：选择器比兜底多一层属性，所以天然覆盖 */
    const DARK_FACE_SKIN_CSS = SKIN_ORDER.map((id) => `${DARK_FACES
      .map((sel) => `:root[data-dsbs-skin="${id}"] ${sel}`)
      .join(',\n')}{${darkFaceDecls(id)}}`).join('\n')

    const CSS = `
/* 明暗方案下的"墨色"：聊天流正文颜色跟着走，对话框本身是深色美术，不随方案变 */
:root{
  --dsbs-ink:#e9d9cd;
  --dsbs-ink-soft:#dcc4b8;
  --dsbs-head:#e8c88a;
  --dsbs-strong:#f6e4cf;
  --dsbs-code-bg:rgba(120,24,48,.28);
  --dsbs-code-ink:#ffd9c9;
  --dsbs-rule:rgba(200,60,90,.55);
  --dsbs-link:#ff9cbb;
}
:root[data-dsbs-scheme="light"]{
  --dsbs-ink:#2b1a1d;
  --dsbs-ink-soft:#4a3236;
  --dsbs-head:#8f2740;
  --dsbs-strong:#170d0f;
  --dsbs-code-bg:rgba(180,60,90,.12);
  --dsbs-code-ink:#7a1f34;
  --dsbs-rule:rgba(150,40,60,.32);
  --dsbs-link:#a32544;
}

/* 深色牌背三件套（侧栏 / 输入区 / 旁注浮窗）内部一律用暗色那套 token：
 * 底色是写死的深色美术，墨色就必须钉在 dark 列，否则浅色方案下就是黑压黑。 */
${DARK_FACE_BASE}
${DARK_FACE_SKIN_CSS}

/* 浅色主题下，代码块和表格也要跟着翻过来，否则金底白字看不见 */
:root[data-dsbs-scheme="light"] [data-dsbs-chat] pre{
  background:linear-gradient(180deg,rgba(246,238,234,.97),rgba(236,226,222,.97)) !important;
  box-shadow:inset 0 0 0 1px rgba(150,40,60,.26) !important;
}

:root[data-dsbs-scheme="light"] [data-dsbs-chat] pre code{color:#33201f !important;}

:root[data-dsbs-scheme="light"] [data-dsbs-chat] table{border-color:rgba(150,40,60,.30) !important;}

:root[data-dsbs-scheme="light"] [data-dsbs-chat] th{
  background:rgba(150,40,60,.12) !important;
  color:#7a1f34 !important;
}

:root[data-dsbs-scheme="light"] [data-dsbs-chat] th,
:root[data-dsbs-scheme="light"] [data-dsbs-chat] td{border-color:rgba(150,40,60,.24) !important;}
[data-dsbs-box]{
  /* 不要在这一层加 position：头像要相对 [data-dsbs-composer] 定位才落到边框里侧的牌位上 */
  position:static;
  display:flex;flex-direction:column;gap:6px;
  padding:2px 4px 4px;
  background:none;
  user-select:none;
}
[data-dsbs-row]{display:flex;align-items:center;gap:9px;min-width:0;}
[data-dsbs-plate]{
  /* 名札压在窗口上边框上，位置对齐输入区正文起点（黑魂原作的对话框名札就是这么挂的） */
  position:absolute;left:106px;top:-27px;z-index:4;
  display:inline-flex;align-items:center;gap:6px;
  padding:1px 14px 2px;
  border:6px solid transparent;
  border-image:url(${FRAME_URI}) 8 stretch;
  background:linear-gradient(180deg,#23080d 0%,#14060a 100%);
  image-rendering:pixelated;
  font-family:"Yu Mincho","MS Mincho","Songti SC",Georgia,serif;
  font-size:12px;line-height:1.5;letter-spacing:.08em;
  color:#f2e6d8;
  text-shadow:0 1px 0 #000,0 0 8px rgba(180,40,70,.5);
  white-space:nowrap;max-width:60%;overflow:hidden;text-overflow:ellipsis;
}

/* 输入框内部：把这些层的底色抽掉，牌背直接从框内透出来 —— 让"真的在对话框里打字"成立 */
    [data-dsbs-ghost]{
      background:transparent !important;
      background-image:none !important;
      box-shadow:none !important;
    }
    [data-dsbs-ghost]::before,[data-dsbs-ghost]::after{
      background:transparent !important;
      background-image:none !important;
    }
    /* 输入区正文：dsbs 的输入面是 Lexical 的 contenteditable（宿主
     * ComposerContentEditable 渲染 <div data-composer-input role="textbox">），
     * 根本不是 textarea —— 老规则打的是 textarea，所以文字一直用宿主的
     * var(--dsw-alias-label-primary)（浅色方案=近黑）。这里把 [data-composer-input]
     * 及其子节点、role=textbox、textarea 全收进来，取色也改走 token。 */
    [data-dsbs-composer] [data-composer-input],
    [data-dsbs-composer] [data-composer-input] *,
    [data-dsbs-composer] [contenteditable],
    [data-dsbs-composer] [contenteditable] *,
    [data-dsbs-composer] [role="textbox"],
    [data-dsbs-composer] [role="textbox"] *,
    [data-dsbs-composer] textarea,
    [data-dsbs-composer] input[type="text"]{
      background:transparent !important;
      color:var(--dsbs-ink) !important;
      caret-color:#ff96b9 !important;
      text-shadow:0 1px 1px rgba(0,0,0,.85);
    }
    [data-dsbs-composer] [data-composer-placeholder],
    [data-dsbs-composer] [data-composer-input][data-placeholder]::before,
    [data-dsbs-composer] textarea::placeholder{
      color:rgba(233,217,205,.42) !important;
    }

    /* 真正的输入容器：像素玫瑰边框 + 牌背纹理（由 markComposer 打标记触发） */
[data-dsbs-composer]{
  border-radius:18px !important;
  border:18px solid transparent !important;
  border-image:url(${FRAME_URI}) 8 round !important;
  background-image:
    linear-gradient(180deg,rgba(10,4,6,.60) 0%,rgba(10,4,6,.74) 100%),
    url(${PATTERN_URI}) !important;
  background-repeat:repeat,repeat !important;
  background-size:auto,72px 72px !important;
  background-color:transparent !important;
  image-rendering:pixelated;
  box-shadow:0 10px 28px rgba(0,0,0,.6);
  /* 左上角让出牌位给头像 */
  position:relative !important;
  padding-left:118px !important;
  /* 兜底墨色：宿主里没套 --dsw-alias-* 的裸文本节点（状态行、分隔符之类）
     只会照抄 body 的 color，浅色方案下那就是近黑，压在牌背上等于消失。
     钉在这里让"没写颜色的字"也一律取本皮肤的亮墨。 */
  color:var(--dsbs-ink) !important;
}

/* ── 左右侧边栏：同一套牌背 + 玫瑰框 ─────────────────────────────────
 * 由 markSidebars() 打标记触发。全部用 border-image + 平铺底图，
 * 所以宽度/高度怎么变（收成 56px 竖条、全屏、分栏）都不用改样式。
 * ------------------------------------------------------------------ */
/* 全局字体（可选）：只有主动打开才生效，默认完全不碰宿主排版 */
html[data-dsbs-font-app] body,
html[data-dsbs-font-app] input,
html[data-dsbs-font-app] textarea,
html[data-dsbs-font-app] button,
html[data-dsbs-font-app] select{
  font-family:var(--dsbs-font) !important;
}

[data-dsbs-pane]{
  /* 不加 position：右栏 panel 在宿主里是 position:absolute（top/right/bottom:0），
     强改成 relative 会让它掉回文档流，全屏时整块塌掉 */
  box-sizing:border-box !important;
  border:14px solid transparent !important;
  border-image:url(${FRAME_URI}) 8 round !important;
  border-radius:14px !important;
  background-image:
    linear-gradient(180deg,rgba(8,3,5,.52) 0%,rgba(8,3,5,.66) 100%),
    url(${PATTERN_URI}) !important;
  background-repeat:repeat,repeat !important;
  background-size:auto,64px 64px !important;
  background-color:transparent !important;
  background-clip:padding-box !important;
  image-rendering:pixelated;
  /* 让内部那些"自己刷侧栏底色"的容器透出牌背，而不是盖住它 */
  --dsw-specific-sidebar-fill:rgba(10,4,6,.70) !important;
  --dsw-specific-sidebar-glass-fill:rgba(10,4,6,.55) !important;
  --dsw-specific-sidebar-tint:rgba(120,24,48,.16) !important;
  --dsw-specific-sidebar-wash-top:transparent !important;
  --dsw-specific-sidebar-wash-bottom:transparent !important;
  /* 兜底墨色：没套 --dsw-alias-* 的裸文本会照抄 body 的 color，
     浅色方案下就是近黑字压暗牌背。钉成本皮肤的亮墨，深浅方案都读得清。 */
  color:var(--dsbs-ink) !important;
}
/* 全屏的右栏 panel 铺满整个窗口：边框收细、圆角去掉，免得把窗口边缘啃掉一圈，
   也避免 14px 圆角在全屏四角露出底下的会话区 */
[data-sidebar-right-panel="fullscreen"][data-dsbs-pane]{
  border-width:10px !important;
  border-radius:0 !important;
  background-size:auto,72px 72px !important;
}/* 硬性排除：整屏外壳（右栏 panel 的绝对定位覆盖层、dockkit host）永不上皮肤。
   它们是盖在会话区之上的容器，一旦被涂成牌背，整个对话就"消失"了。 */
[data-dsbs-pane][data-sidebar-right-panel],
[data-dsbs-pane][data-dockkit-host="dock"]{
  border:0 !important;
  background:none !important;
  background-image:none !important;
  border-radius:0 !important;
}
/* 左栏根节点本身不滚动，裁掉圆角外的溢出；右栏可能是滚动容器，不动它的 overflow */
[data-dsbs-pane="left"]{overflow:hidden !important;}
/* 收成竖直细条（rail）时边框会把 56px 吃光，退成一条细线 */
[data-dsbs-pane][data-dsbs-narrow]{
  border-width:6px !important;
  border-radius:8px !important;
  background-size:auto,48px 48px !important;
}
/* 内部滚动区/面板不再自己刷底色，否则会盖住牌背 */
[data-dsbs-pane] [data-sidebar-scrollport],
[data-dsbs-pane] [data-sidebar-scrollport] > *,
[data-dsbs-pane] [data-dockkit-pane],
[data-dsbs-pane] [data-dockkit-host],
[data-dsbs-pane] nav{
  background-color:transparent !important;
}
/* 分栏时的分隔条：留一条暗玫瑰缝，跟边框同色系 */
[data-dsbs-pane] [data-dockkit-divider]{
  background:linear-gradient(180deg,rgba(120,24,48,.55),rgba(60,10,24,.65)) !important;
}

/* ── 对话框左上角的头像牌位 ─────────────────────────────────────────── */
[data-dsbs-face]{
  position:absolute;left:16px;top:14px;z-index:3;
  width:88px;height:88px;
  display:flex;flex-direction:column;align-items:center;gap:2px;
  cursor:pointer;
  filter:drop-shadow(0 3px 8px rgba(0,0,0,.75));
}
[data-dsbs-faceframe]{
  position:relative;width:88px;height:88px;
  border:5px solid transparent;
  border-image:url(${FRAME_URI}) 8 stretch;
  background:#170a0d;
  image-rendering:pixelated;
}
[data-dsbs-faceframe] img{
  display:block;width:100%;height:100%;
  image-rendering:pixelated;
  object-fit:cover;
}
[data-dsbs-face]:hover [data-dsbs-faceframe]{filter:brightness(1.15) saturate(1.1);}
[data-dsbs-facename]{
  max-width:88px;
  font-family:"Yu Mincho","MS Mincho","Songti SC",Georgia,serif;
  font-size:10px;line-height:1.2;letter-spacing:.04em;
  color:#e8d3c8;text-shadow:0 1px 0 #000,0 0 6px rgba(0,0,0,.9);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
[data-dsbs-facehint]{font-size:9px;color:#9b7f78;letter-spacing:.06em;}

/* ── 头像选择面板：游戏菜单式（左侧分类栏 + 右侧头像墙）─────────────── */
@media (prefers-reduced-motion: reduce){
  [data-dsbs-picker]{animation:none;}
}
[data-dsbs-picker]{
  position:fixed;inset:0;z-index:2147483000;
  display:flex;align-items:center;justify-content:center;
  background:radial-gradient(ellipse at center,rgba(10,4,6,.74),rgba(3,1,2,.92));
  animation:dsbs-fade .12s ease-out;
}
@keyframes dsbs-fade{from{opacity:0}to{opacity:1}}
[data-dsbs-picker-panel]{
  width:min(880px,93vw);height:min(640px,84vh);display:flex;flex-direction:column;
  border:16px solid transparent;
  border-image:url(${FRAME_URI}) 8 round;
  background-image:
    linear-gradient(180deg,rgba(10,4,6,.70),rgba(10,4,6,.86)),
    url(${PATTERN_URI});
  background-size:auto,72px 72px;
  image-rendering:pixelated;
  box-shadow:0 18px 48px rgba(0,0,0,.82);
}
[data-dsbs-picker-head]{
  display:flex;align-items:baseline;gap:12px;
  padding:8px 14px 9px;border-bottom:1px solid rgba(200,60,90,.28);
}
/* 键入跳转的浮字：只在敲字时出现 900ms，不占位 */
[data-dsbs-picker-typeahead]{
  margin-left:auto;padding:1px 9px 2px;border-radius:9px;
  border:1px solid rgba(200,60,90,.55);background:rgba(42,10,16,.88);
  color:#f2dbcf;font-size:11px;letter-spacing:.16em;line-height:1.5;
  box-shadow:0 0 8px rgba(200,60,90,.25) inset;
}
[data-dsbs-picker-typeahead][hidden]{display:none;}
[data-dsbs-picker-title]{
  font-family:var(--dsbs-font,"Yu Mincho","Songti SC",Georgia,serif);
  font-size:14px;letter-spacing:.12em;color:#f6e6da;
  text-shadow:0 1px 0 #000,0 0 12px rgba(180,40,70,.55);
}
[data-dsbs-picker-note]{
  flex:1 1 auto;font-size:11px;color:#a1847c;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
}
[data-dsbs-picker-close]{
  flex:0 0 auto;font-size:11px;padding:2px 9px;border-radius:999px;cursor:pointer;
  border:1px solid rgba(232,180,200,.3);background:rgba(10,4,6,.6);color:#d8bcb4;
}
[data-dsbs-picker-close]:hover{color:#ffe9ef;border-color:rgba(255,150,185,.6);}
[data-dsbs-picker-body]{flex:1 1 auto;display:flex;min-height:0;}

/* 左栏：分类。选中行像游戏里的选择条——左边一道亮线 + 向右淡出的高亮。 */
[data-dsbs-picker-nav]{
  flex:0 0 172px;display:flex;flex-direction:column;gap:2px;min-height:0;
  padding:10px 8px 12px;overflow:auto;
  border-right:1px solid rgba(200,60,90,.25);
  background:linear-gradient(90deg,rgba(5,2,3,.62),rgba(5,2,3,.28));
}
[data-dsbs-picker-nav-item]{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  padding:7px 10px;border:0;border-left:3px solid transparent;border-radius:4px;
  background:transparent;color:#cbb0a8;cursor:pointer;text-align:left;
  font-family:var(--dsbs-font,inherit);font-size:13px;letter-spacing:.06em;
}
[data-dsbs-picker-nav-item]:hover{background:rgba(255,150,185,.09);color:#f1ded5;}
[data-dsbs-picker-nav-item][data-active="true"]{
  border-left-color:#ff96b9;
  background:linear-gradient(90deg,rgba(255,150,185,.22),rgba(255,150,185,.02));
  color:#fff1f5;text-shadow:0 1px 0 #000,0 0 10px rgba(200,40,80,.55);
}
[data-dsbs-picker-nav-count]{font-size:10px;color:#a1847c;letter-spacing:0;}
[data-dsbs-picker-nav-item][data-active="true"] [data-dsbs-picker-nav-count]{color:#ffc6d6;}

/* 窄面板（< 620px）：左栏折成顶部横条，横向滚动，宽度全给头像墙 */
[data-dsbs-picker-narrow] [data-dsbs-picker-body]{flex-direction:column;}
[data-dsbs-picker-narrow] [data-dsbs-picker-nav]{
  flex:0 0 auto;flex-direction:row;gap:6px;align-items:center;
  overflow-x:auto;overflow-y:hidden;
  padding:8px 10px;border-right:0;border-bottom:1px solid rgba(200,60,90,.25);
  background:linear-gradient(180deg,rgba(5,2,3,.62),rgba(5,2,3,.26));
}
[data-dsbs-picker-narrow] [data-dsbs-picker-nav-item]{
  flex:0 0 auto;white-space:nowrap;padding:5px 10px;
  border-left:0;border-bottom:3px solid transparent;border-radius:4px 4px 0 0;
}
[data-dsbs-picker-narrow] [data-dsbs-picker-nav-item][data-active="true"]{
  border-left-color:transparent;border-bottom-color:#ff96b9;
  background:linear-gradient(180deg,rgba(255,150,185,.02),rgba(255,150,185,.20));
}
  /* 窄屏下"当前是谁"更重要，压成一行小字挂在分类条右边 */
  [data-dsbs-picker-narrow] [data-dsbs-picker-nav-foot]{
    display:block;margin-left:auto;margin-top:0;
    padding:0 8px 0 0;border-top:0;
    font-size:10px;line-height:1.9;opacity:.8;white-space:nowrap;
    max-width:45%;overflow:hidden;text-overflow:ellipsis;
  }
[data-dsbs-picker-narrow] [data-dsbs-picker-cell] span{font-size:9px;padding:1px 2px;}

/* 右栏：头像墙。列数由 JS 按可用宽度写进 --dsbs-cols，键盘导航才知道一行几个。 */
[data-dsbs-picker-stage]{flex:1 1 auto;min-width:0;min-height:0;overflow:auto;padding:12px 14px 16px;background:rgba(9,4,5,.22);}
[data-dsbs-picker-grid]{
  display:grid;grid-template-columns:repeat(var(--dsbs-cols,8),minmax(var(--dsbs-cell-min,84px),1fr));gap:8px;
}
[data-dsbs-picker-cell]{
  position:relative;padding:0;cursor:pointer;line-height:0;
  border:2px solid transparent;border-radius:3px;
  background:#170a0d;image-rendering:pixelated;overflow:hidden;
}
[data-dsbs-picker-cell] img{display:block;width:100%;height:auto;image-rendering:pixelated;}
[data-dsbs-picker-cell]:hover{border-color:rgba(255,150,185,.55);}
[data-dsbs-picker-cell]:focus-visible{outline:2px solid #ff96b9;outline-offset:1px;}
[data-dsbs-picker-cell][data-active="true"]{
  border-color:#ff96b9;
  box-shadow:0 0 0 1px rgba(255,150,185,.4),0 0 14px rgba(200,40,80,.5);
}
/* 头像被 Host 自动修正过时的说明行：整幅宽，贴在面板最底下 */
[data-dsbs-picker-repair]{
  margin:0 12px 10px;padding:6px 10px;
  border:1px dashed rgba(232,200,138,.42);border-radius:8px;
  font-size:11px;line-height:1.45;letter-spacing:.02em;
  color:#e8c88a;background:rgba(64,32,12,.35);
}
[data-dsbs-picker-repair][hidden]{display:none;}
[data-dsbs-picker-narrow] [data-dsbs-picker-repair]{
  margin:6px 10px 0;padding:4px 8px;font-size:10px;
}
[data-dsbs-picker-nav-foot]{
  margin-top:auto;padding:10px 10px 2px;
  font-size:11px;color:#9a7f78;letter-spacing:.04em;
  border-top:1px dashed rgba(200,60,90,.22);
}
[data-dsbs-picker-cell] span{
  position:absolute;left:0;right:0;bottom:0;
  font-size:10px;line-height:1.3;padding:2px 3px 1px;
  color:#f6e8de;background:linear-gradient(180deg,rgba(4,2,3,.55),rgba(4,2,3,.95));
  text-shadow:0 1px 0 #000;
  text-align:center;
  white-space:normal;overflow:hidden;
  display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;
}
/* 人物志徽章：卡片右上角。选择器加上 cell 前缀，否则被上面那条 span 规则拉到底部 */
[data-dsbs-picker-cell] [data-dsbs-picker-ref]{
  position:absolute;top:3px;right:3px;bottom:auto;left:auto;
  font-size:9px;line-height:1.5;padding:1px 4px;border-radius:6px;
  color:#ffd9c9;background:rgba(10,3,5,.86);
  border:1px solid rgba(200,60,90,.55);
  letter-spacing:.02em;white-space:nowrap;cursor:pointer;
  -webkit-line-clamp:initial;
}
[data-dsbs-picker-cell] [data-dsbs-picker-ref]:hover{
  color:#fff;background:rgba(120,24,48,.85);border-color:rgba(255,150,185,.8);
}
/* 只读参考牌：没有脸的角色用集数当牌面，视觉上明确"不是可换的头像" */
[data-dsbs-picker-cell][data-dsbs-picker-refonly]{
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;
  aspect-ratio:1/1;background:linear-gradient(180deg,rgba(70,12,18,.55),rgba(12,4,6,.85));
  border-style:dashed;border-color:rgba(200,120,150,.45);
}
[data-dsbs-picker-cell][data-dsbs-picker-refonly]:hover{
  border-style:solid;border-color:rgba(255,150,185,.7);
}
[data-dsbs-picker-cell] [data-dsbs-picker-ep]{
  position:static;left:auto;right:auto;bottom:auto;width:auto;
  font-size:26px;line-height:1;color:var(--dsbs-head,#e8c88a);letter-spacing:1px;
  text-shadow:0 1px 0 #000;
}
[data-dsbs-picker-cell] [data-dsbs-picker-ep-label]{
  position:static;left:auto;right:auto;bottom:auto;width:auto;max-width:96%;
  font-size:10px;color:var(--dsbs-strong,#f6e4cf);text-align:center;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
}
[data-dsbs-picker-narrow] [data-dsbs-picker-cell] [data-dsbs-picker-ep]{font-size:18px;}

[data-dsbs-picker-narrow] [data-dsbs-picker-cell] [data-dsbs-picker-ref]{font-size:8px;padding:0 3px;}
[data-dsbs-picker-empty]{grid-column:1/-1;padding:26px 10px;font-size:12px;line-height:1.8;color:#a1847c;letter-spacing:.04em;max-width:540px;}
[data-dsbs-picker-import]{
  margin:10px 0 2px;padding:4px 12px;border-radius:999px;cursor:pointer;
  font-family:inherit;font-size:11.5px;letter-spacing:.04em;
  color:#ffd9c9;background:rgba(120,24,48,.28);
  border:1px solid rgba(200,60,90,.34);
}
[data-dsbs-picker-import]:hover{color:#fff;border-color:rgba(255,150,185,.6);}
[data-dsbs-picker-import-box]{margin-top:10px;}
[data-dsbs-picker-import-box][hidden]{display:none;}
[data-dsbs-picker-import-text]{
  width:100%;box-sizing:border-box;min-height:104px;resize:vertical;
  font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:11px;line-height:1.65;
  color:#e9d3c8;background:rgba(8,4,5,.72);
  border:1px solid rgba(200,60,90,.26);border-radius:6px;padding:8px 10px;
}
[data-dsbs-picker-import-row]{display:flex;gap:8px;margin-top:8px;}
[data-dsbs-picker-import-row] button{
  padding:4px 14px;border-radius:999px;cursor:pointer;font-family:inherit;font-size:11.5px;
  color:#ffd9c9;background:rgba(120,24,48,.24);border:1px solid rgba(200,60,90,.32);
}
[data-dsbs-picker-import-row] button:hover{color:#fff;border-color:rgba(255,150,185,.6);}
[data-dsbs-picker-import-err]{margin-top:6px;font-size:11px;color:#ff9c9c;min-height:14px;}
[data-dsbs-picker-empty] code{display:block;margin-top:10px;padding:8px 10px;font-family:var(--ds-font-family-code,ui-monospace,monospace);font-size:11px;line-height:1.7;color:#e6cdc2;background:rgba(120,60,80,.14);border:1px solid rgba(200,60,90,.22);border-radius:5px;white-space:pre-wrap;word-break:break-all;}
/* 人设身份：悬停时浮在名字上方，不改变格子高度 */
[data-dsbs-picker-cell] [data-dsbs-picker-cell-hint]{
  position:absolute;left:0;right:0;bottom:0;
  font-size:9.5px;line-height:1.35;padding:3px 5px 3px;
  color:#f6e6da;
  background:rgba(8,4,5,.97);
  border-top:1px solid rgba(200,60,90,.42);
  text-shadow:0 1px 0 #000;
  text-align:center;
  white-space:normal;
  display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:4;
  overflow:hidden;
  max-height:100%;
  opacity:0;transition:opacity .12s ease;
  pointer-events:none;z-index:3;
}
/* 语料太少（≤5 行）或没有台词的角色，右上角点一颗暗红小点 */
[data-dsbs-picker-cell][data-dsbs-picker-thin]::after{
  content:'';
  position:absolute;right:4px;top:4px;
  width:7px;height:7px;border-radius:50%;
  background:#e0627e;
  box-shadow:0 0 0 1px rgba(10,4,6,.9),0 0 7px rgba(224,98,126,.75);
  z-index:4;pointer-events:none;
}
[data-dsbs-picker-cell]:hover [data-dsbs-picker-cell-hint],
[data-dsbs-picker-cell]:focus-visible [data-dsbs-picker-cell-hint]{opacity:1;}
/* 离线角标：只在 Host 连续失败时出现，挂在名札右上角 */
html[data-dsbs-offline] [data-dsbs-plate]{ padding-right:26px !important; }
html[data-dsbs-offline] [data-dsbs-plate]::after{
  content:'离线';
  position:absolute;right:2px;top:1px;
  font-size:8px;line-height:1;padding:2px 3px;border-radius:999px;
  background:rgba(120,20,35,.92);color:#ffd9d2;
  border:1px solid rgba(255,150,185,.45);
  letter-spacing:.08em;
}

/* ── 对话流：把中间的叙事区也拉进同一套语言 ──────────────────────────
 * 只做"读起来像同一本书"程度的事：字体、正文骨白、标题暗金、
 * 引用左侧玫瑰竖线、代码块当深色牌位、用户气泡是牌背小窗。
 * 一律用元素选择器作用在 [data-dsbs-chat] 之内，不去猜内部哈希类名；
 * 唯一的类名钩子是 [class*="userStack"]（CSS Module 的源名后缀，跨版本稳定）。
 * ------------------------------------------------------------------ */
[data-dsbs-chat]{
  font-family:var(--dsbs-font,inherit);
  color:var(--dsbs-ink,#e9d9cd);
}
[data-dsbs-chat] p,
[data-dsbs-chat] li{
  font-family:var(--dsbs-font,inherit);
  color:var(--dsbs-ink,#e9d9cd);
  text-shadow:0 1px 0 rgba(0,0,0,.35);
}
[data-dsbs-chat] h1,
[data-dsbs-chat] h2,
[data-dsbs-chat] h3,
[data-dsbs-chat] h4{
  font-family:var(--dsbs-font,inherit);
  color:var(--dsbs-head,#e8c88a);
  letter-spacing:.04em;
  line-height:1.35;
  text-shadow:0 1px 0 #000,0 0 12px rgba(180,120,40,.25);
}
[data-dsbs-chat] h1{font-size:26px !important;margin:24px 0 12px !important;}
[data-dsbs-chat] h2{font-size:21px !important;margin:22px 0 10px !important;}
[data-dsbs-chat] h3{font-size:17.5px !important;margin:18px 0 8px !important;}
[data-dsbs-chat] h4{font-size:15px !important;margin:16px 0 6px !important;}
[data-dsbs-chat] strong{color:var(--dsbs-strong,#f6e4cf);}
[data-dsbs-chat] a{
  color:var(--dsbs-link,#ff9cbb);
  text-decoration:underline;
  text-decoration-color:rgba(255,150,185,.45);
  text-underline-offset:2px;
  overflow-wrap:anywhere;
  word-break:break-word;
}
[data-dsbs-chat] kbd{
  font-family:inherit;font-size:.9em;line-height:1.5;
  padding:0 4px;border-radius:3px;
  border:1px solid rgba(200,60,90,.36);
  background:rgba(120,60,80,.18);
  color:var(--dsbs-strong,#f6e4cf);
  box-shadow:0 1px 0 rgba(0,0,0,.45);
}
[data-dsbs-chat] img{
  max-width:100%;height:auto;
  border:1px solid rgba(200,60,90,.32);border-radius:4px;
  image-rendering:pixelated;
  background:#120a0c;
}
/* 任务列表的勾选框是 disabled 的，accent-color 在 Chromium 下对 disabled 不生效，
   所以直接自绘：方形玫瑰框 + 勾选时填色并画一个对勾 */
[data-dsbs-chat] input[type="checkbox"]{
  -webkit-appearance:none;appearance:none;
  position:relative;
  width:12px;height:12px;margin:0 6px 0 0;vertical-align:-1px;
  border:1px solid rgba(200,60,90,.55);
  border-radius:2px;
  background:rgba(120,60,80,.18);
  opacity:1;
}
[data-dsbs-chat] input[type="checkbox"]:checked{
  background:#b3233c;border-color:#ff96b9;
}
[data-dsbs-chat] input[type="checkbox"]:checked::after{
  content:'';position:absolute;left:3px;top:1px;
  width:3.5px;height:6.5px;
  border:solid #fff;border-width:0 1.6px 1.6px 0;
  transform:rotate(45deg);
}
[data-dsbs-chat] code{overflow-wrap:anywhere;}
[data-dsbs-chat] em{color:var(--dsbs-ink-soft,#e8c9bd);}
[data-dsbs-chat] a:hover{color:#ffd0de;text-decoration-color:rgba(255,208,222,.7);}
[data-dsbs-chat] hr{
  border:0;height:1px;margin:18px 0;
  background:linear-gradient(90deg,transparent,var(--dsbs-rule,rgba(200,60,90,.55)),transparent);
}
[data-dsbs-chat] blockquote{
  margin:12px 0 !important;
  padding:2px 0 2px 14px !important;
  border-left:2px solid rgba(200,60,90,.62) !important;
  border-top:0 !important;
  border-bottom:0 !important;
  background:none !important;
  color:var(--dsbs-ink-soft,#dcc4b8);
  font-style:italic;
}
[data-dsbs-chat] pre{
  /* 代码块宿主自己有一圈卡片（语言条 + 内部 padding），这里只加底色与内阴影细边，
     不再改 padding / overflow / border —— 否则会把首行顶到卡片边缘外被裁掉 */
  background:linear-gradient(180deg,rgba(18,9,11,.72),rgba(9,4,6,.72)) !important;
  box-shadow:inset 0 0 0 1px rgba(200,60,90,.26) !important;
  border:0 !important;
  border-radius:0 0 6px 6px !important;
}
[data-dsbs-chat] pre code{
  font-family:var(--dsbs-font,inherit);
  color:var(--dsbs-ink,#e6d2c4);
  background:none !important;
}
[data-dsbs-chat] :not(pre) > code{
  font-family:var(--dsbs-font,inherit);
  color:var(--dsbs-code-ink,#ffd9c9) !important;
  background:var(--dsbs-code-bg,rgba(120,24,48,.28)) !important;
  border:.5px solid rgba(200,60,90,.34) !important;
  border-radius:3px;
  padding:0 4px;
}
/* 任务列表：宿主会给 li 一个圆点，勾选框前不该再有句点 */
[data-dsbs-chat] li:has(> input[type="checkbox"]){
  list-style:none;
  margin-left:-1.05em;
}
[data-dsbs-chat] table{
  border-collapse:collapse;
  border:1px solid rgba(200,60,90,.25);
}
[data-dsbs-chat] th,
[data-dsbs-chat] td{
  border:1px solid rgba(200,60,90,.22);
  padding:4px 8px;
}
[data-dsbs-chat] th{
  color:#e8c88a;
  background:rgba(120,24,48,.18);
  font-weight:normal;
  letter-spacing:.04em;
}
/* 用户气泡：拆掉宿主原生那层灰底圆角，换成 BLACK SOULS 的玫瑰框 + 牌背。
   框挂在天生的气泡本体上（data-message-bubble），容器只负责右对齐，
   这样不会出现"框里再套一个框"。 */
[data-dsbs-chat] [class*="userStack"]{
  border:0 !important;
  border-image:none !important;
  background:none !important;
  padding:0 !important;
}
[data-dsbs-chat] [data-message-bubble]{
  border:8px solid transparent !important;
  border-image:url(${FRAME_URI}) 8 round !important;
  border-radius:8px !important;
  background-color:#120a0c !important;
  background-image:
    linear-gradient(180deg,rgba(10,4,6,.60),rgba(10,4,6,.76)),
    url(${PATTERN_URI}) !important;
  background-size:auto,64px 64px !important;
  background-clip:padding-box !important;
  image-rendering:pixelated;
  box-shadow:0 5px 16px rgba(0,0,0,.45) !important;
  padding:8px 14px !important;
}
[data-dsbs-chat] [data-message-bubble] p{
  color:var(--dsbs-strong,#f6e4cf);
  text-shadow:0 1px 0 rgba(0,0,0,.5);
}
/* 工具调用 / 思考行：收窄成一条安静的侧栏条，别抢正文 */
[data-dsbs-chat] [class*="callRow"]{
  font-family:var(--dsbs-font,inherit);
  border-left:2px solid rgba(200,60,90,.28);
  padding-left:8px;
}
`

    /* ── 小工具 ───────────────────────────────────────────────────────── */

    /** 读可选服务。用 ctx.get 而不是 inject：缺服务的 profile 里不该让插件炸。 */
    function service(ctx, key) {
      try {
        const value = typeof ctx.get === 'function' ? ctx.get(key) : undefined
        return value || undefined
      } catch {
        return undefined
      }
    }

    /* ── 字体（可选：把游戏自己的 ttf 指过来）────────────────────────────
     * 插件不分发字体文件：Host 只按 config.fontFile 把你自己磁盘上的文件读出来，
     * 浏览器用 @font-face 挂上去。没配置就什么都不做，走宿主的默认字体。
     * ------------------------------------------------------------------ */

    /** 当前 @font-face 的 style 节点（没配字体时为 null）。 */
    let fontFaceEl = null

    /** 最近一次从 Host 拿到的字体信息（ont() 要读）。 */
    let lastFont = null

    /** 全局字体开关的 localStorage 键。 */
    const FONT_APP_KEY = 'dsh-blacksouls:font-app'

    /** 扩展名 → @font-face 的 format() 关键字。 */
    const FONT_FORMATS = { ttf: 'truetype', otf: 'opentype', woff: 'woff', woff2: 'woff2' }

    /** 字体族名进 CSS 前再兜一层（Host 已校验过，这里是防手抖）。 */
    const safeFamily = (name) => (/^[A-Za-z][A-Za-z0-9 _-]{0,39}$/u.test(name) ? name : 'BS Game Font')

    /**
     * 挂上/卸下 Web 字体。
     * @param {{configured?:boolean, family?:string, url?:string, file?:string}|null} font
     */
    function applyFont(font) {
      const root = document.documentElement
      const configured = !!(font && font.configured && font.url && font.family)
      const slices = configured && Array.isArray(font.slices) ? font.slices : []
      lastFont = configured ? { family: font.family, file: font.file, rev: font.rev, slices: slices.length } : null
      if (!configured) {
        if (root && root.style) root.style.removeProperty('--dsbs-font')
        if (fontFaceEl && fontFaceEl.parentNode) fontFaceEl.parentNode.removeChild(fontFaceEl)
        fontFaceEl = null
        return false
      }
      const family = safeFamily(font.family)
      // 切片：主片给"常用字"，ext 片只在正文出现主片没有的字时才会被浏览器取走。
      // 用两个 font-family 串联（而不是 unicode-range）就够了：前者缺字自然回退到后者。
      const extFamily = safeFamily(`${font.family} Ext`)
      const ext = String(font.file || '').split('.').pop().toLowerCase()
      const format = FONT_FORMATS[ext] || 'truetype'
      const version = font.rev ? `v=${encodeURIComponent(font.rev)}` : ''
      const withQuery = (url, extra) => {
        const parts = []
        if (version) parts.push(version)
        if (extra) parts.push(extra)
        return parts.length ? `${url}?${parts.join('&')}` : url
      }
      if (!fontFaceEl) {
        fontFaceEl = document.createElement('style')
        fontFaceEl.setAttribute('data-dsh-plugin', PKG)
        document.head.appendChild(fontFaceEl)
      }
      let css = ''
      if (slices.length) {
        const main = slices.find((slice) => slice.id === 'main') || slices[0]
        const extra = slices.find((slice) => slice.id === 'ext')
        css += `@font-face{font-family:"${family}";src:url("${withQuery(main.url)}") format("woff2");font-display:swap;}`
        if (extra) {
          css += `@font-face{font-family:"${extFamily}";src:url("${withQuery(extra.url)}") format("woff2");font-display:swap;}`
        }
      } else {
        css += `@font-face{font-family:"${family}";src:url("${withQuery(font.url)}") format("${format}");font-display:swap;}`
      }
      fontFaceEl.textContent = css

      if (root && root.style) {
        const chain = slices.length
          ? `"${family}", "${extFamily}", ui-serif, "Songti SC", SimSun, serif`
          : `"${family}", ui-serif, "Songti SC", SimSun, serif`
        // 衬线兜底链：游戏字体缺字时别掉成黑体
        root.style.setProperty('--dsbs-font', chain)
      }
      // 上次开过全局字体就继续开着
      if (root && readStore(FONT_APP_KEY) === 'on') root.setAttribute('data-dsbs-font-app', '')
      if (typeof document.fonts !== 'undefined' && document.fonts && typeof document.fonts.load === 'function') {
        // 只预热主片：ext 片按需加载，别在首屏把它拖下来
        try { document.fonts.load(`16px "${family}"`).catch(() => {}) } catch { /* 无所谓 */ }
      }
      return true
    }
    /* 点评浮窗的样式。单独一段，拼在 CSS 后面注入，
       免得每次都去动那一大块模板。 */
    const RECAP_CSS = `
  [data-dsbs-recap]{
    position:fixed;z-index:2147482600;box-sizing:border-box;
    inset:auto;margin:0;max-width:none;
    display:flex;flex-direction:column;gap:6px;
    padding:10px 14px 12px 112px;
    border:12px solid transparent;
    border-image:url(${FRAME_URI}) 8 round;
    border-radius:12px;
    background-image:
      linear-gradient(180deg,rgba(9,4,6,.74) 0%,rgba(9,4,6,.86) 100%),
      url(${PATTERN_URI});
    background-repeat:repeat,repeat;
    background-size:auto,64px 64px;
    background-clip:padding-box;
    image-rendering:pixelated;
    box-shadow:0 10px 28px rgba(0,0,0,.55);
    color:var(--dsbs-ink); /* 浮窗永远是深色牌子：取本皮肤的亮墨，不吃浅色主题的墨色 */
    font-family:var(--dsbs-font,inherit);
    user-select:none;
    overflow:visible;
  }
  [data-dsbs-recap][hidden]{display:none;}

  /* 名札：压在边框上，显示当前角色名 */
  [data-dsbs-recap-plate]{
    position:absolute;left:18px;top:-14px;z-index:6;
    padding:1px 14px 2px;
    border:8px solid transparent;
    border-image:url(${FRAME_URI}) 8 round;
    border-radius:6px;
    background:linear-gradient(180deg,rgba(126,20,40,.95),rgba(64,8,18,.95));
    background-clip:padding-box;
    font-size:13px;line-height:1.5;letter-spacing:.06em;
    color:#f4e6d6;
    text-shadow:0 1px 0 #000;
    cursor:move;pointer-events:auto;touch-action:none;
    max-width:60%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  }

  /* 头像牌位：窗内左上，点它换人 */
  [data-dsbs-recap-face]{
    position:absolute;left:10px;top:28px;width:88px;height:88px;z-index:2;
    display:block;cursor:pointer;
  }

  [data-dsbs-recap-faceframe]{
    display:block;box-sizing:border-box;width:100%;height:100%;
    border:5px solid transparent;
    border-image:url(${FRAME_URI}) 8 round;
    border-radius:6px;
    background:#170a0d;
    overflow:hidden;
  }

  [data-dsbs-recap-faceframe] img{
    display:block;width:100%;height:100%;object-fit:cover;image-rendering:pixelated;
  }

  [data-dsbs-recap-face]:hover [data-dsbs-recap-faceframe],
  [data-dsbs-recap-face]:focus-visible [data-dsbs-recap-faceframe]{
    box-shadow:0 0 0 1px rgba(255,150,185,.55), 0 0 12px rgba(200,40,80,.5);
  }

  /* 窄窗（<380px）：88px 头像会吃掉三分之一宽度，正文只剩一条缝。
     把头缩到 64px、左内边距收到 78px，菜单改成贴着左边缘的整条。 */
  [data-dsbs-recap][data-dsbs-recap-narrow]{
    padding-left:78px;
  }
  [data-dsbs-recap][data-dsbs-recap-narrow] [data-dsbs-recap-face]{
    left:8px;top:26px;width:64px;height:64px;
  }
  [data-dsbs-recap][data-dsbs-recap-narrow] [data-dsbs-recap-plate]{
    left:12px;padding:1px 8px 2px;font-size:13px;max-width:calc(100% - 24px);
  }
  [data-dsbs-recap][data-dsbs-recap-narrow] [data-dsbs-recap-body]{
    padding-top:24px;font-size:13px;line-height:1.66;
  }
  [data-dsbs-recap][data-dsbs-recap-narrow] [data-dsbs-recap-menu-list]{
    left:84px;top:32px;width:calc(100% - 96px);min-width:0;
  }

  /* 左上角的小菜单：常态半可见 —— 以前是 opacity:0，只靠 hover 显形，
   * 于是"怎么关都关不掉"：唯一的关闭入口根本看不见。 */
  [data-dsbs-recap-menu-btn]{
    position:absolute;left:2px;top:12px;z-index:9;
    width:20px;height:20px;padding:0;
    display:flex;align-items:center;justify-content:center;
    font:inherit;font-size:12px;line-height:1;
    color:#f4e6d6;background:rgba(14,6,9,.9);
    border:1px solid rgba(200,60,90,.45);border-radius:6px;
    cursor:pointer;opacity:.62;transition:opacity .12s ease;
  }
  [data-dsbs-recap-menu-btn][data-dsbs-skew]::after{
    content:'';position:absolute;right:-3px;top:-3px;width:6px;height:6px;border-radius:50%;
    background:#e0556b;box-shadow:0 0 5px rgba(224,85,107,.9);
  }

  [data-dsbs-recap]:hover [data-dsbs-recap-menu-btn],
  [data-dsbs-recap-menu-btn]:focus-visible{opacity:.95;}

  /* 右上角常驻的关闭钮：鼠标点得着、键盘 Tab 得到一个，不用先摸出 ⋯ */
  [data-dsbs-recap-close]{
    position:absolute;right:12px;top:0;z-index:10;
    width:22px;height:22px;padding:0;
    display:flex;align-items:center;justify-content:center;
    font:inherit;font-size:15px;line-height:1;font-family:"Yu Mincho","MS Mincho",serif;
    color:#f3d6dd;background:rgba(14,6,9,.9);
    border:1px solid rgba(200,60,90,.45);border-radius:6px;
    cursor:pointer;opacity:.9;transition:opacity .12s ease,color .12s ease;
  }
  [data-dsbs-recap-close]:hover{opacity:1;color:#ffe0e7;border-color:rgba(255,150,185,.8);}
  [data-dsbs-recap-close]:focus-visible{outline:2px solid rgba(255,150,185,.7);outline-offset:2px;}

  [data-dsbs-recap-menu-list]{
    position:absolute;left:104px;top:38px;z-index:8;max-height:calc(100% - 46px);overflow:auto;
    display:flex;flex-direction:column;min-width:96px;
    padding:4px;gap:2px;
    background:rgba(12,5,8,.97);
    border:1px solid rgba(200,60,90,.4);border-radius:8px;
    box-shadow:0 8px 20px rgba(0,0,0,.6);
  }
  [data-dsbs-recap-menu-list][hidden]{display:none;}
[data-dsbs-recap-menu-hint]{
  margin-top:4px;padding:5px 10px 1px;
  border-top:1px solid rgba(200,60,90,.28);
  font-size:10px;letter-spacing:.06em;
  color:var(--dsbs-soft,#dcc4b8);opacity:.78;
  white-space:nowrap;
}

  /* 输入区左侧的「点评」入口：以前 top:50% 正好压在 88px 头像牌位的中下缘，
     截图里就是"胶囊糊在人脸上"。现在贴到左侧条的最下沿，避开头像。 */
  [data-dsbs-recap-open]{
    position:absolute;left:12px;top:auto;bottom:6px;transform:none;
    z-index:4;display:inline-flex;align-items:center;gap:4px;
    padding:3px 11px;border-radius:999px;
    font:inherit;font-size:12px;line-height:1.4;cursor:pointer;
    color:#f0d8cc;background:linear-gradient(180deg,rgba(60,12,22,.92),rgba(28,6,10,.92));
    border:1px solid rgba(200,60,90,.55);
    box-shadow:0 2px 8px rgba(0,0,0,.5),inset 0 0 0 1px rgba(255,150,185,.08);
    opacity:.84;transition:opacity .12s ease,border-color .12s ease;
  }
  [data-dsbs-recap-open]:hover{opacity:1;border-color:rgba(255,150,185,.75);}
  [data-dsbs-recap-open]:focus-visible{outline:2px solid rgba(255,150,185,.6);outline-offset:2px;}
  [data-dsbs-recap-open][data-dsbs-hint]{animation:dsbs-chip-pulse 1.8s ease-in-out 3;}
  @keyframes dsbs-chip-pulse{
    0%,100%{box-shadow:0 2px 8px rgba(0,0,0,.5);}
    50%{box-shadow:0 0 0 3px rgba(255,150,185,.25),0 2px 10px rgba(0,0,0,.55);}
  }
  [data-dsbs-recap-menu-list] button{
    font:inherit;font-size:12px;line-height:1.6;text-align:left;
    padding:3px 8px;color:var(--dsbs-ink);background:none;border:0;border-radius:5px;
    cursor:pointer;white-space:nowrap;
  }
  [data-dsbs-recap-menu-list] button[data-active="true"]{
    color:#ffd9e3;
    background:linear-gradient(90deg,rgba(200,60,90,.34),rgba(200,60,90,.10));
  }
  [data-dsbs-recap-menu-list] button:hover{
    color:#fff2ea;background:rgba(160,30,58,.5);
  }

  /* 正文：可滚动，高度由窗高决定 */
  [data-dsbs-recap-body]{
    flex:1 1 auto;min-height:0;overflow:auto;
    padding:2px 2px 0;font-size:14px;line-height:1.72;
    color:var(--dsbs-ink); /* 浮窗永远是深色牌子：取本皮肤的亮墨，不吃浅色主题的墨色 */
    text-shadow:0 1px 0 rgba(0,0,0,.55);
    user-select:text;
  }
  /* 滚动条：细、暗、不压字；槽位固定，正文宽度不随有没有滚动条而跳 */
  [data-dsbs-recap-body]{
    scrollbar-width:thin;
    scrollbar-color:rgba(200,60,90,.45) transparent;
    scrollbar-gutter:stable;
    padding-right:6px;
  }
  [data-dsbs-recap-body]::-webkit-scrollbar{width:8px;}
  [data-dsbs-recap-body]::-webkit-scrollbar-track{background:transparent;}
  [data-dsbs-recap-body]::-webkit-scrollbar-thumb{
    background:rgba(200,60,90,.42);border-radius:4px;
    border:2px solid transparent;background-clip:padding-box;
  }
  [data-dsbs-recap-body]::-webkit-scrollbar-thumb:hover{background:rgba(230,80,115,.6);background-clip:padding-box;}
  /* 上下沿渐隐：滚到中间时提醒"下面还有"，到顶/到底就不糊字 */
  [data-dsbs-recap-body][data-dsbs-recap-scroll="mid"],
  [data-dsbs-recap-body][data-dsbs-recap-scroll="bottom"]{
    mask-image:linear-gradient(to bottom,transparent 0,#000 16px,#000 100%);
    -webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 16px,#000 100%);
  }
  [data-dsbs-recap-body][data-dsbs-recap-scroll="mid"],
  [data-dsbs-recap-body][data-dsbs-recap-scroll="top"]{
    mask-image:linear-gradient(to bottom,#000 0,#000 calc(100% - 16px),transparent 100%);
    -webkit-mask-image:linear-gradient(to bottom,#000 0,#000 calc(100% - 16px),transparent 100%);
  }
  [data-dsbs-recap-body][data-dsbs-recap-scroll="mid"]{
    mask-image:linear-gradient(to bottom,transparent 0,#000 16px,#000 calc(100% - 16px),transparent 100%);
    -webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 16px,#000 calc(100% - 16px),transparent 100%);
  }

  [data-dsbs-recap-status]{
    flex:0 0 auto;font-size:11px;line-height:1.5;
    color:rgba(233,217,205,.55);letter-spacing:.04em;
  }
  [data-dsbs-recap-status]:empty{display:none;}

  /* 设置：从菜单里点开。以前是 position:absolute + left/right/bottom 直接压在
   * 正文上，而且只有"焦点在窗内按 Esc"或再点一次 ⋯→设置 才收得掉 —— 鼠标党
   * 就是关不掉。现在改成在 flow 里占位（正文自己让出高度，不再被遮），并且
   * 自带 × 关闭钮，点窗外任意处也会收。 */
  [data-dsbs-recap-settings]{
    position:relative;left:auto;right:auto;bottom:auto;top:auto;z-index:9;
    display:flex;flex-direction:column;gap:6px;
    margin-top:6px;padding:10px 12px;
    max-height:60%;overflow:auto;
    background:rgba(10,4,6,.97);
    border:1px solid rgba(200,60,90,.4);border-radius:10px;
    box-shadow:0 10px 24px rgba(0,0,0,.6);
    font-size:12px;
  }
  [data-dsbs-recap-settings][hidden]{display:none;}
  [data-dsbs-recap-settings-close]{
    position:absolute;right:4px;top:4px;width:18px;height:18px;padding:0;
    display:flex;align-items:center;justify-content:center;
    font:inherit;font-size:13px;line-height:1;
    color:#e7c2cd;background:transparent;border:1px solid rgba(200,60,90,.35);border-radius:5px;
    cursor:pointer;opacity:.8;
  }
  [data-dsbs-recap-settings-close]:hover{opacity:1;color:#ffe0e7;}
  [data-dsbs-recap-settings] input[type="range"]{
    -webkit-appearance:none;appearance:none;
    width:100%;height:14px;margin:0;background:transparent;cursor:pointer;
  }
  [data-dsbs-recap-settings] input[type="range"]::-webkit-slider-runnable-track{
    height:4px;border-radius:2px;
    background:linear-gradient(90deg,rgba(214,72,104,.85),rgba(120,20,35,.55));
    box-shadow:inset 0 0 0 1px rgba(255,150,185,.22);
  }
  [data-dsbs-recap-settings] input[type="range"]::-webkit-slider-thumb{
    -webkit-appearance:none;appearance:none;
    width:12px;height:12px;margin-top:-4px;border-radius:50%;
    background:#ff96b9;border:1px solid rgba(255,225,235,.75);
    box-shadow:0 0 6px rgba(255,150,185,.55);
  }
  [data-dsbs-recap-settings] input[type="range"]::-moz-range-track{
    height:4px;border-radius:2px;
    background:linear-gradient(90deg,rgba(214,72,104,.85),rgba(120,20,35,.55));
  }
  [data-dsbs-recap-settings] input[type="range"]::-moz-range-thumb{
    width:12px;height:12px;border-radius:50%;
    background:#ff96b9;border:1px solid rgba(255,225,235,.75);
  }
  [data-dsbs-recap-row]{display:flex;align-items:center;gap:8px;}
  [data-dsbs-recap-row] > span{flex:0 0 34px;color:rgba(233,217,205,.7);}
  [data-dsbs-recap-row] input[type="range"]{flex:1 1 auto;height:14px;}
  [data-dsbs-recap-chip]{
    font:inherit;font-size:12px;line-height:1.5;
    padding:1px 9px;border-radius:999px;cursor:pointer;
    color:rgba(233,217,205,.8);background:rgba(12,6,8,.6);
    border:1px solid rgba(200,60,90,.35);
  }
  [data-dsbs-recap-chip][data-active="true"]{
    color:#fff2ea;background:rgba(160,30,58,.75);
    border-color:rgba(255,150,185,.65);
    box-shadow:0 0 10px rgba(200,40,80,.4);
  }

  /* 右下角拉伸把手 */
  [data-dsbs-recap-grip]{
    position:absolute;right:1px;bottom:1px;z-index:7;
    width:16px;height:16px;cursor:nwse-resize;
    opacity:0;transition:opacity .12s ease;
    background:
      linear-gradient(135deg,transparent 46%,rgba(255,150,185,.55) 46%,rgba(255,150,185,.55) 56%,transparent 56%),
      linear-gradient(135deg,transparent 62%,rgba(255,150,185,.35) 62%,rgba(255,150,185,.35) 72%,transparent 72%);
  }
  [data-dsbs-recap]:hover [data-dsbs-recap-grip]{opacity:1;}

  /* ── 木抽屉与「普利凯特的戒指」（第 204 轮）──────────────────────────────
   * 抽屉不是浮窗：底边钉在输入框上沿，高度在 20px（只露柜面）与 62px（连内腔
   * 一起拉开）之间过渡，看起来就是从对话框里拉出一截。裁切交给容器自己的
   * overflow，柜面永远贴底，所以缩回去时露出的正是柜面那一行。
   */
  [data-dsbs-drawer]{
    position:fixed;left:0;top:0;z-index:2147482000;
    overflow:hidden;pointer-events:auto;
    filter:drop-shadow(0 6px 10px rgba(0,0,0,.55));
    transition:none;
    will-change:height,top;
  }
  [data-dsbs-drawer-body]{
    position:absolute;left:0;bottom:0;width:100%;height:62px;
    background-image:url(${WOOD_URI});
    background-size:16px 16px;
    background-color:#33200f;
    image-rendering:pixelated;
    border:2px solid #120709;border-bottom:0;border-radius:4px 4px 0 0;
    box-shadow:inset 0 0 0 1px rgba(255,196,120,.16), inset 0 -18px 24px rgba(0,0,0,.55);
  }
  /* 内腔：拉开才看得到，压暗加内阴影，像抽屉的里头 */
  [data-dsbs-drawer-cavity]{
    position:absolute;left:6px;right:6px;top:6px;height:30px;
    background:linear-gradient(180deg,rgba(8,4,6,.9),rgba(30,16,10,.88));
    border-radius:2px;
    box-shadow:inset 0 0 0 1px rgba(255,180,120,.14), inset 0 8px 12px rgba(0,0,0,.75);
  }
  /* 空槽里那一线金光；库里躺着戒指时换成内腔里的小图标 */
  [data-dsbs-drawer-cavity]::after{
    content:"";position:absolute;left:50%;top:50%;width:30px;height:2px;
    margin:-1px 0 0 -15px;
    background:linear-gradient(90deg,transparent,#ffd98a,transparent);
    opacity:.5;transition:opacity .15s ease;
  }
  [data-dsbs-drawer][data-stored="true"] [data-dsbs-drawer-cavity]::after{opacity:0;}
  [data-dsbs-drawer-seat]{
    position:absolute;left:50%;top:50%;width:32px;height:30px;margin:-15px 0 0 -16px;
    background:url(${RING_URI}) center/100% 100% no-repeat;
    image-rendering:pixelated;opacity:0;transition:opacity .15s ease;
  }
  [data-dsbs-drawer][data-stored="true"] [data-dsbs-drawer-seat]{opacity:1;}
  /* 柜面：木纹上压一层暖光，中间是铜把手 */
  [data-dsbs-drawer-face]{
    position:absolute;left:0;right:0;bottom:0;height:20px;
    display:flex;align-items:center;justify-content:center;gap:5px;
    background-image:linear-gradient(180deg,rgba(150,92,46,.26),rgba(26,13,8,.40));
    border-top:1px solid rgba(255,190,130,.26);
    font:10px/1 "Yu Mincho","MS Mincho","Songti SC",serif;
    color:#f0d2a0;letter-spacing:.08em;text-shadow:0 1px 0 rgba(0,0,0,.6);
  }
  [data-dsbs-drawer-knob]{
    width:16px;height:6px;border-radius:2px;
    background:linear-gradient(180deg,#f4d07a,#9c6726);
    box-shadow:0 0 5px rgba(255,200,110,.55), inset 0 1px 0 rgba(255,244,208,.8);
  }
  /* 第一次摆好位以后才打开过渡：否则首次 paint 会从左上角 (0,0) 飞过来 */
  [data-dsbs-drawer][data-ready="true"]{
    transition:height .18s cubic-bezier(.2,.9,.3,1.06),top .18s cubic-bezier(.2,.9,.3,1.06);
  }
  [data-dsbs-drawer][data-open="true"] [data-dsbs-drawer-face]{color:#ffe9c4;}
  [data-dsbs-drawer-label]{opacity:.72;}
  [data-dsbs-drawer][data-stored="true"] [data-dsbs-drawer-label]{opacity:.95;}

  /* 戒指本体：固定定位 + transform 移动（不触发布局），拖动时换光标 */
  [data-dsbs-ring]{
    position:fixed;left:0;top:0;width:48px;height:46px;
    background:url(${RING_URI}) center/100% 100% no-repeat;
    image-rendering:pixelated;
    cursor:grab;touch-action:none;
    filter:drop-shadow(0 3px 5px rgba(0,0,0,.5));
    will-change:transform;
  }
  [data-dsbs-ring][hidden]{display:none;}
  [data-dsbs-ring][data-dragging="true"]{
    cursor:grabbing;
    filter:drop-shadow(0 6px 12px rgba(0,0,0,.6)) brightness(1.1);
  }

  /* 「某个效果」的占位：戒指在外面时，输入框与头像框镶一圈暖光；收回抽屉就灭。
   * 开关只认 <html data-dsbs-ring-mode>（不能叫 data-dsbs-ring：戒指本体已经占了那个属性，
   * querySelector 会先命中 <html>），要换成别的效果就改这两条。 */
  html[data-dsbs-ring-mode="out"] [data-dsbs-composer]{
    box-shadow:0 10px 28px rgba(0,0,0,.6), 0 0 24px rgba(255,196,110,.22) !important;
  }
  html[data-dsbs-ring-mode="out"] [data-dsbs-faceframe]{
    box-shadow:0 0 14px rgba(255,196,110,.4);
  }
`

    /** 插入一张属于本插件的样式表，返回移除函数。 */
    function insertCss(css) {
      const el = document.createElement('style')
      el.setAttribute('data-dsh-plugin', PKG)
      el.textContent = css
      document.head.appendChild(el)
      return () => { if (el.parentNode) el.parentNode.removeChild(el) }
    }

    /**
     * 把高频回调压到"每帧最多一次"。
     * DOM 观察器在 React 每次提交都会连开几十条记录，逐条跑一遍
     * getBoundingClientRect 会把主线程拖住；合并到一帧只算一次就够。
     */
    /* 三个打标器（输入区 / 幽灵层 / 侧边栏）共用同一帧。
       以前各自注册一个 rAF 循环，一次 React 提交会排队三轮；
       现在谁先要到就谁开这一帧，同一帧里把排队的活挨个跑完。 */
    const frameTasks = new Set()
    let frameQueued = false
    const nextFrame = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (cb) => setTimeout(cb, 16)
    function onFrame(task) {
      if (typeof task !== 'function') return
      frameTasks.add(task)
      if (frameQueued) return
      frameQueued = true
      nextFrame(() => {
        frameQueued = false
        const list = Array.from(frameTasks)
        frameTasks.clear()
        for (const fn of list) {
          try {
            fn()
          } catch (err) {
            console.warn('[dsh-blacksouls] frame task failed', err)
          }
        }
      })
    }

    function perFrame(fn) {
      let queued = false
      return () => {
        if (queued) return
        queued = true
        onFrame(() => { queued = false; fn() })
      }
    }

    /** 观察器专用：不仅合并到一帧，还限制最小间隔（聊天流每个 token 都会来一次）。 */

    /* 所有打标器共用同一个 body 观察者。
     * 这样无论换多少次宿主，页面上都只有一个 MutationObserver；
     * 卸载时把 schedule 从集合里摘掉，集合空了就把观察器整个断开。 */
    const bodyWatchers = new Set()
    const BODY_ATTRS = [
      'data-sidebar-collapsed',
      'data-sidebar-right-open',
      'data-sidebar-right-panel',
      'data-dockkit-column',
      'data-dsbs-scheme',
    ]
    let bodyObserver = null

    function watchBody(schedule) {
      if (typeof MutationObserver !== 'function') return () => {}
      bodyWatchers.add(schedule)
      if (!bodyObserver) {
        bodyObserver = new MutationObserver(() => {
          for (const fn of bodyWatchers) {
            try { fn() } catch (err) { console.warn('[dsh-blacksouls] watch tick failed', err) }
          }
        })
        try {
          bodyObserver.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: BODY_ATTRS,
          })
        } catch { /* 观察不到就靠定时兜底 */ }
      }
      return () => {
        bodyWatchers.delete(schedule)
        if (bodyWatchers.size === 0 && bodyObserver) {
          bodyObserver.disconnect()
          bodyObserver = null
        }
      }
    }

    function coalesce(fn, minGap) {
      let timer = 0
      let last = 0
      const fire = () => {
        timer = 0
        last = Date.now()
        onFrame(fn)
      }
      const call = () => {
        const wait = Math.max(0, minGap - (Date.now() - last))
        if (wait === 0) {
          if (timer) { clearTimeout(timer); timer = 0 }
          fire()
          return
        }
        if (timer) return
        timer = setTimeout(fire, wait)
      }
      call.cancel = () => { if (timer) { clearTimeout(timer); timer = 0 } }
      return call
    }

    /** localStorage 的安全包装：隐私模式、配额满、被禁用都退化成"没存过"。 */
    function readStore(key) {
      try {
        const raw = window.localStorage.getItem(key)
        return raw === null ? null : raw
      } catch {
        return null
      }
    }

    function writeStore(key, value) {
      try {
        if (value === null || value === undefined) window.localStorage.removeItem(key)
        else window.localStorage.setItem(key, value)
        return true
      } catch {
        return false
      }
    }

    /**
     * 老版本的键搬一次家：只在"新键没有、老键有"时搬，搬完删老键。
     * 放在模块初始化时跑一次，之后不再碰。
     */
    function migrateLegacyKeys() {
      for (const [legacy, current] of Object.entries(LEGACY_KEYS)) {
        const old = readStore(legacy)
        if (old === null) continue
        if (readStore(current) === null) writeStore(current, old)
        writeStore(legacy, null)
      }
    }
    migrateLegacyKeys()

    /** 读本地存下的皮肤；localStorage 不可用（隐私模式等）就当没存过。 */
    function readStoredSkin() {
      const raw = readStore(SKIN_KEY)
      return raw && SKINS[raw] ? raw : null
    }

    /** 写本地皮肤偏好。 */
    function storeSkin(id) {
      writeStore(SKIN_KEY, id)
    }

    /* ── 运行时状态 + 订阅（Host 配置到达、皮肤切换都从这里广播）──────── */
    const runtime = {
      skin: readStoredSkin() || DEFAULT_SKIN,
      showSkins: true,
      /** 当前头像 id；apply 里用本地偏好或第一个内联头像补上。 */
      portrait: null,
    }
    const listeners = new Set()
    function notify() {
      for (const fn of Array.from(listeners)) {
        try { fn() } catch (error) { console.warn(`[${PKG}] listener error: ${error}`) }
      }
    }
    /** 当前订阅者数量：诊断用，关窗后必须回到 0。 */
    function listenerCount() { return listeners.size }

    function subscribe(fn) {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    }

    /* ── 头像：来源登记 + 当前选择 ───────────────────────────────────────
     * 设计原则是"别定太死"：头像不绑定在某个固定角色上，而是一个可插的
     * 来源列表。内置兜底是一份内联的小头像集；Host 半区到位后补上整份游戏素材。
     * 外部还能通过 window.dshBlackSouls.registerSource() 塞进自己的来源
     * （例如按会话内容/人设推断出来的头像），规则只有一条：给它一个 id。
     * ------------------------------------------------------------------ */
    /** t 由 apply 注入（这里存一份最新的翻译函数，供面板与分组标题使用）。 */
    let translate = (key) => key

    /** 来源表：id → { id, label, items, external }。内置分组固定是 cast / foe。 */
    const faceSources = new Map()
    /**
     * 面板分组只有两个：cast（所有角色，不分主次）+ foe（敌人·首领）。
     * 名录和清单里仍带 main/sub/foe 三档，这里用 GROUP_OF_TIER 做折叠 ——
     * 以后想让主次重新分开，只改这一张映射表就行。
     */
    const FACE_GROUPS = ['cast']
    const GROUP_OF_TIER = { main: 'cast', sub: 'cast', foe: 'cast' }
    const groupOf = (tier) => GROUP_OF_TIER[tier] || 'cast'

    /** 内联头像按组装桶（装在 UI 包里，刷新页面即可用）。 */
    const builtinByGroup = { cast: [], foe: [] }
    /** Host 半区补进来的头像按组装桶（只在 DSH 重启后才有）。 */
    const hostByGroup = { cast: [], foe: [] }

    /**
     * 头像 id 的唯一性策略：
     *   · 内置分组（cast/foe）沿用 b0…b54 / g001…g053，全局唯一，不改；
     *   · 外部来源一律加 `来源id:` 前缀，谁也别想覆盖别人的 id。
     */
    const qualifyId = (sourceId, id) => (FACE_GROUPS.includes(sourceId) ? id : `${sourceId}:${id}`)

    /** id → 头像 的索引；任何一个来源变动就置空重建（比每次线性扫 53 条快）。 */
    let faceIndex = null
    function invalidateIndex() { faceIndex = null }
    function rebuildIndex() {
      faceIndex = new Map()
      for (const source of faceSources.values()) {
        for (const item of source.items) {
          if (!faceIndex.has(item.id)) faceIndex.set(item.id, item)
        }
      }
      return faceIndex
    }

    /** 把两桶按组合并后重新登记来源；空组直接不出现。 */
    function republishFaces() {
      for (const group of FACE_GROUPS) {
        const items = builtinByGroup[group].concat(hostByGroup[group])
        if (items.length === 0) { faceSources.delete(group); continue }
        faceSources.set(group, {
          id: group,
          label: translate(`face.group.${group}`),
          items,
          external: false,
        })
      }
      invalidateIndex()
    }

    for (const face of BUILTIN_FACES) {
      builtinByGroup[groupOf(face.tier)].push(face)
    }
    republishFaces()

    /**
     * 把任意来源收敛成 { id, label, src, hint } 数组，脏数据直接丢掉。
     * @param {unknown} items
     * @param {string} [sourceId] 传入时给 id 加来源前缀
     */
    function normalizeFaces(items, sourceId) {
      const out = []
      const seen = new Set()
      if (!Array.isArray(items)) return out
      for (const raw of items) {
        if (!raw || typeof raw !== 'object') continue
        const localId = typeof raw.id === 'string' ? raw.id.trim() : typeof raw.id === 'number' ? String(raw.id) : ''
        const src = safeSrc(raw && raw.src)
        if (!localId || !src) continue
        const id = sourceId ? qualifyId(sourceId, localId) : localId
        if (seen.has(id)) continue
        seen.add(id)
        out.push({
          id,
          src,
          label: typeof raw.label === 'string' && raw.label ? raw.label : localId,
          hint: typeof raw.hint === 'string' ? raw.hint : undefined,
        })
      }
      return out
    }

    /** 拉平所有来源的头像（选择面板按来源分组显示）。 */
    function faceGroups() {
      const groups = []
      for (const source of faceSources.values()) {
        // 外部来源即使一个人都没有也要保留（空态 + 导入入口靠它才可达）
        if (source.items.length === 0 && !source.external) continue
        groups.push({
          id: source.id,
          label: source.label,
          items: source.items,
          external: Boolean(source.external),
          persisted: Boolean(source.persisted),
        })
      }
      return groups
    }

    /** 按 id 找头像；找不到返回 null。 */
    function findFace(id) {
      if (!id) return null
      const index = faceIndex || rebuildIndex()
      return index.get(id) || null
    }

    /** 当前头像；记录失效时退回第一个内置头像。 */
    /* ── 点评浮窗（旁注） ───────────────────────────────────────────────
       一个小号的"对话框"，浮在界面上，读完这一段对话给两三句评论。
       文本从 [data-dsbs-chat] 的 innerText 尾部取，POST 给 Host 的
       /api/v1/recap，由 Host 那边调模型生成（Client 不碰模型）。 */
    const RECAP_KEY = 'dsh-blacksouls:recap'
    const RECAP_SCHEMA = 3
    const RECAP_DEFAULTS = { style: 'comment', sentences: 2, width: 430, height: 180, left: 0, top: 0, placed: false }
    const RECAP_STYLE_IDS = ['comment', 'summary', 'taunt']
    let recapSettings = { ...RECAP_DEFAULTS }
    let recapEl = null
    /** 开窗时记下、关窗时还回去的元素（只有我们真把焦点搬走时才记） */
    let recapReturnFocus = null
    /** 正文滚动后重新算一次上下沿（换文本之后也要调一次） */
    let recapScrollState = null
    /** 关窗/跳标焦点的上报计数，满 30 条就不再写日志 */
    let focusLogCount = 0
    /** 页面与 Host 版本不一致时的提示文案（空串 = 一致或未知） */
    let hostSkew = ''
    let recapBusy = false
    const dragStats = { down: 0, moves: 0 }

    function clampNumber(value, fallback, min, max) {
      const n = Number(value)
      if (!Number.isFinite(n)) return fallback
      return Math.min(max, Math.max(min, Math.round(n)))
    }

    function loadRecapSettings() {
      const raw = readStore(RECAP_KEY)
      if (!raw) return { ...RECAP_DEFAULTS }
      try {
        const data = JSON.parse(raw) || {}
        return {
          schema: RECAP_SCHEMA,
          style: RECAP_STYLE_IDS.includes(data.style) ? data.style : RECAP_DEFAULTS.style,
          sentences: clampNumber(data.sentences, 2, 1, 4),
          width: clampNumber(data.width, 430, 300, 720),
          height: clampNumber(data.height, 180, 120, 720),
          left: clampNumber(data.left, 0, -6000, 12000),
          top: clampNumber(data.top, 0, 0, 12000),
          placed: Boolean(data.placed),
        }
      } catch {
        return { ...RECAP_DEFAULTS }
      }
    }

    function saveRecapSettings(patch) {
      recapSettings = { ...recapSettings, ...patch }
      writeStore(RECAP_KEY, JSON.stringify(recapSettings))
    }

    /** 取当前对话区的最后一段文字（够 Host 判断上下文，不必太多）。 */
    function channelText() {
      const node = document.querySelector('[data-dsbs-chat]')
        || document.querySelector('[data-conversation-scroll]')
      if (!node) return ''
      const text = (node.innerText || node.textContent || '').trim()
      return text.length > 6000 ? text.slice(text.length - 6000) : text
    }

    /* markComposer 的耗时/跳过计数：reportDiag 也要读，必须放在工厂作用域 */
    let lastMarkMs = 0
    let markSkips = 0

    /** 把现场情况写给 Host 的 state/_diag.log，用来回答"为什么看不到"这类问题。 */
    function reportDiag(tag, extra) {
      try {
        let payload
        try {
        payload = {
          tag,
          version: VERSION,
          stage: typeof extra === 'string' ? extra : (extra && extra.stage) || '',
          error: extra && extra.error ? String(extra.error && extra.error.message ? extra.error.message : extra.error) : '',
          stack: extra && extra.error && extra.error.stack ? String(extra.error.stack).slice(0, 600) : '',
          composer: document.querySelectorAll('[data-dsbs-composer]').length,
          chip: document.querySelectorAll('[data-dsbs-recap-open]').length,
          recapRoot: document.querySelectorAll('[data-dsbs-recap]').length,
          recapHidden: (() => { const n = document.querySelector('[data-dsbs-recap]'); return n ? Boolean(n.hidden) : null })(),
          // 窄窗标记（宽度 <380 时打上）：用来在真机上确认 CSS 分支真的切过去了
          recapNarrow: (() => { const n = document.querySelector('[data-dsbs-recap]'); return n ? n.hasAttribute('data-dsbs-recap-narrow') : null })(),
          recapRect: (() => {
            const n = document.querySelector('[data-dsbs-recap]')
            if (!n) return null
            const r = n.getBoundingClientRect()
            const cs = getComputedStyle(n)
            return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), cs.position, cs.zIndex, cs.display]
          })(),
          chat: document.querySelectorAll('[data-dsbs-chat]').length,
          panes: document.querySelectorAll('[data-dsbs-pane]').length,
          hooks: docHooksApi.size,
        subs: listenerCount(),
          markMs: Math.round(lastMarkMs * 1000) / 1000,
          markSkips,
          viewport: `${window.innerWidth}x${window.innerHeight}`,
          composerRect: (() => {
            const n = document.querySelector('[data-dsbs-composer]')
            if (!n) return null
            const r = n.getBoundingClientRect()
            return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]
          })(),
          chipRect: (() => {
            const n = document.querySelector('[data-dsbs-recap-open]')
            if (!n) return null
            const r = n.getBoundingClientRect()
            return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]
          })(),
          probe: (() => {
            const c = document.querySelector('[data-dsbs-composer]')
            const chat = document.querySelector('[data-dsbs-chat]')
            const at = (x, y) => {
              const n = document.elementFromPoint(x, y)
              if (!n) return 'none'
              const tag = n.tagName.toLowerCase()
              const marks = ['data-dsbs-composer', 'data-dsbs-box', 'data-dsbs-chat', 'data-dsbs-face', 'data-dsbs-ghost']
                .filter((k) => n.hasAttribute(k))
              const cls = (n.className && typeof n.className === 'string') ? n.className.slice(0, 60) : ''
              const chain = []
              let p = n
              for (let k = 0; k < 3 && p; k += 1) {
                chain.push((p.tagName || '?').toLowerCase() + (typeof p.className === 'string' && p.className ? '.' + p.className.split(' ')[0].slice(0, 24) : ''))
                p = p.parentElement
              }
              return `${tag}${cls ? '.' + cls.split(' ')[0] : ''}${marks.length ? '[' + marks.join('|') + ']' : ''} < ${chain.join(' < ')}`
            }
            const cs = c ? getComputedStyle(c) : null
            const chatCs = chat ? getComputedStyle(chat) : null
            return {
              composerCS: cs ? [cs.position, cs.zIndex, cs.opacity, cs.visibility, cs.display, cs.overflow] : null,
              chatCS: chatCs ? [chatCs.position, chatCs.zIndex, chatCs.overflow, chatCs.height] : null,
              atComposerMid: at(700, 935),
              atComposerRight: at(1500, 935),
              atRecap: at(1300, 700),
            }
          })(),
          plateText: (() => {
            const n = document.querySelector('[data-dsbs-recap-plate]')
            return n ? String(n.textContent || '').slice(0, 24) : null
          })(),
          plateRect: (() => {
            const n = document.querySelector('[data-dsbs-recap-plate]')
            if (!n) return null
            const r = n.getBoundingClientRect()
            const cs = getComputedStyle(n)
            return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), cs.pointerEvents, cs.position]
          })(),
          faceSrc: (() => {
            const n = document.querySelector('[data-dsbs-recap-faceframe] img')
            return n ? (n.getAttribute('src') || '').slice(0, 40) : null
          })(),
          plateProbe: (() => {
            const n = document.querySelector('[data-dsbs-recap-plate]')
            if (!n) return null
            const r = n.getBoundingClientRect()
            const cs = getComputedStyle(n)
            const hit = document.elementFromPoint(Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2))
            return [
              hit ? hit.tagName.toLowerCase() + (hit.hasAttribute('data-dsbs-recap-plate') ? '[PLATE]' : '') : 'none',
              cs.visibility, cs.opacity, cs.display, cs.backgroundColor, cs.borderTopWidth, cs.zIndex,
            ]
          })(),
          portrait: (() => { try { return String(runtime.portrait) } catch { return 'err' } })(),
          dragStats: [dragStats.down, dragStats.moves],
          doc: (() => {
            const el = document.scrollingElement || document.documentElement
            return { y: Math.round(window.scrollY), sh: el.scrollHeight, ch: el.clientHeight }
          })(),
        }
        } catch (error) {
          // 富字段构建失败（某个查询/取值抛了）也要把这条发出去，否则日志里只剩「什么都没发生」
          payload = {
            tag,
            version: VERSION,
            stage: typeof extra === 'string' ? extra : '',
            minimal: String((error && error.message) || error).slice(0, 160),
          }
        }
        /* 额外字段并进来：auditDom() 之类的体检结果要真的落到日志里，
         * 否则 reportDiag 只发 stage/error，等于白量。同名（tag/version/chat…）
         * 以既有字段为准，别让调用方把结构改味。 */
        if (extra && typeof extra === 'object' && !extra.error) {
          for (const [key, value] of Object.entries(extra)) {
            if (key === 'tag' || key === 'version' || key === 'error' || key === 'stack') continue
            if (payload[key] !== undefined) continue
            payload[key] = value
          }
        }
        fetch(`${API}/diag`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-dsbs-client': CLIENT_ID },
          body: JSON.stringify(payload),
          keepalive: true,
        }).catch(() => {})
      } catch { /* 诊断本身不能拖累主流程 */ }
    }

    /**
     * 心跳：每 60 秒一条极简记录，只回答一个问题——「页面现在还活着吗，跑的是哪一版」。
     * 不走 reportDiag()：那条要跑十几次 DOM 查询，一分钟一次太贵。
     */
    /** 取某个选择器在视口里的矩形，取不到就 null（心跳里带一份，方便真机核对坐标）。 */
    function rectOf(selector) {
      try {
        const node = document.querySelector(selector)
        if (!node) return null
        const r = node.getBoundingClientRect()
        if (!r || !r.width || !r.height) return null
        return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }
      } catch {
        return null
      }
    }

    let beatTimer = null
    /** 心跳里带一句「各标记现在各有几个」：空了就是没挂上，不用猜。 */
    function countMarks() {
      const out = {}
      if (typeof document === 'undefined' || !document.querySelectorAll) return out
      const pairs = [
        ['composer', '[data-dsbs-composer]'],
        ['box', '[data-dsbs-box]'],
        ['face', '[data-dsbs-face]'],
        ['plate', '[data-dsbs-plate]'],
        ['recapBtn', '[data-dsbs-recap-open]'],
        ['dock', '[data-dsbs-recap-chip]'],
        // 第 204 轮：抽屉与戒指在不在（真机上这两格有数才说明浮层真的挂上了）
        ['drawer', '[data-dsbs-drawer]'],
        ['ring', '[data-dsbs-ring]'],
      ]
      for (const [key, sel] of pairs) {
        try { out[key] = document.querySelectorAll(sel).length } catch { out[key] = -1 }
      }
      return out
    }

    /** 边框到底画没画：问 DOM 的计算样式（截图可能只是上一帧）。 */
    function paintProbe() {
      try {
        const node = document.querySelector('[data-dsbs-composer]')
        if (!node) return null
        const style = getComputedStyle(node)
        return {
          bt: style.borderTopWidth,
          bi: String(style.borderImageSource || '').slice(0, 28),
          bg: String(style.backgroundImage || '').slice(0, 24),
          pl: style.paddingLeft,
          pos: style.position,
        }
      } catch { return null }
    }

    /** 取一个元素的计算颜色（拿不到就 null）——用来判断"字到底画成什么色"。 */
    function colorOf(el) {
      try {
        if (!el) return null
        const style = getComputedStyle(el)
        return {
          c: style.color,
          fs: style.fontSize,
          op: style.opacity,
          vis: style.visibility,
          dp: style.display,
        }
      } catch { return null }
    }

    /** 把 rgb()/rgba() 串解成 [r,g,b,a]；解不出返回 null。 */
    function parseRgb(value) {
      const m = String(value || '').match(/rgba?\(([^)]+)\)/)
      if (!m) return null
      const parts = m[1].split(',').map((v) => Number(v.trim()))
      if (parts.length < 3 || parts.slice(0, 3).some((v) => !Number.isFinite(v))) return null
      return [parts[0], parts[1], parts[2], parts.length > 3 ? parts[3] : 1]
    }

    /** WCAG 相对亮度。 */
    function relLuminance(rgb) {
      const f = (v) => {
        const c = v / 255
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
      }
      return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2])
    }

    /**
     * 直接量"这段字到底看不看得见"：拿元素自己的字色，往上找第一个真正画了
     * 颜色的底，算 WCAG 对比度。美术面（背景图）会和底色叠在一起，所以同时
     * 报 art 标记 —— 有 art 时对比度只是下限，真实只会更高。
     * @param {Element|null} el
     * @returns {{ratio:number,ink:string,bg:string,art:boolean}|null}
     */
    function inkContrast(el) {
      try {
        if (!el) return null
        const ink = parseRgb(getComputedStyle(el).color)
        if (!ink) return null
        let node = el
        let art = false
        let bg = null
        for (let i = 0; i < 14 && node; i += 1) {
          const style = getComputedStyle(node)
          if (String(style.backgroundImage || 'none') !== 'none') art = true
          const color = parseRgb(style.backgroundColor)
          if (color && color[3] > 0.05) { bg = color; break }
          node = node.parentElement
        }
        if (!bg) return { ratio: null, ink: getComputedStyle(el).color, bg: 'none', art }
        const a = relLuminance(ink) + 0.05
        const b = relLuminance(bg) + 0.05
        const ratio = a > b ? a / b : b / a
        return { ratio: Math.round(ratio * 100) / 100, ink: getComputedStyle(el).color, bg: getComputedStyle(node).backgroundColor, art }
      } catch { return null }
    }

    /**
     * 现场体检：把"文字到底能不能看见"这件事变成可读的数字，而不是靠截图猜。
     * 只在启动后打两条（1.5s / 6s），不占心跳带宽。
     * @returns {object}
     */
    function auditDom() {
      const out = {}
      try {
        const doc = document.documentElement
        out.scheme = doc.getAttribute('data-dsbs-scheme')
        out.skin = doc.getAttribute('data-dsbs-skin')
        out.counts = countMarks()
        out.chat = document.querySelectorAll('[data-dsbs-chat]').length
        const chatEl = document.querySelector('[data-dsbs-chat]')
        out.chatNode = chatEl ? (chatEl.getAttribute('data-conversation-scroll') !== null ? 'scroll' : 'other') : null
        out.chatInk = colorOf(chatEl)
        out.chatText = colorOf(chatEl && chatEl.querySelector('p,li,h1,h2,td'))
        const pane = document.querySelector('[data-dsbs-pane]')
        out.paneInk = colorOf(pane)
        out.paneText = colorOf(pane && pane.querySelector('a,button,span,div'))
        const input = document.querySelector('[data-composer-input]')
        out.inputFound = Boolean(input)
        out.inputInk = colorOf(input)
        out.inputColorAttr = input ? getComputedStyle(input).color : null
        const composer = document.querySelector('[data-dsbs-composer]')
        out.tokenComposer = composer ? getComputedStyle(composer).getPropertyValue('--dsw-alias-label-primary').trim() : null
        out.tokenPane = pane ? getComputedStyle(pane).getPropertyValue('--dsw-alias-label-primary').trim() : null
        out.tokenRoot = getComputedStyle(doc).getPropertyValue('--dsw-alias-label-primary').trim()
        /* 钉桩是否真的是"生效的那一层"：border-l4 是宿主两套方案都不会给的值，
         * 只要深色面里读出来是我钉的那串，就证明钉桩赢在层叠里（与明暗无关）。 */
        out.tokens = {
          l4Composer: composer ? getComputedStyle(composer).getPropertyValue('--dsw-alias-border-l4').trim() : null,
          l4Pane: pane ? getComputedStyle(pane).getPropertyValue('--dsw-alias-border-l4').trim() : null,
          l4Root: getComputedStyle(doc).getPropertyValue('--dsw-alias-border-l4').trim(),
          inkComposer: composer ? getComputedStyle(composer).getPropertyValue('--dsbs-ink').trim() : null,
          inkRoot: getComputedStyle(doc).getPropertyValue('--dsbs-ink').trim(),
        }
        out.contrast = {
          input: inkContrast(input),
          pane: inkContrast(pane && (pane.querySelector('span,button,a,div') || pane)),
          chat: inkContrast(chatEl && (chatEl.querySelector('p,li,td') || chatEl)),
        }
        /* 输入区左侧那两块（头像牌位 / 点评胶囊）到底有没有压在一起：直接报矩形 */
        out.chip = rectOf('[data-dsbs-recap-open]')
        out.face = rectOf('[data-dsbs-face]')
        out.chipOverFace = (() => {
          const a = out.chip
          const b = out.face
          if (!a || !b) return null
          const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
          const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
          return { ox, oy, area: ox * oy }
        })()
        /* 页面里所有"够大"的 img：用来抓那种来历不明的大图（灯箱 / 预览 / 忘记收的浮层） */
        out.images = (() => {
          const rows = []
          try {
            for (const img of document.querySelectorAll('img')) {
              const r = img.getBoundingClientRect()
              if (r.width < 120 && r.height < 120) continue
              const near = []
              for (const m of ['data-dsbs-face', 'data-dsbs-recap', 'data-dsbs-picker', 'data-dsbs-pane', 'data-dsbs-composer', 'data-dsbs-chat']) {
                try { if (img.closest('[' + m + ']')) near.push(m) } catch { /* 忽略 */ }
              }
              rows.push({
                src: String(img.currentSrc || img.src || '').split('/').pop().split('?')[0].slice(0, 40),
                x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
                cls: String(img.className || '').slice(0, 40),
                near: near.map((n) => n.replace('data-dsbs-', '')),
              })
              if (rows.length >= 8) break
            }
          } catch { /* 忽略 */ }
          return rows
        })()
        out.spots = (() => {
          const pts = [
            ['sidebarLeft', Math.round(innerWidth * 0.05), Math.round(innerHeight * 0.22)],
            ['chatMid', Math.round(innerWidth * 0.5), Math.round(innerHeight * 0.45)],
            ['composer', Math.round(innerWidth * 0.5), Math.round(innerHeight - 60)],
          ]
          const rows = {}
          try {
            for (const [name, x, y] of pts) {
              let node = document.elementFromPoint(x, y)
              const chain = []
              for (let i = 0; i < 4 && node; i += 1) {
                const marks = ['data-dsbs-face', 'data-dsbs-recap', 'data-dsbs-picker', 'data-dsbs-pane', 'data-dsbs-composer', 'data-dsbs-chat', 'data-composer-input']
                  .filter((m) => { try { return node.closest('[' + m + ']') !== null } catch { return false } })
                chain.push(String(node.tagName).toLowerCase() + (node.className ? '.' + String(node.className).split(' ')[0].slice(0, 24) : '') + (marks.length ? '{' + marks.join('+') + '}' : ''))
                node = node.parentElement
              }
              rows[name] = chain
            }
          } catch { /* 忽略 */ }
          return rows
        })()
        out.recap = recapEl && recapEl.root
          ? { open: !recapEl.root.hidden, settings: Boolean(recapEl.settings && !recapEl.settings.hidden), rect: rectOf('[data-dsbs-recap]') }
          : null
        out.picker = Boolean(document.querySelector('[data-dsbs-picker]'))
        out.dock = document.querySelectorAll('[data-dockkit-host="dock"] [data-dockkit-pane]').length
        const el = document.activeElement
        if (el) {
          out.active = {
            tag: el.tagName,
            hit: ['data-composer-input', 'data-dsbs-composer', 'data-conversation-scroll', 'data-dsbs-recap']
              .filter((a) => { try { return el.closest('[' + a + ']') !== null } catch { return false } }),
          }
        }
      } catch (error) {
        out.error = String(error && error.message ? error.message : error)
      }
      return out
    }

    function reportBeat() {      try {
        beatCount += 1
        fetch(`${API}/diag`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-dsbs-client': CLIENT_ID },
          body: JSON.stringify({
            tag: 'beat',
            version: VERSION,
            subs: listenerCount(),
            hooks: docHooksApi.size,
            cycles: recapCycles,
            open: Boolean(recapEl),
            beat: beatCount,
            chip: rectOf('[data-dsbs-face]'),
            composer: rectOf('[data-dsbs-composer]'),
            counts: countMarks(),
            /* 截图会给出「上一帧」（窗口被遮住时 DWM 只回缓存画面），
             * 所以「边框到底画没画」只能问 DOM：这里报真实的计算样式。 */
            paint: paintProbe(),
            /* 文字可见性：chat=打上标记的会话节点数，*Ink=实际算出来的字色 */
            chat: document.querySelectorAll('[data-dsbs-chat]').length,
            paneInk: (colorOf(document.querySelector('[data-dsbs-pane]')) || {}).c || null,
            inputInk: (colorOf(document.querySelector('[data-composer-input]')) || {}).c || null,
          }),
          keepalive: true,
        }).catch(() => {})
      } catch { /* 心跳失败不关功能 */ }
    }

    function startBeat(timer) {
      stopBeat()
      const tick = () => { reportBeat() }
      if (timer && typeof timer.interval === 'function') {
        beatTimer = { kind: 'service', id: timer.interval(tick, 60000), timer }
      } else {
        beatTimer = { kind: 'window', id: window.setInterval(tick, 60000) }
      }
      /* 立刻打一次：不然想确认「页面跑的是哪一版」得干等一分钟 */
      tick()
    }

    function stopBeat() {
      if (!beatTimer) return
      try {
        if (beatTimer.kind === 'service') {
          const timer = beatTimer.timer
          if (timer && typeof timer.clear === 'function') timer.clear(beatTimer.id)
          else if (timer && typeof timer.cancel === 'function') timer.cancel(beatTimer.id)
        } else {
          window.clearInterval(beatTimer.id)
        }
      } catch { /* 清不掉也不算错 */ }
      beatTimer = null
    }

    function setRecapStatus(text) {
      if (recapEl && recapEl.status) recapEl.status.textContent = text || ''
    }

    function setRecapBody(text) {
      if (recapEl && recapEl.body) recapEl.body.textContent = text || ''
      if (recapEl && recapEl.body && typeof recapScrollState === 'function') {
        // 新文本的高度要等浏览器排完版才算得准，下一帧再量
        requestAnimationFrame(() => {
          try {
            if (recapEl && recapEl.body && typeof recapScrollState === 'function') recapScrollState()
          } catch { /* 窗已经关了就算了 */ }
        })
      }
    }

    let recapAbort = null
    /* 心跳序号：日志里能看出这条是不是本会话第几次心跳 */
    let beatCount = 0
    /* document 级指针监听的开销计数：拖/缩都要成对加删，泄漏时这个数会一直涨 */
    /**
     * document 级监听的账本。
     *
     * 拖拽/缩放都是「按下时挂 3 个、松手时摘 3 个」；一旦拖到一半关窗，
     * 这些监听会永久留在 document 上（下一个窗口再挂一份，越拖越多）。
     * 原来靠 docHooks += 1 / -= 1 手工记数，重复挂或漏摘都会把账做歪；
     * 现在按 (type, fn) 记账：重复挂是空操作，releaseAll 一次摘干净。
     * 抽成独立函数是为了能被 check_client.mjs 用桩 document 直接测。
     */
    function createDocHooks(doc) {
      // type -> Set(handler)：同一个函数挂在不同事件上要各算一份，
      // 所以键必须是 (type, fn) 的组合，不能只按 fn 去重。
      const active = new Map()
      return {
        on(type, fn) {
          let set = active.get(type)
          if (!set) { set = new Set(); active.set(type, set) }
          if (set.has(fn)) return
          doc.addEventListener(type, fn)
          set.add(fn)
        },
        off(type, fn) {
          const set = active.get(type)
          if (!set || !set.has(fn)) return
          doc.removeEventListener(type, fn)
          set.delete(fn)
          if (!set.size) active.delete(type)
        },
        releaseAll() {
          for (const [type, set] of active) for (const fn of set) doc.removeEventListener(type, fn)
          active.clear()
        },
        get size() {
          let n = 0
          for (const set of active.values()) n += set.size
          return n
        },
      }
    }

    const docHooksApi = createDocHooks(document)
    const hookDoc = (type, fn) => docHooksApi.on(type, fn)
    const unhookDoc = (type, fn) => docHooksApi.off(type, fn)
    // 诊断里仍然报一个数字，保持 _diag.log 的字段语义不变
    /* 每次请求一个序号：迟到的旧请求（含被 abort 的）不许再改状态栏/正文 */
    const recapGuard = createLatestGuard()

    /**
     * 「只认最后一次」的票据器。
     *
     * 浮窗里连续点两次「重写」会有两个请求同时在飞；谁后回来不确定，
     * 所以每次发起都领一张新票，回写前先问"我还是最新的吗"。
     * 抽成独立函数是因为这条不变量（旧结果绝不能覆盖新结果）值得单独测，
     * 而 runRecapNow 依赖 fetch/DOM/定时器，没法直接拿来测。
     */
    function createLatestGuard() {
      let seq = 0
      return {
        begin() { seq += 1; return seq },
        isCurrent(ticket) { return ticket === seq },
        invalidate() { seq += 1 },
        get current() { return seq },
      }
    }

    async function runRecapNow() {
      if (!recapEl) return
      const text = channelText()
      if (text.length < 8) { setRecapStatus(translate('recap.empty')); return }
      // 上一次还在飞就打断它：用户再点「重写」是想要新的结果，
      // 不该被旧的请求堵住（原来这里 if (recapBusy) return 会静默吞掉点击）
      recapBusy = true
      const ticket = recapGuard.begin()
      if (recapAbort) { try { recapAbort.abort() } catch { /* 忽略 */ } }
      recapAbort = typeof AbortController === 'function' ? new AbortController() : null
      setRecapStatus(translate('recap.thinking'))
      if (text.length >= 20000) setRecapStatus(translate('recap.trimmed'))
      try {
        const response = await fetch(`${API}/recap`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-dsbs-client': CLIENT_ID },
          body: JSON.stringify({
            text,
            style: recapSettings.style,
            sentences: recapSettings.sentences,
          }),
          signal: recapAbort ? recapAbort.signal : undefined,
        })
        if (!recapGuard.isCurrent(ticket)) return
        const data = response && response.ok ? await response.json().catch(() => undefined) : undefined
        if (!recapGuard.isCurrent(ticket)) return
        if (data && typeof data.text === 'string' && data.text.trim()) {
          setRecapBody(data.text.trim())
          setRecapStatus('')
        } else if (response && response.status === 503) {
          setRecapStatus(translate('recap.nomodel'))
        } else {
          setRecapStatus(translate('recap.offline'))
        }
      } catch (error) {
        // 主动 abort 不是"连线失败"，安静的退出
        if (error && error.name === 'AbortError') return
        if (!recapGuard.isCurrent(ticket)) return
        setRecapStatus(translate('recap.offline'))
      } finally {
        if (recapGuard.isCurrent(ticket)) recapBusy = false
      }
    }

    /**
     * 把浮窗的寸寸夹回可见区。纯函数，方便测。
     * 规则：先保证左上角不小于 margin，再保证右下角不超出视口；
     * 视口比浮窗还小时，宁可让右下角出去，也不让左上角变负数。
     * @param {{left:number, top:number, width:number, height:number}} box
     * @param {{width:number, height:number}} viewport
     * @param {number} [margin]
     */
    function clampRecapBox(box, viewport, margin = 8) {
      const vw = Math.max(0, Number(viewport && viewport.width) || 0)
      const vh = Math.max(0, Number(viewport && viewport.height) || 0)
      const width = Math.max(0, Number(box && box.width) || 0)
      const height = Math.max(0, Number(box && box.height) || 0)
      const gap = Math.max(0, Number(margin) || 0)
      const maxLeft = Math.max(gap, vw - width - gap)
      const maxTop = Math.max(gap, vh - 80)
      const left = Math.min(Math.max(gap, Number(box && box.left) || 0), maxLeft)
      const top = Math.min(Math.max(gap, Number(box && box.top) || 0), maxTop)
      return { left: Math.round(left), top: Math.round(top) }
    }

    /**
     * 把一个头像条目的名字说成字符串：多余空白压成一个空格，
     * 缺字段/空串/null 一律回退到 fallback（否则名札会变成空牌子）。纯函数。
     * @param {{label?:unknown}|null} item
     * @param {string} [fallback]
     */
    /* 人物志链接：只认 https，集数不合法就只显示标题不带编号 */
    function refBadgeAttrs(ref, fallbackLabel = '\u4eba\u7269\u5fd7') {
      if (!ref || typeof ref !== 'object') return null
      const href = typeof ref.url === 'string' ? ref.url.trim() : ''
      if (!/^https:\/\//i.test(href)) return null
      const episode = Number(ref.episode)
      const hasEpisode = Number.isFinite(episode) && episode > 0
      return {
        href,
        target: '_blank',
        rel: 'noreferrer noopener',
        label: hasEpisode ? `${fallbackLabel} ${episode}` : fallbackLabel,
        title: typeof ref.title === 'string' ? ref.title.trim() : '',
      }
    }

    /**
     * 落盘的/存下来的头像 id 可能已经不在名录里（角色删过、素材改名过）。
     * 有清单就只认清单里的；清单为空就原样放行，交给后面的兜底图。
     * @returns {string|null}
     */
    function resolvePortraitId(candidate, ids) {
      const id = String(candidate == null ? '' : candidate).trim()
      if (!id) return null
      if (!Array.isArray(ids) || ids.length === 0) return id
      return ids.includes(id) ? id : null
    }

    function displayName(item, fallback) {
      const raw = item ? item.label : ''
      const kind = typeof raw
      // 只认字符串/数字：对象会变成 [object Object]，宁可当没名字
      const text = kind === 'string' || kind === 'number' || kind === 'bigint' ? String(raw) : ''
      const trimmed = text.replace(/\s+/g, ' ').trim()
      return trimmed || String(fallback == null ? '' : fallback)
    }

    /* 只读参考条目的标题：集数是正整数才带编号，否则只留标签 */
    function refOnlyTitle(ref, fallbackLabel = '\u4eba\u7269\u5fd7') {
      if (!ref || typeof ref !== 'object') return ''
      const label = typeof ref.label === 'string' && ref.label.trim() ? ref.label.trim() : fallbackLabel
      const episode = Number(ref.episode)
      if (!Number.isFinite(episode) || episode <= 0 || Math.floor(episode) !== episode) return label
      return `${label} ${episode}`
    }

    /**
     * Host 自愈记录：`/config` 的 repairs 里第一条「头像被换掉」的记录。
     * 抽成纯函数是为了能被 check_client 抠出来测：脏值、缺字段、空数组都当没有。
     */
    function repairSummary(repairs) {
      if (!Array.isArray(repairs) || repairs.length === 0) return null
      const first = repairs.find((item) => item && typeof item === 'object')
      if (!first) return null
      const from = typeof first.from === 'string' ? first.from.trim() : ''
      const to = typeof first.to === 'string' ? first.to.trim() : ''
      if (!from || !to) return null
      return { from, to, extra: Math.max(0, repairs.length - 1) }
    }

    /* refs.json 的 orphans 规整成只读参考条目：非 https、集数不合法、重复的一律丢掉 */
    function refOnlyItems(list) {
      const out = []
      const seen = Object.create(null)
      if (!Array.isArray(list)) return out
      for (const item of list) {
        if (!item || typeof item !== 'object') continue
        const url = typeof item.url === 'string' ? item.url.trim() : ''
        if (!/^https:\/\//i.test(url)) continue
        const episode = Number(item.episode)
        if (!Number.isFinite(episode) || episode <= 0 || Math.floor(episode) !== episode) continue
        const key = `ep${episode}`
        if (seen[key]) continue
        seen[key] = true
        const label = typeof item.label === 'string' && item.label.trim() ? item.label.trim() : `\u4eba\u7269\u5fd7 ${episode}`
        const title = typeof item.title === 'string' ? item.title.trim() : ''
        out.push({ id: `ref:${episode}`, label, episode, url, title, refOnly: true })
      }
      out.sort((a, b) => a.episode - b.episode)
      return out
    }

    /**
     * 页面与 Host 版本不一致时返回一句提示（纯函数）。
     * 任一边拿不到版本就不嗧嗧：宁可不报，也不误报。
     * @returns {{ skew: boolean, text: string }}
     */
    function versionSkew(clientVersion, hostVersion) {
      const a = typeof clientVersion === 'string' ? clientVersion.trim() : ''
      const b = typeof hostVersion === 'string' ? hostVersion.trim() : ''
      if (!a || !b || a === b) return { skew: false, text: '' }
      return { skew: true, text: `Host ${b} ↔ 页面 ${a}` }
    }

    /** 版本不一致时在 ⋯ 按钮上点一颗红点，告诉你这页面该刷新了。 */
    function applySkewBadge() {
      if (!recapEl || !recapEl.menuBtn) return
      if (hostSkew) {
        recapEl.menuBtn.setAttribute('data-dsbs-skew', hostSkew)
        recapEl.menuBtn.setAttribute('title', hostSkew)
      } else {
        recapEl.menuBtn.removeAttribute('data-dsbs-skew')
      }
    }

    function placeRecap(el) {
      const width = recapSettings.width
      const wanted = {
        left: recapSettings.placed ? recapSettings.left : (window.innerWidth - width - 32),
        top: recapSettings.placed ? recapSettings.top : Math.max(72, window.innerHeight - 360),
        width,
        height: recapSettings.height,
      }
      const spot = clampRecapBox(wanted, { width: window.innerWidth, height: window.innerHeight }, 8)
      const left = spot.left
      const top = spot.top
      el.style.width = `${width}px`
      el.style.height = `${recapSettings.height}px`
      el.style.left = `${left}px`
      el.style.top = `${top}px`
      // 窄窗（<380px）时头像 88px 会吃掉三分之一宽度，正文只剩一条缝——
      // 打上标记让 CSS 把头像缩到 64px、左内边距收到 78px
      el.toggleAttribute('data-dsbs-recap-narrow', width < 380)
    }

    let recapCycles = 0

    /**
     * 浮窗里按 Esc 该做什么。纯函数，方便测：
     * 菜单开着先关菜单，设置开着先关设置，都关着才关窗口。
     * @returns {'close-menu'|'close-settings'|'close-window'|null}
     */
    function recapKeyAction(key, state) {
      if (key !== 'Escape' && key !== 'Esc') return null
      const menuOpen = Boolean(state && state.menuOpen)
      const settingsOpen = Boolean(state && state.settingsOpen)
      if (menuOpen) return 'close-menu'
      if (settingsOpen) return 'close-settings'
      return 'close-window'
    }

    /**
     * 全局快捷键：Ctrl+Shift+B（mac 上 Cmd+Shift+B）开关旁注浮窗。
     * 只认这一组修饰键 —— 单按 B、Ctrl+B、Ctrl+Alt+B 都不抢。
     * @returns {boolean}
     */
    function recapHotkeyMatches(event) {
      if (!event) return false
      const key = String(event.key || '').toLowerCase()
      if (key !== 'b') return false
      const primary = event.ctrlKey === true || event.metaKey === true
      if (!primary) return false
      if (event.shiftKey !== true) return false
      if (event.altKey === true) return false
      return true
    }

    /**
     * 右下把手用方向键改尺寸时，一步动多少。
     * Shift 五倍，Alt 半格（细调）。
     * @returns {{ dw: number, dh: number } | null}
     */
    function gripStep(key, options) {
      const shift = Boolean(options && options.shiftKey)
      const alt = Boolean(options && options.altKey)
      const base = shift ? 50 : (alt ? 2 : 10)
      if (key === 'ArrowLeft') return { dw: -base, dh: 0 }
      if (key === 'ArrowRight') return { dw: base, dh: 0 }
      if (key === 'ArrowUp') return { dw: 0, dh: -base }
      if (key === 'ArrowDown') return { dw: 0, dh: base }
      return null
    }

    /* 浮窗里可以用 Tab 走到的停靠点，顺序即 DOM 顺序 */
    const RECAP_MENU_STOPS = ['rerun', 'settings', 'persona', 'close']

    /**
     * 算出给定开合状态下"应该"能 Tab 到的停靠点序列。
     * 只描述顺序与可见性，不碰 DOM，方便脚本直接断言。
     * @param {{menuOpen?: boolean, settingsOpen?: boolean}} [state]
     * @returns {string[]}
     */
    function recapFocusPlan(state) {
      const plan = ['root', 'face', 'menu-btn']
      if (state && state.menuOpen) {
        for (const id of RECAP_MENU_STOPS) plan.push('menu:' + id)
      }
      plan.push('body')
      if (state && state.settingsOpen) {
        for (const id of RECAP_STYLE_IDS) plan.push('settings:style:' + id)
        plan.push('settings:sentences', 'settings:width')
      }
      plan.push('grip')
      return plan
    }

    function buildRecap() {
      recapCycles += 1
      if (recapEl && recapEl.root && recapEl.root.isConnected) return recapEl
      const root = document.createElement('div')
      root.setAttribute('data-dsbs-recap', '')
      root.setAttribute('role', 'dialog')
      root.setAttribute('aria-label', translate('recap.title'))
      // 非模态对话框：不加 aria-modal；本身可聚焦，打开时把焦点放进来
      root.setAttribute('tabIndex', '-1')
      // popover=manual：进浏览器顶层（top layer），不会被宿主的 z-index 栈盖住
      root.setAttribute('popover', 'manual')
      root.setAttribute('data-dsbs-recap-stop', 'root')
      root.hidden = true

      const face = document.createElement('div')
      face.setAttribute('data-dsbs-recap-face', '')
      face.setAttribute('role', 'button')
      face.setAttribute('tabIndex', '0')
      face.setAttribute('title', translate('face.change'))
      face.setAttribute('aria-label', translate('face.change'))
      face.setAttribute('data-dsbs-recap-stop', 'face')
      const faceFrame = document.createElement('span')
      faceFrame.setAttribute('data-dsbs-recap-faceframe', '')
      const faceImg = document.createElement('img')
      faceImg.draggable = false
      faceImg.alt = ''
      faceFrame.appendChild(faceImg)
      face.appendChild(faceFrame)
      face.addEventListener('click', () => { openPicker() })
      face.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          openPicker()
        }
      })

      const plate = document.createElement('div')
      plate.setAttribute('data-dsbs-recap-plate', '')
      plate.textContent = translate('recap.title')

      /** 头像或名字一变，浮窗跟着换。 */
      const syncFace = () => {
        const item = currentFace()
        const title = translate('recap.title')
        if (item) {
          guardImage(faceImg).src = faceSrc(item)
          const shown = displayName(item, title)
          plate.textContent = shown
          // 名字被窄窗裁掉时，悬停/读屏仍能看全
          plate.title = shown
          plate.setAttribute('aria-label', shown)
        } else {
          faceImg.removeAttribute('src')
          plate.textContent = title
          plate.title = title
          plate.setAttribute('aria-label', title)
        }
      }
      syncFace()
      const offRuntime = subscribe(syncFace)

      const body = document.createElement('div')
      body.setAttribute('data-dsbs-recap-body', '')
      // 让人能用 Tab 进来滚正文；role=document 告诉读屏"这只是一段文档"
      body.setAttribute('tabIndex', '0')
      body.setAttribute('role', 'document')
      body.setAttribute('aria-label', translate('recap.body.label'))
      const applyRecapScroll = () => {
        const edges = recapScrollEdges(body.scrollTop, body.scrollHeight, body.clientHeight, 2)
        const state = edges.room === 0 ? 'none' : edges.atTop ? 'top' : edges.atBottom ? 'bottom' : 'mid'
        body.setAttribute('data-dsbs-recap-scroll', state)
      }
      body.addEventListener('scroll', applyRecapScroll, { passive: true })
      const dropRecapScroll = () => body.removeEventListener('scroll', applyRecapScroll)
      recapScrollState = applyRecapScroll
      body.setAttribute('data-dsbs-recap-stop', 'body')
      body.textContent = ''

      const status = document.createElement('div')
      status.setAttribute('data-dsbs-recap-status', '')
      // 状态词（正在写 / 失败原因）要让读屏自己念出来
      status.setAttribute('role', 'status')
      status.setAttribute('aria-live', 'polite')

      /* 左上角小菜单：平时隐形，鼠标移到窗口上才出现 */
      const menuBtn = document.createElement('button')
      menuBtn.type = 'button'
      menuBtn.setAttribute('data-dsbs-recap-menu-btn', '')
      menuBtn.setAttribute('aria-label', translate('recap.settings'))
      menuBtn.setAttribute('aria-haspopup', 'menu')
      menuBtn.setAttribute('aria-expanded', 'false')
      menuBtn.setAttribute('data-dsbs-recap-stop', 'menu-btn')
      menuBtn.textContent = '⋯'
      const menu = document.createElement('div')
      menu.setAttribute('data-dsbs-recap-menu-list', '')
      menu.setAttribute('role', 'menu')
      menu.setAttribute('aria-label', translate('recap.menu.label'))
      menu.hidden = true
      const rerunItem = document.createElement('button')
      rerunItem.type = 'button'
      rerunItem.textContent = translate('recap.rerun')
      rerunItem.addEventListener('click', (event) => {
        event.stopPropagation()
        menu.hidden = true
        void runRecapNow()
      })
      const gearItem = document.createElement('button')
      gearItem.type = 'button'
      gearItem.textContent = translate('recap.settings')
      const closeItem = document.createElement('button')
      closeItem.type = 'button'
      closeItem.textContent = translate('recap.close')
      closeItem.addEventListener('click', (event) => {
        event.stopPropagation()
        menu.hidden = true
        closeRecap()
      })
      /* 人设开关：只切换**这扇点评浮窗**里文字的口气（Host 的 recapSystemText 读它），
         不会写进主会话的 system prompt —— 助手本人的回答永远保持工程口吻。 */
      const personaItem = document.createElement('button')
      personaItem.type = 'button'
      personaItem.setAttribute('data-dsbs-recap-menu-persona', '')
      const syncPersonaLabel = () => {
        personaItem.textContent = `${translate('persona.scope')}${translate(personaEnabled ? 'persona.on' : 'persona.off')}`
        personaItem.setAttribute('aria-pressed', personaEnabled ? 'true' : 'false')
        personaItem.setAttribute('data-active', personaEnabled ? 'true' : 'false')
      }
      personaItem.addEventListener('click', (event) => {
        event.stopPropagation()
        menu.hidden = true
        const want = !personaEnabled
        personaEnabled = want
        syncPersonaLabel()
        setRecapStatus(translate(want ? 'persona.on' : 'persona.off'))
        void publishPersona(want).then((result) => {
          // publishPersona 成功时回的是 Host 的 JSON，失败是 undefined
          if (result) return
          personaEnabled = !want
          syncPersonaLabel()
          setRecapStatus(translate('recap.offline'))
        })
      })
      syncPersonaLabel()
      menu.append(rerunItem, gearItem, personaItem, closeItem)
      menuBtn.addEventListener('click', (event) => {
        event.stopPropagation()
        menu.hidden = !menu.hidden
        menuBtn.setAttribute('aria-expanded', String(!menu.hidden))
        // 打开就把焦点送进第一项，键盘用户不用再 Tab 一次
        if (!menu.hidden) {
          try { rerunItem.focus({ preventScroll: true }) } catch { /* 忽略 */ }
        }
      })

      /* 右下角拉伸把手：同时改宽与高 */
      const grip = document.createElement('div')
      grip.setAttribute('data-dsbs-recap-grip', '')
      grip.setAttribute('title', translate('recap.resize'))
      // 键盘也能改尺寸：聚焦后方向键 = ±10，Shift = ±50，Alt = ±2
      grip.setAttribute('tabIndex', '0')
      grip.setAttribute('role', 'button')
      grip.setAttribute('aria-label', translate('recap.resize'))
      grip.setAttribute('data-dsbs-recap-stop', 'grip')

      /* 设置：语气 / 句数 / 宽度 —— 全是本地偏好，改完下次生效 */
      const settings = document.createElement('div')
      settings.setAttribute('data-dsbs-recap-settings', '')
      settings.hidden = true

      const toneRow = document.createElement('div')
      toneRow.setAttribute('data-dsbs-recap-row', '')
      const toneLabel = document.createElement('span')
      toneLabel.textContent = translate('recap.style.label')
      toneRow.append(toneLabel)
      const chips = RECAP_STYLE_IDS.map((id) => {
        const chip = document.createElement('button')
        chip.type = 'button'
        chip.setAttribute('data-dsbs-recap-chip', '')
        chip.setAttribute('data-style', id)
        chip.setAttribute('data-dsbs-recap-stop', 'settings:style:' + id)
        chip.textContent = translate(`recap.style.${id}`)
        chip.addEventListener('click', (event) => {
          event.stopPropagation()
          saveRecapSettings({ style: id })
          syncRecapSettings()
          if (recapEl && !recapEl.root.hidden && recapEl.body.textContent.trim()) void runRecapNow()
        })
        toneRow.append(chip)
        return chip
      })

      const sentenceRow = document.createElement('div')
      sentenceRow.setAttribute('data-dsbs-recap-row', '')
      const sentenceLabel = document.createElement('span')
      sentenceLabel.textContent = translate('recap.sentences')
      const sentenceInput = document.createElement('input')
      sentenceInput.type = 'range'
      sentenceInput.setAttribute('data-dsbs-recap-stop', 'settings:sentences')
      sentenceInput.min = '1'
      sentenceInput.max = '4'
      sentenceInput.step = '1'
      sentenceInput.addEventListener('input', () => {
        saveRecapSettings({ sentences: clampNumber(sentenceInput.value, 2, 1, 4) })
        syncRecapSettings()
      })
      sentenceInput.addEventListener('change', () => {
        if (recapEl && !recapEl.root.hidden && recapEl.body.textContent.trim()) void runRecapNow()
      })
      sentenceRow.append(sentenceLabel, sentenceInput)

      const widthRow = document.createElement('div')
      widthRow.setAttribute('data-dsbs-recap-row', '')
      const widthLabel = document.createElement('span')
      widthLabel.textContent = translate('recap.width')
      const widthInput = document.createElement('input')
      widthInput.type = 'range'
      widthInput.setAttribute('data-dsbs-recap-stop', 'settings:width')
      widthInput.min = '300'
      widthInput.max = '760'
      widthInput.step = '10'
      widthInput.addEventListener('input', () => {
        saveRecapSettings({ width: clampNumber(widthInput.value, 430, 300, 760) })
        placeRecap(root)
      })
      widthRow.append(widthLabel, widthInput)

      settings.append(toneRow, sentenceRow, widthRow)

      gearItem.addEventListener('click', (event) => {
        event.stopPropagation()
        menu.hidden = true
        settings.hidden = !settings.hidden
        /* 面板现在在 flow 里占位，窗子会长高：重算一次位置，免得展开后下缘掉出视口 */
        placeRecap(root)
        if (!settings.hidden) {
          try { toneRow.querySelector('button')?.focus({ preventScroll: true }) } catch { /* 忽略 */ }
        }
      })

      /* 右上角常驻关闭钮：以前整个浮窗只有"hover 出 ⋯ → 菜单 → 关闭"这一条
       * 路，鼠标用户根本摸不到，于是就成了"悬浮窗关不掉"。 */
      const closeBtn = document.createElement('button')
      closeBtn.type = 'button'
      closeBtn.setAttribute('data-dsbs-recap-close', '')
      closeBtn.setAttribute('data-dsbs-recap-stop', 'close')
      closeBtn.setAttribute('aria-label', translate('recap.close'))
      closeBtn.setAttribute('title', translate('recap.close'))
      closeBtn.textContent = '\u00d7'
      closeBtn.addEventListener('click', (event) => {
        event.preventDefault()
        event.stopPropagation()
        closeRecap()
      })

      /* 设置面板自己的 × —— 面板里能直接收，不用再摸回 ⋯ 菜单 */
      const settingsClose = document.createElement('button')
      settingsClose.type = 'button'
      settingsClose.setAttribute('data-dsbs-recap-settings-close', '')
      settingsClose.setAttribute('data-dsbs-recap-stop', 'settings:close')
      settingsClose.setAttribute('aria-label', translate('recap.close'))
      settingsClose.setAttribute('title', translate('recap.close'))
      settingsClose.textContent = '\u00d7'
      settingsClose.addEventListener('click', (event) => {
        event.preventDefault()
        event.stopPropagation()
        settings.hidden = true
        placeRecap(root)
      })
      settings.prepend(settingsClose)

      grip.addEventListener('keydown', (event) => {
        const step = gripStep(event.key, event)
        if (!step) return
        event.preventDefault()
        saveRecapSettings({
          width: clampNumber(recapSettings.width + step.dw, 430, 300, 760),
          height: clampNumber(recapSettings.height + step.dh, 180, 120, 720),
        })
        syncRecapSettings()
        placeRecap(root)
      })

      // Esc：先关菜单，再关设置，最后一层才关窗口；关完把焦点还给入口按钮
      root.addEventListener('keydown', (event) => {
        const action = recapKeyAction(event.key, { menuOpen: !menu.hidden, settingsOpen: !settings.hidden })
        if (!action) return
        event.preventDefault()
        if (action === 'close-menu') {
          menu.hidden = true
          menuBtn.setAttribute('aria-expanded', 'false')
          try { menuBtn.focus({ preventScroll: true }) } catch { /* 忽略 */ }
          return
        }
        if (action === 'close-settings') {
          settings.hidden = true
          placeRecap(root)
          try { gearItem.focus({ preventScroll: true }) } catch { /* 忽略 */ }
          return
        }
        closeRecap()
        try { const chipEl = document.querySelector('[data-dsbs-recap-open]'); if (chipEl) chipEl.focus({ preventScroll: true }) } catch { /* 忽略 */ }
      })

      const menuPairs = [['rerun', rerunItem], ['settings', gearItem], ['persona', personaItem], ['close', closeItem]]
      for (const [id, item] of menuPairs) {
        item.setAttribute('role', 'menuitem')
        item.setAttribute('data-dsbs-recap-stop', 'menu:' + id)
      }
      const menuHint = document.createElement('div')
      menuHint.setAttribute('data-dsbs-recap-menu-hint', '')
      menuHint.setAttribute('role', 'presentation')
      menuHint.textContent = translate('recap.hotkey')
      menu.appendChild(menuHint)
      root.append(face, plate, menuBtn, menu, body, status, settings, grip, closeBtn)

      /* 点窗外任意处：先收设置、再收菜单（窗口本身不关，除非用户去按 ×/Esc） */
      const onOutsideDown = (event) => {
        try {
          if (!root.isConnected || root.hidden) return
          const target = event.target
          if (target instanceof Node && root.contains(target)) return
          if (!settings.hidden) { settings.hidden = true; placeRecap(root); reportDiag('outside-close', 'settings') }
          if (!menu.hidden) {
            menu.hidden = true
            menuBtn.setAttribute('aria-expanded', 'false')
          }
        } catch { /* 忽略 */ }
      }
      /* 文档级 Esc：以前只挂在 root 的 keydown 上，焦点不在窗里就完全没反应。
       * 焦点在窗内时一律交回 root 自己的 handler —— 否则 capture 阶段先关掉菜单、
       * 冒泡到 root 时状态已经变了，一次 Esc 会连窗口一起关掉。 */
      const onDocKeydown = (event) => {
        try {
          if (!root.isConnected || root.hidden) return
          if (root.contains(document.activeElement)) return
          const action = recapKeyAction(event.key, { menuOpen: !menu.hidden, settingsOpen: !settings.hidden })
          if (!action) return
          if (action === 'close-menu') { menu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); event.preventDefault(); return }
          if (action === 'close-settings') { settings.hidden = true; placeRecap(root); event.preventDefault(); return }
          event.preventDefault()
          closeRecap()
        } catch { /* 忽略 */ }
      }
      document.addEventListener('pointerdown', onOutsideDown, true)
      document.addEventListener('keydown', onDocKeydown, true)
      const dropDocListeners = () => {
        try { document.removeEventListener('pointerdown', onOutsideDown, true) } catch { /* 忽略 */ }
        try { document.removeEventListener('keydown', onDocKeydown, true) } catch { /* 忽略 */ }
      }

      /* 拖动：按住名札拖，位置落盘 */
      let drag = null
      function onDragMove(event) {
        if (!drag) return
        if (dragStats.moves < 1) reportDiag('drag-move', 'ok')
        dragStats.moves += 1
        root.style.left = `${drag.left + (event.clientX - drag.x)}px`
        root.style.top = `${drag.top + (event.clientY - drag.y)}px`
      }
      function endDrag() {
        if (!drag) return
        drag = null
        unhookDoc('pointermove', onDragMove)
        unhookDoc('pointerup', endDrag)
        unhookDoc('pointercancel', endDrag)
        recapSettings.left = Math.round(parseFloat(root.style.left) || 0)
        recapSettings.top = Math.round(parseFloat(root.style.top) || 0)
        recapSettings.placed = true
        saveRecapSettings(recapSettings)
        reportDiag('drag-end', 'ok')
      }
      root.addEventListener('pointerdown', (event) => {
        const el = event.target
        if (el && el.closest && el.closest('button,input,[data-dsbs-recap-face],[data-dsbs-recap-chip],[data-dsbs-recap-grip],[data-dsbs-recap-menu-list],[data-dsbs-recap-body],[data-dsbs-recap-settings]')) return
        dragStats.down += 1
        reportDiag('drag-down', 'ok')
        drag = {
          x: event.clientX,
          y: event.clientY,
          left: parseFloat(root.style.left) || 0,
          top: parseFloat(root.style.top) || 0,
        }
        hookDoc('pointermove', onDragMove)
        hookDoc('pointerup', endDrag)
        hookDoc('pointercancel', endDrag)
        event.preventDefault()
      })

      /* 缩放：右下角把手同时改宽高，松手落盘 */
      let size = null
      function onGripMove(event) {
        if (!size) return
        const width = Math.min(760, Math.max(300, size.width + (event.clientX - size.x)))
        const height = Math.min(720, Math.max(120, size.height + (event.clientY - size.y)))
        root.style.width = `${width}px`
        root.style.height = `${height}px`
      }
      function endGrip() {
        if (!size) return
        size = null
        unhookDoc('pointermove', onGripMove)
        unhookDoc('pointerup', endGrip)
        unhookDoc('pointercancel', endGrip)
        recapSettings.width = Math.round(parseFloat(root.style.width) || recapSettings.width)
      root.toggleAttribute('data-dsbs-recap-narrow', recapSettings.width < 380)
        recapSettings.height = Math.round(parseFloat(root.style.height) || recapSettings.height)
        saveRecapSettings(recapSettings)
        syncRecapSettings()
        if (widthInput) widthInput.value = String(recapSettings.width)
        reportDiag('grip-end', 'ok')
      }
      grip.addEventListener('pointerdown', (event) => {
        event.stopPropagation()
        size = {
          x: event.clientX,
          y: event.clientY,
          width: parseFloat(root.style.width) || recapSettings.width,
          height: parseFloat(root.style.height) || recapSettings.height,
        }
        hookDoc('pointermove', onGripMove)
        hookDoc('pointerup', endGrip)
        hookDoc('pointercancel', endGrip)
        event.preventDefault()
      })

      root.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') { event.stopPropagation(); closeRecap() }
      })

      /*
       * Tab / Esc 的落点观察：真机焦点流没人看得见，只能让它自己报账。
       * 只在窗内、只记 Tab 与 Esc、整页最多 30 条，够核对一遍顺序就停。
       */
      root.addEventListener('keydown', (event) => {
        if (event.key !== 'Tab' && event.key !== 'Escape') return
        if (focusLogCount >= 30) return
        const key = event.key
        const from = stopIdOf(event.target)
        queueMicrotask(() => {
          if (focusLogCount >= 30) return
          focusLogCount += 1
          reportDiag('focus', { key, from, to: stopIdOf(document.activeElement) })
        })
      }, true)

      /* 缩窗/切屏后浮窗可能落在视口外：只要它还开着，就拉回来 */
      const onWinResize = () => {
        if (recapEl && recapEl.root && !recapEl.root.hidden) placeRecap(recapEl.root)
      }
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('resize', onWinResize)
      }
      const dropWinResize = () => {
        if (typeof window !== 'undefined' && window.removeEventListener) {
          window.removeEventListener('resize', onWinResize)
        }
      }

      document.body.appendChild(root)
      /* 挂在 document 上的监听必须能在 dispose 时摘掉，否则拖到一半关窗就永久泄漏 */
      function cancelDrag() {
        if (!drag) return
        drag = null
        unhookDoc('pointermove', onDragMove)
        unhookDoc('pointerup', endDrag)
        unhookDoc('pointercancel', endDrag)
      }
      function cancelGrip() {
        if (!size) return
        size = null
        unhookDoc('pointermove', onGripMove)
        unhookDoc('pointerup', endGrip)
        unhookDoc('pointercancel', endGrip)
      }

      recapEl = { root, face, faceImg, plate, menu, menuBtn, grip, body, status, chips, sentenceInput, widthInput, settings, closeBtn, settingsClose, offRuntime, cancelDrag, cancelGrip, dropWinResize, dropDocListeners }
      syncRecapSettings()
      applySkewBadge()
      return recapEl
    }

    function syncRecapSettings() {
      if (!recapEl) return
      for (const chip of recapEl.chips) {
        chip.setAttribute('data-active', String(chip.getAttribute('data-style') === recapSettings.style))
      }
      recapEl.sentenceInput.value = String(recapSettings.sentences)
      recapEl.widthInput.value = String(recapSettings.width)
      if (recapEl.root) recapEl.root.toggleAttribute('data-dsbs-recap-narrow', recapSettings.width < 380)
    }

    /**
     * 把 document.activeElement 说成人能读的形状。
     * 返回 null 表示"没人聚焦"（body / documentElement / 不存在）。
     */
    /** 元素身上那个 Tab 停靠点 id；不是元素、没打标都返回 null。 */
    function stopIdOf(el) {
      if (!el || typeof el.getAttribute !== 'function') return null
      return el.getAttribute('data-dsbs-recap-stop')
    }

    /**
     * 正文滚到哪一头：只算数，不碰 DOM。
     * 返回 { atTop, atBottom, room }，room 是可滚距离（0 = 根本不用滚）。
     */
    function recapScrollEdges(scrollTop, scrollHeight, clientHeight, pad) {
      const slack = Number.isFinite(Number(pad)) && Number(pad) >= 0 ? Number(pad) : 2
      const num = (value) => {
        const n = Number(value)
        return Number.isFinite(n) && n > 0 ? n : 0
      }
      const top = Number.isFinite(Number(scrollTop)) && Number(scrollTop) > 0 ? Number(scrollTop) : 0
      const height = num(scrollHeight)
      const view = num(clientHeight)
      const room = Math.max(0, height - view)
      if (room === 0) return { atTop: true, atBottom: true, room: 0 }
      return {
        atTop: top <= slack,
        atBottom: top >= room - slack,
        room,
      }
    }

    function focusDescriptor(doc, rootNode) {
      if (!doc || !doc.activeElement) return null
      const el = doc.activeElement
      if (!el || el === doc.body || el === doc.documentElement) return null
      const tag = String(el.tagName || '').toUpperCase()
      const editable = el.isContentEditable === true || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
      const insideRecap = Boolean(rootNode && typeof rootNode.contains === 'function' && rootNode.contains(el))
      return { el, tag, editable, insideRecap }
    }

    /**
     * 开窗/关窗时的焦点策略：'take' 表示把焦点搬进浮窗，'keep' 表示原地不动。
     * 正在输入（输入框、文本域、下拉、contenteditable）一律 'keep' —— 不许抢人正在打的字。
     * @param {{editable?:boolean, insideRecap?:boolean}|null} desc
     * @returns {'take'|'keep'}
     */
    function focusPolicy(desc) {
      if (!desc) return 'take'
      if (desc.insideRecap) return 'keep'
      if (desc.editable === true) return 'keep'
      return 'take'
    }

    // 焦点搬家的一笔账：从哪、到哪、有没有动 —— 没有截图也能自证
    function focusTrace(before, after, labelOf) {
      const label = typeof labelOf === 'function' ? labelOf : () => null
      let from = null
      let to = null
      try { from = before ? label(before) : null } catch { from = null }
      try { to = after ? label(after) : null } catch { to = null }
      return { from, to, moved: before !== after }
    }

    function openRecap() {
      try {
        const parts = buildRecap()
        if (!parts) { reportDiag('open', 'build-null'); return }
        placeRecap(parts.root)
        parts.root.hidden = false
        if (typeof parts.root.showPopover === 'function') {
          try { parts.root.showPopover() } catch { /* 已在顶层 */ }
        }
        setRecapStatus('')
        // 焦点先落到对话框本身：读屏会念出 aria-label，Tab 才往控件走
        // 但只有人没在打字时才搬 —— 抢输入框焦点会把用户正在录的字打断
        const focusBefore = document.activeElement
        const focusDesc = focusDescriptor(document, recapEl && recapEl.root)
        const focusAsk = focusPolicy(focusDesc)
        recapReturnFocus = focusAsk === 'take' && focusDesc ? focusDesc.el : null
        if (focusAsk === 'take') {
          if (parts.root && typeof parts.root.focus === 'function') {
            try { parts.root.focus({ preventScroll: true }) } catch { /* 忽略 */ }
          }
        } else {
          reportDiag('focus', 'keep-editable')
        }
        reportDiag('open', 'ok')
        reportDiag('focus-life', Object.assign({ stage: 'open', ask: focusAsk }, focusTrace(focusBefore, document.activeElement, stopIdOf)))
        void runRecapNow()
      } catch (error) {
        reportDiag('open', { error })
      }
    }

    function closeRecap() {
      // 关窗把焦点还给开窗前那个人；要是它已经不在树上就不硬塞
      const focusBefore = document.activeElement
      const back = recapReturnFocus
      recapReturnFocus = null
      if (back && back.isConnected && typeof back.focus === 'function') {
        try { back.focus({ preventScroll: true }) } catch { /* 焦点还不了就算了 */ }
      }
      if (recapEl && typeof recapEl.dropWinResize === 'function') {
        try { recapEl.dropWinResize() } catch { /* 摘不掉也不影响关窗 */ }
        recapEl.dropWinResize = null
      }
      if (recapEl && recapEl.root) {
        if (typeof recapEl.root.hidePopover === 'function') {
          try { recapEl.root.hidePopover() } catch { /* 不在顶层 */ }
        }
        recapEl.root.hidden = true
      }
      reportDiag('focus-life', Object.assign({ stage: 'close', ask: back ? 'restore' : 'none' }, focusTrace(focusBefore, document.activeElement, stopIdOf)))
    }

    /** 快捷键按一下：开着就关，关着就开（开的那条路径自己会跑一次点评）。 */
    function toggleRecapByHotkey() {
      const open = Boolean(recapEl && recapEl.root && !recapEl.root.hidden)
      if (open) {
        closeRecap()
        reportDiag('hotkey', 'close')
        return
      }
      openRecap()
      reportDiag('hotkey', 'open')
    }

    /** 每关三轮窗做一次强制对账（并留一条干净凭证）。 */
    function shouldProbe(cycles) {
      return Number.isFinite(cycles) && cycles > 0 && cycles % 3 === 0
    }

    /**
     * 关窗之后的对账：订阅数与 document 监听数都必须是 0。
     * 只要有一个不为 0，就往 _diag.log 写一条 tag:'leak'，让真机自己报账。
     * @returns {boolean} true 表示发现泄漏
     */
    function leakCheck(stage) {
      const subs = listenerCount()
      const hooks = docHooksApi.size
      if (subs === 0 && hooks === 0) return false
      reportDiag('leak', { stage, subs, hooks, cycles: recapCycles })
      console.warn(`[${PKG}] leak after ${stage}: subs=${subs} hooks=${hooks}`)
      return true
    }

    function disposeRecap() {
      if (recapEl && typeof recapEl.cancelDrag === 'function') {
        try { recapEl.cancelDrag() } catch { /* 忽略 */ }
      }
      if (recapEl && typeof recapEl.cancelGrip === 'function') {
        try { recapEl.cancelGrip() } catch { /* 忽略 */ }
      }
      if (recapAbort) {
        try { recapAbort.abort() } catch { /* 忽略 */ }
        recapAbort = null
      }
      recapGuard.invalidate()
      if (recapEl && recapEl.root && recapEl.root.parentNode) {
        recapEl.root.parentNode.removeChild(recapEl.root)
      }
      if (recapEl && typeof recapEl.offRuntime === 'function') {
        try { recapEl.offRuntime() } catch { /* 忽略 */ }
      }
      if (recapEl && typeof recapEl.dropDocListeners === 'function') {
        try { recapEl.dropDocListeners() } catch { /* 忽略 */ }
      }
      recapEl = null
      recapBusy = false
      // 同步收尾都做完之后再对账；用 setTimeout 而不是立即，避免和退订顺序抢跑
      setTimeout(() => {
        const stage = shouldProbe(recapCycles) ? 'dispose-3x' : 'dispose'
        const leaked = leakCheck(stage)
        // 每三轮回写一条「干净」凭证：真机上才看得出来这套对账确实在跑
        if (!leaked && stage === 'dispose-3x') {
          reportDiag('leak-ok', { stage, subs: listenerCount(), hooks: docHooksApi.size, cycles: recapCycles })
        }
      }, 0)
    }

    function currentFace() {
      const first = BUILTIN_FACES[0] ? BUILTIN_FACES[0].id : null
      return findFace(runtime.portrait) || findFace(first) || null
    }

    /** 读本地存下的头像 id。 */
    function readStoredPortrait() {
      const raw = readStore(PORTRAIT_KEY)
      return raw && /^[A-Za-z0-9_:.@-]{1,64}$/u.test(raw) ? raw : null
    }

    /** 写本地头像偏好。 */
    function storePortrait(id) {
      writeStore(PORTRAIT_KEY, id)
    }

    /**
     * 换头像：状态 → 本地偏好 → 广播 → 通知 Host（失败忽略）。
     * @returns {boolean} id 不存在时返回 false，不抛错
     */
    function setPortrait(id, options) {
      if (typeof id !== 'string' || !findFace(id)) return false
      runtime.portrait = id
      storePortrait(id)
      notify()
      // 换人设＝换说话的人：豁免与否跟着变，乱码层要立刻按新名字重算一遍（m01756）
      if (typeof ringStage !== 'undefined' && ringStage) {
        try { ringStage.syncMojibake() } catch { /* 浮层没起或已拆 */ }
      }
      const opts = options && typeof options === 'object' ? options : {}
      if (opts.publish !== false) void publishPortrait(id)
      return true
    }

    /**
     * 把当前头像写回 Host（跨客户端一致）。
     * Host 不在（非 Web profile、路由没挂上）时静默失败。
     */
    /**
     * 人设注入开关的本地镜像。Host 才是权威，这里只用于 UI 与降级显示。
     */
    let personaEnabled = false
/** 名字 → 人设身份一句话（Host 的 personaTitles），只在选择面板做悬停提示 */
let personaTitles = Object.create(null)
/** 名字 → {title, confidence}：除身份外还要标出这条人设是推演还是可依 */
let personaMeta = Object.create(null)
/** 名字 → {lines, thin}（Host 的 lineCounts），用来标注语料多少 */
let lineCounts = Object.create(null)
/** 只读参考条目（Host 的 refsOrphans）：有人物志视频但没有头像的角色 */
let refsOrphans = []
/** Host 自愈记录里第一条（目前只有「头像被换掉」这一种），用来在面板里明说 */
let repairNote = null
    const PERSONA_KEY = 'dsh-blacksouls:persona'

    /** 把开关推给 Host；Host 不在时返回 undefined。 */
    function publishPersona(enabled) {
      try {
        return fetch(`${API}/persona`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-dsbs-client': CLIENT_ID },
          body: JSON.stringify({ enabled: Boolean(enabled) }),
          keepalive: true,
        })
          .then((response) => (response && response.ok ? response.json() : undefined))
          .catch(() => undefined)
      } catch {
        return Promise.resolve(undefined)
      }
    }

    function publishPortrait(id) {
      try {
        return fetch(`${API}/portrait`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-dsbs-client': CLIENT_ID },
          body: JSON.stringify({ id: id || '' }),
          keepalive: true,
        }).catch(() => undefined)
      } catch {
        return Promise.resolve(undefined)
      }
    }

    /**
     * 登记一个头像来源（端口之一）。
     * @param {{ id: string, label?: string, items: Array<{ id: string|number, src: string, label?: string, hint?: string }> }} source
     * @returns {() => void} 注销函数；参数不合法时返回空函数（不抛错）
     */
    /** 外部来源的注销器：id → disposer。让 registerSource 之外也能按 id 摘除。 */
    const sourceDisposers = new Map()

    /**
     * 按 id 注销一个外部来源；返回是否真的摘掉了。
     */
    function unregisterSource(id) {
      const disposer = sourceDisposers.get(String(id))
      if (!disposer) return false
      try { disposer() } catch { /* 已经摘过就算了 */ }
      return true
    }

    function registerSource(source) {
      const noop = () => {}
      if (!source || typeof source !== 'object') return noop
      const rawId = typeof source.id === 'string' ? source.id.trim() : ''
      if (!/^[A-Za-z0-9_-]{1,32}$/u.test(rawId)) {
        console.warn(`[${PKG}] registerSource：id 必须是 1–32 位字母/数字/下划线/连字符`)
        return noop
      }
      if (RESERVED_SOURCES.includes(rawId)) {
        console.warn(`[${PKG}] registerSource：${rawId} 是内置保留名，请换一个 id`)
        return noop
      }

      const entry = {
        id: rawId,
        label: typeof source.label === 'string' && source.label ? source.label : rawId,
        items: normalizeFaces(source.items, rawId),
        external: true,
      }
      const previous = faceSources.get(rawId)
      faceSources.set(rawId, entry)
      invalidateIndex()
      if (!findFace(runtime.portrait) && entry.items.length > 0) runtime.portrait = entry.items[0].id
      notify()

      let disposed = false
      const disposer = () => {
        if (disposed) return
        disposed = true
        if (sourceDisposers.get(rawId) === disposer) sourceDisposers.delete(rawId)
        // 已经被同 id 的新来源顶替时，不能顺手把新的删掉。
        if (faceSources.get(rawId) !== entry) return
        if (previous) faceSources.set(rawId, previous)
        else faceSources.delete(rawId)
        invalidateIndex()
        notify()
      }
      sourceDisposers.set(rawId, disposer)
      return disposer
    }

    /* ── 头像选择面板（纯 DOM，挂 body，避免被 composer 裁切）──────────
     * 结构照游戏里的装备/道具界面：左侧一排分类，右侧头像墙；
     * 选中分类左边一道亮线，选中的头像套玫瑰描边。
     * ------------------------------------------------------------------ */
    let pickerEl = null
    let pickerKeyHandler = null
    let pickerTypeBuffer = ''
    let pickerTypeTimer = null
    let pickerReturnFocus = null
    let pickerTab = null
    let pickerCols = 8
    let pickerNarrow = false
    /* 上一次排布的 {narrow, cols, cellMin}；窗口拖动时拿它跟新算的比，变了才重画 */
    let pickerLayoutState = null
    let pickerResizeTimer = null
    let pickerResizeHandler = null

    /** 记住上次看的分类。 */
    const PICKER_TAB_KEY = 'dsh-blacksouls:picker-tab'

    function pickerCells() {
      return pickerEl ? Array.from(pickerEl.querySelectorAll('[data-dsbs-picker-cell]')) : []
    }

    function pickerNavItems() {
      return pickerEl ? Array.from(pickerEl.querySelectorAll('[data-dsbs-picker-nav-item]')) : []
    }

    function pickerGrid() {
      return pickerEl ? pickerEl.querySelector('[data-dsbs-picker-grid]') : null
    }

    /**
     * 出现在左栏的分类：有头像的照常显示；**外部来源即使为空也留着**——
     * 否则空态与「从 JSON 粘贴」入口永远不可达（第 25/26 轮就是栽在这）。
     */
    function pickerGroups() {
      const groups = faceGroups().filter((group) => group.items.length > 0 || group.external)
      // 人物志里那些"有视频没头像"的角色单独放一栏：看得见、点得开，但换不了人
      const refs = refOnlyItems(refsOrphans)
      if (refs.length > 0) {
        groups.push({ id: 'refs', label: translate('face.refs'), items: refs, refOnly: true })
      }
      return groups
    }

    /** 关面板：解绑键盘、归还焦点、摘掉节点。重复调用安全。 */
    /* 打开参考链接：新窗口被主进程拦下就退成复制，不会把当前页面带走 */
  function openRefLink(url) {
    if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return
    let opened = null
    try {
      opened = window.open(url, '_blank', 'noopener,noreferrer')
    } catch {
      opened = null
    }
    if (opened) {
      reportDiag('ref', { opened: true })
      return
    }
    const copy = navigator.clipboard && navigator.clipboard.writeText
      ? navigator.clipboard.writeText(url)
      : Promise.reject(new Error('no clipboard'))
    copy.then(() => reportDiag('ref', { copied: true })).catch(() => reportDiag('ref', { failed: true }))
  }

  function closePicker() {
    if (pickerTypeTimer) { clearTimeout(pickerTypeTimer); pickerTypeTimer = null }
    pickerTypeBuffer = ''
      if (pickerKeyHandler) {
        document.removeEventListener('keydown', pickerKeyHandler, true)
        pickerKeyHandler = null
      }
      if (pickerResizeTimer) { clearTimeout(pickerResizeTimer); pickerResizeTimer = null }
      if (pickerResizeHandler) {
        window.removeEventListener('resize', pickerResizeHandler)
        pickerResizeHandler = null
      }
      pickerLayoutState = null
      const back = pickerReturnFocus
      pickerReturnFocus = null
      if (pickerEl && pickerEl.parentNode) pickerEl.parentNode.removeChild(pickerEl)
      pickerEl = null
      if (back && back.isConnected && typeof back.focus === 'function') {
        try { back.focus() } catch { /* 焦点还不了就算了 */ }
      }
    }

    /** 切换分类：重画头像墙 + 同步左栏高亮。 */
    /**
     * 带退避的重试：只重试"可能自己好"的失败（网络错误、5xx、429）。
     * 4xx 是请求本身有问题（比如没有 x-dsbs-client），重试三遍也一样，白等 1.2 秒。
     * 抽成模块函数是为了能在 check_client.mjs 里用桩 fetch 直接测重试曲线。
     */
    async function retryPersist(attempt, options) {
      const tries = (options && options.tries) || 3
      const backoff = (options && options.backoff) || [300, 900]
      const sleep = (options && options.sleep)
        || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
      let last = { ok: false, reason: 'unknown', retriable: true }
      for (let i = 0; i < tries; i += 1) {
        const result = await attempt(i)
        if (result && result.ok) return { ok: true, tries: i + 1, reason: '' }
        last = result || last
        if (last.retriable === false || i === tries - 1) return { ok: false, tries: i + 1, reason: last.reason || 'unknown' }
        await sleep(backoff[Math.min(i, backoff.length - 1)])
      }
      return { ok: false, tries, reason: last.reason || 'unknown' }
    }

    /**
     * 把来源登记到 Host（POST /api/v1/sources）。
     * 返回 { ok, tries, reason }：调用方据此决定"已保存"还是"仅本次"。
     */
    async function persistSource(source) {
      const result = await retryPersist(async () => {
        let response
        try {
          response = await fetch(`${API}/sources`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-dsbs-client': CLIENT_ID },
            body: JSON.stringify(source),
          })
        } catch (error) {
          return { ok: false, reason: 'network', retriable: true }
        }
        if (!response.ok) {
          return {
            ok: false,
            reason: `http${response.status}`,
            retriable: response.status >= 500 || response.status === 429,
          }
        }
        let data = null
        try {
          data = await response.json()
        } catch (error) {
          return { ok: false, reason: 'badjson', retriable: false }
        }
        const entry = faceSources.get(source.id)
        if (entry && data && data.source) entry.persisted = true
        return { ok: true, reason: '' }
      })
      if (result.ok) renderPickerGrid()
      return result
    }

    /** 把 Host 里存着的来源注册回面板块（刷新后自动回来）。 */
    function adoptHostSources(list) {
      if (!Array.isArray(list)) return
      for (const source of list) {
        if (!source || typeof source.id !== 'string') continue
        if (faceSources.has(source.id)) continue
        const items = Array.isArray(source.items) ? source.items : []
        if (!items.length) continue
        registerSource({ id: source.id, label: source.label, items })
        const entry = faceSources.get(source.id)
        if (entry) entry.persisted = true
      }
    }

    function buildImportForm() {
      const box = document.createElement('div')
      box.setAttribute('data-dsbs-picker-import-box', '')
      box.hidden = true

      const area = document.createElement('textarea')
      area.setAttribute('data-dsbs-picker-import-text', '')
      area.spellcheck = false
      area.placeholder = translate('face.import.placeholder')
      area.value = JSON.stringify({ label: '我的来源', items: [{ id: 'a', label: '某人' }] }, null, 2)

      const row = document.createElement('div')
      row.setAttribute('data-dsbs-picker-import-row', '')

      const ok = document.createElement('button')
      ok.type = 'button'
      ok.setAttribute('data-dsbs-picker-import-ok', '')
      ok.textContent = translate('face.import.ok')

      const cancel = document.createElement('button')
      cancel.type = 'button'
      cancel.setAttribute('data-dsbs-picker-import-cancel', '')
      cancel.textContent = translate('face.import.cancel')

      const err = document.createElement('div')
      err.setAttribute('data-dsbs-picker-import-err', '')

      const close = () => {
        box.hidden = true
        err.textContent = ''
      }

      box.addEventListener('click', (event) => {
        if (event.target === cancel) {
          event.stopPropagation()
          close()
        }
      })

      ok.addEventListener('click', async (event) => {
        event.stopPropagation()
        let data
        try {
          data = JSON.parse(area.value)
        } catch (error) {
          err.textContent = translate('face.import.badjson')
          return
        }
        if (!data || typeof data !== 'object' || !Array.isArray(data.items)) {
          err.textContent = translate('face.import.badshape')
          return
        }
        const items = data.items
          .filter((item) => item && typeof item.id === 'string' && typeof item.label === 'string')
          .map((item) => ({ id: item.id, label: item.label, src: typeof item.src === 'string' ? item.src : undefined }))
        if (!items.length) {
          err.textContent = translate('face.import.empty')
          return
        }
        const id = `imp${Date.now().toString(36)}`
        const label = typeof data.label === 'string' && data.label ? data.label : id
        registerSource({ id, label, items })
        if (!faceSources.has(id)) {
          err.textContent = translate('face.import.failed')
          return
        }
        // 顺手落盘到 Host：刷新后还在。失败也不影响这次使用，但要让人知道
        // 这份来源只在本次会话里有效，别刷新之后找不到还以为丢了。
        pickerTab = id
        writeStore(PICKER_TAB_KEY, id)
        renderPickerGrid()
        const saved = await persistSource({ id, label, items })
        if (saved.ok) {
          close()
        } else {
          err.textContent = translate('face.import.onlySession')
        }
      })

      row.appendChild(ok)
      row.appendChild(cancel)
      box.appendChild(area)
      box.appendChild(row)
      box.appendChild(err)
      return box
    }

    /** 把 repairNote 写进面板那一行（没有记录时整行隐藏）。 */
    function syncRepairNote() {
      const el = document.querySelector('[data-dsbs-picker-repair]')
      if (!el) return
      if (!repairNote) {
        el.hidden = true
        el.textContent = ''
        return
      }
      const head = translate('face.repair').replace('{from}', repairNote.from).replace('{to}', repairNote.to)
      const more = repairNote.extra > 0 ? translate('face.repairMore').replace('{count}', String(repairNote.extra)) : ''
      el.textContent = head + more
      el.hidden = false
    }

    function renderPickerGrid() {
      const grid = pickerGrid()
      if (!grid) return
      const groups = pickerGroups()
      const group = groups.find((entry) => entry.id === pickerTab) || groups[0]
      pickerTab = group ? group.id : null
      if (group) writeStore(PICKER_TAB_KEY, group.id)

      for (const item of pickerNavItems()) {
        const on = item.getAttribute('data-gid') === pickerTab
        if (on) item.setAttribute('data-active', 'true')
        else item.removeAttribute('data-active')
      }

      grid.textContent = ''
      if (group && !group.items.length) {
        // 分类存在但一个人都没有（外部来源还没接进来时就是这种状态）
        const empty = document.createElement('div')
        empty.setAttribute('data-dsbs-picker-empty', '')
        if (group.external) {
          const lead = document.createElement('div')
          lead.textContent = translate('face.empty.source.lead')
          const button = document.createElement('button')
          button.type = 'button'
          button.setAttribute('data-dsbs-picker-import', '')
          button.textContent = translate('face.import.open')
          button.addEventListener('click', (event) => {
            event.stopPropagation()
            const box = empty.querySelector('[data-dsbs-picker-import-box]')
            if (box) box.hidden = !box.hidden
          })
          const code = document.createElement('code')
          code.textContent = "window.dshBlackSouls.registerSource({\n  id: 'my-source',\n  label: '我的来源',\n  items: [{ id: 'x1', label: '某人', src: 'https://…/x1.png' }]\n})"
          empty.appendChild(lead)
          empty.appendChild(button)
          empty.appendChild(code)
          empty.appendChild(buildImportForm())
        } else {
          empty.textContent = translate('face.empty.group')
        }
        grid.appendChild(empty)
        return
      }
      if (!group) {
        const empty = document.createElement('div')
        empty.setAttribute('data-dsbs-picker-empty', '')
        empty.textContent = translate('face.note')
        grid.appendChild(empty)
        return
      }

      for (const item of group.items) {
        const cell = document.createElement('button')
        cell.type = 'button'
        cell.setAttribute('data-dsbs-picker-cell', '')
        cell.title = `${group.label} · ${displayName(item, group.label)}`
        if (item.id === runtime.portrait) cell.setAttribute('data-active', 'true')
        if (item.refOnly) {
          // 只读参考：没有脸，就用集数当牌面；点它只跳视频，不换人
          const shown = refOnlyTitle(item)
          cell.setAttribute('data-dsbs-picker-refonly', '')
          cell.setAttribute('data-name', shown)
          cell.title = item.title ? `${shown} \u00b7 ${item.title}` : shown
          const ep = document.createElement('span')
          ep.setAttribute('data-dsbs-picker-ep', '')
          ep.textContent = String(item.episode).padStart(2, '0')
          const tag = document.createElement('span')
          tag.setAttribute('data-dsbs-picker-ep-label', '')
          tag.textContent = displayName(item, '\u4eba\u7269\u5fd7')
          cell.appendChild(ep)
          cell.appendChild(tag)
          cell.addEventListener('click', () => openRefLink(item.url))
          grid.appendChild(cell)
          continue
        }
        const img = document.createElement('img')
        guardImage(img).src = faceSrc(item)
        const shownName = displayName(item, group.label)
        cell.setAttribute('data-name', shownName)
        img.alt = shownName
        img.loading = 'lazy'
        img.draggable = false
        const name = document.createElement('span')
        name.textContent = shownName
        cell.appendChild(img)
        cell.appendChild(name)
        // 人设身份：鼠标停上去才浮出来，不挤占名字
        const personaTitle = personaTitles[item.label]
        const corpus = lineCounts[item.label]
        if (personaTitle || corpus) {
          const bits = [personaTitle || item.label]
          if (corpus) bits.push(corpus.lines > 0 ? `台词 ${corpus.lines} 行` : '无台词')
          const meta = personaMeta[item.label]
          if (meta && meta.confidence === 'low') bits.push('推演')
          if (meta && meta.ref) bits.push(`人物志 ${meta.ref.episode}`)
          const text = bits.join(' · ')
          cell.title = `${item.label} · ${text}`
          if (corpus && (corpus.thin || corpus.lines === 0)) {
            cell.setAttribute('data-dsbs-picker-thin', '')
          }
          const hint = document.createElement('span')
          hint.setAttribute('data-dsbs-picker-cell-hint', '')
          hint.textContent = text
          cell.appendChild(hint)
        }
        /* 人物志徽章：卡片右上角一枚小牌，点它不会换人 */
        const refMeta = personaMeta[item.label]
        const refAttrs = refBadgeAttrs(refMeta && refMeta.ref)
        if (refAttrs) {
          const badge = document.createElement('span')
          badge.setAttribute('data-dsbs-picker-ref', '')
          badge.textContent = refAttrs.label
          badge.title = refAttrs.title ? `${refAttrs.label} \u00b7 ${refAttrs.title}` : refAttrs.label
          badge.addEventListener('click', (event) => {
            event.preventDefault()
            event.stopPropagation()
            openRefLink(refAttrs.href)
          })
          cell.appendChild(badge)
        }
        cell.addEventListener('click', () => {
          setPortrait(item.id)
          closePicker()
        })
        grid.appendChild(cell)
      }

      // 一行几个：按可用宽度铺 84px 左右的格子，键盘导航用它算上下移动。
      // 面板窄于 620 时把左栏折成顶部横向标签条，把宽度全留给头像墙。
      const root = grid.closest('[data-dsbs-picker-panel]')
      const panelWidth = (root && root.clientWidth) || 880
      const stage = grid.parentNode
      const layout = pickerLayout(panelWidth, (stage && stage.clientWidth) || 620)
      const narrow = layout.narrow
      const cols = layout.cols
      if (root) {
        if (narrow) root.setAttribute('data-dsbs-picker-narrow', '')
        else root.removeAttribute('data-dsbs-picker-narrow')
        root.setAttribute('data-dsbs-picker-density', narrow ? 'narrow' : layout.cellMin < 84 ? 'mid' : 'wide')
      }
      pickerLayoutState = layout
      pickerLayoutState = layout
      pickerCols = cols
      pickerNarrow = narrow
      grid.style.setProperty('--dsbs-cols', String(cols))
      grid.style.setProperty('--dsbs-cell-min', `${layout.cellMin}px`)
    }

    /** 键盘导航：左右上下在头像墙里走，走到边上能进出左栏分类。 */
    /**
     * 头像墙的排布：面板多宽就用多大的格子、几列。
     * 只算数、不碰 DOM，窄屏/中屏/宽屏三档都能用断言守住。
     * opts: { cellWide = 84, cellMid = 76, cellNarrow = 72, midBelow = 780, narrowBelow = 620, gap = 24 }
     * 返回：{ narrow, cols, cellMin }
     */
    function pickerLayout(panelWidth, stageWidth, opts) {
      const o = opts && typeof opts === 'object' ? opts : {}
      const cellWide = 84
      const cellMid = 76
      const cellNarrow = 72
      const midBelow = 780
      const narrowBelow = 620
      const gap = 24
      const panel = Number(panelWidth)
      const stage = Number(stageWidth)
      const panelW = Number.isFinite(panel) && panel > 0 ? panel : 880
      const stageW = Number.isFinite(stage) && stage > 0 ? stage : 620
      const narrow = panelW < narrowBelow
      // 中屏（< 780）把格子收窄一点，多塞一列；窄屏再收一次
      const cellMin = narrow ? cellNarrow : panelW < midBelow ? cellMid : cellWide
      const usable = stageW - gap
      const fit = Math.floor(usable / cellMin)
      const cols = Math.max(2, Math.min(10, Number.isFinite(fit) ? fit : 2))
      return { narrow, cols, cellMin }
    }

    /**
     * 窗口尺寸变了，头像墙还值不值得重画。
     * 只比「会影响排布的三件事」：是否进窄屏、列数、格子最小宽。
     * 纯函数，拖动窗口那条路径才能被断言守住（否则重画时机只能靠肉眼）。
     */
    /* 重画之后焦点该回哪一个格子：原下标还在就用它，越界/脏值就当没这回事（不硬塞到别的脸上） */
    function pickerFocusIndex(index, length) {
      if (!Number.isInteger(index) || index < 0) return -1
      const size = Number(length)
      if (!Number.isFinite(size) || size <= 0) return -1
      return index < size ? index : -1
    }

    function pickerLayoutChanged(prev, next) {
      if (!prev || !next) return true
      return Boolean(prev.narrow) !== Boolean(next.narrow)
        || Number(prev.cols) !== Number(next.cols)
        || Number(prev.cellMin) !== Number(next.cellMin)
    }

    /**
     * 只做「按这个键该去哪」的纯判定，不碰 DOM —— 这样窄屏/宽屏两套行为都能用断言守住。
     * ctx: { inNav, navCount, navActive, current, cols, count, narrow, shiftKey }
     * 返回：{ kind: 'cell' | 'nav', index: number } | null
     */
    function pickerMoveTarget(key, ctx) {
      const { inNav, navActive, current, cols, count, narrow } = ctx
      const clamp = (value, max) => Math.max(0, Math.min(max, value))
      const activeNav = navActive >= 0 ? navActive : 0

      if (inNav >= 0) {
        switch (key) {
          // 宽屏左栏是竖排，↑↓ 走分类；窄屏分类横排在顶部，←→ 才是走分类
          case 'ArrowLeft':
            return narrow ? { kind: 'nav', index: clamp(inNav - 1, ctx.navCount - 1) } : null
          case 'ArrowRight':
            if (narrow) return { kind: 'nav', index: clamp(inNav + 1, ctx.navCount - 1) }
            renderPickerGridSafely()
            return { kind: 'cell', index: 0 }
          case 'ArrowDown':
            return narrow ? { kind: 'cell', index: 0 } : { kind: 'nav', index: clamp(inNav + 1, ctx.navCount - 1) }
          case 'ArrowUp':
            return narrow ? null : { kind: 'nav', index: clamp(inNav - 1, ctx.navCount - 1) }
          case 'Enter': case ' ': case 'Spacebar':
            return { kind: 'cell', index: 0 }
          default:
            return null
        }
      }

      if (count === 0) return null
      if (current < 0) return { kind: 'cell', index: 0 }
      const atLeftEdge = current % cols === 0
      const firstRow = current < cols
      const last = count - 1

      switch (key) {
        case 'ArrowRight': return { kind: 'cell', index: clamp(current + 1, last) }
        case 'ArrowLeft':
          return atLeftEdge ? { kind: 'nav', index: activeNav } : { kind: 'cell', index: clamp(current - 1, last) }
        case 'ArrowDown': return { kind: 'cell', index: clamp(current + cols, last) }
        case 'ArrowUp':
          // 第一排再往上：窄屏分类就在头顶，回分类；宽屏分类在左边，交给浏览器默认行为
          if (firstRow) return narrow ? { kind: 'nav', index: activeNav } : null
          return { kind: 'cell', index: clamp(current - cols, last) }
        case 'Home': return { kind: 'cell', index: 0 }
        case 'End': return { kind: 'cell', index: last }
        case 'Tab': {
          if (ctx.shiftKey && current === 0) return { kind: 'cell', index: last }
          if (!ctx.shiftKey && current === last) return { kind: 'cell', index: 0 }
          return null
        }
        default: return null
      }
    }

    /** 键入跳转：给一串字，找出第一个以它开头的名字。
     *  startAt 让同一个字能连续跳（第一次跳到第一个命中，再按一次跳到下一个）。 */
    function pickerTypeaheadIndex(buffer, labels, startAt = -1) {
      const query = String(buffer == null ? '' : buffer).trim().toLowerCase()
      if (!query) return -1
      if (!Array.isArray(labels) || labels.length === 0) return -1
      const names = labels.map((label) => String(label == null ? '' : label).trim().toLowerCase())
      const from = Number.isInteger(startAt) && startAt >= 0 ? startAt : 0
      for (let step = 0; step < names.length; step += 1) {
        const index = (from + step) % names.length
        if (names[index].startsWith(query)) return index
      }
      return -1
    }

    /** 切分类后要重画右栏；单独包一层，方便在纯判定里也调用。 */
    function renderPickerGridSafely() {
      try { renderPickerGrid() } catch { /* 面板没开时忽略 */ }
    }

    function movePickerFocus(event) {
      const cells = pickerCells()
      const navs = pickerNavItems()
      const active = document.activeElement
      const navActive = navs.findIndex((item) => item.getAttribute('data-active') === 'true')
      const target = pickerMoveTarget(event.key, {
        inNav: navs.indexOf(active),
        navCount: navs.length,
        navActive,
        current: cells.indexOf(active),
        cols: pickerCols,
        count: cells.length,
        narrow: pickerNarrow,
        shiftKey: Boolean(event.shiftKey),
      })
      if (!target) return false
      if (target.kind === 'nav') { const item = navs[target.index]; if (item) { item.focus(); return true } return false }
      if (event.key === 'ArrowRight' && navs.indexOf(active) >= 0) renderPickerGrid()
      const cell = pickerCells()[target.index]
      if (cell) { cell.focus(); return true }
      return false
    }

    function openPicker() {
      if (pickerEl) { closePicker(); return }

      pickerReturnFocus = document.activeElement

      const root = document.createElement('div')
      root.setAttribute('data-dsbs-picker', '')

      const panel = document.createElement('div')
      panel.setAttribute('data-dsbs-picker-panel', '')
      panel.setAttribute('role', 'dialog')
      panel.setAttribute('aria-modal', 'true')
      panel.setAttribute('aria-label', translate('face.title'))

      const head = document.createElement('div')
      head.setAttribute('data-dsbs-picker-head', '')
      const title = document.createElement('div')
      title.setAttribute('data-dsbs-picker-title', '')
      title.textContent = translate('face.title')
      const note = document.createElement('div')
      note.setAttribute('data-dsbs-picker-note', '')
      note.textContent = translate('face.note')
      const close = document.createElement('button')
      close.type = 'button'
      close.setAttribute('data-dsbs-picker-close', '')
      close.textContent = translate('face.close')
      close.addEventListener('click', closePicker)
      head.appendChild(title)
      head.appendChild(note)
      head.appendChild(close)

      const body = document.createElement('div')
      body.setAttribute('data-dsbs-picker-body', '')

      const nav = document.createElement('div')
      nav.setAttribute('data-dsbs-picker-nav', '')
      const groups = pickerGroups()
      const remembered = readStore(PICKER_TAB_KEY)
      pickerTab = groups.some((group) => group.id === remembered) ? remembered : (groups[0] ? groups[0].id : null)
      for (const group of groups) {
        const row = document.createElement('button')
        row.type = 'button'
        row.setAttribute('data-dsbs-picker-nav-item', '')
        row.setAttribute('data-gid', group.id)
        const label = document.createElement('span')
        label.textContent = group.persisted ? `${group.label} · 已保存` : group.label
        const count = document.createElement('span')
        count.setAttribute('data-dsbs-picker-nav-count', '')
        count.textContent = String(group.items.length)
        row.appendChild(label)
        row.appendChild(count)
        row.addEventListener('click', () => {
          pickerTab = group.id
          renderPickerGrid()
          const first = pickerCells()[0]
          if (first) first.focus()
        })
        nav.appendChild(row)
      }
      const foot = document.createElement('div')
      foot.setAttribute('data-dsbs-picker-nav-foot', '')
      const now = currentFace()
      foot.textContent = `${translate('face.current')}：${now ? now.label : '—'}`
      nav.appendChild(foot)

      // 头像被自动修正过就明说，别让人以为是自己手滑（整幅宽的一行，贴在面板最底下）
      const repairRow = document.createElement('div')
      repairRow.setAttribute('data-dsbs-picker-repair', '')
      repairRow.hidden = true

      const stage = document.createElement('div')
      stage.setAttribute('data-dsbs-picker-stage', '')
      const grid = document.createElement('div')
      grid.setAttribute('data-dsbs-picker-grid', '')
      stage.appendChild(grid)

      body.appendChild(nav)
      body.appendChild(stage)
      panel.appendChild(head)
      panel.appendChild(body)
      panel.appendChild(repairRow)
      syncRepairNote()
      root.appendChild(panel)
      root.addEventListener('click', (event) => {
        if (event.target === root) closePicker()
      })
      root.addEventListener('pointerdown', (event) => {
        if (event.target === root) event.preventDefault()
      })
      pickerKeyHandler = (event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          event.preventDefault()
          closePicker()
          return
        }
        // 键入跳转：只认单个可打印字符，不带修饰键
        if (event.key && event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
          const now = Date.now()
          const idle = pickerTypeTimer && pickerTypeTimer.at ? now - pickerTypeTimer.at : Infinity
          pickerTypeBuffer = idle > 700 ? event.key : pickerTypeBuffer + event.key
          if (pickerTypeTimer) { clearTimeout(pickerTypeTimer); pickerTypeTimer = null }
          const cells = pickerCells()
          const labels = cells.map((cell) => cell.getAttribute('data-name') || cell.textContent || '')
          const here = cells.indexOf(document.activeElement)
          const index = pickerTypeaheadIndex(pickerTypeBuffer, labels, here + 1)
          if (index >= 0) {
            const cell = cells[index]
            if (cell) { try { cell.focus() } catch { /* 焦点失败不影响选择 */ } }
          }
          typeHint.textContent = pickerTypeBuffer
          typeHint.hidden = false
          pickerTypeTimer = setTimeout(() => {
            typeHint.hidden = true
            pickerTypeBuffer = ''
            pickerTypeTimer = null
          }, 900)
          pickerTypeTimer.at = now
          event.stopPropagation()
          event.preventDefault()
          return
        }
        if (movePickerFocus(event)) {
          event.stopPropagation()
          event.preventDefault()
        }
      }
      document.addEventListener('keydown', pickerKeyHandler, true)
      document.body.appendChild(root)
      pickerEl = root

      const typeHint = document.createElement('div')
      typeHint.setAttribute('data-dsbs-picker-typeahead', '')
      typeHint.hidden = true
      head.appendChild(typeHint)

      renderPickerGrid()

      /* 拖动窗口：只有「窄屏开关 / 列数 / 格子宽」真的变了才重画，
         并把焦点按原来的位置放回去 —— 否则每 1px 都在重建 DOM，键盘用户会丢焦点。 */
      pickerResizeHandler = () => {
        if (!pickerEl) return
        if (pickerResizeTimer) clearTimeout(pickerResizeTimer)
        pickerResizeTimer = setTimeout(() => {
          pickerResizeTimer = null
          if (!pickerEl) return
          const panelNode = pickerEl.querySelector('[data-dsbs-picker-panel]')
          const gridNode = pickerEl.querySelector('[data-dsbs-picker-grid]')
          const stageNode = gridNode && gridNode.parentNode
          const next = pickerLayout(
            (panelNode && panelNode.clientWidth) || 880,
            (stageNode && stageNode.clientWidth) || 620,
          )
          if (!pickerLayoutChanged(pickerLayoutState, next)) return
          const cells = pickerCells()
          const index = cells.indexOf(document.activeElement)
          renderPickerGrid()
          const again = pickerCells()
          const restored = pickerFocusIndex(index, again.length)
          const target = restored >= 0 ? again[restored] : null
          if (target && typeof target.focus === 'function') {
            try { target.focus() } catch { /* 焦点失败不影响选择 */ }
          }
          reportDiag('picker-resize', { narrow: next.narrow, cols: next.cols, cellMin: next.cellMin })
        }, 140)
      }
      window.addEventListener('resize', pickerResizeHandler)

      // 打开就落焦到当前头像（没有当前头像时落第一个格子）
      const activeCell = root.querySelector('[data-dsbs-picker-cell][data-active="true"]')
      const target = activeCell || pickerCells()[0]
      if (target) {
        try { target.focus() } catch { /* 焦点失败不影响使用 */ }
      }
    }

    /* ── 找到输入框宿主并打标记 ─────────────────────────────────────────
     * 装饰带挂在 composer.dock 上，它的祖先里就有一个真正包着 textarea /
     * contenteditable 的容器。从自己的 DOM 节点向上爬，找到那个容器再打属性，
     * 这样就不需要猜测 Harness 内部的 class 名（那些随时会变）。
     * React 重渲染可能换掉节点，所以用 MutationObserver 兜底重打。
     * ------------------------------------------------------------------ */
    /* 每个页面只跑一次 A/B，别让诊断本身变成负担 */
    let benchReported = false

    /**
     * 输入区的结构指纹：子树元素数 + 输入元素是否还是同一个。
     * 抽成纯函数是为了能被 tools/check_client.mjs 抠出来做性能基线与边界测试
     * （markComposer 内部的闭包没法直接测）。
     */
    function composerSignature(host, field, lastField) {
      // 没有宿主时统一给 '0:0'：否则 field 与 lastField 都是 null，
      // 会得到 '0:1' 这种看着像"输入框没变"的怪值
      if (!host) return '0:0'
      const size = host.getElementsByTagName('*').length
      return `${size}:${field === lastField ? 1 : 0}`
    }

    /**
     * 从 start 往上找「输入区级别」的容器：必须含输入元素，且尺寸像输入区
     * （高度 ≤ maxHeight、宽度 ≥ minWidth），否则会把整块会话视图当宿主。
     * 抽成模块函数是为了能被 check_client.mjs 直接测边界（原来只能靠真机看）。
     */
    function findComposerHost(start, field, doc, limits) {
      const maxHeight = (limits && limits.maxHeight) || 420
      const minWidth = (limits && limits.minWidth) || 200
      let node = start
      for (let depth = 0; node && depth < 8; depth += 1) {
        if (node !== doc.body && node !== doc.documentElement
          && typeof node.querySelector === 'function' && node.querySelector(field)) {
          const rect = typeof node.getBoundingClientRect === 'function' ? node.getBoundingClientRect() : null
          if (!rect || (rect.height <= maxHeight && rect.width >= minWidth)) return node
        }
        node = node.parentElement
      }
      return null
    }

    function markComposer(start) {
      if (!start || typeof start.closest !== 'function') return () => {}
      const FIELD = 'textarea,[contenteditable="true"],input[type="text"]'
      // 只接受"输入区级别"的容器：太高的多半是整块会话视图，
      // 给它套 18px 边框会把布局和滚动条一起弄坏。
      const findHost = () => findComposerHost(start, FIELD, document)

      let host = null
      const ghosted = new Set()
      /* 结构指纹：宿主身份 + 输入元素身份 + 子树元素数。
         三者都没变，说明这一帧没什么可重算的，直接跳过——它省掉的是
         每帧一次 findHost()（最多 8 次 querySelector）加一次祖先爬链。 */
      let lastField = null
      let lastSig = ''

      /**
       * 把「输入框 → 宿主」这条链上的层打上 data-dsbs-ghost，由 CSS 抽掉底色。
       * React 重排会换掉元素，所以每帧重算，并清掉已经失效的标记。
       */
      function markGhosts() {
        const next = new Set()
        if (host) {
          let node = host.querySelector(FIELD)
          while (node && node !== host && node !== document.body) {
            if (node.nodeType === 1
              && !node.hasAttribute('data-dsbs-face')
              && !node.hasAttribute('data-dsbs-plate')
              && !node.hasAttribute('data-dsbs-box')
              && !node.hasAttribute('data-dsbs-row')) {
              next.add(node)
            }
            node = node.parentElement
          }
        }
        for (const el of ghosted) {
          if (!next.has(el) || !el.isConnected) {
            el.removeAttribute('data-dsbs-ghost')
            ghosted.delete(el)
          }
        }
        for (const el of next) {
          if (!el.hasAttribute('data-dsbs-ghost')) el.setAttribute('data-dsbs-ghost', '')
          ghosted.add(el)
        }
      }

      function apply() {
        const started = typeof performance !== 'undefined' ? performance.now() : 0
        // 宿主还活着就不用重新找：findHost 是这条链上最贵的一步
        if (!host || !host.isConnected) {
          const next = findHost()
          if (next !== host) {
            if (host) host.removeAttribute('data-dsbs-composer')
            host = next
            if (host) host.setAttribute('data-dsbs-composer', '')
          }
        } else if (!host.hasAttribute('data-dsbs-composer')) {
          // 宿主自己把属性清掉了（某些重排会重建元素属性），补回来
          host.setAttribute('data-dsbs-composer', '')
        }

        const field = host ? host.querySelector(FIELD) : null
        const sig = composerSignature(host, field, lastField)
        if (sig !== lastSig) {
          lastSig = sig
          lastField = field
          markGhosts()
        } else {
          markSkips += 1
        }
        lastMarkMs = typeof performance !== 'undefined' ? performance.now() - started : 0
      }

      /* 一次性 A/B：在真机上量一下"每帧都全量重算"和"指纹短路"的差距 */
      function bench() {
        if (!host) return null
        const iters = 150
        const t0 = performance.now()
        for (let i = 0; i < iters; i += 1) findHost()
        const oldMs = (performance.now() - t0) / iters
        const t1 = performance.now()
        for (let i = 0; i < iters; i += 1) {
          const f = host && host.isConnected ? host.querySelector(FIELD) : null
          const sig = composerSignature(host, f, lastField)
          if (!sig) console.warn(sig)
        }
        const newMs = (performance.now() - t1) / iters
        return { oldMs: Math.round(oldMs * 1000) / 1000, newMs: Math.round(newMs * 1000) / 1000, iters }
      }

      const schedule = perFrame(apply)
      // 聊天流每吐一个 token 都会触发一次 childList，这里压到最多 150ms 一次
      const observerTick = coalesce(apply, 150)

      apply()
      if (!benchReported) {
        benchReported = true
        setTimeout(() => {
          try {
            const result = bench()
            if (result) reportDiag('bench', result)
          } catch { /* 量不出来就算了 */ }
        }, 2200)
      }
      // 共用 body 观察者：以前这里自己 new 一个，换宿主越勤越多，等于在泄漏。
      const stopWatch = watchBody(observerTick)

      const timer = setTimeout(schedule, 400)
      const timer2 = setTimeout(schedule, 1500)

      return () => {
        clearTimeout(timer)
        clearTimeout(timer2)
        stopWatch()
        observerTick.cancel()
        if (host) host.removeAttribute('data-dsbs-composer')
        for (const el of ghosted) el.removeAttribute('data-dsbs-ghost')
        ghosted.clear()
        host = null
      }
    }

    /* ── 侧边栏打标记 ───────────────────────────────────────────────────
     * 左栏：从品牌标记 / 滚动区向上爬，取"贴边、满高"的那一层当皮肤宿主。
     * 右栏：dockkit 的面板容器（分栏时每栏一个，正好各自上框）。
     * 全屏与分栏都只是改尺寸，样式本身用 border-image + 平铺，不用管。
     * ------------------------------------------------------------------ */
    function markSidebars() {
      const LEFT_ANCHOR = '[data-slot="sidebar.brand.mark"],[data-sidebar-scrollport],[data-slot="sidebar.footer.action"]'
      // 只认真正的"栏"：dockkit 的 pane。
      // 千万别把 [data-sidebar-right-panel] 那个外壳也算进来——它是
      // position:absolute; inset:0; pointer-events:none 的整屏容器，
      // 一旦给它上牌背，它就会盖住整个会话区，看起来像"所有文字都消失了"。
      const RIGHT_PANES = '[data-dockkit-host="dock"] [data-dockkit-pane]'
      const marked = new Set()
      const chatMarked = new Set()

      function viewportHeight() {
        return (typeof window !== 'undefined' && window.innerHeight) || 800
      }

      function findLeftHost() {
        const anchor = document.querySelector(LEFT_ANCHOR)
        if (!anchor) return null
        const vh = viewportHeight()
        let node = anchor
        let best = null
        for (let depth = 0; node && depth < 10; depth += 1) {
          if (node === document.body || node === document.documentElement) break
          const rect = node.getBoundingClientRect ? node.getBoundingClientRect() : null
          if (rect && rect.height >= vh * 0.55 && rect.width >= 36 && rect.width <= 460) best = node
          node = node.parentElement
        }
        return best
      }

      function clearMark(node) {
        if (!node || !node.removeAttribute) return
        node.removeAttribute('data-dsbs-pane')
        node.removeAttribute('data-dsbs-narrow')
      }

      /**
       * 每帧重算一次：先算出"这一帧该有标记的节点"，再和上一次的集合做差。
       * 早先的写法是"命中就早退"，结果窗口宽度变化时 data-dsbs-narrow 不会更新，
       * 收起的竖栏会一直停在上一次的形态。
       */
      function apply() {
        const next = new Map()
        if (!panesEnabled) {
          // 关掉时把旧标记全撤掉：宁可回到宿主原生外观，也不能留下半张牌背。
          for (const node of [...marked]) {
            clearMark(node)
            marked.delete(node)
          }
          return
        }
        const left = findLeftHost()
        if (left) next.set(left, 'left')
        for (const pane of document.querySelectorAll(RIGHT_PANES)) {
          // 三个门槛，缺一不可：
          // 1) 必须真的在右栏子树里（宿主里别处也有 dockkit pane，主内容区就可能是）；
          // 2) 尺寸得像个栏，不能是 0 宽或几乎整屏的容器；
          // 3) 整屏外壳本身永不参与。
          const inRightbar = typeof pane.closest === 'function'
            && pane.closest('[data-sidebar-right-panel],[data-sidebar-right-open]')
          if (!inRightbar) continue
          const rect = pane.getBoundingClientRect ? pane.getBoundingClientRect() : null
          if (!rect || rect.width < 60 || rect.height < 120) continue
          next.set(pane, 'right')
        }

        for (const node of [...marked]) {
          if (!next.has(node) || !node.isConnected) {
            clearMark(node)
            marked.delete(node)
          }
        }

        for (const [node, kind] of next) {
          if (!node || !node.setAttribute) continue
          if (node.getAttribute('data-dsbs-pane') !== kind) node.setAttribute('data-dsbs-pane', kind)
          const rect = node.getBoundingClientRect ? node.getBoundingClientRect() : null
          const narrow = !!(rect && rect.width < 90)
          if (narrow !== node.hasAttribute('data-dsbs-narrow')) {
            if (narrow) node.setAttribute('data-dsbs-narrow', '')
            else node.removeAttribute('data-dsbs-narrow')
          }
          marked.add(node)
        }

        markChat()
      }

      /* 对话流：一个标记撑起整套排版/配色。
       * 宿主契约（app.asar 里的 ConversationContent.tsx）：外层 div.body 带
       * data-conversation-content + data-conversation-session + data-conversation-
       * region="chat"，里面 div.scrollBody 带 data-conversation-scroll。
       * 以前只在建表时 querySelector 取"第一个命中的元素"跑一次 —— 那一刻会话
       * 还没挂上，于是 data-dsbs-chat 从头到尾是 0，聊天流样式整块失效。
       * 现在每次 apply 都重算、四个锚点全打，掉队的按差集清掉。 */
      function markChat() {
        const CHAT_SELECTORS = '[data-conversation-scroll],[data-conversation-region="chat"],[data-conversation-content],[data-conversation-session]'
        const next = new Set()
        try {
          for (const node of document.querySelectorAll(CHAT_SELECTORS)) next.add(node)
        } catch { /* 选择器不被支持就算了，不影响侧栏 */ }
        for (const node of [...chatMarked]) {
          if (!next.has(node) || !node.isConnected) {
            node.removeAttribute('data-dsbs-chat')
            chatMarked.delete(node)
          }
        }
        for (const node of next) {
          if (!node.hasAttribute('data-dsbs-chat')) node.setAttribute('data-dsbs-chat', '')
          chatMarked.add(node)
        }
      }

      const schedule = perFrame(apply)
      const observerTick = coalesce(apply, 120)
      panesRefresh = schedule

      apply()
      // 共用体的观察者；全屏开关写在 data-sidebar-right-panel 上，已在 BODY_ATTRS 里
      const stopWatch = watchBody(observerTick)
      const onResize = coalesce(apply, 80)
      if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('resize', onResize)
      const timer = setTimeout(schedule, 500)
      const timer2 = setTimeout(schedule, 1600)

      return () => {
        clearTimeout(timer)
        clearTimeout(timer2)
        stopWatch()
        observerTick.cancel()
        onResize.cancel()
        if (panesRefresh === schedule) panesRefresh = () => {}
        if (typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('resize', onResize)
        for (const node of marked) {
          node.removeAttribute('data-dsbs-pane')
          node.removeAttribute('data-dsbs-narrow')
        }
        marked.clear()
        for (const node of chatMarked) node.removeAttribute('data-dsbs-chat')
        chatMarked.clear()
      }
    }

    /* ── 装饰带组件 ───────────────────────────────────────────────────── */

    /** 四角星标记。 */
    const GLYPH = h('svg', {
      width: 11, height: 11, viewBox: '0 0 12 12', fill: 'none', 'aria-hidden': true,
    }, h('path', {
      d: 'M6 .8 7.1 4.9 11.2 6 7.1 7.1 6 11.2 4.9 7.1 .8 6 4.9 4.9Z',
      fill: 'currentColor',
    }))

    /**
     * 头像牌位：一张像素头像 + 名字，点击打开选择面板。
     * 挂在 composer.dock 里，但用 absolute 定位到输入框左上角。
     */
    function FaceBadge() {
      const [, bump] = React.useState(0)
      React.useEffect(() => subscribe(() => bump((n) => n + 1)), [])
      const face = currentFace()
      if (!face) return null
      return h('div', {
        'data-dsbs-face': '',
        role: 'button',
        tabIndex: 0,
        title: translate('face.change'),
        onClick: openPicker,
        onKeyDown: (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            openPicker()
          }
        },
      },
        /* 注意：这里**不能**用 guardImage() 包 —— 它吃的是真实 DOM 节点，
         * 传 React 元素进去会在渲染期抛 `img.addEventListener is not a function`，
         * 整个 composer.dock 槽位都会被宿主判为崩溃。退路改由 onError 承担。 */
        h('span', { 'data-dsbs-faceframe': '' },
          h('img', {
            src: faceSrc(face),
            alt: face.label,
            draggable: false,
            onError: (event) => {
              const node = event && event.currentTarget
              if (!node || typeof node.getAttribute !== 'function') return
              noteHost(false)
              node.setAttribute('data-dsbs-fallback', '')
              if (node.getAttribute('src') !== FALLBACK_FACE) node.setAttribute('src', FALLBACK_FACE)
            },
          })),
      )
    }

    /**
     * 名札：显示当前对话角色名（原作里名字只出现在这个压在上边框的小牌子上）。
     */
    function NamePlate(props) {
      const [, bump] = React.useState(0)
      React.useEffect(() => subscribe(() => bump((n) => n + 1)), [])
      const face = currentFace()
      return h('span', { 'data-dsbs-plate': '' }, face ? face.label : props.t('title'))
    }

    /**
     * 对话框装饰：名札（主题名）+ 提示 + 皮肤切换。
     * @param {{ t: (key: string) => string, onPick: (id: string) => void, onLocale: (fn: () => void) => () => void }} props
     */
    /** 渲染期的异常会被宿主吞成「空槽」，所以这里自己接住并记一条。 */
    function Ornament(props) {
      try {
        return OrnamentBody(props)
      } catch (error) {
        const message = String((error && error.message) || error)
        const where = String((error && error.stack) || '').split('\n')[1] || ''
        reportDiag('ornament-error', message + ' @' + where.trim())
        return null
      }
    }

    function OrnamentBody(props) {
      const [, bump] = React.useState(0)
      const rootRef = React.useRef(null)

      React.useEffect(() => {
        const offRuntime = subscribe(() => bump((n) => n + 1))
        const offLocale = props.onLocale(() => bump((n) => n + 1))
        return () => { offRuntime(); offLocale() }
      }, [])

      // 等这一条挂进 DOM 之后再去找输入容器
      React.useEffect(() => {
        const stop = markComposer(rootRef.current)
        return () => { try { stop() } catch { /* 卸载失败忽略 */ } }
      }, [])

      const t = props.t

      // 头像牌位 + 名札 + 点评入口都挂在输入区里：
      // 它们靠 [data-dsbs-composer]{padding-left:118px} 让出的那块空地，
      // 少渲染一个就会在边框里留下一片空窗（0.70 那版就这样空了一轮）
      return h('div', { 'data-dsbs-box': '', ref: rootRef },
        h(FaceBadge),
        h(NamePlate, { t }),
        h('button', {
          key: 'recap',
          type: 'button',
          'data-dsbs-recap-open': '',
          title: t('recap.open'),
          onClick: (event) => {
          event.preventDefault()
          // 一个入口既是开也是关：以前永远只 open，浮窗开着的时候再点一下毫无反应
          const open = Boolean(recapEl && recapEl.root && !recapEl.root.hidden)
          if (open) closeRecap()
          else openRecap()
        },
        }, t('recap.open')),
      )
    }

    /* ── 木抽屉与「普利凯特的戒指」（第 204 轮）────────────────────────────
     *
     * 两样东西共用一套浮层：抽屉挂在输入框上沿左侧（对话区左缘那一小块），
     * 戒指是一颗会掉的像素金环。几何和物理全部写成纯函数放在前面，
     * 真机那套 RAF 只负责取矩形、套结果、动 DOM —— 这样 check_client 能直接喂数。
     */

    /**
     * 抽屉的几何：贴在输入框上沿左侧，底边永远压在输入框顶线上。
     * 只算数不碰 DOM，测试里喂两个矩形就能验。
     * @param {{x:number,y:number,w:number,h:number}|null} composer rectOf('[data-dsbs-composer]') 那套
     * @param {boolean} open 拉开还是只露柜面
     * @param {{width:number,height:number}} viewport
     */
    function drawerGeom(composer, open, viewport) {
      const width = DRAWER.width
      const height = open ? DRAWER.open : DRAWER.front
      const vw = (viewport && Number(viewport.width)) || 0
      const vh = (viewport && Number(viewport.height)) || 0
      const hasComposer = Boolean(composer && Number(composer.w) > 0 && Number(composer.h) > 0)
      const baseLeft = hasComposer ? Number(composer.x) : 10
      const bottom = hasComposer ? Number(composer.y) - DRAWER.gap : vh - 96
      const maxLeft = vw > width + 8 ? vw - width - 4 : 12
      const left = Math.max(4, Math.min(maxLeft, baseLeft + 2))
      return { left, top: bottom - height, width, height, bottom }
    }

    /**
     * 抽屉内腔（戒指放进去的地方）：只有拉开时才有意义。
     * 戒指的中心落在里面就算收进去了。
     * @param {{left:number,top:number,width:number,height:number}} geom
     * @param {boolean} open
     */
    function drawerCavity(geom, open) {
      if (!open || !geom) return null
      const left = geom.left + 6
      const right = geom.left + geom.width - 6
      const top = geom.top + 6
      return { left, top, right, bottom: top + 30 }
    }

    /**
     * 戒指的活动范围＝对话区，底部让给输入框。
     * 对话区取调用方算好的那个大盒子（宿主可能同时挂好几个 data-dsbs-chat）；
     * 取不到就退回整页。输入框与对话区在水平方向重叠时，底边收到输入框上沿。
     * @param {{left,top,right,bottom}|null} chat
     * @param {{left,top,right,bottom}|null} composer
     * @param {{width:number,height:number}} viewport
     */
    function ringBounds(chat, composer, viewport) {
      const vw = (viewport && Number(viewport.width)) || 0
      const vh = (viewport && Number(viewport.height)) || 0
      const pad = 6
      const w = RING_ART.w * RING_ART.scale
      const h = RING_ART.h * RING_ART.scale
      let box = { left: pad, top: pad, right: vw - pad, bottom: vh - pad }
      if (chat && chat.right - chat.left > 160 && chat.bottom - chat.top > 160) {
        box = {
          left: chat.left + pad, top: chat.top + pad, right: chat.right - pad, bottom: chat.bottom - pad,
        }
      }
      if (composer && composer.right > composer.left) {
        const overlapX = composer.left < box.right && composer.right > box.left
        const limit = composer.top - pad
        if (overlapX && limit > box.top + h && limit < box.bottom) box.bottom = limit
      }
      if (box.bottom - box.top < h) box.bottom = Math.min(vh - pad, box.top + h)
      if (box.right - box.left < w) box.right = Math.min(vw - pad, box.left + w)
      return box
    }

    /**
     * 一步物理：重力、水平/垂直阻力、四壁碰撞、落地摩擦。
     * 返回新状态，不改入参；静止（rest）时直接原样返回，省得每帧都算。
     * @param {{x:number,y:number,vx:number,vy:number,rest?:boolean}} st
     * @param {number} dt 秒
     * @param {{left:number,top:number,right:number,bottom:number}} bounds
     * @param {{w:number,h:number}} size 显示尺寸（不是原生尺寸）
     */
    function ringStep(st, dt, bounds, size) {
      const w = (size && Number(size.w)) || RING_ART.w * RING_ART.scale
      const h = (size && Number(size.h)) || RING_ART.h * RING_ART.scale
      const px = Number(st.x) || 0
      const py = Number(st.y) || 0
      let vx = Number(st.vx) || 0
      let vy = Number(st.vy) || 0
      const step = Number.isFinite(dt) ? Math.max(0, Math.min(0.05, dt)) : 0
      if (!step || (st.rest && !vx && !vy)) return { x: px, y: py, vx, vy, rest: Boolean(st.rest) }
      const p = RING_PHYS
      vy += p.gravity * step
      vx *= Math.exp(-p.airX * step)
      vy *= Math.exp(-p.airY * step)
      const cap = p.maxSpeed
      vx = vx > cap ? cap : (vx < -cap ? -cap : vx)
      vy = vy > cap ? cap : (vy < -cap ? -cap : vy)
      let x = px + vx * step
      let y = py + vy * step
      let rest = false
      if (x < bounds.left) {
        x = bounds.left
        vx = Math.abs(vx) < p.minBounce ? 0 : -vx * p.bounce
      } else if (x + w > bounds.right) {
        x = bounds.right - w
        vx = Math.abs(vx) < p.minBounce ? 0 : -vx * p.bounce
      }
      if (y < bounds.top) {
        y = bounds.top
        vy = Math.abs(vy) < p.minBounce ? 0 : -vy * p.bounce
      } else if (y + h > bounds.bottom) {
        y = bounds.bottom - h
        if (vy > 0) vy = vy < p.minBounce ? 0 : -vy * p.bounce
        vx *= Math.exp(-p.ground * step)
        if (Math.abs(vx) < p.sleep && Math.abs(vy) < p.minBounce) {
          vx = 0
          vy = 0
          rest = true
        }
      }
      return { x, y, vx, vy, rest }
    }

    /**
     * 松手时的速度：拿指针轨迹最后一段（至少 12ms 的那一段）换算成 px/s，再夹上限。
     * 只用最后两个点会太抖（合成事件的 dt 可能是 1ms），所以往前找一个够长的间隔。
     * @param {Array<{x:number,y:number,t:number}>} samples
     * @param {number} maxSpeed
     */
    function ringThrow(samples, maxSpeed) {
      const list = Array.isArray(samples)
        ? samples.filter((s) => s && Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.t))
        : []
      if (list.length < 2) return { vx: 0, vy: 0 }
      const last = list[list.length - 1]
      let prev = list[0]
      for (let i = list.length - 2; i >= 0; i -= 1) {
        if (last.t - list[i].t >= 12) { prev = list[i]; break }
      }
      const span = Math.max(8, last.t - prev.t) / 1000
      const cap = Number(maxSpeed) || RING_PHYS.maxSpeed
      const clamp = (v) => (v > cap ? cap : (v < -cap ? -cap : v))
      return { vx: clamp((last.x - prev.x) / span), vy: clamp((last.y - prev.y) / span) }
    }

    /** 兜底：掉出画面（或边界整个被挪走）时，直接放回活动范围正中。 */
    function ringRescue(bounds, size) {
      const w = (size && Number(size.w)) || RING_ART.w * RING_ART.scale
      const h = (size && Number(size.h)) || RING_ART.h * RING_ART.scale
      return {
        x: bounds.left + Math.max(0, (bounds.right - bounds.left - w) / 2),
        y: bounds.top + Math.max(0, (bounds.bottom - bounds.top - h) / 2),
        vx: 0,
        vy: 0,
        rest: false,
      }
    }

    /** 点是否落在矩形里；slack 让抽屉的命中判定宽容一点（像素画太细，别逼人点准）。 */
    function pointInBox(box, x, y, slack) {
      if (!box) return false
      const s = Number(slack) || 0
      return x >= box.left - s && x <= box.right + s && y >= box.top - s && y <= box.bottom + s
    }

    /* ── 乱码：戒指不在木盒里时，浮窗里的角色只会说化けた话 ──────────────────
     * BLACK SOULS II 的演出：SEN 掉到 30 以下，NPC 的台词会变成文字化け
     * （SEN 归零时连技名都是乱码，玩家得自己解）。这里复现的是同一个错误：
     * 把 UTF-8 字节按 Shift_JIS 读回来 → 汉字与半角片假名交替的那一族。
     *
     * 三条硬要求（用户 m01756）：
     *   1. 即时：文本是否化け只看戒指在不在木盒里，不看历史；
     *   2. 可逆：已经输出的字，拿出戒指立刻变乱码，放回去立刻变回原文；
     *   3. 豁免：名单里的角色照常说话，其余角色一律化け。
     *
     * 实现：把原文存进 WeakMap，只替换文本节点的 nodeValue；恢复就是把原文写回去。
     * 用 MutationObserver 盯住输出区，流式续写的字也会在下一帧被化け。
     * ------------------------------------------------------------------ */

    /** 唯一用到 Shift_JIS 的解码器；环境不支持就退化成「不乱码」，绝不抛错。 */
    const MOJIBAKE_DECODER = (() => {
      try {
        return typeof TextDecoder === 'function' ? new TextDecoder('shift_jis') : null
      } catch {
        return null
      }
    })()

    /** ASCII 也得化け：映射到半角片假名区（｡｢｣､･ｦ…），否则英文段落会露原样。 */
    const MOJIBAKE_ASCII = (() => {
      let table = ''
      for (let code = 0x21; code <= 0x7e; code += 1) table += String.fromCharCode(0xff61 + ((code - 0x21) % 0x3f))
      return table
    })()

    /** 名字归一化：剥掉括号注（罗莉娜（长女））、间隔点与空白，再比对豁免名单。 */
    function saneKey(name) {
      return String(name == null ? '' : name)
        .replace(/[（(][^）)]*[）)]/g, '')
        .replace(/[\s·・･:：]/g, '')
    }

    /**
     * 乱码豁免名单：戒指不在木盒里时，只有这 16 位照常说话。
     * 后三个是用户口径（玛丽安 / 兰杰莉娜 / 格兰达）与卡名不同的写法，一并认。
     */
    const MOJIBAKE_KEEP_NAMES = [
      '玛丽·安', '梅贝尔', '诺登', '雏鸟', '紫夜', '琳达梅尔', '兰洁莉娜', '卡纳奇',
      '格尔达', '莱登', '洛德', '维多利亚', '尤妮丝', '海因', '小红帽', '普利凯特',
      '玛丽安', '兰杰莉娜', '格兰达',
    ]
    const MOJIBAKE_KEEP = new Set(MOJIBAKE_KEEP_NAMES.map(saneKey))

    /** 用户自己那侧的气泡是否跟着化け（false = 只坏角色那侧，自己打的字仍看得懂）。 */
    const MOJIBAKE_USER = false

    /** 用户那侧的标记：宿主给用户气泡挂了 `data-message-bubble`，用户行是 `data-chat-flow-kind="user"`。 */
    const MOJIBAKE_USER_SEL = '[data-message-bubble],[data-chat-flow-kind="user"],[contenteditable]'

    /**
     * 自己的 UI 永远不化け，否则连开关都看不懂了。
     * 注意点评浮窗只豁免「外壳」——脸、名牌、菜单、设置、关闭、拖拽把手、状态行；
     * 它的正文（`[data-dsbs-recap-body]`）是角色在说话，要跟着一起化け。
     */
    const MOJIBAKE_SELF_SEL = '[data-dsbs-drawer],[data-dsbs-ring],[data-dsbs-picker],[data-dsbs-plate],[data-dsbs-face],[data-dsbs-composer],[data-dsbs-box],[data-dsbs-recap-open],[data-dsbs-recap-face],[data-dsbs-recap-faceframe],[data-dsbs-recap-plate],[data-dsbs-recap-menu-btn],[data-dsbs-recap-menu-list],[data-dsbs-recap-settings],[data-dsbs-recap-close],[data-dsbs-recap-settings-close],[data-dsbs-recap-grip],[data-dsbs-recap-chip],[data-dsbs-recap-status]'

    /** 这个名字是否豁免（豁免＝照常说话）。 */
    function keepSane(name) {
      return MOJIBAKE_KEEP.has(saneKey(name))
    }

    /**
     * 把一段文字化成 BLACK SOULS II 那种乱码。
     * 空串/纯空白原样返回；没解码器的环境原样返回。
     */
    function mojibakeText(text) {
      const src = String(text == null ? '' : text)
      if (!src || !MOJIBAKE_DECODER || typeof TextEncoder !== 'function') return src
      let out
      try {
        out = MOJIBAKE_DECODER.decode(new TextEncoder().encode(src))
      } catch {
        return src
      }
      // 半个字节对不上码表的地方，解码器给 U+FFFD；换成间隔点，别让它看起来像"出错了"
      out = out.replace(/\ufffd+/g, '・')
      out = out.replace(/[!-~]/g, (ch) => MOJIBAKE_ASCII[ch.charCodeAt(0) - 0x21])
      return out
    }

    /**
     * 起「化け」层。返回 { set, sync, count, on, dispose }：
     * - `set(true)` 把输出区里角色说的话全化け，`set(false)` 全部还原；
     * - 人设换了要再 `sync()` 一次（豁免与否取决于当前人设）；
     * - 只动 `[data-message-bubble]` 里的文本节点，输入框、抽屉、点评浮窗一律不碰。
     */
    function startMojibakeStage() {
      if (typeof document === 'undefined' || !document.body) return null
      const originals = new WeakMap()
      const touched = new Set()
      let on = false
      let writing = false
      let observer = null
      let queued = 0

      const nextFrame = (cb) => {
        if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
          return window.requestAnimationFrame(cb)
        }
        return setTimeout(cb, 16)
      }
      const cancelNext = (id) => {
        if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
          window.cancelAnimationFrame(id)
          return
        }
        clearTimeout(id)
      }

      /** 真正的输出区：优先宿主那层滚动容器，退化到面积最大的 [data-dsbs-chat]。 */
      const chatRoot = () => {
        try {
          const scroll = document.querySelector('[data-conversation-scroll]')
          if (scroll) return scroll
          let best = null
          let bestArea = 0
          for (const node of document.querySelectorAll('[data-dsbs-chat]')) {
            let area = 0
            try {
              const r = node.getBoundingClientRect()
              area = r ? r.width * r.height : 0
            } catch { area = 0 }
            if (!best || area >= bestArea) { best = node; bestArea = area }
          }
          return best
        } catch {
          return null
        }
      }

      /**
       * 点评浮窗的正文。它不在对话区里（是 body 级浮层），所以要单独扫一遍 —— 用户要的是
       * 「悬浮窗里的人只会说乱码」，只化け聊天区就成了半成品。
       */
      const recapRoot = () => {
        try {
          return document.querySelector('[data-dsbs-recap-body]')
        } catch {
          return null
        }
      }

      /** 要扫的全部根：对话区 + 点评浮窗正文。 */
      const roots = () => {
        const list = []
        const chat = chatRoot()
        if (chat) list.push(chat)
        const recap = recapRoot()
        if (recap && recap !== chat) list.push(recap)
        return list
      }

      const faceName = () => {
        try {
          const item = typeof currentFace === 'function' ? currentFace() : null
          return item && item.name ? String(item.name) : ''
        } catch {
          return ''
        }
      }

      /**
       * 这段文字归谁。宿主只给「用户气泡」打了 `data-message-bubble`（`UserMessageBubble`），
       * 用户那几行还带 `data-chat-flow-kind="user"`；角色那侧没有专属标记，所以判法是
       * 「不是用户的、也不是我自己的，就是角色的」。查的是真实宿主标记，见 DETAIL 第 205 轮。
       */
      const sideOf = (node) => {
        const el = node && node.parentElement
        if (!el || typeof el.closest !== 'function') return ''
        try {
          if (el.closest(MOJIBAKE_SELF_SEL)) return 'self'
          if (el.closest(MOJIBAKE_USER_SEL)) return 'user'
        } catch { return '' }
        return 'role'
      }

      /** 这条文本该不该化け：用户那侧看 MOJIBAKE_USER，角色那侧看当前人设是否豁免。 */
      const shouldGarble = (side) => {
        if (side === 'role') return !keepSane(faceName())
        if (side === 'user') return Boolean(MOJIBAKE_USER)
        return false
      }

      const eachText = (root, fn) => {
        if (!root) return
        if (root.nodeType === 3) { fn(root); return }
        if (typeof document.createTreeWalker !== 'function') return
        const walker = document.createTreeWalker(root, 4 /* SHOW_TEXT */, null)
        let node = walker.nextNode()
        while (node) {
          fn(node)
          node = walker.nextNode()
        }
      }

      const restore = (node) => {
        const orig = originals.get(node)
        if (orig === undefined) return
        originals.delete(node)
        touched.delete(node)
        if (node.nodeValue !== orig) node.nodeValue = orig
      }

      /** 把单个文本节点校准成"该出现的样子"（原文 / 乱码），幂等。 */
      const sync = (node) => {
        const side = sideOf(node)
        if (!on || !shouldGarble(side)) { restore(node); return }
        const text = node.nodeValue
        if (!text || !text.trim()) return
        const orig = originals.get(node)
        if (orig === undefined) {
          const garbled = mojibakeText(text)
          if (garbled === text) return
          originals.set(node, text)
          touched.add(node)
          node.nodeValue = garbled
          return
        }
        if (text === mojibakeText(orig)) return // 已经是我们写的乱码，别二次化け
        originals.set(node, text) // 宿主又写了一遍原文（流式续写）
        const garbled = mojibakeText(text)
        if (garbled !== text) node.nodeValue = garbled
      }

      const applyAll = () => {
        writing = true
        try {
          for (const root of roots()) eachText(root, sync)
        } finally { writing = false }
      }

      const schedule = () => {
        if (queued) return
        queued = nextFrame(() => {
          queued = 0
          if (!on) return
          applyAll()
        })
      }

      const observe = () => {
        if (observer || typeof MutationObserver !== 'function') return
        /* 盯整个 body：点评浮窗是后开的，只盯对话区会漏掉它；schedule() 一帧只跑一次，代价可控。 */
        const root = document.body
        if (!root) return
        observer = new MutationObserver(() => {
          if (writing) return
          schedule()
        })
        try {
          observer.observe(root, { childList: true, subtree: true, characterData: true })
        } catch {
          observer = null
        }
      }

      const unobserve = () => {
        if (!observer) return
        try { observer.disconnect() } catch { /* 已经断开 */ }
        observer = null
      }

      const set = (next) => {
        const want = Boolean(next)
        if (want === on) { if (want) applyAll(); return }
        on = want
        if (on) observe(); else unobserve()
        applyAll()
        try { reportDiag('moji', on ? 'on' : 'off') } catch { /* 诊断不影响显示 */ }
      }

      const dispose = () => {
        unobserve()
        if (queued) { cancelNext(queued); queued = 0 }
        on = false
        applyAll()
        for (const node of Array.from(touched)) restore(node)
        touched.clear()
      }

      return {
        set,
        sync: applyAll,
        count: () => touched.size,
        get on() { return on },
        dispose,
      }
    }

    /** 当前这套浮层（抽屉 + 戒指）；没起就是 null。 */
    let ringStage = null

    /**
     * 起「抽屉 + 戒指」。返回的对象同时也被 API 与卸载路径用：
     * `dispose()` 全拆，`state` 是活着的状态（模式/开合/位置）。
     */
    function startRingStage() {
      if (ringStage) return ringStage
      if (typeof document === 'undefined' || !document.body) return null
      const requestFrame = (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function')
        ? (cb) => window.requestAnimationFrame(cb)
        : (cb) => setTimeout(() => cb(Date.now()), 16)
      const cancelFrame = (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function')
        ? (id) => window.cancelAnimationFrame(id)
        : (id) => clearTimeout(id)
      const clock = () => ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now())
      const viewport = () => ({
        width: (typeof window !== 'undefined' && window.innerWidth) || 1280,
        height: (typeof window !== 'undefined' && window.innerHeight) || 800,
      })
      const boxOf = (node) => {
        try {
          const r = node.getBoundingClientRect()
          if (!r || r.width < 2 || r.height < 2) return null
          return {
            left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height,
          }
        } catch {
          return null
        }
      }
      const composerRect = () => {
        try {
          const node = document.querySelector('[data-dsbs-composer]')
          if (!node) return null
          const r = node.getBoundingClientRect()
          if (!r || r.width < 2 || r.height < 2) return null
          return { x: r.left, y: r.top, w: r.width, h: r.height }
        } catch {
          return null
        }
      }
      /** 对话区：宿主同时挂好几个 data-dsbs-chat，取面积最大的那个（真正在滚的输出区）。 */
      const chatRect = () => {
        let best = null
        try {
          for (const node of document.querySelectorAll('[data-dsbs-chat]')) {
            const box = boxOf(node)
            if (!box) continue
            if (!best || box.width * box.height > best.width * best.height) best = box
          }
        } catch { /* 选择器不支持就退回整页 */ }
        return best
      }

      /* DOM：抽屉（柜面 + 内腔）与戒指各挂一层，都在 body 上 */
      const root = document.createElement('div')
      root.setAttribute('data-dsbs-drawer', '')
      root.setAttribute('data-open', 'false')
      root.setAttribute('data-stored', 'false')
      const shell = document.createElement('div')
      shell.setAttribute('data-dsbs-drawer-body', '')
      const cavity = document.createElement('div')
      cavity.setAttribute('data-dsbs-drawer-cavity', '')
      const seat = document.createElement('div')
      seat.setAttribute('data-dsbs-drawer-seat', '')
      cavity.appendChild(seat)
      const face = document.createElement('div')
      face.setAttribute('data-dsbs-drawer-face', '')
      const knob = document.createElement('div')
      knob.setAttribute('data-dsbs-drawer-knob', '')
      const label = document.createElement('span')
      label.setAttribute('data-dsbs-drawer-label', '')
      label.textContent = '普利凯特戒'
      face.appendChild(knob)
      face.appendChild(label)
      shell.appendChild(cavity)
      shell.appendChild(face)
      root.appendChild(shell)
      const ringEl = document.createElement('div')
      ringEl.setAttribute('data-dsbs-ring', '')
      ringEl.setAttribute('hidden', '')
      root.setAttribute('title', '普利凯特的戒指')
      document.body.appendChild(root)
      document.body.appendChild(ringEl)

      const size = { w: RING_ART.w * RING_ART.scale, h: RING_ART.h * RING_ART.scale }
      /* 化け层：戒指一离开木盒就开工（m01756）。每次 paintMode 都会校准它一次。 */
      const moji = startMojibakeStage()
      const state = {
        mode: 'stored',
        open: false,
        geom: drawerGeom(null, false, viewport()),
        pos: { x: 0, y: 0, vx: 0, vy: 0, rest: true },
        drag: null,
        outSince: 0,
      }

      const paintDrawer = () => {
        if (!root.hasAttribute('data-ready')) {
          // 头一次摆位别带过渡，下一帧再打开（否则会从 (0,0) 滑过来）
          requestFrame(() => root.setAttribute('data-ready', 'true'))
        }
        root.style.left = `${state.geom.left}px`
        root.style.top = `${state.geom.top}px`
        root.style.width = `${state.geom.width}px`
        root.style.height = `${state.geom.height}px`
      }
      const paintRing = () => {
        ringEl.style.transform = `translate3d(${Math.round(state.pos.x)}px,${Math.round(state.pos.y)}px,0)`
      }
      const paintMode = () => {
        const docEl = document.documentElement
        if (docEl) docEl.setAttribute('data-dsbs-ring-mode', state.mode)
        // 戒指在外＝SEN 掉下去：浮窗里除豁免名单外的角色一律只会说乱码（m01756）
        if (moji) moji.set(state.mode === 'out')
        const stored = state.mode === 'stored'
        root.setAttribute('data-stored', stored ? 'true' : 'false')
        if (stored) ringEl.setAttribute('hidden', '')
        else ringEl.removeAttribute('hidden')
      }

      let raf = 0
      let lastT = 0
      let alive = true

      const needsFrames = () => alive && (state.mode === 'out' || Boolean(state.drag))

      const tick = () => {
        raf = 0
        if (!alive) return
        const t = clock()
        const dt = lastT ? (t - lastT) / 1000 : 1 / 60
        lastT = t
        if (!root.isConnected) {
          try { document.body.appendChild(root) } catch { /* 忽略 */ }
        }
        if (!ringEl.isConnected) {
          try { document.body.appendChild(ringEl) } catch { /* 忽略 */ }
        }
        state.geom = drawerGeom(composerRect(), state.open, viewport())
        paintDrawer()
        if (state.mode === 'out') {
          const bounds = ringBounds(chatRect(), (() => {
            const c = composerRect()
            return c ? { left: c.x, top: c.y, right: c.x + c.w, bottom: c.y + c.h } : null
          })(), viewport())
          if (!state.drag) state.pos = ringStep(state.pos, dt, bounds, size)
          // 边界被窗口/侧栏改小后，静止的戒指可能落在外面：先夹回来，夹不动就等兜底
          const clamped = {
            x: Math.min(Math.max(state.pos.x, bounds.left), Math.max(bounds.left, bounds.right - size.w)),
            y: Math.min(Math.max(state.pos.y, bounds.top), Math.max(bounds.top, bounds.bottom - size.h)),
            vx: state.pos.vx,
            vy: state.pos.vy,
            rest: state.pos.rest,
          }
          state.pos = clamped
          paintRing()
          const cav = drawerCavity(state.geom, state.open)
          const cx = state.pos.x + size.w / 2
          const cy = state.pos.y + size.h / 2
          if (cav && pointInBox(cav, cx, cy, 2) && !state.drag) {
            storeRing()
          } else {
            const outside = cx < bounds.left - 8 || cx > bounds.right + 8 || cy < bounds.top - 8 || cy > bounds.bottom + 8
            if (outside) {
              if (!state.outSince) state.outSince = t
              else if (t - state.outSince > 1200) {
                state.pos = ringRescue(bounds, size)
                state.outSince = 0
                paintRing()
                reportDiag('ring', 'rescue')
              }
            } else if (state.outSince) state.outSince = 0
          }
        }
        if (needsFrames() && !raf) raf = requestFrame(tick)
      }

      const wake = () => {
        lastT = 0
        if (!raf && alive) raf = requestFrame(tick)
      }

      function setOpen(next) {
        const value = Boolean(next)
        if (state.open === value) return state.open
        state.open = value
        root.setAttribute('data-open', value ? 'true' : 'false')
        state.geom = drawerGeom(composerRect(), state.open, viewport())
        paintDrawer()
        wake()
        reportDiag('drawer', value ? 'open' : 'close')
        return state.open
      }

      let closeTimer = 0
      const cancelClose = () => {
        if (closeTimer) {
          clearTimeout(closeTimer)
          closeTimer = 0
        }
      }
      const scheduleClose = () => {
        cancelClose()
        closeTimer = setTimeout(() => {
          closeTimer = 0
          if (state.drag) return
          const cav = drawerCavity(state.geom, true)
          const cx = state.pos.x + size.w / 2
          const cy = state.pos.y + size.h / 2
          const near = state.mode === 'out' && cav && pointInBox(cav, cx, cy, 26)
          if (near) return
          setOpen(false)
        }, 260)
      }

      function storeRing() {
        if (state.mode === 'stored') return false
        state.mode = 'stored'
        state.pos = { ...state.pos, vx: 0, vy: 0, rest: true }
        state.outSince = 0
        paintMode()
        writeStore(RING_KEY, 'stored')
        reportDiag('ring', 'store')
        return true
      }

      /**
       * 把戒指拿出来（丢在 (x,y) 处，坐标是视口坐标）。
       * 不传就落在活动范围中线、抽屉右边一点。
       */
      function takeRing(x, y) {
        const bounds = ringBounds(chatRect(), (() => {
          const c = composerRect()
          return c ? { left: c.x, top: c.y, right: c.x + c.w, bottom: c.y + c.h } : null
        })(), viewport())
        const target = Number.isFinite(x) && Number.isFinite(y)
          ? { x: x - size.w / 2, y: y - size.h / 2 }
          : {
            x: bounds.left + Math.max(0, (bounds.right - bounds.left - size.w) / 2),
            y: bounds.top + Math.max(0, (bounds.bottom - bounds.top - size.h) / 2),
          }
        state.pos = {
          x: Math.min(Math.max(target.x, bounds.left), Math.max(bounds.left, bounds.right - size.w)),
          y: Math.min(Math.max(target.y, bounds.top), Math.max(bounds.top, bounds.bottom - size.h)),
          vx: 0,
          vy: 0,
          rest: false,
        }
        state.mode = 'out'
        state.outSince = 0
        paintMode()
        paintRing()
        writeStore(RING_KEY, 'out')
        reportDiag('ring', 'take')
        wake()
        return true
      }

      /* —— 指针：进抽屉区域拉开、离开缩回 —— */
      const onEnter = () => {
        cancelClose()
        setOpen(true)
      }
      const onLeave = () => {
        if (state.drag) return
        scheduleClose()
      }
      root.addEventListener('pointerenter', onEnter)
      root.addEventListener('pointerleave', onLeave)
      // 触屏没有 hover：点柜面直接开合
      root.addEventListener('click', () => {
        if (state.drag) return
        setOpen(!state.open)
      })

      /* —— 拖动：按住戒指跟着指针走，松手按轨迹速度抛出去 —— */
      const samples = []
      const hookDoc = (type, fn, opts) => {
        try { document.addEventListener(type, fn, opts) } catch { /* 忽略 */ }
      }
      const unhookDoc = (type, fn, opts) => {
        try { document.removeEventListener(type, fn, opts) } catch { /* 忽略 */ }
      }
      function onDragMove(event) {
        if (!state.drag) return
        const t = clock()
        samples.push({ x: event.clientX, y: event.clientY, t })
        while (samples.length > 12) samples.shift()
        const bounds = ringBounds(chatRect(), (() => {
          const c = composerRect()
          return c ? { left: c.x, top: c.y, right: c.x + c.w, bottom: c.y + c.h } : null
        })(), viewport())
        const want = {
          x: event.clientX - state.drag.dx,
          y: event.clientY - state.drag.dy,
        }
        state.pos = {
          x: Math.min(Math.max(want.x, bounds.left), Math.max(bounds.left, bounds.right - size.w)),
          y: Math.min(Math.max(want.y, bounds.top), Math.max(bounds.top, bounds.bottom - size.h)),
          vx: 0,
          vy: 0,
          rest: false,
        }
        // 拖到抽屉附近就把抽屉拉开：不然戒指永远放不进去
        const near = state.geom && pointInBox(
          { left: state.geom.left - 18, right: state.geom.left + state.geom.width + 18, top: state.geom.top - 26, bottom: state.geom.bottom + 10 },
          event.clientX, event.clientY, 0,
        )
        if (near) { cancelClose(); setOpen(true) }
        paintRing()
      }
      function endDrag() {
        if (!state.drag) return
        const thrown = ringThrow(samples, RING_PHYS.maxSpeed)
        state.drag = null
        ringEl.removeAttribute('data-dragging')
        ringEl.style.pointerEvents = ''
        state.pos = { ...state.pos, vx: thrown.vx, vy: thrown.vy, rest: false }
        samples.length = 0
        unhookDoc('pointermove', onDragMove)
        unhookDoc('pointerup', endDrag)
        unhookDoc('pointercancel', endDrag)
        wake()
        scheduleClose()
        reportDiag('ring', 'drop')
      }
      function beginDrag(event) {
        if (state.mode !== 'out') return
        cancelClose()
        state.drag = {
          dx: event.clientX - state.pos.x,
          dy: event.clientY - state.pos.y,
        }
        samples.length = 0
        samples.push({ x: event.clientX, y: event.clientY, t: clock() })
        state.pos = { ...state.pos, vx: 0, vy: 0, rest: false }
        ringEl.setAttribute('data-dragging', 'true')
        try { ringEl.style.pointerEvents = 'none' } catch { /* 忽略 */ }
        hookDoc('pointermove', onDragMove)
        hookDoc('pointerup', endDrag)
        hookDoc('pointercancel', endDrag)
        if (typeof event.preventDefault === 'function') event.preventDefault()
        try { if (ringEl.setPointerCapture) ringEl.setPointerCapture(event.pointerId) } catch { /* 忽略 */ }
        wake()
      }
      ringEl.addEventListener('pointerdown', beginDrag)

      /* 抽屉里躺着戒指时，按一下内腔把它拿出来（放到对话区中间偏上） */
      cavity.addEventListener('pointerdown', (event) => {
        if (state.mode !== 'stored') return
        if (typeof event.preventDefault === 'function') event.preventDefault()
        takeRing(event.clientX, event.clientY - 40)
        beginDrag(event)
      })

      /* —— 窗口动了就重算：抽屉的高度跟着输入框走，不能缓存 —— */
      const onWin = () => wake()
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('resize', onWin)
        window.addEventListener('scroll', onWin, true)
      }

      // 初始状态：上次收在抽屉里就还收着，上次掉在外面就摆回中间
      const saved = readStore(RING_KEY)
      if (saved === 'out') {
        state.mode = 'out'
        state.open = false
        state.geom = drawerGeom(composerRect(), false, viewport())
        paintMode()
        takeRing()
      } else {
        state.mode = 'stored'
        state.geom = drawerGeom(composerRect(), false, viewport())
        paintMode()
        paintDrawer()
      }
      wake()

      ringStage = {
        state,
        get mode() { return state.mode },
        setOpen,
        takeRing,
        storeRing,
        geom: () => state.geom,
        /* 「现在到底在不在化け」= 戒指在外 **且** 当前人设不在豁免名单里。
         * 只看 moji.on 会把「戒指在外但说话的是普利凯特」也算成在化け。 */
        mojibake: () => {
          if (!moji || !moji.on) return false
          try {
            const item = typeof currentFace === 'function' ? currentFace() : null
            return !keepSane(item && item.name)
          } catch {
            return true
          }
        },
        mojibakeCount: () => (moji ? moji.count() : 0),
        syncMojibake: () => { if (moji) moji.sync() },
        capture: () => ({ mode: state.mode, open: state.open, x: Math.round(state.pos.x), y: Math.round(state.pos.y) }),
        dispose() {
          alive = false
          cancelClose()
          if (raf) cancelFrame(raf)
          raf = 0
          if (moji) { try { moji.dispose() } catch { /* 已经拆过 */ } }
          unhookDoc('pointermove', onDragMove)
          unhookDoc('pointerup', endDrag)
          unhookDoc('pointercancel', endDrag)
          if (typeof window !== 'undefined' && window.removeEventListener) {
            window.removeEventListener('resize', onWin)
            window.removeEventListener('scroll', onWin, true)
          }
          for (const node of [root, ringEl]) {
            if (node && node.parentNode) node.parentNode.removeChild(node)
          }
          const docEl = document.documentElement
          if (docEl) docEl.removeAttribute('data-dsbs-ring-mode')
          ringStage = null
        },
      }
      return ringStage
    }

    /* ── 插件对象 ─────────────────────────────────────────────────────── */
    return {
      inject: ['slots'],
      apply(ctx) {
        reportDiag('apply-stage', 'start')

        /* 0) 全局快捷键：Ctrl+Shift+B 开关旁注浮窗 */
        ctx.effect(() => {
          if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return () => {}
          const onKey = (event) => {
            if (!recapHotkeyMatches(event)) return
            if (typeof event.preventDefault === 'function') event.preventDefault()
            toggleRecapByHotkey()
          }
          document.addEventListener('keydown', onKey, true)
          return () => {
            try { document.removeEventListener('keydown', onKey, true) } catch { /* 已摘掉 */ }
          }
        }, `${PKG}: hotkey`)

        /* 1) 样式表：跟着插件生命周期装卸 */
        ctx.effect(() => {
          const removeCss = insertCss(CSS + RECAP_CSS)
          return () => { try { removeCss() } catch { /* 已移除 */ } }
        }, `${PKG}: styles`)
        reportDiag('apply-stage', 'styles')

        /* 点评浮窗：偏好从本地读，卸载时把节点摘掉 */
        recapSettings = loadRecapSettings()
      /* 第一次用的人往往找不到入口：首启时让胶囊闪三下（只提示一次） */
      ctx.effect(() => {
        if (recapSettings.placed || readStore('dsh-blacksouls:recap-hint') === '1') return () => {}
        const timer = setTimeout(() => {
          const chip = document.querySelector('[data-dsbs-recap-open]')
          if (!chip) return
          chip.setAttribute('data-dsbs-hint', '')
          writeStore('dsh-blacksouls:recap-hint', '1')
          setTimeout(() => chip.removeAttribute('data-dsbs-hint'), 6000)
        }, 2500)
        return () => clearTimeout(timer)
      }, 'dsh-blacksouls: recap hint')
        /* 客户端报错也要进账：宿主吞掉异常时，日志里只剩「什么都没发生」 */
        ctx.effect(() => {
          if (typeof window === 'undefined' || !window.addEventListener) return () => {}
          const fromError = (event) => {
            const err = event && event.error
            reportDiag('client-error', {
              kind: 'error',
              message: String((err && err.message) || (event && event.message) || 'unknown'),
              stack: String((err && err.stack) || '').split('\n').slice(0, 4).join(' | '),
            })
          }
          const fromReject = (event) => {
            const reason = event && event.reason
            reportDiag('client-error', {
              kind: 'rejection',
              message: String((reason && reason.message) || reason || 'unknown'),
              stack: String((reason && reason.stack) || '').split('\n').slice(0, 4).join(' | '),
            })
          }
          window.addEventListener('error', fromError)
          window.addEventListener('unhandledrejection', fromReject)
          return () => {
            try { window.removeEventListener('error', fromError) } catch { /* 摘不掉算了 */ }
            try { window.removeEventListener('unhandledrejection', fromReject) } catch { /* 摘不掉算了 */ }
          }
        }, `${PKG}: error hook`)
        reportDiag('apply-stage', 'errhook')
        if (typeof setTimeout === 'function') setTimeout(() => reportDiag('apply', 'mounted'), 1500)
        /* 现场体检：会话是异步挂上来的，所以打两条（1.5s 与 6s） */
        if (typeof setTimeout === 'function') {
          setTimeout(() => reportDiag('audit', auditDom()), 1500)
          setTimeout(() => reportDiag('audit', auditDom()), 6000)
        }
        ctx.effect(() => () => { try { disposeRecap() } catch { /* 已卸载 */ } }, `${PKG}: recap`)

        /* 2) 全局配色层 */
        const theme = service(ctx, 'theme')
        let disposeLayer = null

        /** 应用一套皮肤。同 source 再次调用会整体替换该层，切换不必先 dispose。 */
        function applySkin(id) {
          const key = SKINS[id] ? id : DEFAULT_SKIN
          /* 深色牌背面的 token 钉桩是按皮肤分规则的（见 DARK_FACE_SKIN_CSS），
           * 所以这里必须把当前皮肤写到 <html> 上，否则钉桩对不上皮肤。 */
          try {
            const doc = document.documentElement
            if (doc && doc.getAttribute('data-dsbs-skin') !== key) doc.setAttribute('data-dsbs-skin', key)
          } catch { /* 忽略 */ }
          if (!theme || typeof theme.overrideTokens !== 'function') return
          try {
            disposeLayer = theme.overrideTokens(PKG, SKINS[key])
          } catch (error) {
            console.warn(`[${PKG}] overrideTokens 失败：${error && error.message ? error.message : error}`)
          }
        }

        /* 亮暗方案：聊天流的墨色跟着宿主的底色走。
           能拿到 theme 快照就用它的 colorScheme；拿不到就退回"量一下 body 背景亮度"。 */
        function detectScheme() {
          try {
            const snap = theme && typeof theme.getTheme === 'function' ? theme.getTheme() : null
            if (snap && (snap.colorScheme === 'light' || snap.colorScheme === 'dark')) return snap.colorScheme
          } catch { /* 快照拿不到，走亮度兜底 */ }
          try {
            const raw = window.getComputedStyle(document.body).backgroundColor || ''
            const m = raw.match(/rgba?\(([^)]+)\)/u)
            if (m) {
              const [r, g, b, a = '1'] = m[1].split(',').map((v) => parseFloat(v))
              if (Number(a) < 0.2) return 'dark'
              const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
              return luma > 0.55 ? 'light' : 'dark'
            }
          } catch { /* 兜底也失败就按暗色 */ }
          return 'dark'
        }
        function syncScheme() {
          const root = document.documentElement
          if (!root) return
          root.setAttribute('data-dsbs-scheme', detectScheme())
        }
        ctx.effect(() => {
          syncScheme()
          let off = null
          if (typeof ctx.on === 'function') {
            try { off = ctx.on('theme/change', syncScheme) } catch { off = null }
          }
          // 兜底：切主题未必发事件，隔两秒对一次（拿不到 timer 服务就用原生定时器）
          const timerService = typeof ctx.get === 'function' ? ctx.get('timer') : null
          let stopTimer = null
          if (timerService && typeof timerService.interval === 'function') {
            try {
              const handle = timerService.interval(syncScheme, 2000)
              stopTimer = () => {
                try {
                  if (typeof handle === 'function') handle()
                  else if (handle && typeof handle.dispose === 'function') handle.dispose()
                } catch { /* 随便 */ }
              }
            } catch { stopTimer = null }
          }
          if (!stopTimer) {
            const handle = setInterval(syncScheme, 2000)
            stopTimer = () => clearInterval(handle)
          }
          /* 心跳：每 60 秒一条极简记录，用来判断浏览器半区是否还活着、跑的是哪一版 */
          try { startBeat(timerService) } catch { /* 心跳起不来不影响功能 */ }
        reportDiag('apply-stage', 'beat')
          return () => {
            try { stopBeat() } catch { /* 停不掉也不算错 */ }
            if (typeof off === 'function') {
              try { off() } catch { /* 随便 */ }
            }
            if (stopTimer) stopTimer()
            const host = document.documentElement
            if (host) host.removeAttribute('data-dsbs-scheme')
          }
        })

        ctx.effect(() => {
          applySkin(runtime.skin)
          return () => {
            if (disposeLayer) {
              try { disposeLayer() } catch { /* 层已被替换 */ }
              disposeLayer = null
            }
          }
        }, `${PKG}: theme layer`)

        /* 左右侧边栏上牌背皮肤（含全屏与分栏） */
        ctx.effect(() => {
          const stop = markSidebars()
          return () => { try { stop() } catch { /* 卸载失败忽略 */ } }
        }, `${PKG}: panes`)

        /** 切皮肤：状态 → 主题层 → 本地偏好，三处一起动。 */
        function pickSkin(id) {
          if (!SKINS[id]) return
          runtime.skin = id
          applySkin(id)
          storeSkin(id)
          notify()
        }

        /* 3) 文案字典 */
        const locale = service(ctx, 'locale')
        ctx.effect(() => {
          if (!locale || typeof locale.register !== 'function') return () => {}
          const disposers = []
          for (const id of Object.keys(TEXT)) {
            try {
              disposers.push(locale.register(NS, id, TEXT[id]))
            } catch (error) {
              console.warn(`[${PKG}] locale.register(${id}) 失败：${error && error.message ? error.message : error}`)
            }
          }
          return () => {
            for (const dispose of disposers) {
              try { dispose() } catch { /* 已移除 */ }
            }
          }
        }, `${PKG}: locale dictionaries`)

        /** 已绑定的翻译函数（locale 服务不可用时为 null）。 */
        let bound = null
        if (locale && typeof locale.bind === 'function') {
          try { bound = locale.bind(NS) } catch { bound = null }
        }

        /** 当前活动语言 id。 */
        function activeLocale() {
          try {
            const snapshot = locale && typeof locale.getLocale === 'function' ? locale.getLocale() : null
            return snapshot && snapshot.active ? snapshot.active : 'zh'
          } catch {
            return 'zh'
          }
        }

        /** 取文案：先走 locale 服务，取不到再退回本文件的表，最后退回 key。 */
        function t(key) {
          if (bound) {
            try {
              const value = bound(key)
              if (typeof value === 'string' && value && value !== key) return value
            } catch { /* 落到下面的表 */ }
          }
          const table = TEXT[activeLocale()] || TEXT.zh
          return table[key] || key
        }

        /** 订阅语言切换；服务不在就没有变化可订阅。 */
        function onLocale(fn) {
          if (locale && typeof locale.subscribe === 'function') {
            try { return locale.subscribe(fn) } catch { /* 退回空订阅 */ }
          }
          return () => {}
        }

        /* 3.5) 头像：默认选择 + 整份素材清单 + 对外接入点 */
        // 面板与外部来源都要翻译，这里把 apply 作用域里的 t 交给模块级的 translate。
        translate = t
        republishFaces()
        panesEnabled = readStore(PANES_KEY) !== 'off'
        runtime.portrait = resolvePortraitId(readStoredPortrait(), BUILTIN_FACES.map((item) => item.id))
        || (BUILTIN_FACES[0] ? BUILTIN_FACES[0].id : null)

        ctx.effect(() => {
          /**
           * 对外接入点。**这是给别的插件/脚本用的稳定面**：
           * 只增不改名，破坏性变更一律换 apiVersion。
           */
          const api = {
            version: VERSION,
            apiVersion: API_VERSION,

            /* —— 头像 —— */
            /** 全部头像（含来源信息）。 */
            list: () => faceGroups().reduce((acc, group) => acc.concat(
              group.items.map((face) => ({ ...face, source: group.id, sourceLabel: group.label }))), []),
            /** 当前头像。 */
            current: () => {
              const face = currentFace()
              return face ? { ...face } : null
            },
            /** 切换头像；返回是否成功。 */
            set: (id) => setPortrait(id),
            /** 已登记来源的摘要（不含 items，避免大对象外泄）。 */
            sources: () => faceGroups().map((group) => ({
              id: group.id,
              label: group.label,
              count: group.items.length,
            })),
            /** 外部来源接入：{ id, label, items: [{ id, label, src }] } → 注销函数。 */
            registerSource,
            /** 按 id 摘除外部来源；返回是否摘掉了。 */
            unregisterSource,
            /** 打开选择面板。 */
            open: openPicker,
            /** 关掉选择面板（没开时安全）。 */
            close: closePicker,

            /* —— 点评浮窗 —— */
            /** 打开旁注浮窗，立刻对当前对话求一段点评。 */
            recap: () => openRecap(),
            /** 关掉旁注浮窗。 */
            closeRecap: () => closeRecap(),

            /* —— 皮肤 —— */
            /** 当前皮肤 id。 */
            skin: () => runtime.skin,
            /** 全部皮肤 id（含内置与 Host 声明的）。 */
            skins: () => availableSkins(),
            /** 切皮肤；未知 id 返回 false。 */
            setSkin: (id) => {
              if (!SKINS[id]) return false
              pickSkin(id)
              return true
            },

            /* —— 人设注入（Host 端开关）—— */
            /** 人设注入是否开着。 */
            persona: () => personaEnabled,
            /**
             * 开关人设注入：把当前选中的人物写进系统提示词。
             * 返回 Promise<boolean>，true 表示 Host 确认生效。
             */
            setPersona: async (on) => {
              const want = on !== false
              personaEnabled = want
              try { writeStore(PERSONA_KEY, want ? 'on' : 'off') } catch { /* 存不下就只影响本次 */ }
              const applied = await publishPersona(want)
              if (applied === undefined) return false
              const next = Boolean(applied && applied.persona && applied.persona.enabled)
              personaEnabled = next
              return Boolean(applied && applied.applied)
            },

            /* —— 侧边栏换肤开关（逃生阀）—— */
            /** 侧边栏换肤是否开着。 */
            panes: () => panesEnabled,
            /** 开关侧边栏换肤；返回新的状态。关掉会立刻撤掉左右栏的牌背。 */
            font: () => ({
      configured: Boolean(document.documentElement && document.documentElement.style.getPropertyValue('--dsbs-font')),
      family: lastFont ? lastFont.family : null,
      file: lastFont ? lastFont.file : null,
      applied: Boolean(document.documentElement && document.documentElement.hasAttribute('data-dsbs-font-app')),
    }),
    setFontApp: (on) => {
      const root = document.documentElement
      if (!root) return false
      if (on && !root.style.getPropertyValue('--dsbs-font')) return false
      if (on) root.setAttribute('data-dsbs-font-app', '')
      else root.removeAttribute('data-dsbs-font-app')
      writeStore(FONT_APP_KEY, on ? 'on' : 'off')
      return true
    },
    setPanes: (on) => {
              panesEnabled = on !== false
              try { writeStore(PANES_KEY, panesEnabled ? 'on' : 'off') } catch { /* 存不下就只影响本次 */ }
              panesRefresh()
              return panesEnabled
            },

            /* —— 木抽屉与戒指（第 204 轮）—— */
            /** 现在戒指在哪：`stored` 收在抽屉里 / `out` 掉在外面，附带抽屉开合与坐标。 */
            ringState: () => (ringStage ? ringStage.capture() : { mode: 'stored', open: false, x: 0, y: 0 }),
            /** 把戒指拿出来丢在 (x,y)（视口坐标，省略就放中间）。 */
            takeRing: (x, y) => (ringStage ? ringStage.takeRing(x, y) : false),
            /** 把戒指收回抽屉（会顺手关掉那个占位效果）。 */
            storeRing: () => (ringStage ? ringStage.storeRing() : false),
            /** 手动拉开/收起抽屉；不传参就当开关用。 */
            drawer: (open) => (ringStage ? ringStage.setOpen(typeof open === 'boolean' ? open : !ringStage.state.open) : false),
            /** 浮窗现在是不是在说乱码（戒指在外且当前人设不在豁免名单里）。 */
            garbled: () => Boolean(ringStage && ringStage.mojibake()),
            /** 换人设后手动重算一次乱码（正常路径已经在 setPortrait 里自动做了）。 */
            resyncMojibake: () => (ringStage ? ringStage.syncMojibake() : false),

            /* —— 变更订阅 —— */
            /** 订阅任意状态变化（头像/皮肤）；返回退订函数。 */
            onChange: (fn) => (typeof fn === 'function' ? subscribe(() => fn({
              portrait: api.current(),
              skin: runtime.skin,
            })) : () => {}),
          }
          window.dshBlackSouls = api
          return () => {
            closePicker()
            if (window.dshBlackSouls === api) {
              try { delete window.dshBlackSouls } catch { window.dshBlackSouls = undefined }
            }
          }
        }, `${PKG}: portrait api`)

        ctx.effect(() => {
          let cancelled = false
          fetch(FACE_MANIFEST_URL, { cache: 'no-store' })
            .then((response) => { noteHost(response.ok); return response.ok ? response.json() : null })
            .then((data) => {
              if (cancelled || !data || !Array.isArray(data.portraits)) return
              // 按组补进 hostByGroup；和内联重名的（角色都已在包里）跳过
              const known = new Set()
              for (const group of FACE_GROUPS) {
                for (const item of builtinByGroup[group]) known.add(item.label)
              }
              for (const group of FACE_GROUPS) hostByGroup[group] = []
              for (const p of data.portraits) {
                const group = groupOf(p.tier)
                const label = typeof p.name === 'string' && p.name ? p.name : String(p.id)
                if (known.has(label)) continue
                hostByGroup[group].push({
                  id: 'g' + String(p.id),
                  src: FACE_BASE + String(p.src || `${p.id}.png`),
                  label,
                  hint: group,
                })
              }
              republishFaces()
              const all = []
              for (const group of FACE_GROUPS) all.push(...builtinByGroup[group])
              if (!findFace(runtime.portrait) && all.length > 0) {
                // 上次选的那个头像这次不在了（改名/删条/换了素材）：退回第一个并落盘，
                // 否则每次刷新都会拿着一个不存在的 id 到处找。
                runtime.portrait = all[0].id
                storePortrait(runtime.portrait)
              }
              notify()
            })
            .catch(() => { noteHost(false) /* Host 路由不在时只留内联头像 */ })
          return () => { cancelled = true }
        }, `${PKG}: face manifest`)
        reportDiag('apply-stage', 'faces')

        /* 3.9) 兜住 React 的 console.error：渲染期异常不会触发 window.onerror */
        ctx.effect(() => {
          if (typeof console === 'undefined' || typeof console.error !== 'function') return () => {}
          const original = console.error
          console.error = function patchedConsoleError(...args) {
            try {
              const text = args.map((item) => String((item && item.message) || item)).join(' ').slice(0, 300)
              if (text) reportDiag('console-error', text)
            } catch { /* 记不下来也不能挡住原逻辑 */ }
            return original.apply(console, args)
          }
          return () => { console.error = original }
        }, `${PKG}: console hook`)
        reportDiag('apply-stage', 'consolehook')

        /* 3.95) 木抽屉与「普利凯特的戒指」：body 级浮层，跟皮肤无关，单独起一段 */
        ctx.effect(() => {
          let stage = null
          try {
            stage = startRingStage()
          } catch (err) {
            reportDiag('ring-error', String((err && err.message) || err).slice(0, 200))
          }
          return () => {
            try { if (stage) stage.dispose() } catch { /* 拆不掉也不该挡住卸载 */ }
          }
        }, `${PKG}: ring drawer`)
        reportDiag('apply-stage', 'ring-drawer')

        reportDiag('apply-stage', 'before-slot')

        /* 4) 装饰带 */
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'blacksouls',
          order: 60,
          label: () => t('title'),
        }, () => h(Ornament, { t, onPick: pickSkin, onLocale })))
        reportDiag('apply-stage', 'after-slot')
        reportDiag('apply-stage', 'end')

        /* 5) 读 Host 设置（读不到就用本地默认，不影响外观）*/
        ctx.effect(() => {
          let cancelled = false
          const stored = readStoredSkin()

          fetch(CONFIG_URL, { headers: { accept: 'application/json' }, cache: 'no-store' })
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => {
              if (cancelled || !data || typeof data !== 'object') return
              if (typeof data.showSkins === 'boolean') runtime.showSkins = data.showSkins
              const skew = versionSkew(VERSION, data.version)
              if (skew.skew && skew.text !== hostSkew) {
                hostSkew = skew.text
                // 一页面只报一次，不把 _diag.log 刷成海
                reportDiag('skew', hostSkew)
              }
              applySkewBadge()
              // 人设开关以 Host 为准；Host 没报就沿用本地镜像
              if (data.persona && typeof data.persona.enabled === 'boolean') {
                personaEnabled = data.persona.enabled
              }

              if (data.personaMeta && typeof data.personaMeta === 'object') {
                const nextMeta = Object.create(null)
                for (const [name, info] of Object.entries(data.personaMeta)) {
                  if (info && typeof info === 'object') {
                    const card = {
                      title: typeof info.title === 'string' ? info.title : '',
                      confidence: typeof info.confidence === 'string' ? info.confidence : 'medium',
                    }
                    // 人物志参考：只有 Host 真报了集数才算
                    if (info.ref && Number.isFinite(Number(info.ref.episode)) && Number(info.ref.episode) > 0) {
                      card.ref = {
                        episode: Number(info.ref.episode),
                        title: typeof info.ref.title === 'string' ? info.ref.title : '',
                        url: typeof info.ref.url === 'string' ? info.ref.url : '',
                      }
                    }
                    nextMeta[name] = card
                  }
                }
                personaMeta = nextMeta
              }

              if (Array.isArray(data.refsOrphans)) {
                refsOrphans = refOnlyItems(data.refsOrphans)
              }

              repairNote = repairSummary(data.repairs)
              syncRepairNote()

              if (data.lineCounts && typeof data.lineCounts === 'object') {
                const next = {}
                for (const [name, info] of Object.entries(data.lineCounts)) {
                  if (info && typeof info.lines === 'number') {
                    next[name] = { lines: info.lines, thin: Boolean(info.thin) }
                  }
                }
                lineCounts = next
                republishFaces()
              }

              // 名字 → 身份一句话，选择面板悬停时显示
              adoptHostSources(data.sources)

              if (data.personaTitles && typeof data.personaTitles === 'object') {
                const next = {}
                for (const [name, title] of Object.entries(data.personaTitles)) {
                  if (typeof title === 'string' && title) next[name] = title
                }
                personaTitles = next
                invalidateIndex()
                republishFaces()
              }

              // Host 是皮肤清单的权威来源：它不认识的皮肤不往按钮上摆，
              // 免得点下去 applySkin 退化成默认皮肤、看起来像"按钮没反应"。
              if (Array.isArray(data.skins)) {
                const known = data.skins.filter((id) => typeof id === 'string' && SKINS[id])
                if (known.length > 0) hostSkins = known
              }

              // 本地手动选过的优先；否则用 patch 里配的皮肤
              if (!stored && typeof data.skin === 'string' && SKINS[data.skin] && data.skin !== runtime.skin) {
                runtime.skin = data.skin
                applySkin(data.skin)
              }
              // 上次选的皮肤这次被 Host 摘掉了：退回默认，别留一个不存在的 id
              if (!availableSkins().includes(runtime.skin)) {
                pickSkin(availableSkins()[0] || DEFAULT_SKIN)
              }

              // 字体：Host 配了 fontFile 才挂，没配就把我们挂过的那层撤掉
              applyFont(data.font ? { ...data.font, rev: data.rev } : null)
              notify()
            })
            .catch(() => { /* Host 路由不在（非 Web profile）时保持默认 */ })

          return () => { cancelled = true }
        }, `${PKG}: read host config`)
      },
    }
  },
})
