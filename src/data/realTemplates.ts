import type { StoreTemplate, TemplateSlotSpec } from '../types/storeListing';

export const STUDIO_ASSETS = {
  gamePopout: '/src/assets/images/template_game_popout_1797639904871.jpg',
  editorialAi: '/src/assets/images/template_editorial_ai_1797639905592.jpg',
  featureGraphic: '/src/assets/images/template_feature_graphic_1797639906157.jpg',
  darkPro: '/src/assets/images/template_dark_pro_1797639908090.jpg',
  demoAppIcon: '/src/assets/images/demo_app_icon_1797639907572.jpg',
};

function makeSlot(spec: TemplateSlotSpec): TemplateSlotSpec {
  return spec;
}

export const REAL_BENCHMARK_TEMPLATES: StoreTemplate[] = [
  // =========================================================
  // TOP 7 GAMES (头部爆款游戏 — 含拧螺丝同品类冠军 Screw Jam)
  // =========================================================
  {
    id: 'tpl_screw_jam_benchmark',
    name: 'Screw Jam · 拧螺丝同品类冠军模板',
    nameEn: 'Screw Jam · #1 Screw Puzzle Benchmark',
    sourceAppName: 'Screw Jam (Rollic Games)',
    appleAppId: '6471490579',
    googlePlayPackageId: 'com.rollic.screwjam',
    storeRank: {
      en: 'App Store #1 Screw Puzzle · ★ 4.6 (48K+ ratings)',
      zh: 'App Store 拧螺丝同品类冠军 · ★ 4.6（4.8 万好评）',
    },
    category: '休闲益智游戏',
    sector: 'game',
    track: 'game_popout',
    palette: ['#2563EB', '#38BDF8', '#F43F5E', '#A855F7', '#F8FAFC'],
    backdropCss: 'linear-gradient(160deg, #1D4ED8 0%, #38BDF8 58%, #F8FAFC 100%)',
    copyStrategy: {
      titleFormula: {
        en: 'Pure 2-word genre-defining name ("Screw Jam") — captures exact core search intent',
        zh: '2 词直击品类核心词（Screw Jam），精准吃透“拧螺丝 / 消除收纳”搜索流量',
      },
      firstThreeLinesStrategy: {
        en: 'Leads immediately with tactile action ("unscrewing puzzles and sorting colorful screws, pins, and nuts") so players feel the mechanic instantly.',
        zh: '前三行直接描绘“拧下彩色螺丝、按色分类收纳、解开层叠机关”的动作手感，零废话。',
      },
      whyThisCopyWorks: {
        en: 'Screw-puzzle players look for immediate visual clarity and tactile satisfaction. Full-bleed oversized boards + bold bottom riveted banner maximize 20% thumbnail readability.',
        zh: '拧螺丝玩家极度看重“板子够大、螺丝颜色一眼分清、收纳逻辑秒懂”，满屏无框放大 + 底部铆钉大字条在搜索缩略图下转化率极高。',
      },
    },
    backdropSpec: {
      en: 'Full-bleed clean bright gameplay canvas with zero outer phone frame, anchored by a bold tilted blue riveted ribbon at the bottom',
      zh: '无手机外框满屏实机直出（极净浅底托起高饱和彩色螺丝与多层板），底部压高饱和斜切铆钉蓝条放超大白字',
    },
    compositionSpec: {
      en: 'Full-bleed 82% oversized gameplay board (tightly cropped between color boxes & puzzle) · bottom 18% tilted blue riveted banner with 2–3 word ALL-CAPS punchy hook',
      zh: '上方 82% 满画幅超大实机棋盘（裁掉多余空白，让收纳盒与螺丝板紧凑呼应）· 底部 18% 斜切铆钉亮蓝横幅配 2–3 词超大白字',
    },
    playFeatureSpec: {
      en: 'Layered colorful acrylic/cookie boards with gleaming screws on left & right thirds, clean bright center for play button',
      zh: '左右双侧高饱和多层彩板与立体螺丝集群，正中央留白避让播放按钮，绝无手机黑框',
    },
    slotBlueprints: [
      makeSlot({
        slot: 1,
        role: { en: 'Slot 1 · Core Color-Match Hook', zh: '第 1 张 · 满屏拧螺丝核心爽点' },
        whatItShows: {
          en: 'Full-bleed dense colorful layered boards + top color toolbox + bold bottom riveted ribbon "MATCH THE SCREWS!"',
          zh: '无外框满屏多层彩色螺丝板 + 顶部彩色收纳盒 + 底部斜切蓝条大字「MATCH THE SCREWS!」',
        },
        compositionGuide: {
          en: 'NO phone frame! Crop tightly so the top color boxes sit cleanly at top 14%, the dense multi-layer heart/cookie puzzle fills center 68% at huge scale, and a tilted cobalt-blue banner with 2 silver screws anchors the bottom 18%.',
          zh: '彻底去掉外层手机白框！紧裁画面：顶部 14% 放彩色收纳盒与 5 孔位、中部 68% 放超大满盈的多层糖霜饼干螺丝板（消除盒与板之间的大块空白）、底部 18% 压斜切高对比横幅（左右两颗立体螺丝铆钉）放超大粗白字。',
        },
        whyThisWorks: {
          en: 'Eliminating the outer frame makes every screw and color box 40% larger in Apple Search 3-up, creating instant visual punch and 0.5-second mechanic recognition.',
          zh: '去掉外层缩小的手机框后，饼干板和彩色螺丝在搜索三联图里直接放大 40%，颜色反差更炸眼，0.5 秒看懂“按色拧螺丝进盒子”。',
        },
        replicationSteps: {
          en: '1) Use a rich Level 2+ dense board (not sparse Level 1). 2) Crop out empty middle gap so boxes + board feel tight. 3) Put 1–2 screws mid-flight into a matching box + bottom riveted banner.',
          zh: '1）选元素饱满的 Level 2+ 复杂多层板（别用空旷的 Level 1）；2）收紧收纳盒与饼干板之间的空白，让板子放大占满中景；3）让 1–2 颗螺丝处于“飞入同色收纳盒”的动态瞬间，底部配高饱和主题色铆钉大字条。',
        },
        headlineFormula: { en: 'MATCH THE SCREWS!', zh: '拧下螺丝 按色消除' },
        promptHint: 'Full-bleed frameless colorful layered 3D cookie/acrylic screw puzzle board occupying 80% of canvas, top color sorting boxes with glowing screws flying in, bold tilted vibrant blue riveted banner at bottom, zero phone bezel.',
        framing: 'hero_popout',
      }),
      makeSlot({
        slot: 2,
        role: { en: 'Slot 2 · Fun Shaped Board + Action Cue', zh: '第 2 张 · 创意造型关卡 + 互动手势' },
        whatItShows: {
          en: 'Recognizable playful shaped puzzle (character/cake/animal) + white tap-hand cue + "CLEAR THE BOARD!"',
          zh: '强辨识度趣味造型板（甜品/萌宠/卡通轮廓）+ 互动点击手势 +「CLEAR THE BOARD!」',
        },
        compositionGuide: {
          en: 'Full-bleed iconic shaped layered board centered huge, with a playful pointer hand hovering near a key screw so the viewer immediately imagines tapping it.',
          zh: '满屏居中展示一张强辨识度的创意造型多层饼干板（如奶油蛋糕/小熊/爱心），在关键螺丝旁加清晰轻触手势或掉落残影，引导玩家脑补点击操作。',
        },
        whyThisWorks: {
          en: 'A recognizable cute/funny shape (vs generic rectangles) sparks curiosity and proves levels are handcrafted and charming—plus the hand cursor triggers tactile urge.',
          zh: '比起普通几何方块，创意卡通/甜品造型板在搜索页极具记忆点；配合点击手势和微倾掉落的饼干层，瞬间激发“好想点一下”的冲动。',
        },
        replicationSteps: {
          en: '1) Pick your cutest shaped cookie level (heart/cloud/cake) mid-clear with 1 cookie tilted & dropping. 2) Add a clean tap cue and 1–2 screws already sorted in top boxes.',
          zh: '1）选造型最可爱的饼干关卡，截取一块饼干正倾斜脱落的局中态；2）顶部收纳盒不要全空（已装入 1–2 颗螺丝），让画面有“正在爽快通关”的临场感。',
        },
        headlineFormula: { en: 'CLEAR THE BOARD!', zh: '层层剥离 顺滑掉落' },
        promptHint: 'Full-bleed cute shaped layered pastel cookie screw puzzle with one frosted layer tilting and dropping off, glowing tap cue on colorful screw, vivid bottom riveted banner.',
        framing: 'core_ui',
      }),
      makeSlot({
        slot: 3,
        role: { en: 'Slot 3 · Tricky Mechanics & Depth', zh: '第 3 张 · 进阶机关与策略深度' },
        whatItShows: {
          en: 'Challenging multi-layer board with chains, locks, or ice/chocolate obstacles + partially filled buffer holes + "CHALLENGE YOURSELF!"',
          zh: '高密度复杂叠层/特殊机关（锁链、糖霜冰层、隐藏螺丝）+ 已部分填满的暂存孔 +「CHALLENGE YOURSELF!」',
        },
        compositionGuide: {
          en: 'High-density board showing 3+ stacked layers with distinct special obstacles, and 3 of the 5 buffer holes already filled to create subtle strategic tension.',
          zh: '展示 3 层以上高密度叠板与特殊障碍机关，上方 5 个暂存孔已占 3 个，制造“再拧错一步就卡住”的策略张力，底部压高对比标语条。',
        },
        whyThisWorks: {
          en: 'Slot 3 is the final card in Search 3-up. Showing genuine brain-teaser depth convinces puzzle fans this isn’t a mindless baby game.',
          zh: '第 3 张是搜索三联图最后一格：展示高难度叠层与暂存孔博弈，向益智核心玩家证明“够烧脑、耐玩不无聊”。',
        },
        replicationSteps: {
          en: '1) Show a rich mid-to-late level with dense overlapping cookie layers or special blockers. 2) Show 2–3 buffer holes occupied so the puzzle stakes feel real.',
          zh: '1）选一关层次最密集的中后期关卡（或展示 ScrewOut 特色「用螺丝拼 3D 像素画」的高完成度画面）；2）让暂存孔和收纳盒呈现真实局中进度。',
        },
        headlineFormula: { en: 'CHALLENGE YOURSELF!', zh: '巧思机关 烧脑进阶' },
        promptHint: 'Dense multi-layered complex colorful screw puzzle board with 3 buffer slots filled, glowing highlight on strategic screw, full-bleed bright commercial poster.',
        framing: 'depth_proof',
      }),
      makeSlot({
        slot: 4,
        role: { en: 'Slot 4 · Visual Booster Impact', zh: '第 4 张 · 强力道具破局特效' },
        whatItShows: {
          en: 'Oversized booster icon (Hammer/Melt Torch/Broom) actively smashing/melting a board with dramatic crack/spark VFX + callout bubble "USE BOOSTERS!"',
          zh: '放大道具本体（融化火炬/扫帚/加孔）正在直接融化/击碎饼干板的爆裂特效瞬间 + 漫画气泡 +「USE BOOSTERS!」',
        },
        compositionGuide: {
          en: 'Zoomed 1.25× onto the exact board being melted/cleared, with the Melt Torch / Broom prop oversized in action, golden sparks & melting frosting particles, and a punchy comic callout ("MELT ANY COOKIE!").',
          zh: '切忌只放静图加一行小字！将融化火炬（MELT）或魔法扫帚放大 1.5 倍直接压在饼干板上，做出金光火花/融化碎裂特效 + 醒目漫画气泡「MELT ANY COOKIE!」。',
        },
        whyThisWorks: {
          en: 'Action VFX proves the booster feels super gratifying—players immediately understand how boosters rescue them from tough jams.',
          zh: '视觉化的“砸碎/融化瞬间”比静态文字提示爽 10 倍，用户一眼看懂卡关时用道具清场有多解压。',
        },
        replicationSteps: {
          en: '1) Replace static Level 1 screenshot with a mid-action MELT / CLEAR VFX frame. 2) Enlarge the Torch/Broom icon right on the cookie with glowing melt/shatter effect and a bold comic pill.',
          zh: '1）换掉和第 2 张重复的 Level 1 静图；2）把火炬（MELT）放大直接作用在饼干上，叠加发光融化粒子与醒目漫画气泡。',
        },
        headlineFormula: { en: 'USE BOOSTERS!', zh: '强力道具 一键破局' },
        promptHint: 'Zoomed 1.25x dramatic puzzle booster action: glowing golden culinary torch melting a frosted cookie board into sparkling crumbs, bold comic callout badge, vibrant bottom riveted banner.',
        framing: 'zoom_card',
      }),
      makeSlot({
        slot: 5,
        role: { en: 'Slot 5 · Meta Reward & Completed Collection', zh: '第 5 张 · 局外收集与炫彩成品展示' },
        whatItShows: {
          en: 'Screws flying via a bold curved arrow into a nearly-completed 3D City / Pixel Art Gallery (80%+ unlocked, NEVER empty 0/12 locks!) + "BUILD YOUR CITY!"',
          zh: '彩色螺丝沿醒目弧形箭头源源不断飞入精美 3D 像素画/收藏馆（展示 80% 已解锁成品，绝不放 0/12 全是锁头！）',
        },
        compositionGuide: {
          en: 'Warm celebratory pastel-amber backdrop. Showcase ScrewOut’s unique differentiator: a gorgeous 85%-completed cute pixel-art masterpiece + 8–10 unlocked colorful art frames, with colorful screws streaming upward via a bold curved arrow.',
          zh: '用温暖有成就感的奶油金/粉橙渐变底：把 ScrewOut 最强差异化——「3D 糖果螺丝拼像素画」做到 85% 精美成品态，同时把图鉴展示为已解锁 9/12 副五彩画作，并用粗弧形箭头画出螺丝源源不断飞入画框的爽感。',
        },
        whyThisWorks: {
          en: 'Showing 0/12 LOCKED padlocks feels empty and grindy; showing a vibrant, nearly-finished masterpiece with screws pouring in proves rich long-term reward.',
          zh: '放满屏灰色 LOCKED 锁头会让玩家觉得“空荡荡、好肝”；展示流光溢彩的已解锁像素画成品 + 螺丝飞入填色，能瞬间拉满收集欲与留存预期！',
        },
        replicationSteps: {
          en: '1) NEVER show 0/12 locked grid. 2) Show 85%–100% completed colorful pixel art (e.g., cute cat/cupcake) with a big arrow of colorful screws flying into the frame.',
          zh: '1）彻底弃用 0/12 全是锁头的图鉴截图；2）展示完成度 85%–100% 的精美像素画（如萌猫/纸杯蛋糕），加彩色螺丝飞入画框的大箭头。',
        },
        headlineFormula: { en: 'CRAFT PIXEL ART!', zh: '收集螺丝 拼出像素画' },
        promptHint: 'Warm celebratory pastel peach-gold backdrop, gorgeous nearly completed cute 3D beaded pixel art cat in ornate frame with colorful candy screws streaming in via bold curved blue arrow, bottom riveted banner.',
        framing: 'depth_proof',
      }),
    ],
    typographyStyle: '极粗白字 + 底部斜切亮蓝铆钉横幅（2–3 词强动词，缩略图 1 秒必读）',
    layoutNotes: '彻底摒弃外层缩小手机框，满屏放大多层螺丝板 + 真实局中态 + 道具爆破特效 + 高完成度局外建造/像素画收集。',
    promptRecipe:
      'Screw Jam benchmark #1 commercial screw puzzle App Store poster, full-bleed frameless bright gameplay canvas with zero phone bezel, oversized layered colorful cookie/acrylic boards and glossy screws occupying 82% of canvas, active mid-game motion, anchored by a bold tilted vibrant blue riveted banner at the bottom',
    previewUrl: STUDIO_ASSETS.gamePopout,
  },

  {
    id: 'tpl_game_popout_vfx',
    name: 'Royal Match · 3D 破框连消模板',
    nameEn: 'Royal Match · 3D Pop-Out Puzzle',
    sourceAppName: 'Royal Match (Dream Games)',
    appleAppId: '1482155847',
    googlePlayPackageId: 'com.dreamgames.royalmatch',
    storeRank: {
      en: 'App Store & Play #1 Top-Grossing Puzzle · ★ 4.7',
      zh: 'App Store & Google Play 益智畅销榜 #1 · ★ 4.7',
    },
    category: '休闲益智游戏',
    sector: 'game',
    track: 'game_popout',
    palette: ['#0B1B4D', '#2563EB', '#F59E0B', '#10B981', '#F8FAFC'],
    backdropCss: 'linear-gradient(160deg, #091642 0%, #1D4ED8 58%, #0F172A 100%)',
    copyStrategy: {
      titleFormula: {
        en: 'Short 2-word memorable brand ("Royal Match") + crisp genre subtitle',
        zh: '2 词强记忆品牌名（Royal Match）+ 副标题直给核心玩法与无广告爽点',
      },
      firstThreeLinesStrategy: {
        en: 'Leads immediately with the fantasy ("King Robert needs your help") + zero-ad/offline promise.',
        zh: '前三行直接用“帮国王装饰城堡”建立情绪代入，并紧跟“100% 无广告、无需联网”打消下载顾虑。',
      },
      whyThisCopyWorks: {
        en: 'Casual puzzle players decide in <3 seconds. Leading with zero-friction fun + no-ads reassurance removes the #1 uninstall fear.',
        zh: '休闲玩家决策不到 3 秒：先给情绪目标，再直接消除“广告太多/必须联网”的最大下载阻力。',
      },
    },
    backdropSpec: {
      en: 'Deep royal blue studio gradient + soft radial light rays & golden sparkles',
      zh: '深皇家蓝影棚渐变底 + 中心柔焦光束与微粒星光（高反差托起前景棋盘）',
    },
    compositionSpec: {
      en: '20% bold shadowed headline on top · 78% frameless tilted 3D board + pop-out boosters',
      zh: '顶部 20% 粗圆描边大字钩子 · 下方 78% 无黑框微倾 3D 棋盘 + 道具破框溢出',
    },
    playFeatureSpec: {
      en: 'Symmetric 3D game props on left & right thirds; dead center clean for play button',
      zh: '左右双侧 3D 核心道具对称分布，正中央留白给播放按钮，外圈 15% 安全区',
    },
    slotBlueprints: [
      makeSlot({
        slot: 1,
        role: { en: 'Slot 1 · Climax Hook', zh: '第 1 张 · 高潮爽感钩子' },
        whatItShows: {
          en: 'Mid-combo 3D board with golden sparks & booster popping slightly outside frame',
          zh: '核心棋盘连消高潮瞬间 + 金色特效道具微破框（零登录页，1 秒看懂爽点）',
        },
        compositionGuide: {
          en: 'Top 20% clean deep-blue headroom for a 2–4 word bold white shadowed headline. Lower 78% tilted 4° frameless gameplay board with a glowing rocket/TNT prop breaking slightly past the right edge.',
          zh: '顶部留 20% 深蓝渐变安全区放 4–6 字粗圆描边大字；下方 78% 放微倾 4° 的无黑框实机棋盘，右侧让高光特效道具（火箭/炸弹）适度破框溢出。',
        },
        whyThisWorks: {
          en: 'In Apple Search 3-up, Slot 1 sits at 20% scale. Showing the explosion climax instead of a menu communicates instant dopamine in 50ms.',
          zh: '搜索页三联图下首图只有 20% 缩略尺寸，直接给“引爆连消的高潮瞬间”比放主菜单或登录页转化率高出 30% 以上，50ms 内传递解压多巴胺。',
        },
        replicationSteps: {
          en: '1) Capture your game mid-combo (not idle). 2) Remove phone bezel, add 3D rim glow. 3) Put 1 short verb hook on top.',
          zh: '1）截取你游戏最爽的连消/爆破局中态（别截静态开局）；2）去掉厚黑手机框，放大主棋盘占 78%；3）顶部只放 1 句 4–6 字动作大钩子。',
        },
        headlineFormula: { en: 'Match & Blast in 3D', zh: '一拧到底 极速解压' },
        promptHint: 'Tilted 4-degree frameless 3D puzzle gameplay climax with golden combo explosion and booster prop breaking edge, deep royal blue studio gradient top 20% headroom.',
        framing: 'hero_popout',
      }),
      makeSlot({
        slot: 2,
        role: { en: 'Slot 2 · Core Mechanic Clarity', zh: '第 2 张 · 核心玩法一目了然' },
        whatItShows: {
          en: 'Clean unobstructed board showing action → reaction loop (drag, match, drop)',
          zh: '无遮挡实机主棋盘，清晰展示「操作 → 触发 → 掉落」零门槛上手节奏',
        },
        compositionGuide: {
          en: 'Straight-on centered gameplay frame (80% area) with one highlighted move/finger cue or glowing target pair so the mechanic reads without a single instruction sentence.',
          zh: '居中正视实机画面占 80%，用单一高亮光圈或微弱轨迹箭头点出“一步操作”，让画面不靠说明书就能看懂规则。',
        },
        whyThisWorks: {
          en: 'After Slot 1 hooks emotion, Slot 2 answers "How do I play?". Clear visual affordance convinces casual users it is easy to learn.',
          zh: '第 1 张勾起爽感后，用户大脑立刻问“怎么玩？”。第 2 张用极清晰的局中因果画面打消“太复杂学不会”的顾虑。',
        },
        replicationSteps: {
          en: '1) Show a clean mid-level board with 1 obvious winning move. 2) Keep UI HUD minimal. 3) Headline explains the 1-step verb.',
          zh: '1）挑一张布局干净、一眼能看出下一步怎么赢的实机图；2）弱化杂乱角标；3）顶部标题用动词概括核心循环。',
        },
        headlineFormula: { en: 'Clever Layered Puzzles', zh: '巧解层级 顺滑掉落' },
        promptHint: 'Straight-on crystal clear puzzle gameplay board occupying 80% of frame showing obvious satisfying match move, bright studio lighting, clean top headline area.',
        framing: 'core_ui',
      }),
      makeSlot({
        slot: 3,
        role: { en: 'Slot 3 · Meta Progression & Rewards', zh: '第 3 张 · 装饰建造与成长目标' },
        whatItShows: {
          en: 'Castle renovation / themed rooms / treasure milestones proving long-term progression',
          zh: '城堡装潢/主题图鉴/关卡里程碑，证明“通关后有长线正反馈”',
        },
        compositionGuide: {
          en: 'Split focus: rich 3D meta scene (room/collection) filling 75% lower canvas, accented with floating star/chest reward badges near the top-right transition.',
          zh: '下半区 75% 展示高美术精度的局外建造/皮肤图鉴场景，右上过渡处叠加 1–2 个立体宝箱或星级进度徽章形成层次。',
        },
        whyThisWorks: {
          en: 'Slot 3 is the final visible card in Apple Search 3-up. Showing meta progression elevates a simple puzzle into a rewarding journey.',
          zh: '第 3 张是搜索三联图的最后一格，用局外装潢/收藏目标证明“不是玩两把就腻的小游戏”，大幅拉升长期留存预期。',
        },
        replicationSteps: {
          en: '1) Showcase your prettiest unlocked room, skin collection, or level map. 2) Contrast color temperature slightly from Slot 2.',
          zh: '1）展示你产品里最有成就感的图鉴、皮肤或地图进阶画面；2）色调与第 2 张略微拉开形成节奏感。',
        },
        headlineFormula: { en: 'Unlock Stunning Worlds', zh: '百变机关 步步惊喜' },
        promptHint: 'Lush 3D unlocked collection and reward progression showcase with golden treasure chest highlights, royal blue backdrop, frameless commercial store poster.',
        framing: 'depth_proof',
      }),
      makeSlot({
        slot: 4,
        role: { en: 'Slot 4 · Power-Ups & Big Combos', zh: '第 4 张 · 强力道具与逆转破局' },
        whatItShows: {
          en: 'Zoomed-in booster showcase (Light Ball + Rocket combo) clearing the entire board',
          zh: '核心道具组合（如磁铁/钻头/彩球连爆）特写，展示卡关时的爽快破局手段',
        },
        compositionGuide: {
          en: '1.25× zoomed center focus on the booster icons and chain-reaction particles radiating outward, creating radial energy toward the headline.',
          zh: '将强力道具与连锁特效区域放大 1.25 倍居中特写，用放射状粒子引导视线，强化“一键清屏”的解压爽感。',
        },
        whyThisWorks: {
          en: 'Users who swipe to Slot 4 are evaluating depth and fairness. Showing exciting boosters proves tough levels feel empowering, not frustrating.',
          zh: '滑到第 4 张的用户正在评估玩法深度与卡关体验，展示强力道具能建立“卡关也有爽快解法”的安全感。',
        },
        replicationSteps: {
          en: '1) Pick your 2–3 most iconic boosters. 2) Zoom into the activation VFX frame. 3) Write a 4-word power headline.',
          zh: '1）选 2–3 个最具代表性的道具；2）截取道具触发瞬间的特效帧并局部放大；3）标题突出“轻松破局”。',
        },
        headlineFormula: { en: 'Unleash Epic Boosters', zh: '妙用道具 轻松破局' },
        promptHint: 'Zoomed 1.25x dramatic booster power-up activation with radial glowing particles and vibrant 3D game icons, clean top 20% headroom.',
        framing: 'zoom_card',
      }),
      makeSlot({
        slot: 5,
        role: { en: 'Slot 5 · Daily Events & Offline Freedom', zh: '第 5 张 · 每日活动与离线畅玩' },
        whatItShows: {
          en: 'Tournaments, leaderboards, or offline play badge sealing the download decision',
          zh: '限时锦标赛、每日挑战或离线免流量畅玩亮点，完成最终转化临门一脚',
        },
        compositionGuide: {
          en: 'Clean layered event cards / trophy podium occupying 72% lower area with high-contrast checkmark or offline icon motif (never fake store badges).',
          zh: '下方 72% 排布清晰的奖杯/每日挑战卡片，用简洁视觉符号传达“无网随时玩 / 每日领奖”（严禁烤死假五星或假下载按钮）。',
        },
        whyThisWorks: {
          en: 'Slot 5 closes objections ("Will it bore me? Do I need Wi-Fi?"). Daily events + offline play reassure both commuters and daily players.',
          zh: '第 5 张负责收口打消最后顾虑：用每日活动解决“耐玩度”，用离线畅玩打动通勤/碎片时间玩家。',
        },
        replicationSteps: {
          en: '1) Show your daily challenge or trophy leaderboard screen. 2) Highlight offline/zero-pressure play in the top headline.',
          zh: '1）展示每日挑战/排行榜界面；2）顶部大字强调“每日挑战 · 离线畅玩”。',
        },
        headlineFormula: { en: 'Daily Challenges Offline', zh: '每日挑战 离线畅玩' },
        promptHint: 'Vibrant daily tournament trophy and milestone event cards floating over deep studio blue backdrop, clean commercial mobile game poster.',
        framing: 'depth_proof',
      }),
    ],
    typographyStyle: '圆润立体展示体 + 双层投影与深蓝外描边，顶部 20% 留白安全区',
    layoutNotes: '满画幅实机占 78%，高光道具适度破框溢出但不遮挡核心棋盘，20% 缩略图 1 秒可读。',
    promptRecipe:
      'Royal Match benchmark commercial puzzle game App Store poster, deep royal blue gradient studio backdrop with subtle radial light rays, frameless 3D gameplay board occupying 78% of lower frame, golden sparks and tactile game piece popping slightly past edge, clean upper 20% headroom, zero black phone bezel, zero fake store badges',
    previewUrl: STUDIO_ASSETS.gamePopout,
  },

  {
    id: 'tpl_block_blast_contrast',
    name: 'Block Blast · 暗夜高对比直出模板',
    nameEn: 'Block Blast · High-Contrast Grid',
    sourceAppName: 'Block Blast! (Hungry Studio)',
    appleAppId: '1617391485',
    googlePlayPackageId: 'com.block.juggle',
    storeRank: {
      en: 'App Store & Play #1 Free Game · ★ 4.9',
      zh: 'App Store & Google Play 免费游戏榜 #1 · ★ 4.9',
    },
    category: '休闲益智游戏',
    sector: 'game',
    track: 'game_popout',
    palette: ['#0B1224', '#1E293B', '#38BDF8', '#F43F5E', '#A3E635'],
    backdropCss: 'linear-gradient(180deg, #090E1E 0%, #162244 100%)',
    copyStrategy: {
      titleFormula: {
        en: '2-word action name ("Block Blast!") + exclamation mark for tactile punch',
        zh: '2 词强动作感命名（Block Blast!）+ 感叹号放大爽快爆破心理预期',
      },
      firstThreeLinesStrategy: {
        en: 'Pure benefit triad: "Free, popular, no WiFi needed" + instant brain-training positioning.',
        zh: '开篇直给“免费、风靡全球、无需 WiFi”三大低门槛标签，迅速锚定“随时随地动脑解压”定位。',
      },
      whyThisCopyWorks: {
        en: 'Zero lore, zero jargon. Broad-audience hyper-casual games win by making the value proposition understandable to ages 8 to 80.',
        zh: '零世界观负担、零术语门槛，面向 8–80 岁全年龄段用户，越直白越能吃透免费榜泛流量。',
      },
    },
    backdropSpec: {
      en: 'Deep navy-charcoal dark canvas with faint geometric gridlines to make neon pieces pop',
      zh: '深海军炭黑暗夜底 + 极淡几何网格线，将高饱和糖果色方块反差拉满',
    },
    compositionSpec: {
      en: '18% ultra-short 2-word punchy hook · 80% straight-on unobstructed 8×8 gameplay grid',
      zh: '顶部 18% 超短 2 词大字 · 中央 80% 零遮挡正视实机棋盘与底部待拖方块',
    },
    playFeatureSpec: {
      en: 'Dark navy canvas + vibrant 3D block clusters flanking left & right thirds',
      zh: '深蓝高对比底色 + 左右两组高饱和立体方块集群，正中净空无手机框',
    },
    slotBlueprints: [
      makeSlot({
        slot: 1,
        role: { en: 'Slot 1 · Instant Mechanic', zh: '第 1 张 · 零门槛实机局中态' },
        whatItShows: {
          en: 'Unobstructed mid-game puzzle grid with ready-to-drag pieces at the bottom',
          zh: '直接切入局中态棋盘与底部待拖元件，不用读说明就能瞬间看懂玩法',
        },
        compositionGuide: {
          en: 'Dark navy background (#090E1E). Top 18% ultra-bold white headline. Center-bottom 80% straight-on 8×8 colorful block grid with 3 vivid draggable pieces below.',
          zh: '深海军蓝暗底（#090E1E），顶部 18% 放极粗白字短标题，下方 80% 居中正视展示 8×8 彩色方块棋盘 + 底部 3 个待拖方块。',
        },
        whyThisWorks: {
          en: 'High contrast dark-vs-candy-blocks pops out on Apple’s white search page. Showing the exact drag-and-drop state eliminates cognitive friction.',
          zh: '白底应用商店里，深蓝暗底+高饱和糖果块反差最强、最抓眼；直接露底部的待拖块，让用户 0.5 秒脑补出“拖上去就能消”。',
        },
        replicationSteps: {
          en: '1) Use a dark matte canvas so bright UI pops. 2) Keep board straight-on (no tilt). 3) Show the exact input pieces at bottom.',
          zh: '1）用深色哑光底衬托高饱和前景元素；2）棋盘正视不倾斜，保证网格清晰；3）保留底部可操作元件让玩法不言自明。',
        },
        headlineFormula: { en: 'Drag, Drop & Clear', zh: '拖放即消 一秒上手' },
        promptHint: 'Dark navy high-contrast straight-on 8x8 colorful glowing 3D block puzzle grid occupying 80% of frame, clean top 18% headroom, zero bezel.',
        framing: 'core_ui',
      }),
      makeSlot({
        slot: 2,
        role: { en: 'Slot 2 · Combo Explosion', zh: '第 2 张 · 高分连消爆破' },
        whatItShows: {
          en: 'Multi-line clear blast with glowing score multiplier & clean particle burst',
          zh: '多行同时消除的高亮连击与清晰大号得分数字，拉满视觉爽感',
        },
        compositionGuide: {
          en: 'Same dark grid foundation as Slot 1, but mid-clear with bright horizontal + vertical laser sweep and a large floating "COMBO ×5" callout.',
          zh: '延续第 1 张暗底棋盘结构，画面定格在横竖同时消除的光带爆发瞬间，中央叠加醒目的大号连击倍率数字。',
        },
        whyThisWorks: {
          en: 'Creates an instant "Before → After" visual rhythm from Slot 1 to Slot 2, proving the game delivers big chain-reaction payoff.',
          zh: '与第 1 张形成天然的“摆放 → 爆破”动效衔接，让用户看到连消大数字时的强爽感正反馈。',
        },
        replicationSteps: {
          en: '1) Capture a 3-line or multi-combo clear frame. 2) Amplify the score/combo number legibility by 1.4×.',
          zh: '1）截取多行/多组连消爆发帧；2）把连击或得分数字视觉权重放大 1.4 倍，确保缩略图也能看清。',
        },
        headlineFormula: { en: 'Chain Huge Combos', zh: '多重连击 爽快爆分' },
        promptHint: 'Multi-line block puzzle combo explosion with glowing neon cross-beam clear effect and bold floating score pop, dark navy backdrop.',
        framing: 'hero_popout',
      }),
      makeSlot({
        slot: 3,
        role: { en: 'Slot 3 · Adventure Mode', zh: '第 3 张 · 闯关冒险模式' },
        whatItShows: {
          en: 'Structured Adventure stages with collectible gems/targets beyond endless mode',
          zh: '除经典无尽模式外的“闯关冒险模式”与收集目标，证明玩法不单一',
        },
        compositionGuide: {
          en: 'Slightly warmer navy-indigo gradient with top objective bar (gem targets) enlarged cleanly above the puzzle grid.',
          zh: '顶部略微放大展示“收集宝石/通关目标”进度条，下方配特殊异形关卡棋盘，与前两张经典模式拉开区分度。',
        },
        whyThisWorks: {
          en: 'Answers "Is there more than just endless scoring?" by showcasing goal-driven adventure levels right inside the Search 3-up.',
          zh: '在搜索三联图最后一格打破“只有无尽模式”的刻板印象，用目标驱动的闯关模式吸引重度益智玩家。',
        },
        replicationSteps: {
          en: '1) Show your secondary mode (Adventure / Campaign). 2) Make the stage goal icons crisp and readable.',
          zh: '1）展示第二核心模式（闯关/主题关卡）；2）放大顶部目标图标，让人一眼看懂有阶段性目标。',
        },
        headlineFormula: { en: 'Conquer Adventure Stages', zh: '趣味闯关 收集图鉴' },
        promptHint: 'Adventure puzzle mode with collectible jewel objectives highlighted at top of dark glowing board, crisp studio lighting.',
        framing: 'depth_proof',
      }),
      makeSlot({
        slot: 4,
        role: { en: 'Slot 4 · Brain Training & Strategy', zh: '第 4 张 · 空间策略与高分挑战' },
        whatItShows: {
          en: 'Clever tight-fit placement showing satisfying spatial problem-solving',
          zh: '严丝合缝的“神来之笔”落子瞬间，激发强迫症与策略玩家的挑战欲',
        },
        compositionGuide: {
          en: 'Zoomed 1.2× into the exact tight gap on the board where a signature L-shaped or T-shaped piece locks in perfectly.',
          zh: '局部放大 1.2 倍聚焦棋盘上严丝合缝的缺口与即将嵌入的异形方块，制造“差一点就严丝合缝”的心理张力。',
        },
        whyThisWorks: {
          en: 'Triggers the Zeigarnik / perfectionist itch — players immediately feel "I want to drop that piece in myself!"',
          zh: '精准触发“未完成效应”与强迫症快感，让看图的用户产生“好想亲手把这块拼进去”的下载冲动。',
        },
        replicationSteps: {
          en: '1) Stage a near-complete board with 1 ultra-satisfying piece fit. 2) Zoom into the interlocking zone.',
          zh: '1）摆拍一局差一块就完美清屏的局面；2）局部放大拼合区域强化代入感。',
        },
        headlineFormula: { en: 'Train Your Brain Daily', zh: '空间策略 越玩越上头' },
        promptHint: 'Zoomed 1.2x satisfying tight-fit glowing puzzle piece sliding into final gap on dark grid, tactile 3D glossy blocks.',
        framing: 'zoom_card',
      }),
      makeSlot({
        slot: 5,
        role: { en: 'Slot 5 · Offline & Zero Pressure', zh: '第 5 张 · 无网畅玩与轻松解压' },
        whatItShows: {
          en: 'Clean high-score crown & offline relaxation pitch with zero timers',
          zh: '高分皇冠记录与“不限时、无需联网”的纯净解压收口',
        },
        compositionGuide: {
          en: 'Centered golden high-score crown + clean minimal board in background, generous breathing room around the headline.',
          zh: '金色高分皇冠徽章居中呼应清晰棋盘，整体画面比前几张更舒展克制，传递“随时停、随时玩、无时间压力”。',
        },
        whyThisWorks: {
          en: 'Removes time-pressure anxiety and data/Wi-Fi worries—key conversion drivers for flight/subway casual players.',
          zh: '打消“有倒计时很焦虑”与“地铁没网玩不了”的顾虑，精准收割通勤与睡前解压人群。',
        },
        replicationSteps: {
          en: '1) Feature your personal best / crown screen. 2) Emphasize "No Wi-Fi · No Time Limit" in the copy.',
          zh: '1）展示高分突破/皇冠成就画面；2）标题明确写出“无需联网 · 随时解压”。',
        },
        headlineFormula: { en: 'Play Offline Anytime', zh: '无需联网 随时解压' },
        promptHint: 'Minimalist dark studio high-score golden crown milestone over clean colorful block grid, calm confident composition.',
        framing: 'depth_proof',
      }),
    ],
    typographyStyle: '极粗几何无衬线大字 + 高亮数字倍率，零多余装饰字',
    layoutNotes: '暗底衬亮块，实机棋盘直出占 80%，在搜索页 20% 缩略图下辨识度极高。',
    promptRecipe:
      'Block Blast benchmark dark high-contrast mobile puzzle poster, deep navy charcoal backdrop with subtle faint gridlines, ultra-saturated colorful 3D tactile blocks popping against dark canvas, unobstructed straight-on gameplay board occupying 80% of frame, clean upper 18% headroom, zero black phone bezel',
    previewUrl: STUDIO_ASSETS.featureGraphic,
  },

  {
    id: 'tpl_monopoly_go_social',
    name: 'MONOPOLY GO! · IP 破框社交模板',
    nameEn: 'MONOPOLY GO! · IP Pop-Out & Social',
    sourceAppName: 'MONOPOLY GO! (Scopely)',
    appleAppId: '1621328561',
    googlePlayPackageId: 'com.scopely.monopolygo',
    storeRank: {
      en: 'App Store & Play #1 Top-Grossing Board · ★ 4.8',
      zh: 'App Store & Google Play 桌游畅销榜 #1 · ★ 4.8',
    },
    category: '社交棋盘游戏',
    sector: 'game',
    track: 'game_popout',
    palette: ['#DC2626', '#16A34A', '#FACC15', '#1E3A8A', '#FFFFFF'],
    backdropCss: 'linear-gradient(155deg, #065F46 0%, #16A34A 52%, #15803D 100%)',
    copyStrategy: {
      titleFormula: {
        en: 'Iconic IP + energetic action verb ("GO!") signaling fast mobile sessions',
        zh: '强识别核心词 + 轻快动词（GO!），传递“单手快节奏掷骰子”而非冗长桌游',
      },
      firstThreeLinesStrategy: {
        en: 'Opens with "Hit GO! Roll the dice, build landmarks, heist friends" — 3 verbs in 1 breath.',
        zh: '前三行一气呵成“掷骰子、建地标、偷好友金库”三大爽点动作，社交博弈感直接拉满。',
      },
      whyThisCopyWorks: {
        en: 'Re-frames a 2-hour board game into a 2-minute dopamine loop powered by friendly social rivalry.',
        zh: '把传统耗时 2 小时的桌游重构为 2 分钟一局的社交轻博弈，瞬间拉高年轻与家庭用户点击率。',
      },
    },
    backdropSpec: {
      en: 'Vibrant board-game emerald green with golden confetti & radial spotlight behind the 3D board',
      zh: '高饱和大富翁翡翠绿底 + 金币彩带与中心舞台聚光，节日派对感极强',
    },
    compositionSpec: {
      en: 'Top 20% thick red/gold ribbon headline · lower 78% isometric 3D board + expressive mascot popping out',
      zh: '顶部 20% 醒目双色粗体标题 · 下方 78% 等距 3D 棋盘 + 强表情角色破框而出',
    },
    playFeatureSpec: {
      en: 'Hero character & 3D dice left, gleaming landmark city right, center kept open for play icon',
      zh: '左侧主角与立体骰子、右侧地标城市建筑，正中央净空留给播放按钮',
    },
    slotBlueprints: [
      makeSlot({
        slot: 1,
        role: { en: 'Slot 1 · Iconic Hero & Core Action', zh: '第 1 张 · 强角色破框 + 掷骰高潮' },
        whatItShows: {
          en: '3D board mid-roll with flying dice, cash bills, and signature character breaking frame',
          zh: '立体骰子腾空、金币飞舞、标志性角色破框迎面而来的强视觉冲击',
        },
        compositionGuide: {
          en: 'Isometric 3D board tilted toward viewer at bottom 75%, oversized 3D dice + character emerging in foreground with dynamic motion blur.',
          zh: '下方 75% 用 3/4 等距透视展示 3D 棋盘，前景放大立体骰子与强情绪角色破框迎面冲出，配合金币动感飞溅。',
        },
        whyThisWorks: {
          en: 'Faces/characters and flying currency trigger instant curiosity and emotional warmth in crowded store lists.',
          zh: '人物表情 + 飞行道具（骰子/金币）在应用商店里自带目光吸附力，1 秒传达“热闹、好玩、赚翻了”。',
        },
        replicationSteps: {
          en: '1) Put your game’s most expressive mascot/hero in the foreground. 2) Add flying action props (dice/coins/cards).',
          zh: '1）把你游戏最具辨识度的角色或核心道具放到最前景破框；2）增加动态飞溅反馈强化画面活力。',
        },
        headlineFormula: { en: 'Roll, Build & Win Big', zh: '一掷千金 建造地标' },
        promptHint: 'Vibrant emerald green studio backdrop, isometric 3D board game with oversized flying white dice, golden coins, expressive 3D mascot breaking frame, top 20% headroom.',
        framing: 'hero_popout',
      }),
      makeSlot({
        slot: 2,
        role: { en: 'Slot 2 · Social Heist / Rivalry Hook', zh: '第 2 张 · 好友互动与“偷袭”爽点' },
        whatItShows: {
          en: 'Bank Heist / Shut Down mini-event with friend avatars and vault smash moment',
          zh: '好友头像互动、拆地标或金库大劫案瞬间，突出“拉上朋友互坑”的乐趣',
        },
        compositionGuide: {
          en: 'Dramatic split-focus: glowing vault or target landmark at center, playful avatar bubbles orbiting cleanly without cluttering.',
          zh: '中心聚焦“开金库/拆建筑”高光交互，周围点缀 2–3 个简洁头像气泡，突出社交情绪张力。',
        },
        whyThisWorks: {
          en: 'Social rivalry is the #1 viral loop. Highlighting friendly "heists" makes users immediately think of a friend to invite.',
          zh: '轻度社交“互坑”是病毒裂变的核心动力，在第 2 张亮出互动事件，用户会立刻想到拉好友一起玩。',
        },
        replicationSteps: {
          en: '1) Showcase your multiplayer, co-op, or friendly rivalry interaction. 2) Keep avatar callouts large and expressive.',
          zh: '1）把游戏里最有戏剧性的好友互动/排行榜超车画面放第 2 张；2）放大表情与战果反馈。',
        },
        headlineFormula: { en: 'Heist Friends’ Vaults', zh: '好友互动 趣味博弈' },
        promptHint: 'Playful 3D bank vault heist mini-game bursting with gold coins and vibrant social avatar bubbles, emerald and gold palette.',
        framing: 'zoom_card',
      }),
      makeSlot({
        slot: 3,
        role: { en: 'Slot 3 · World Landmarks & Collection', zh: '第 3 张 · 环球地标建造升级' },
        whatItShows: {
          en: 'Upgraded 3D themed boards (Paris, Tokyo, Fantasy) proving visual richness',
          zh: '巴黎、东京等主题 3D 城市地标不断升级，展示华丽视觉成长线',
        },
        compositionGuide: {
          en: 'Panoramic 3/4 view of a fully built 3D city board with warm sunset rim light contrasting against cool green/blue sky.',
          zh: '3/4 全景视角展示建成后的华丽 3D 城市棋盘，用暖金建筑灯光与冷色背景形成电影级立体反差。',
        },
        whyThisWorks: {
          en: 'Satisfies the "builder" motivation—shows that every roll builds something tangible and gorgeous.',
          zh: '满足玩家的“建造收集欲”，证明每一次操作都在积累可见的宏大成果。',
        },
        replicationSteps: {
          en: '1) Capture a maxed-out, richly decorated world/city/base. 2) Use warm lighting to make upgrades look precious.',
          zh: '1）截取你游戏里满级、最华丽的场景或基地；2）加强暖金高光让成长成果看起来极其诱人。',
        },
        headlineFormula: { en: 'Build Iconic Cities', zh: '环游世界 建造奇观' },
        promptHint: 'Isometric miniature 3D landmark city board glowing with warm golden lights, vibrant commercial mobile game art.',
        framing: 'panoramic_bridge',
      }),
      makeSlot({
        slot: 4,
        role: { en: 'Slot 4 · Sticker Albums & Trading', zh: '第 4 张 · 贴纸图鉴与集卡交换' },
        whatItShows: {
          en: 'Colorful collectible sticker cards fanning out in 3D with completion reward meter',
          zh: '精美主题卡册扇形展开，突出集卡成就与好友互换乐趣',
        },
        compositionGuide: {
          en: 'Fanned 3D holographic cards overlapping cleanly in center-bottom, topped by a crisp golden milestone bar.',
          zh: '3–5 张带微光质感的主题卡牌扇形展开居于下半区，上方配简洁的集齐大奖进度条。',
        },
        whyThisWorks: {
          en: 'Card/album collection drives 30-day retention and community trading; showing it attracts completionist players.',
          zh: '集卡图鉴是长留存与社群交易利器，提前展示能精准吸引收集癖与重度活跃玩家。',
        },
        replicationSteps: {
          en: '1) Fan out your best 3–5 cards/skins/collectibles. 2) Keep text inside cards clean so they look iconic at small size.',
          zh: '1）把最精美的 3–5 张卡牌/贴纸/皮肤扇形排布；2）去掉小字噪点，突出美术质感。',
        },
        headlineFormula: { en: 'Collect & Trade Albums', zh: '收集图鉴 好友互换' },
        promptHint: 'Fanned vibrant 3D collectible sticker cards with holographic sheen and golden reward meter, festive emerald backdrop.',
        framing: 'zoom_card',
      }),
      makeSlot({
        slot: 5,
        role: { en: 'Slot 5 · Live Events & Mini-Games', zh: '第 5 张 · 每日主题活动与小游戏' },
        whatItShows: {
          en: 'Rotating partner events, prize drops, and tournaments keeping every week fresh',
          zh: '每周轮换的搭档活动、弹珠掉宝与锦标赛，证明内容常玩常新',
        },
        compositionGuide: {
          en: 'Dynamic collage of 2–3 festive event banners/wheels arranged with clear hierarchy and generous top headroom.',
          zh: '用 2–3 个高饱和活动转盘/礼盒模块错落排布，突出“天天有新活动、登录有惊喜”。',
        },
        whyThisWorks: {
          en: 'Proves active live-ops—users feel confident the game has a huge living community and constant fresh rewards.',
          zh: '向玩家证明这是个持续高频运营的“活游戏”，社区热闹、福利不断，彻底打消鬼服顾虑。',
        },
        replicationSteps: {
          en: '1) Highlight your rotating events, wheel, or co-op tournaments. 2) Keep visual energy celebratory.',
          zh: '1）展示周期性活动、转盘或组队赛；2）整体色调保持热闹欢快的派对氛围。',
        },
        headlineFormula: { en: 'New Events Every Day', zh: '天天活动 惊喜不断' },
        promptHint: 'Festive mobile game live events showcase with glowing prize wheel, gift boxes, and golden stars on emerald backdrop.',
        framing: 'depth_proof',
      }),
    ],
    typographyStyle: '厚重美式卡通粗体 + 金红双色高光描边，顶部 20% 强情绪动词',
    layoutNotes: '角色与骰子强破框 + 社交博弈场景 + 华丽 3D 城建图鉴，完美演绎重度商业化休闲游戏五连漏斗。',
    promptRecipe:
      'MONOPOLY GO benchmark festive 3D social board game App Store poster, vibrant emerald green spotlight backdrop, isometric 3D board with oversized flying dice and expressive mascot popping out of frame, golden coin particles, crisp top 20% headroom, zero black bezel',
    previewUrl: STUDIO_ASSETS.gamePopout,
  },

  {
    id: 'tpl_brawl_stars_action',
    name: 'Brawl Stars · 3v3 竞技动作模板',
    nameEn: 'Brawl Stars · 3v3 Action Arena',
    sourceAppName: 'Brawl Stars (Supercell)',
    appleAppId: '1229016807',
    googlePlayPackageId: 'com.supercell.brawlstars',
    storeRank: {
      en: 'Supercell Action Benchmark · ★ 4.7 (1M+ ratings)',
      zh: 'Supercell 竞技动作标杆 · ★ 4.7（百万好评）',
    },
    category: '动作竞技游戏',
    sector: 'game',
    track: 'game_popout',
    palette: ['#1D4ED8', '#FACC15', '#EF4444', '#7C3AED', '#0F172A'],
    backdropCss: 'linear-gradient(150deg, #1E1B4B 0%, #2563EB 55%, #7C3AED 100%)',
    copyStrategy: {
      titleFormula: {
        en: '2-word punchy arena title ("Brawl Stars") + "Fast-paced 3v3 & Battle Royale" hook',
        zh: '短促有力的 2 词竞技名（Brawl Stars）+ 副标题直给“3 分钟快节奏 3v3”',
      },
      firstThreeLinesStrategy: {
        en: 'Leads with "Fast-paced 3v3 multiplayer and battle royale made for mobile! Play with friends or solo in under three minutes."',
        zh: '前三行锁定“专为手机打造的 3 分钟快节奏 3v3 与吃鸡”，精准击中移动端玩家没时间打 40 分钟 MOBA 的痛点。',
      },
      whyThisCopyWorks: {
        en: '3-minute match length is the ultimate conversion differentiator for mobile PvP—high adrenaline, zero time commitment.',
        zh: '“3 分钟一局”是手游竞技最强差异化钩子：既有强对抗爽感，又零时间压力。',
      },
    },
    backdropSpec: {
      en: 'High-energy electric cobalt-to-violet comic radial burst with crisp speed lines',
      zh: '高能钴蓝紫漫画放射光底 + 利落速度线，自带热血竞技张力',
    },
    compositionSpec: {
      en: 'Bold tilted comic headline (18%) · explosive hero trio or live 3v3 arena clash filling 82%',
      zh: '顶部 18% 微斜漫画粗体大字 · 下方 82% 英雄群像或 3v3 实机团战爆发瞬间',
    },
    playFeatureSpec: {
      en: 'Signature heroes facing off from left & right thirds with clean center space for play button',
      zh: '左右两侧标志性英雄对峙冲锋，正中央爆发能量留空避让播放键',
    },
    slotBlueprints: [
      makeSlot({
        slot: 1,
        role: { en: 'Slot 1 · 3-Minute Action Hook', zh: '第 1 张 · 3 分钟快节奏团战钩子' },
        whatItShows: {
          en: 'Explosive 3v3 arena clash with vivid super-ability VFX and clear team colors',
          zh: '蓝红阵营 3v3 技能对撞的炸裂实机团战瞬间，1 秒看懂俯视角射击爽感',
        },
        compositionGuide: {
          en: 'Top 18% dynamic angled white/yellow title. Lower 82% full-bleed bright top-down arena mid-ultimate with crisp character silhouettes.',
          zh: '顶部 18% 微倾黄白双色大标题；下方 82% 满画幅俯视角团战大招瞬间，角色剪影与蓝红阵营边界极清晰。',
        },
        whyThisWorks: {
          en: 'Action gamers immediately check camera angle, graphics style, and combat pace. Full-bleed live combat answers all three instantly.',
          zh: '动作竞技玩家最关心视角、画风和打击感，首图直接满屏给实机团战，一次性打消“宣传图骗人”的怀疑。',
        },
        replicationSteps: {
          en: '1) Capture a 3v3 ultimate clash with clear red/blue contrast. 2) Zoom slightly so characters read big on mobile.',
          zh: '1）截取蓝红阵营技能对撞的实机高潮帧；2）适度裁切放大，确保手机缩略图也能看清角色与弹道。',
        },
        headlineFormula: { en: 'Fast 3v3 Arena Battles', zh: '三分钟 爽快 3v3 乱斗' },
        promptHint: 'Vibrant stylized 3v3 top-down mobile arena combat mid-explosion with electric blue and gold VFX, comic energy backdrop, zero bezel.',
        framing: 'hero_popout',
      }),
      makeSlot({
        slot: 2,
        role: { en: 'Slot 2 · Playable Roster & Skins', zh: '第 2 张 · 海量个性英雄与皮肤' },
        whatItShows: {
          en: 'Heroic lineup of distinct stylized fighters with unique weapons and silhouettes',
          zh: '风格迥异的英雄群像与炫酷皮肤展示，强化角色收集与本命归属感',
        },
        compositionGuide: {
          en: 'Triangle hero formation (1 center lead + 2 flanking) breaking gently into top headroom against a radial sunburst.',
          zh: '金字塔三角站位（1 主 C 居中 + 2 英雄分列左右）配合放射背景光，突出角色多样性与美术辨识度。',
        },
        whyThisWorks: {
          en: 'Character-driven games convert heavily on "Who do I want to main?". Distinct silhouettes promise varied playstyles.',
          zh: '英雄竞技游戏的核心转化点之一是“我想玩哪个角色”，鲜明剪影直接传达玩法多样性。',
        },
        replicationSteps: {
          en: '1) Pick your 3 most contrasting heroes (tank, sniper, mascot). 2) Arrange in layered depth with rim light.',
          zh: '1）挑 3 个体型与武器反差最大的英雄；2）前中后错层排布并加轮廓光。',
        },
        headlineFormula: { en: 'Unlock 80+ Unique Heroes', zh: '百变英雄 专属大招' },
        promptHint: 'Stylized vibrant 3D action game trio of distinct heroes in triangular formation with glowing weapons, electric cobalt sunburst backdrop.',
        framing: 'core_ui',
      }),
      makeSlot({
        slot: 3,
        role: { en: 'Slot 3 · Multiple Game Modes', zh: '第 3 张 · 多模式玩法（足球/吃鸡/宝石）' },
        whatItShows: {
          en: 'Diagonal split showcasing Brawl Ball, Showdown, and Gem Grab variety',
          zh: '斜切分屏展示踢球、吃鸡、抢宝石等多种模式，证明玩法极丰富',
        },
        compositionGuide: {
          en: 'Clean diagonal 2-panel or 3-panel comic split with crisp white borders so each mode icon pops instantly.',
          zh: '用干脆利落的漫画斜切分格展示 2–3 种截然不同的趣味模式，每格只留 1 个核心视觉符号（足球/毒圈/宝石）。',
        },
        whyThisWorks: {
          en: 'Shows that even if a player tires of one mode, there are quick party modes to play with friends.',
          zh: '证明游戏不止单一打打杀杀，还有轻松有趣的派对模式，极大拓宽受众面。',
        },
        replicationSteps: {
          en: '1) Use a clean comic diagonal split for 2–3 modes. 2) Keep each sub-panel uncluttered with 1 focal prop.',
          zh: '1）用漫画斜切分屏展示 2–3 个特色模式；2）每格只保留 1 个强识别焦点物。',
        },
        headlineFormula: { en: 'Battle Royale & Brawl Ball', zh: '多种模式 随时开黑' },
        promptHint: 'Dynamic diagonal comic split-screen mobile arena modes showcase with glowing gem and soccer ball action, bold stylized art.',
        framing: 'panoramic_bridge',
      }),
      makeSlot({
        slot: 4,
        role: { en: 'Slot 4 · Super Upgrades & Combos', zh: '第 4 张 · 极限大招与星徽养成' },
        whatItShows: {
          en: 'Zoomed-in Hypercharge / Super ability activation with dramatic energy aura',
          zh: '英雄觉醒/极限充能大招特写，传递“一招翻盘”的爽快操作上限',
        },
        compositionGuide: {
          en: '1.3× close-up on hero unleashing glowing purple/gold super aura with crisp ability icon callout.',
          zh: '1.3 倍近景特写英雄释放觉醒大招，紫金能量场环绕，侧边点缀简洁技能图标。',
        },
        whyThisWorks: {
          en: 'Appeals to mid-core competitive players who want high skill expression and clutch comeback moments.',
          zh: '精准打动中重度竞技玩家对“操作上限、极限翻盘”的渴望。',
        },
        replicationSteps: {
          en: '1) Showcase your game’s signature ultimate or upgrade evolution. 2) Use high-contrast purple/gold VFX glow.',
          zh: '1）展示最具冲击力的终极技能或养成质变；2）用高对比特效光效突出强力感。',
        },
        headlineFormula: { en: 'Master Super Combos', zh: '极限觉醒 一招翻盘' },
        promptHint: 'Close-up 1.3x stylized 3D fighter unleashing glowing violet and gold hypercharge ultimate ability, dark electric arena backdrop.',
        framing: 'zoom_card',
      }),
      makeSlot({
        slot: 5,
        role: { en: 'Slot 5 · Squad Up & Climb Ranked', zh: '第 5 张 · 好友组队与排位冲杯' },
        whatItShows: {
          en: '3-player victory screen + ranked trophy league crest driving social retention',
          zh: '3 人开黑胜利结算 + 排位段位徽章，激发组队冲杯荣誉感',
        },
        compositionGuide: {
          en: 'Centered shiny ranked crest / trophy tier with celebrating 3-player squad beneath and clean top CTA headline.',
          zh: '居中放高质感排位段位徽章，下方配 3 人小队胜利欢呼画面，顶部收口号召组队开黑。',
        },
        whyThisWorks: {
          en: 'Competitive status + playing with real friends is the strongest retention anchor for PvP games.',
          zh: '竞技荣誉感 + 好友开黑社交是 PvP 游戏最稳的留存锚点，作为第 5 张完美收官。',
        },
        replicationSteps: {
          en: '1) Show your ranked badge or squad lobby. 2) Emphasize "Play Solo or With Friends".',
          zh: '1）展示段位徽章或组队胜利界面；2）标题强调“单排开黑 · 冲击巅峰”。',
        },
        headlineFormula: { en: 'Team Up & Climb Ranked', zh: '好友开黑 冲击巅峰' },
        promptHint: 'Stylized 3-player victory squad beneath glowing golden ranked league crest on deep cobalt backdrop, clean top headroom.',
        framing: 'depth_proof',
      }),
    ],
    typographyStyle: '微斜漫画极粗字体 + 强投影描边，黄白双色高对比冲击',
    layoutNotes: '满屏实机团战开场 + 三角英雄群像 + 斜切多模式分屏，教科书级移动端竞技游戏包装。',
    promptRecipe:
      'Brawl Stars Supercell benchmark stylized 3D action arena App Store poster, electric cobalt-violet sunburst backdrop, explosive vibrant hero combat filling 82% of frame, crisp silhouettes, clean upper 18% headline zone, zero black bezel',
    previewUrl: STUDIO_ASSETS.gamePopout,
  },

  {
    id: 'tpl_whiteout_survival_slg',
    name: 'Whiteout Survival · 冰雪生存 SLG 模板',
    nameEn: 'Whiteout Survival · Ice Survival SLG',
    sourceAppName: 'Whiteout Survival (Century Games)',
    appleAppId: '6443575749',
    googlePlayPackageId: 'com.gof.global',
    storeRank: {
      en: 'Global #1 Top-Grossing Strategy SLG · ★ 4.6',
      zh: '全球出海 SLG 畅销榜 #1 · ★ 4.6',
    },
    category: '策略生存 SLG',
    sector: 'game',
    track: 'game_popout',
    palette: ['#0F172A', '#38BDF8', '#F97316', '#E2E8F0', '#1E3A8A'],
    backdropCss: 'linear-gradient(165deg, #0C192C 0%, #1E3A5F 55%, #0F172A 100%)',
    copyStrategy: {
      titleFormula: {
        en: 'Immediate thematic tension ("Whiteout Survival") — cold crisis + survival instinct',
        zh: '强主题冲突命名（Whiteout Survival / 寒霜启示录），瞬间交代末日冰雪危机',
      },
      firstThreeLinesStrategy: {
        en: 'Opens with dramatic temperature drop ("The catastrophic decline in global temperatures...") then hands the player leadership of the last furnace.',
        zh: '前三行先抛“全球骤降极寒”的危机悬念，再赋予玩家“掌管最后一座熔炉、带领幸存者活下去”的救世主代入感。',
      },
      whyThisCopyWorks: {
        en: 'Cold-blue blizzard vs warm-orange furnace creates an unforgettable visual and emotional survival hook that slashes SLG UA CPI.',
        zh: '“冰蓝暴雪 vs 暖橙熔炉”的冷暖极致反差，既降低 SLG 买量门槛，又把抽象策略变成直观的“点亮温暖家园”。',
      },
    },
    backdropSpec: {
      en: 'Glacial midnight blue blizzard atmosphere with warm amber furnace glow radiating from center',
      zh: '极寒深冰蓝暴雪氛围 + 中央暖橙熔炉火光强冷暖对撞，电影级情绪张力',
    },
    compositionSpec: {
      en: 'Top 20% crisp icy-white headline · lower 78% isometric snowy camp centered around the glowing orange furnace',
      zh: '顶部 20% 冰白冷光大标题 · 下方 78% 等距雪地营地聚焦中央暖橙色核心熔炉',
    },
    playFeatureSpec: {
      en: 'Blizzard survivors & bear left, glowing warm city furnace right, center clear for play button',
      zh: '左侧暴雪危机与英雄、右侧温暖熔炉城镇，冷暖分立中央净空',
    },
    slotBlueprints: [
      makeSlot({
        slot: 1,
        role: { en: 'Slot 1 · Cold vs Warm Survival Hook', zh: '第 1 张 · 冰火反差生存危机' },
        whatItShows: {
          en: 'Glowing orange central furnace melting snow around a cozy camp amidst a fierce blizzard',
          zh: '暴风雪中央点亮暖橙色核心熔炉，融化积雪保护幸存者的强情绪瞬间',
        },
        compositionGuide: {
          en: 'Radial color contrast: icy blue perimeter + blazing warm orange furnace at dead center of lower 78% isometric camp, temperature gauge (-50°C) subtly visible.',
          zh: '经典冷暖包围构图：四周冰蓝暴雪、下方 78% 等距营地正中放置炽热暖橙熔炉，右上可点缀极寒温度数值增强危机感。',
        },
        whyThisWorks: {
          en: 'Humans are wired to look at warm light in darkness. The cold/warm contrast tells the entire survival story without a single paragraph.',
          zh: '人眼天生会被暗冷环境中的一团暖光吸引，冷暖极致对比不用读字就能瞬间讲完“极寒求生”的全部故事。',
        },
        replicationSteps: {
          en: '1) Pair one cold environmental threat with one warm safe-zone anchor. 2) Frame at 3/4 isometric height.',
          zh: '1）为你的策略/模拟游戏找到一对“危机冷色 vs 希望暖色”视觉对撞；2）用 3/4 上帝视角呈现全景代入感。',
        },
        headlineFormula: { en: 'Survive the Frozen Wilds', zh: '点燃熔炉 绝境求生' },
        promptHint: 'Isometric snowy survival camp with blazing warm orange central furnace melting ice amidst glacial blue blizzard, cinematic rim lighting, top 20% headroom.',
        framing: 'hero_popout',
      }),
      makeSlot({
        slot: 2,
        role: { en: 'Slot 2 · Build & Upgrade Base', zh: '第 2 张 · 营地建设与资源分配' },
        whatItShows: {
          en: 'Clean city-building upgrade loop: lumber mill, cookhouse, and warm shelters',
          zh: '伐木场、伙房、庇护所逐步升级扩建的模拟经营爽感',
        },
        compositionGuide: {
          en: 'Zoomed-in thriving snow town with crisp floating upgrade arrows/resource bubbles over key buildings.',
          zh: '中近景展示欣欣向荣的雪地小镇，关键建筑上方配简洁明了的升级/产出气泡，直观展示经营成长。',
        },
        whyThisWorks: {
          en: 'Most SLG downloads come from simulation/tycoon lovers first. Showing accessible base-building hooks broad casual users.',
          zh: '出海 SLG 的大盘新增很大比例来自模拟经营爱好者，第 2 张展示直观造城升级，极大降低硬核策略的劝退感。',
        },
        replicationSteps: {
          en: '1) Show your base mid-expansion with 2–3 iconic functional buildings. 2) Keep HUD clean and readable.',
          zh: '1）展示初具规模的营地与 2–3 座核心功能建筑；2）隐藏繁杂数值按钮，保留清晰升级反馈。',
        },
        headlineFormula: { en: 'Build Your Frozen City', zh: '规划营地 扩建家园' },
        promptHint: 'Thriving isometric winter settlement with warm lit timber cabins, glowing workshop upgrades, crisp snow textures, dark blue top headroom.',
        framing: 'core_ui',
      }),
      makeSlot({
        slot: 3,
        role: { en: 'Slot 3 · Recruit Iconic Heroes', zh: '第 3 张 · 招募传奇英雄与雪原探险' },
        whatItShows: {
          en: 'High-craft hero squad battling frost beasts on an expedition',
          zh: '高美术精度英雄小队与雪原巨兽对抗的立体卡牌/探索画面',
        },
        compositionGuide: {
          en: 'Dynamic hero foreground (2–3 iconic characters in winter gear) leading into an action expedition scene behind.',
          zh: '前景放 2–3 位高辨识度防寒装备英雄，后景衔接雪原探险战斗，兼顾卡牌养成与动作爽感。',
        },
        whyThisWorks: {
          en: 'Heroes give emotional attachment and clear power progression, bridging casual camp building into deeper RPG/SLG play.',
          zh: '英雄角色建立情感羁绊与明确的养成目标，把前期模拟经营顺滑过渡到中后期 RPG/SLG 深度。',
        },
        replicationSteps: {
          en: '1) Feature your top 2–3 flagship heroes with distinct silhouettes. 2) Keep cold-blue/warm-amber lighting consistent.',
          zh: '1）展示 2–3 位最具代表性的主力英雄；2）保持与前两张一致的冰蓝+暖橙光影调性。',
        },
        headlineFormula: { en: 'Recruit Legendary Heroes', zh: '招募英雄 征战雪原' },
        promptHint: 'Heroic winter survival squad in detailed fur armor standing before icy tundra expedition, warm torch rim light, cinematic mobile RPG art.',
        framing: 'zoom_card',
      }),
      makeSlot({
        slot: 4,
        role: { en: 'Slot 4 · Alliance Wars & Map Scale', zh: '第 4 张 · 联盟集结与大地图争霸' },
        whatItShows: {
          en: 'Vast snowy world map with glowing march lines and alliance castle siege',
          zh: '宏大雪原大地图、盟友行军光带与王城争夺战，展现重度策略格局',
        },
        compositionGuide: {
          en: 'High-altitude strategic map view with crisp glowing blue/orange march trajectories converging on a grand citadel.',
          zh: '高空战略大地图视角，用清晰的蓝橙双色行军光带汇聚向中央王城，一眼看懂多人联盟大场面。',
        },
        whyThisWorks: {
          en: 'Converts core SLG whales and strategy veterans who swipe to Slot 4 looking for alliance warfare and endgame scale.',
          zh: '滑到第 4 张的核心策略玩家在找“中后期大地图团战”，高空集结光带瞬间证明宏大格局。',
        },
        replicationSteps: {
          en: '1) Capture a coordinated alliance rally on the world map. 2) Make march arrows crisp and glowing.',
          zh: '1）截取联盟多路集结攻城的大地图画面；2）强化行军路线光效，避免地图显得杂乱。',
        },
        headlineFormula: { en: 'Forge Mighty Alliances', zh: '集结联盟 争夺王城' },
        promptHint: 'Grand snowy strategic world map from high altitude with glowing blue and orange alliance march trails converging on an ice citadel.',
        framing: 'panoramic_bridge',
      }),
      makeSlot({
        slot: 5,
        role: { en: 'Slot 5 · Conquer the Tundra', zh: '第 5 张 · 抵御兽潮与荣耀登顶' },
        whatItShows: {
          en: 'Epic boss bear hunt / sovereign throne milestone sealing long-term mastery',
          zh: '巨兽狩猎或冰雪霸主王座成就，给玩家清晰的终极目标预期',
        },
        compositionGuide: {
          en: 'Dramatic low-angle boss encounter or glowing sovereign banner over a fully fortified warm metropolis.',
          zh: '仰拍视角呈现史诗级巨兽挑战或满级宏伟冰雪要塞，用终极荣耀收束全套 5 图叙事。',
        },
        whyThisWorks: {
          en: 'Completes the full hero’s journey from Slot 1 ("freezing camp") to Slot 5 ("ruler of the tundra").',
          zh: '与第 1 张“瑟瑟发抖的小营地”形成震撼的首尾呼应，完整走完“求生 → 建城 → 称王”的爽剧弧线。',
        },
        replicationSteps: {
          en: '1) Contrast Slot 5’s grand endgame directly against Slot 1’s humble start. 2) Close with a bold conquest hook.',
          zh: '1）让第 5 张的终极霸主画面与第 1 张的艰难开局形成强烈成长反差；2）用霸气短句收口。',
        },
        headlineFormula: { en: 'Rule the Frozen World', zh: '称霸极地 铸就传奇' },
        promptHint: 'Epic fortified winter metropolis under aurora sky with glowing golden sovereign crest, dramatic cold-blue and warm-amber contrast.',
        framing: 'depth_proof',
      }),
    ],
    typographyStyle: '冷冽硬朗无衬线大字 + 轻微冰霜高光，与暖橙焦点强对比',
    layoutNotes: '用「冰蓝暴雪 vs 暖橙熔炉」拉低 SLG 理解门槛，5 张图完整走完「求生→建城→英雄→联盟→称王」转化弧线。',
    promptRecipe:
      'Whiteout Survival benchmark cinematic winter strategy game App Store poster, glacial midnight blue blizzard backdrop contrasted with blazing warm orange furnace glow, isometric snowy camp occupying 78% of frame, crisp top 20% icy headroom, zero phone bezel',
    previewUrl: STUDIO_ASSETS.darkPro,
  },

  {
    id: 'tpl_subway_surfers_runner',
    name: 'Subway Surfers · 纵深速度跑酷模板',
    nameEn: 'Subway Surfers · Dynamic Speed Runner',
    sourceAppName: 'Subway Surfers (SYBO Games)',
    appleAppId: '512939461',
    googlePlayPackageId: 'com.kiloo.subwaysurf',
    storeRank: {
      en: '4B+ Downloads Evergreen Runner · ★ 4.6',
      zh: '全球 40 亿+ 下载常青跑酷标杆 · ★ 4.6',
    },
    category: '休闲跑酷游戏',
    sector: 'game',
    track: 'game_popout',
    palette: ['#0284C7', '#FACC15', '#EC4899', '#22C55E', '#FFFFFF'],
    backdropCss: 'linear-gradient(155deg, #0369A1 0%, #0EA5E9 55%, #F59E0B 100%)',
    copyStrategy: {
      titleFormula: {
        en: 'Vivid visual noun pair ("Subway Surfers") — instant mental movie of surfing trains',
        zh: '强画面感双词组合（Subway Surfers），听名字脑海就有“踩滑板跃过列车”的画面',
      },
      firstThreeLinesStrategy: {
        en: 'Pure kinetic verbs: "DASH as fast as you can! DODGE the oncoming trains!" — pure energy in 10 words.',
        zh: '开篇直接用“极速冲刺！躲避迎面列车！”两个短促动词，1 秒把速度感拉满。',
      },
      whyThisCopyWorks: {
        en: 'Arcade action apps win on kinetic energy and seasonal World Tour freshness (new city every month).',
        zh: '街机动作类应用靠“强速度感 + 环球巡游常更新”保持十余年高自然转化。',
      },
    },
    backdropSpec: {
      en: 'Sunlit street-art sky blue + graffiti spray accents & golden coin trails creating depth',
      zh: '明快阳光天蓝底 + 街头涂鸦喷漆点缀与弧形金币轨迹，拉出极强纵深动感',
    },
    compositionSpec: {
      en: 'Top 18% energetic tilted street-style title · lower 82% strong one-point perspective track + airborne surfer',
      zh: '顶部 18% 街头活力斜体大字 · 下方 82% 强一点透视铁轨纵深 + 腾空踩滑板主角',
    },
    playFeatureSpec: {
      en: 'Airborne runner on left third, colorful graffiti train on right third, open track center',
      zh: '左侧腾空主角与滑板、右侧彩色涂鸦列车，中间铁轨透视留空避让播放键',
    },
    slotBlueprints: [
      makeSlot({
        slot: 1,
        role: { en: 'Slot 1 · Pure Speed & Action', zh: '第 1 张 · 腾空跃车速度钩子' },
        whatItShows: {
          en: 'Hero leaping mid-air on a hoverboard over colorful trains with golden coin arcs',
          zh: '主角踩悬浮滑板凌空跃过彩色涂鸦列车 + 金币抛物线，速度感扑面而来',
        },
        compositionGuide: {
          en: 'One-point perspective rails pulling eye into the frame; hero captured mid-jump in lower-center foreground with glowing jetpack/board trail.',
          zh: '经典一点透视铁轨向画面深处延伸，主角定格在腾空跃起的黄金视觉点，尾部带彩色喷漆或金币轨迹。',
        },
        whyThisWorks: {
          en: 'Strong perspective lines create illusion of motion even in a static screenshot, instantly signaling thrilling arcade gameplay.',
          zh: '强透视线条能在静态截图里造出“画面在飞驰”的动感错觉，一眼传达刺激爽快的街机体验。',
        },
        replicationSteps: {
          en: '1) Capture a mid-air jump or boost frame (never flat running). 2) Use coin/boost trails to guide the viewer’s eye.',
          zh: '1）截取腾空/冲刺/漂移的动态帧（别截平跑帧）；2）利用金币或拖尾轨迹引导视觉中心。',
        },
        headlineFormula: { en: 'Dash & Dodge Fast!', zh: '极速狂飙 凌空跃车' },
        promptHint: 'Vibrant sunlit street-art endless runner game poster, one-point perspective colorful trains, hero leaping mid-air on glowing hoverboard with golden coin arc, top 18% headroom.',
        framing: 'hero_popout',
      }),
      makeSlot({
        slot: 2,
        role: { en: 'Slot 2 · World Tour Destinations', zh: '第 2 张 · 环球城市巡游主题' },
        whatItShows: {
          en: 'Seasonal real-world city scenery (Tokyo, Paris, Rio) proving constant fresh themes',
          zh: '东京、巴黎、里约等当季环球巡游城市地标，证明游戏常年更新不枯燥',
        },
        compositionGuide: {
          en: 'Iconic cultural landmark framed cleanly behind the track with vibrant seasonal sky palette.',
          zh: '轨道背景融入辨识度极高的当季城市地标与特色天色，瞬间拉高视觉新鲜感与时效性。',
        },
        whyThisWorks: {
          en: 'Seasonal city backdrops make even returning players feel "Ooh, there’s a brand new update right now!"',
          zh: '当季城市主题既能吸引新用户，更能精准唤醒老玩家“又有新地图更新了”的回归下载。',
        },
        replicationSteps: {
          en: '1) Highlight your freshest seasonal map or themed biome. 2) Let iconic landmarks breathe in the upper mid-ground.',
          zh: '1）展示你最新鲜的赛季地图或特色场景；2）让地标建筑在中景清晰可辨。',
        },
        headlineFormula: { en: 'Explore the World Tour', zh: '环球巡游 步步新景' },
        promptHint: 'Colorful endless runner track racing through vibrant stylized Tokyo/Paris landmark skyline under bright golden sky.',
        framing: 'core_ui',
      }),
      makeSlot({
        slot: 3,
        role: { en: 'Slot 3 · Jetpack & Hoverboards', zh: '第 3 张 · 喷气背包与炫酷滑板' },
        whatItShows: {
          en: 'Paint-powered jetpack flying high above the trains collecting streams of coins',
          zh: '喷气背包冲上云霄狂吸金币，展示超爽无敌道具时刻',
        },
        compositionGuide: {
          en: 'High-altitude camera angle looking down over colorful trains with rainbow paint exhaust streaking vertically.',
          zh: '高空俯冲视角俯瞰下方列车，主角背喷气背包拉出彩色尾焰，空间层次与前两张明显拉开。',
        },
        whyThisWorks: {
          en: 'Vertical perspective shift adds visual variety across the 3-up strip and promises thrilling power-up highs.',
          zh: '在三联图第 3 张切换高空视角打破单调感，并给出“无敌起飞狂吃金币”的爽点承诺。',
        },
        replicationSteps: {
          en: '1) Switch camera elevation for Slot 3 (aerial/boost view). 2) Emphasize colorful VFX trails.',
          zh: '1）第 3 张刻意切换视角高度（如起飞/加速态）；2）强化彩色拖尾特效。',
        },
        headlineFormula: { en: 'Surf & Fly High', zh: '喷气起飞 狂吸金币' },
        promptHint: 'Aerial view stylized runner flying high above colorful trains with rainbow paint jetpack trail and coin stream.',
        framing: 'zoom_card',
      }),
      makeSlot({
        slot: 4,
        role: { en: 'Slot 4 · Crew & Custom Boards', zh: '第 4 张 · 潮流角色与滑板收藏' },
        whatItShows: {
          en: 'Unlockable street-style characters and glowing custom hoverboards',
          zh: '潮流街头角色与酷炫特效滑板展示，激发收集与个性化搭配欲',
        },
        compositionGuide: {
          en: 'Clean showcase podium with 3–4 stylish characters and floating hoverboards angled neatly.',
          zh: '潮流展示台排布 3–4 位个性角色与悬浮滑板，背景干净突出服饰与涂装细节。',
        },
        whyThisWorks: {
          en: 'Cosmetic self-expression is a massive engagement driver for Gen-Z and casual arcade players.',
          zh: '个性化穿搭与酷炫滑板是年轻泛用户最吃的一套，大幅提高长线留存预期。',
        },
        replicationSteps: {
          en: '1) Curate your 3 coolest outfits/skins/vehicles. 2) Place on a clean bright backdrop for maximum pop.',
          zh: '1）挑 3 套最吸睛的角色/皮肤/载具；2）用简洁亮底突出涂装质感。',
        },
        headlineFormula: { en: 'Unlock Crew & Boards', zh: '百变潮人 炫酷滑板' },
        promptHint: 'Stylish street-art 3D game characters posing with neon custom hoverboards on bright vibrant sky backdrop.',
        framing: 'depth_proof',
      }),
      makeSlot({
        slot: 5,
        role: { en: 'Slot 5 · Weekly Hunts & High Scores', zh: '第 5 张 · 每日冲榜与离线畅玩' },
        whatItShows: {
          en: 'Daily word hunts, mystery boxes, and high-score leaderboards',
          zh: '每日寻宝、神秘礼盒与好友冲榜，强调随时随地来一局',
        },
        compositionGuide: {
          en: 'Joyful reward chest bursting with coins/keys alongside clean score multiplier ribbon.',
          zh: '开启的神秘礼盒与高分倍率绶带居中呈现，传递“轻量上手、福利满满”。',
        },
        whyThisWorks: {
          en: 'Closes with daily rewards and instant pick-up-and-play appeal.',
          zh: '用每日惊喜与冲榜乐趣收口，降低“玩几天就腻”的顾虑。',
        },
        replicationSteps: {
          en: '1) Highlight daily challenges or mystery rewards. 2) Keep headline upbeat and action-first.',
          zh: '1）展示每日挑战/礼盒福利；2）标题轻松有活力。',
        },
        headlineFormula: { en: 'Daily Rewards & Challenges', zh: '每日挑战 随时开跑' },
        promptHint: 'Vibrant mobile arcade reward chest bursting with golden coins, keys, and score stars on cheerful sky blue backdrop.',
        framing: 'depth_proof',
      }),
    ],
    typographyStyle: '动感倾斜街头展示体 + 粗白描边，明快高饱和活力配色',
    layoutNotes: '一点透视强纵深 + 腾空动态瞬间 + 环球城市主题切换，最适合跑酷/街机/轻动作类产品复刻。',
    promptRecipe:
      'Subway Surfers benchmark vibrant street-art endless runner App Store poster, bright sunlit sky blue backdrop, dynamic one-point perspective track with mid-air hero on hoverboard and golden coin arc, clean top 18% headroom, zero black bezel',
    previewUrl: STUDIO_ASSETS.featureGraphic,
  },

  // =========================================================
  // TOP 6 APPS (头部爆款应用)
  // =========================================================
  {
    id: 'tpl_duolingo_gamified',
    name: 'Duolingo · 情绪钩子破框模板',
    nameEn: 'Duolingo · Gamified Habit Hook',
    sourceAppName: 'Duolingo (500M+ Downloads)',
    appleAppId: '570060128',
    googlePlayPackageId: 'com.duolingo',
    storeRank: {
      en: 'App Store & Play #1 Education App · ★ 4.7',
      zh: 'App Store & Google Play 教育榜 #1 · ★ 4.7',
    },
    category: '学习与习惯养成',
    sector: 'consumer',
    track: 'app_editorial',
    palette: ['#58CC02', '#FFFFFF', '#1CB0F6', '#FFC800', '#0B0F19'],
    backdropCss: 'linear-gradient(155deg, #58CC02 0%, #37A600 100%)',
    copyStrategy: {
      titleFormula: {
        en: 'Brand + explicit outcome ("Duolingo - Language Lessons") — zero ambiguity',
        zh: '品牌名 + 直给核心品类（多邻国 - 语言学习），搜索词权重拉满',
      },
      firstThreeLinesStrategy: {
        en: 'Leads with "Learn 40+ languages with quick, bite-sized lessons. Fun, free, and science-backed."',
        zh: '前三行用“40+ 语种、碎片化趣味小课、免费且科学有效”一次性击中“怕枯燥、怕坚持不下来”的核心痛点。',
      },
      whyThisCopyWorks: {
        en: 'Habit & learning apps fight procrastination. Positioning the experience as "5-minute game" instead of "hard textbook" doubles install conversion.',
        zh: '学习/习惯类 App 最大的敌人是用户的畏难情绪，把“苦学”包装成“每天 5 分钟趣味闯关”能直接翻倍转化率。',
      },
    },
    backdropSpec: {
      en: 'Signature high-energy brand green or crisp white with bold color-block continuity across slots',
      zh: '高辨识度品牌纯色/活力渐变底，跨 Slot 1–5 保持同色系视觉流诱导右滑',
    },
    compositionSpec: {
      en: '22% emotional outcome headline · slightly tilted floating interactive card + pop-out streak badge',
      zh: '顶部 22% 情绪结果型大标题 · 微倾悬浮核心交互卡 + 连胜/勋章元素适度破框',
    },
    playFeatureSpec: {
      en: 'Solid signature brand backdrop with mascot/icon on left and crisp UI card on right',
      zh: '标志性高饱和品牌底色，左侧核心视觉符号、右侧极简交互卡片，中央净空',
    },
    slotBlueprints: [
      makeSlot({
        slot: 1,
        role: { en: 'Slot 1 · Emotional Outcome', zh: '第 1 张 · 情绪结果与低门槛钩子' },
        whatItShows: {
          en: 'Habit streak flame & bite-sized goal card breaking gently past frame edge',
          zh: '主打「每天 5 分钟轻松坚持」的情绪回报与破框连胜元素，而非功能菜单',
        },
        compositionGuide: {
          en: 'Vibrant brand-green backdrop. Top 22% joyful bold white headline. Lower 76% floating mascot/icon + clean 1.3× zoomed "5-min daily goal" card.',
          zh: '标志性品牌绿纯色底，顶部 22% 圆润粗体白字，下方 76% 放亲和视觉符号 + 放大 1.3 倍的“每日 5 分钟轻松目标”浮层卡片。',
        },
        whyThisWorks: {
          en: 'Never opens with a login screen or settings list. Leads with low effort ("5 minutes") + high delight so hesitant users feel "I can actually do this."',
          zh: '绝不放枯燥登录页！首图直接把门槛降到“每天 5 分钟”，让拖延症用户瞬间产生“这个我真的能坚持下来”的信心。',
        },
        replicationSteps: {
          en: '1) Pick your signature brand color as a bold clean canvas. 2) Put your smallest, most joyful daily win in Slot 1.',
          zh: '1）用你最有辨识度的单一品牌色铺底；2）首图只讲“最低门槛 + 最强情绪正反馈”。',
        },
        headlineFormula: { en: '5 Minutes a Day', zh: '每天五分钟 轻松坚持' },
        promptHint: 'Duolingo-inspired vibrant brand green app store showcase, joyful floating 1.3x zoomed daily habit card with golden streak flame breaking edge, clean top 22% headroom.',
        framing: 'hero_popout',
      }),
      makeSlot({
        slot: 2,
        role: { en: 'Slot 2 · Bite-Sized Interactive Card', zh: '第 2 张 · 核心轻交互特写' },
        whatItShows: {
          en: '1.3× zoomed single interactive exercise card (tap, speak, or match)',
          zh: '放大 1.3 倍的单一交互任务卡片，证明操作极其简单且有即时正反馈',
        },
        compositionGuide: {
          en: 'Crisp white/off-white card floating cleanly on soft contrast canvas, showing 1 single tap-to-answer interaction with a bright green "Correct!" state.',
          zh: '极干净的纯白交互卡片居中悬浮放大 1.3 倍，只展示 1 道极简点选交互 + 绿色“答对啦！”即时正反馈。',
        },
        whyThisWorks: {
          en: 'Zooming into ONE crisp interaction proves the app feels like a fun tactile game, not a wall of dense text.',
          zh: '只放大呈现“一次点选就答对”的微交互，用视觉证明操作极简、像玩游戏一样轻松，彻底消除阅读负担。',
        },
        replicationSteps: {
          en: '1) Isolate your single most fun interactive screen. 2) Zoom 1.3× so buttons & feedback banners are unmistakable.',
          zh: '1）只挑你 App 里最有趣、最轻量的 1 个交互瞬间；2）放大 1.3 倍，保留绿色/高亮正反馈状态。',
        },
        headlineFormula: { en: 'Interactive & Fun', zh: '趣味交互 即刻上手' },
        promptHint: 'Clean floating 1.3x zoomed interactive learning card with tactile rounded answer pills and joyful green success toast, crisp minimal app store poster.',
        framing: 'zoom_card',
      }),
      makeSlot({
        slot: 3,
        role: { en: 'Slot 3 · Streaks & Motivation', zh: '第 3 张 · 连胜打卡与成长曲线' },
        whatItShows: {
          en: 'Progress milestones, streak calendar, and weekly leagues motivating retention',
          zh: '清晰连胜火焰、打卡日历与周榜激励界面，拉高长期坚持预期',
        },
        compositionGuide: {
          en: 'Layered progress cards: golden streak flame badge breaking slightly upward over a clean 7-day check-in strip and trophy league.',
          zh: '叠层进度卡片构图：金色连胜火焰徽章向上微破框，下方配清晰的 7 天连续打卡条与段位排行榜。',
        },
        whyThisWorks: {
          en: 'Users know they usually quit habit apps after 3 days. Showing gamified streaks & leagues answers "How will this app keep me going?"',
          zh: '用户最怕“下载三天就吃灰”，第 3 张用连胜火焰和段位激励回答“这款 App 怎么让我持续用下去”。',
        },
        replicationSteps: {
          en: '1) Showcase your streak counter, progress ring, or milestone badges. 2) Use warm gold/orange accents for achievement.',
          zh: '1）展示打卡日历、进度环或成就徽章；2）用暖金色高光点亮成就感。',
        },
        headlineFormula: { en: 'Stay Motivated Daily', zh: '可见成长 持续打卡' },
        promptHint: 'Gamified habit streak calendar and golden flame milestone badge floating cleanly over crisp studio backdrop, motivating consumer app poster.',
        framing: 'depth_proof',
      }),
      makeSlot({
        slot: 4,
        role: { en: 'Slot 4 · Breadth of Content / AI Practice', zh: '第 4 张 · 丰富课程与 AI 实战' },
        whatItShows: {
          en: 'Wide catalog of topics/languages or real-world speaking/practice scenarios',
          zh: '丰富主题路径或 AI 场景实战对话，证明内容深度与实用价值',
        },
        compositionGuide: {
          en: 'Clean modular grid of colorful subject badges or a crisp dialogue bubble card showing practical real-life output.',
          zh: '用整齐的彩色主题图标阵列或极简对话气泡卡，直白呈现“学完真能用得上”的内容广度。',
        },
        whyThisWorks: {
          en: 'After proving fun and ease in Slots 1–3, Slot 4 proves real-world depth and breadth so serious users trust its effectiveness.',
          zh: '前三张解决“好玩、好坚持”，第 4 张证明“内容够深、真有效果”，收服理性决策用户。',
        },
        replicationSteps: {
          en: '1) Show your content library, skill tree, or AI coaching card. 2) Keep icons uniform and scannable.',
          zh: '1）展示课程库、技能树或 AI 陪练卡片；2）图标风格统一、一眼扫完不眼花。',
        },
        headlineFormula: { en: 'Real-World Practice', zh: '丰富场景 真实可用' },
        promptHint: 'Clean modular grid of colorful topic badges and crisp conversational practice UI card, playful modern editorial style.',
        framing: 'core_ui',
      }),
      makeSlot({
        slot: 5,
        role: { en: 'Slot 5 · Widgets & Social Proof', zh: '第 5 张 · 桌面小组件与科学背书' },
        whatItShows: {
          en: 'Home-screen streak widget or "Proven effective" milestone card closing the trust loop',
          zh: '可爱桌面小组件或清晰学习成效曲线，自然融入日常手机桌面',
        },
        compositionGuide: {
          en: 'Floating iOS/Android home-screen widget card zoomed cleanly on soft neutral canvas with crisp 1-line closing promise.',
          zh: '在柔和浅色底上放大呈现精致的桌面小组件卡片，顶部一句简洁收口承诺，亲切自然。',
        },
        whyThisWorks: {
          en: 'Widgets remind users the app fits effortlessly into daily life without intrusive notifications.',
          zh: '桌面小组件自带“高频陪伴感”，让用户想象到它放在自己手机桌面上的样子，顺滑促成下载。',
        },
        replicationSteps: {
          en: '1) Show your home-screen widget or cross-device sync. 2) End on a warm, trustworthy note.',
          zh: '1）展示桌面小组件或跨端同步；2）收口文案温暖克制、建立信任。',
        },
        headlineFormula: { en: 'Right on Your Home Screen', zh: '桌面组件 每日相伴' },
        promptHint: 'Playful floating mobile home-screen habit widget card on clean bright pastel backdrop, Apple editorial quality.',
        framing: 'zoom_card',
      }),
    ],
    typographyStyle: '圆润亲和粗体无衬线，强情绪动词开篇（2–5 词）',
    layoutNotes: '不放枯燥登录页，用「低门槛结果钩子 → 1.3× 轻交互 → 连胜激励 → 实战深度 → 桌面组件」构成五步闭环。',
    promptRecipe:
      'Duolingo benchmark gamified consumer app store showcase, vibrant signature studio accent backdrop, clean floating 1.3x zoomed interactive UI card with tactile rounded buttons and joyful milestone badge gently breaking edge, crisp upper 22% headroom, zero heavy black bezel',
    previewUrl: STUDIO_ASSETS.demoAppIcon,
  },

  {
    id: 'tpl_editorial_glass',
    name: 'Notion · Apple 极简杂志轨道',
    nameEn: 'Notion · Editorial Minimal',
    sourceAppName: 'Notion (Productivity Top 5)',
    appleAppId: '1232780281',
    googlePlayPackageId: 'notion.id',
    storeRank: {
      en: 'App Store Productivity Top 5 · ★ 4.8',
      zh: 'App Store 效率榜 Top 5 · ★ 4.8',
    },
    category: '效率与 AI 工具',
    sector: 'productivity',
    track: 'app_editorial',
    palette: ['#F7F8FA', '#0B0F19', '#2563EB', '#E2E8F0', '#FFFFFF'],
    backdropCss: 'linear-gradient(180deg, #F8FAFC 0%, #EEF2F7 100%)',
    copyStrategy: {
      titleFormula: {
        en: 'Brand + 3 core primitives ("Notion: Notes, Tasks, AI") — instant all-in-one clarity',
        zh: '品牌名 + 3 个高频刚需词（笔记，任务，AI），一秒讲清能替代哪些工具',
      },
      firstThreeLinesStrategy: {
        en: 'Opens with "Write, plan, organize, and ask AI — all in one workspace" using crisp parallel verbs.',
        zh: '前三行用“写作、规划、整理、AI 协作，一站搞定”的短促排比，精准击中多工具割裂的痛点。',
      },
      whyThisCopyWorks: {
        en: 'Productivity buyers hate bloated sales fluff. Calm, concrete nouns (Notes, Tasks, Docs, AI) signal serious craftsmanship.',
        zh: '效率工具用户极反感浮夸营销词，用克制精准的高频名词（笔记/任务/AI）最能建立大厂专业信任感。',
      },
    },
    backdropSpec: {
      en: 'Warm architectural off-white studio surface (#F7F8FA) with ultra-soft ambient floor shadow',
      zh: '建筑感暖灰白影棚底（#F7F8FA）+ 极克制柔和悬浮投影，靠留白立住大厂质感',
    },
    compositionSpec: {
      en: '22% crisp geometric headline on top · 1.35× floating frosted UI glass card with 1px hairline rim',
      zh: '顶部 22% 极简无衬线大标题 · 1.35× 悬浮毛玻璃核心卡片与 1px 极细边缘光',
    },
    playFeatureSpec: {
      en: 'Warm studio off-white canvas with two floating tilted glass UI modules left & right',
      zh: '浅暖灰白影棚底，左右两组悬浮磨砂卡片轻盈对称，中心留白极净无字',
    },
    slotBlueprints: [
      makeSlot({
        slot: 1,
        role: { en: 'Slot 1 · Clear Identity Hook', zh: '第 1 张 · 一句话定义产品价值' },
        whatItShows: {
          en: 'Iconic focal UI module zoomed 1.35× floating over clean studio whitespace',
          zh: '核心功能模块 1.35 倍放大悬浮特写，拒绝把密密麻麻全屏按钮倒给用户',
        },
        compositionGuide: {
          en: 'Architectural off-white canvas (#F7F8FA). Top 22% crisp ink-black headline (2–4 words). Lower 76% clean floating UI card with subtle ambient shadow and zero heavy bezel.',
          zh: '暖灰白建筑感影棚底（#F7F8FA），顶部 22% 极净深墨黑短标题（4–6 字），下方 76% 居中悬浮放大 1.35 倍的核心主卡片 + 柔和漫反射投影。',
        },
        whyThisWorks: {
          en: 'Most indie productivity apps fail by showing tiny 10px text across a full screen. Zooming 1.35× makes the UI look calm, modern, and effortlessly legible.',
          zh: '绝大多数效率工具截图败在“把满屏小字硬塞进手机框”。放大 1.35 倍聚焦 1 个核心模块，瞬间拥有 Apple 设计奖级别的呼吸感与高级感。',
        },
        replicationSteps: {
          en: '1) Never show an empty workspace—fill with crisp, realistic sample data. 2) Zoom into the hero card 1.35× on a light studio canvas.',
          zh: '1）千万别截空白页，先填好真实精致的示例日程/笔记；2）在浅灰白底上把核心卡片放大 1.35 倍悬浮展示。',
        },
        headlineFormula: { en: 'Your Work, Organized', zh: '极简专注 一键入流' },
        promptHint: 'Apple Design Award editorial productivity app store poster, warm off-white architectural backdrop, floating 1.35x zoomed clean white UI workspace card with 1px hairline border, top 22% headroom.',
        framing: 'zoom_card',
      }),
      makeSlot({
        slot: 2,
        role: { en: 'Slot 2 · Real-Life Template Showcase', zh: '第 2 张 · 真实工作/生活样例' },
        whatItShows: {
          en: 'Populated workspace showing real roadmap, timer, or weekly tracker data',
          zh: '展示填好真实数据的周计划看板或项目进度页，让用户看到「拿来就能用」',
        },
        compositionGuide: {
          en: 'Clean full-card structured layout (Kanban / checklist / timeline) with 1–2 muted accent tags (cobalt blue, emerald) guiding visual hierarchy.',
          zh: '展示结构极清晰的看板/清单/时间轴卡片，仅用 1–2 种克制强调色（钴蓝/翠绿）标出状态标签，绝不花哨。',
        },
        whyThisWorks: {
          en: 'Concrete real-world templates let users immediately picture their own projects inside the app ("Oh, I can track my week like that!").',
          zh: '具体真实的场景模板能让用户立刻把自己代入进去（“我也可以这样管我的周计划！”），转化率远高于抽象功能介绍。',
        },
        replicationSteps: {
          en: '1) Pick the #1 everyday workflow users buy your app for. 2) Populate it with clean, scannable sample items.',
          zh: '1）选用户最高频的 1 个日常场景（周计划/读书笔记/专注复盘）；2）填上简洁易读的真实示例条目。',
        },
        headlineFormula: { en: 'Plan Every Week Clearly', zh: '真实场景 开箱即用' },
        promptHint: 'Minimalist structured weekly planner and kanban UI showcase floating on warm studio off-white backdrop, crisp typography and subtle cobalt accent tags.',
        framing: 'core_ui',
      }),
      makeSlot({
        slot: 3,
        role: { en: 'Slot 3 · Modular Primitives & AI', zh: '第 3 张 · 模块化组件与 AI 提效' },
        whatItShows: {
          en: 'Stacked floating cards highlighting AI summary, notes, tasks, and quick capture',
          zh: '多张轻量浮层卡片呈现 AI 摘要、笔记、任务与快速记录的组合能力',
        },
        compositionGuide: {
          en: '2–3 overlapping frosted white cards arranged with subtle depth parallax and one highlighted AI sparkle action pill.',
          zh: '2–3 张轻盈磨砂卡片错层叠放制造空间纵深，前景突出 1 个清晰的 AI 提效/一键汇总交互条。',
        },
        whyThisWorks: {
          en: 'Demonstrates flexibility and smart AI leverage without making the product look complicated to set up.',
          zh: '既展示了产品的扩展性与 AI 提效能力，又通过极简卡片避免显得复杂难上手。',
        },
        replicationSteps: {
          en: '1) Stack 2–3 complementary feature cards cleanly. 2) Highlight one smart automation or AI shortcut.',
          zh: '1）叠放 2–3 张互补功能卡片；2）高亮 1 个最省时间的 AI 或快捷操作入口。',
        },
        headlineFormula: { en: 'Notes, Tasks & AI', zh: '多维组件 AI 提效' },
        promptHint: 'Stacked floating minimalist white UI cards showing smart AI summary pill and clean note blocks over light studio backdrop.',
        framing: 'panoramic_bridge',
      }),
      makeSlot({
        slot: 4,
        role: { en: 'Slot 4 · Visual Views & Insights', zh: '第 4 张 · 多视图切换与清晰复盘' },
        whatItShows: {
          en: 'Calendar, table, or analytics recap proving clarity at a glance',
          zh: '日历/表格/数据复盘视图，证明海量信息也能井井有条',
        },
        compositionGuide: {
          en: 'Crisp calendar or chart module centered with generous inner padding and tabular numbers.',
          zh: '居中呈现高留白的日历或效率趋势图模块，采用等宽数字与细网格线体现精密克制。',
        },
        whyThisWorks: {
          en: 'Power users swipe to Slot 4 to verify the app scales beyond simple sticky notes.',
          zh: '滑到第 4 张的深度效率用户在考察“记多了会不会乱”，清晰的多视图/统计图表直接打消顾虑。',
        },
        replicationSteps: {
          en: '1) Show your cleanest calendar, database, or weekly stats view. 2) Keep whitespace generous.',
          zh: '1）展示最干净的日历/多维视图/周报统计；2）保持充足卡片内边距。',
        },
        headlineFormula: { en: 'See the Big Picture', zh: '清晰视图 全局掌控' },
        promptHint: 'Minimalist clean calendar and weekly insights dashboard card floating on architectural off-white backdrop, editorial SaaS design.',
        framing: 'depth_proof',
      }),
      makeSlot({
        slot: 5,
        role: { en: 'Slot 5 · Sync Everywhere & Widgets', zh: '第 5 张 · 跨端同步与桌面小组件' },
        whatItShows: {
          en: 'Seamless sync across phone, tablet, and desktop + clean home-screen widgets',
          zh: '手机/平板/电脑无缝同步与原生态小组件，完成专业效率闭环',
        },
        compositionGuide: {
          en: 'Layered minimalist mobile + desktop card peeking harmoniously behind, paired with a crisp 2×2 widget.',
          zh: '极简桌面端与移动端卡片和谐错落，搭配 1 个精致小组件，收口传达“随时随地同步”。',
        },
        whyThisWorks: {
          en: 'Cross-device sync is a top decision factor for paid productivity users.',
          zh: '多端无缝同步是效率工具付费转化的核心临门一脚，放在第 5 张完美收尾。',
        },
        replicationSteps: {
          en: '1) Show mobile + desktop harmony or lock-screen/home widgets. 2) Keep copy short and reassuring.',
          zh: '1）展示多端同步或锁屏/桌面小组件；2）收口文案简洁克制。',
        },
        headlineFormula: { en: 'Synced Across Every Device', zh: '跨端同步 随时记录' },
        promptHint: 'Minimalist multi-device editorial showcase with clean phone and desktop glass cards synced seamlessly on off-white studio surface.',
        framing: 'depth_proof',
      }),
    ],
    typographyStyle: '现代几何无衬线大标题（Plus Jakarta Sans）+ 克制字距，2–4 词极简钩子',
    layoutNotes: '柔和影棚浅灰白渐变底 + 1px 极细玻璃边缘光，将核心功能组件放大 1.35× 悬浮特写。',
    promptRecipe:
      'Notion and Apple Design Award editorial app store showcase poster, clean warm architectural off-white studio backdrop, floating zoomed-in frosted glass UI card at 1.35x scale with 1px hairline rim light and soft ambient shadow, crisp minimal typography headroom, zero heavy phone frame',
    previewUrl: STUDIO_ASSETS.editorialAi,
  },

  {
    id: 'tpl_dark_studio_pro',
    name: 'ChatGPT · 深邃影棚直觉交互模板',
    nameEn: 'ChatGPT · Dark Studio Direct',
    sourceAppName: 'ChatGPT (OpenAI)',
    appleAppId: '6448311069',
    googlePlayPackageId: 'com.openai.chatgpt',
    storeRank: {
      en: 'App Store & Play #1 Overall Free App · ★ 4.8',
      zh: 'App Store & Google Play 总榜 #1 · ★ 4.8',
    },
    category: '效率与 AI 工具',
    sector: 'productivity',
    track: 'app_editorial',
    palette: ['#0B0F19', '#1E293B', '#3B82F6', '#94A3B8', '#F8FAFC'],
    backdropCss: 'linear-gradient(165deg, #090D16 0%, #172033 100%)',
    copyStrategy: {
      titleFormula: {
        en: 'Pure iconic 1-word brand ("ChatGPT") — confidence through extreme simplicity',
        zh: '极净品牌名（ChatGPT），靠克制与自信立住头部 AI 专业感',
      },
      firstThreeLinesStrategy: {
        en: 'Opens with "The official app by OpenAI — instant answers, tailored advice, creative inspiration."',
        zh: '前三行先明牌“官方出品”建立权威信任，再以“即时解答、专属建议、灵感创作”三大日常价值落脚。',
      },
      whyThisCopyWorks: {
        en: 'AI apps suffer from user skepticism ("Is this a wrapper? What can I actually ask?"). Concrete everyday prompts beat tech buzzwords every time.',
        zh: 'AI 应用最怕堆砌大模型参数术语，用具体日常问题（写方案、识图、语音练口语）最能打动普通用户下载。',
      },
    },
    backdropSpec: {
      en: 'Monochromatic matte obsidian charcoal (#0B0F19) with subtle directional rim light, zero cheap neon',
      zh: '深炭黑影棚哑光底（#0B0F19）+ 定向微弱轮廓光，杜绝廉价霓虹发光',
    },
    compositionSpec: {
      en: 'Classic text-top (20%) · centered razor-sharp dark UI below focusing 100% on prompt & output',
      zh: '经典「顶字底机」极净对称构图：顶部 20% 浅灰白短句 + 下方居中高清深色主界面',
    },
    playFeatureSpec: {
      en: 'Matte slate studio canvas with precision waveform/dial graphics balanced on sides',
      zh: '深炭灰哑光影棚底 + 极简波形或精密表盘分列左右，保持徕卡式克制高级感',
    },
    slotBlueprints: [
      makeSlot({
        slot: 1,
        role: { en: 'Slot 1 · Instant Prompt → Answer', zh: '第 1 张 · 直球“所问即答”演示' },
        whatItShows: {
          en: 'Single crisp prompt → immediate structured answer in razor-sharp dark UI',
          zh: '一屏呈现「输入一句真实问题 → 即刻出高质量结果」，零多余干扰',
        },
        compositionGuide: {
          en: 'Matte charcoal backdrop (#0B0F19). Top 20% clean white headline. Lower 78% centered high-contrast dark chat/tool card showing 1 concrete prompt and 1 crisp output.',
          zh: '深炭黑哑光影棚底（#0B0F19），顶部 20% 纯白极简短标题，下方 78% 居中呈现高对比深色主卡片，只放“1 句具体提问 + 1 段清晰回答”。',
        },
        whyThisWorks: {
          en: 'Showing a real, relatable question proves utility in 1 second—far more persuasive than abstract sci-fi orbs.',
          zh: '用一句真实日常提问直接展示输出质量，比放抽象科幻发光球说服力高出十倍。',
        },
        replicationSteps: {
          en: '1) Write 1 ultra-relatable user prompt in your screenshot. 2) Keep response crisp and readable at 20% thumbnail size.',
          zh: '1）在截图里放一句用户最常问的真实需求；2）输出排版精炼，确保缩略图也能一眼看懂结构。',
        },
        headlineFormula: { en: 'Instant Answers Anywhere', zh: '所问即答 极速直达' },
        promptHint: 'Matte obsidian charcoal studio backdrop with razor-sharp floating dark AI chat UI card showing clean prompt and structured answer, Leica minimalism, top 20% headroom.',
        framing: 'core_ui',
      }),
      makeSlot({
        slot: 2,
        role: { en: 'Slot 2 · Voice & Multimodal Magic', zh: '第 2 张 · 语音与识图多模态特写' },
        whatItShows: {
          en: 'Glowing minimalist voice orb / waveform or camera-to-insight interaction zoomed in center',
          zh: '聚焦极简语音球/波形或拍照识图分析特写，拉开与普通文字工具的代差',
        },
        compositionGuide: {
          en: 'Centered high-craft voice waveform or clean photo-analysis card floating with directional top rim light.',
          zh: '居中放大极简语音声波球或拍照识图卡片，用定向顶光营造克制高级感，杜绝廉价霓虹。',
        },
        whyThisWorks: {
          en: 'Voice and vision feel magical on mobile—demonstrating hands-free interaction differentiates a native app from a mobile web page.',
          zh: '语音和拍照识图是移动端最强的原生体验优势，第 2 张亮出来能立刻回答“为什么不下网页版而要装 App”。',
        },
        replicationSteps: {
          en: '1) Spotlight your most impressive mobile-native capability (voice, camera, or pro dial). 2) Keep surrounding canvas ultra-clean.',
          zh: '1）突出你最惊艳的移动端原生能力（语音/相机/专业调参）；2）四周大幅留白聚焦中心。',
        },
        headlineFormula: { en: 'Talk, Snap & Discover', zh: '语音视觉 全能协同' },
        promptHint: 'Minimalist dark studio showcase featuring an elegant luminous voice orb and crisp audio waveform on matte charcoal backdrop, refined top rim light.',
        framing: 'zoom_card',
      }),
      makeSlot({
        slot: 3,
        role: { en: 'Slot 3 · Create & Visualize', zh: '第 3 张 · 灵感创作与图像生成' },
        whatItShows: {
          en: 'Text-to-image / creative drafting output proving generative power',
          zh: '一句话生成精美图像或创意方案，直观展现视觉产出上限',
        },
        compositionGuide: {
          en: 'Rich visual output card occupying 65% of lower frame with the short 1-line prompt bubble docked cleanly above it.',
          zh: '上方放 1 行极简提示词气泡，下方 65% 直接展示惊艳的生成结果图/方案卡，形成强因果冲击。',
        },
        whyThisWorks: {
          en: 'Visual creation outputs stop scrolling immediately and widen appeal from work productivity to personal creativity.',
          zh: '高颜值视觉产出最能吸引眼球，把受众从办公人群顺滑拓宽到泛创作用户。',
        },
        replicationSteps: {
          en: '1) Show your highest-craft output paired with the tiny input that created it ("small input → huge output").',
          zh: '1）展示“极简输入 → 惊艳产出”的强反差成果卡。',
        },
        headlineFormula: { en: 'Turn Ideas Into Reality', zh: '一句话 激发无限创意' },
        promptHint: 'Sleek dark studio AI creation showcase with short prompt pill above a vibrant high-craft generated artwork card, matte slate background.',
        framing: 'hero_popout',
      }),
      makeSlot({
        slot: 4,
        role: { en: 'Slot 4 · Real Daily Use Cases', zh: '第 4 张 · 覆盖高频生活与工作场景' },
        whatItShows: {
          en: 'Clean prompt chips (Summarize PDF, Plan Trip, Debug Code, Learn Language)',
          zh: '用清晰场景卡片覆盖总结文档、规划旅行、写代码、练口语等高频需求',
        },
        compositionGuide: {
          en: '3–4 neatly stacked dark glass scenario cards with crisp icons and short 3-word titles.',
          zh: '3–4 张深色磨砂场景卡整齐错落排布，每张配 1 个极简图标 + 4–6 字场景短句。',
        },
        whyThisWorks: {
          en: 'Solves the "blank page problem"—users who aren’t sure how they’d use an AI app immediately spot 2–3 tasks they need today.',
          zh: '解决用户的“空白输入框迷茫症”：看一眼就能找到 2–3 个自己今天马上用得上的场景。',
        },
        replicationSteps: {
          en: '1) List your top 3–4 everyday use cases as clean visual cards. 2) Avoid jargon; use everyday verbs.',
          zh: '1）挑 3–4 个最高频日常场景做成极简卡片；2）用大白话动词，别写晦涩术语。',
        },
        headlineFormula: { en: 'Built for Daily Flow', zh: '融入日常 效率翻倍' },
        promptHint: 'Stacked matte dark glass scenario cards with crisp monochrome icons for writing, travel, and analysis, subtle slate lighting.',
        framing: 'depth_proof',
      }),
      makeSlot({
        slot: 5,
        role: { en: 'Slot 5 · History Sync & Privacy Control', zh: '第 5 张 · 历史同步与隐私可控' },
        whatItShows: {
          en: 'Synced conversation history + clean privacy/temporary-chat toggle',
          zh: '多端对话历史同步 + 清晰隐私/无痕模式开关，打消数据安全顾虑',
        },
        compositionGuide: {
          en: 'Clean dark settings/sync card with one subtle shield/lock badge and generous dark studio breathing room.',
          zh: '简洁深色同步与隐私掌控卡片，配 1 个克制的安全盾徽标，传递大厂级专业与可靠。',
        },
        whyThisWorks: {
          en: 'Privacy and cross-device continuity are the #1 concerns before signing into an AI or pro tool.',
          zh: '隐私安全与电脑/手机同步是用户登录 AI 工具前的最后一道心防，第 5 张正面回应能显著提高转化。',
        },
        replicationSteps: {
          en: '1) Highlight sync, export, or privacy controls cleanly. 2) Keep visual tone calm and authoritative.',
          zh: '1）清晰展示同步、导出或隐私开关；2）视觉保持冷静专业。',
        },
        headlineFormula: { en: 'Synced & Private by Design', zh: '多端同步 隐私可控' },
        promptHint: 'Refined dark studio privacy and cross-device sync UI card with subtle cobalt shield accent on matte obsidian canvas.',
        framing: 'depth_proof',
      }),
    ],
    typographyStyle: '高对比浅灰白标题 + 等宽精密刻度数据',
    layoutNotes: '深炭灰影棚定向轮廓光，展示真实专业核心界面，克制微光、杜绝廉价霓虹。',
    promptRecipe:
      'ChatGPT and Halide dark studio creative tool app showcase poster, deep architectural matte charcoal slate backdrop with directional studio rim light, precision floating dark UI module with clean crisp white typography and muted cobalt accent, Leica aesthetic, zero neon glow, zero heavy bezel',
    previewUrl: STUDIO_ASSETS.darkPro,
  },

  {
    id: 'tpl_panoramic_flow',
    name: 'Strava · 跨帧全景数据模板',
    nameEn: 'Strava · Panoramic Activity Flow',
    sourceAppName: 'Strava (Top Health & Fitness)',
    appleAppId: '426826309',
    googlePlayPackageId: 'com.strava',
    storeRank: {
      en: 'App Store & Play Top 3 Health & Fitness · ★ 4.8',
      zh: 'App Store & Google Play 运动健康 Top 3 · ★ 4.8',
    },
    category: '金融与运动健康',
    sector: 'consumer',
    track: 'app_editorial',
    palette: ['#0F172A', '#FC4C02', '#2563EB', '#F8FAFC', '#10B981'],
    backdropCss: 'linear-gradient(135deg, #0F172A 0%, #1E293B 55%, #EA580C 100%)',
    copyStrategy: {
      titleFormula: {
        en: 'Brand + 3 action sports ("Strava: Run, Bike, Walk") — immediately inclusive beyond hardcore athletes',
        zh: '品牌名 + 3 项大众运动（跑步、骑行、健走），把“专业硬核”拉低到人人可参与',
      },
      firstThreeLinesStrategy: {
        en: 'Leads with "Track your fitness, map your routes, and connect with millions of active people."',
        zh: '前三行围绕“精准记录、探索路线、千万运动社区”展开，既讲工具精度又讲社群归属感。',
      },
      whyThisCopyWorks: {
        en: 'Health/finance apps convert on trust + measurable progress. Big crisp numbers + tangible route/card visuals build authority in 50ms.',
        zh: '运动健康与金融类 App 靠“专业信任感 + 可视化成果”转化，大号等宽数字与路线地图 50ms 内立住专业度。',
      },
    },
    backdropSpec: {
      en: 'Continuous panoramic gradient spanning across Slots 1 → 2 → 3 to pull the user into swiping',
      zh: '横跨第 1→2→3 张的连续全景渐变底，制造连贯画卷感并诱导用户横向右滑',
    },
    compositionSpec: {
      en: 'Tactile hero object / metric anchor in Slot 1 · edge-bleeding route & chart cards spanning into Slot 2',
      zh: '第 1 张实体感强锚点（路线/核心大数字）叠加跨边缘浮层卡片，一屏一动词',
    },
    playFeatureSpec: {
      en: 'Panoramic brand gradient with glowing route map on left and crisp metric ring on right',
      zh: '品牌高对比全景渐变底，左侧强质感轨迹地图、右侧精炼数据环，中央净空',
    },
    slotBlueprints: [
      makeSlot({
        slot: 1,
        role: { en: 'Slot 1 · Tangible Metric Anchor', zh: '第 1 张 · 实体感强信任锚点' },
        whatItShows: {
          en: 'Glowing orange 3D GPS route map + bold hero pace/distance metric establishing instant authority',
          zh: '高对比橙色 3D 运动轨迹地图 + 超大号配速/里程核心数字，50ms 内建立专业信任',
        },
        compositionGuide: {
          en: 'Dark slate-to-orange panoramic backdrop. Top 20% strong action headline. Lower 78% crisp 3D terrain route card with one oversized tabular metric ("10.4 km · 4:52/km").',
          zh: '深炭蓝过渡活力橙全景底，顶部 20% 强动词标题，下方 78% 呈现 3D 地形轨迹卡 + 1 组超大等宽核心数据（如 10.4 km）。',
        },
        whyThisWorks: {
          en: 'Big, crisp metrics and glowing map paths instantly signal "serious precision" while remaining legible at tiny search sizes.',
          zh: '大号清晰数据 + 发光轨迹线在缩略图下辨识度极高，瞬间传递“精准、专业、记录感拉满”。',
        },
        replicationSteps: {
          en: '1) Pick ONE hero metric/visual (route, balance, score) and make it huge. 2) Use 1 signature accent color on dark slate.',
          zh: '1）选 1 组最具代表性的核心数据或路线图做大做醒目；2）深底配 1 个高饱和品牌强调色。',
        },
        headlineFormula: { en: 'Track Every Move Live', zh: '精准记录 每一公里' },
        promptHint: 'Strava benchmark fitness app showcase, deep slate to vibrant orange gradient backdrop, crisp 3D topographic map with glowing orange GPS route trail and bold white metric card, top 20% headroom.',
        framing: 'hero_popout',
      }),
      makeSlot({
        slot: 2,
        role: { en: 'Slot 2 · One-Verb Analytics UI', zh: '第 2 张 · 核心趋势图表破边特写' },
        whatItShows: {
          en: 'Single focused pace/heart-rate/performance chart bleeding slightly across the edge',
          zh: '单一焦点配速/心率/趋势图表卡片略微破边延伸，只讲 1 个核心动词绝不贪多',
        },
        compositionGuide: {
          en: 'Continuation of Slot 1’s gradient; floating analytics card angled cleanly with vivid orange trend line and clear milestone peaks.',
          zh: '延续第 1 张渐变色调，浮层数据图表卡略微破边，高亮单一趋势曲线与峰值节点。',
        },
        whyThisWorks: {
          en: 'Panoramic continuity physically draws the eye from Slot 1 to Slot 2, increasing swipe-through rate.',
          zh: '跨帧延续的视觉流会自然牵引视线从第 1 张滑向第 2 张，大幅提升截图翻阅率。',
        },
        replicationSteps: {
          en: '1) Keep background flow continuous with Slot 1. 2) Spotlight 1 clean chart (never 5 tiny graphs on one screen).',
          zh: '1）保持底色与第 1 张连贯；2）整张图只放大讲透 1 张核心图表，切忌堆满小字报表。',
        },
        headlineFormula: { en: 'Analyze Your Progress', zh: '深度洞察 清晰进阶' },
        promptHint: 'Panoramic continuation slate-orange backdrop, floating sleek sports performance chart card with glowing orange elevation and pace curve bleeding gently across edge.',
        framing: 'panoramic_bridge',
      }),
      makeSlot({
        slot: 3,
        role: { en: 'Slot 3 · Community & Kudos', zh: '第 3 张 · 同好社区与点赞激励' },
        whatItShows: {
          en: 'Activity feed card with friends’ Kudos, clubs, and shared photo-route overlay',
          zh: '带照片水印的运动战绩卡与好友点赞互动，激发晒圈与社群归属感',
        },
        compositionGuide: {
          en: 'Lifestyle photo-route share card in center with floating Kudos/thumbs-up pill and clean club badge.',
          zh: '居中展示高颜值“实拍风景 + 透明数据水印”分享卡片，右上点缀简洁的点赞与俱乐部徽标。',
        },
        whyThisWorks: {
          en: 'Sharing progress with peers turns a solo utility into an addictive social habit.',
          zh: '高颜值战绩分享卡自带社交货币属性，让用户一眼就想下载来“打卡晒圈”。',
        },
        replicationSteps: {
          en: '1) Showcase your best shareable result card or community feed. 2) Keep social badges clean and authentic.',
          zh: '1）展示你产品里最适合发朋友圈的成果分享卡；2）强化社群正反馈。',
        },
        headlineFormula: { en: 'Move Together & Share', zh: '同好相伴 打卡分享' },
        promptHint: 'Modern lifestyle fitness share card overlaying glowing GPS route and clean distance stats over scenic trail photo, vibrant orange accent.',
        framing: 'zoom_card',
      }),
      makeSlot({
        slot: 4,
        role: { en: 'Slot 4 · Discover Routes & Goals', zh: '第 4 张 · 发现周边热门路线' },
        whatItShows: {
          en: 'Heatmap & curated nearby routes so users never run the same boring loop',
          zh: '周边热门热力图与精选路线推荐，解决“去哪跑/怎么练”的决策难题',
        },
        compositionGuide: {
          en: 'Full-width glowing city heatmap card with 2–3 crisp distance/elevation filter pills.',
          zh: '高对比城市路线热力图占主体，顶部配 2–3 个简洁距离/爬升筛选胶囊。',
        },
        whyThisWorks: {
          en: 'Adds discovery value beyond passive tracking—proves the app actively helps users explore and improve.',
          zh: '从“被动记录工具”升级为“主动推荐探索”，显著提升付费订阅意愿。',
        },
        replicationSteps: {
          en: '1) Highlight discovery, recommendations, or smart presets. 2) Keep map/filter UI crisp.',
          zh: '1）展示探索发现、智能推荐或精选模板库；2）筛选标签简洁清爽。',
        },
        headlineFormula: { en: 'Discover New Routes', zh: '发现附近 宝藏路线' },
        promptHint: 'Glowing city heatmap route discovery interface with bright orange popular paths and clean distance filter pills on dark slate backdrop.',
        framing: 'core_ui',
      }),
      makeSlot({
        slot: 5,
        role: { en: 'Slot 5 · Watch, Sync & Privacy', zh: '第 5 张 · 手表联动与隐私掌控' },
        whatItShows: {
          en: 'Apple Watch / wearable live companion + privacy zone control',
          zh: '智能手表联动同步与隐私安全区设置，完成专业运动闭环',
        },
        compositionGuide: {
          en: 'Clean smartwatch face card paired alongside mobile summary card on calm dark slate canvas.',
          zh: '精致智能手表界面与手机汇总卡并列呼应，暗灰底色收口尽显专业与可靠。',
        },
        whyThisWorks: {
          en: 'Wearable compatibility is a dealbreaker for fitness users; showing it in Slot 5 seals conversion.',
          zh: '手表/多设备联动是运动与健康用户的刚需，第 5 张明牌展示能直接锁单。',
        },
        replicationSteps: {
          en: '1) Show your wearable, widget, or hardware ecosystem integration. 2) Emphasize privacy & reliability.',
          zh: '1）展示手表/小组件/外部生态联动；2）收口强调稳定与隐私安全。',
        },
        headlineFormula: { en: 'Sync Watch & Devices', zh: '多端联动 安全随行' },
        promptHint: 'Sleek smartwatch and mobile fitness companion cards syncing live pace stats on matte dark slate backdrop with orange accents.',
        framing: 'depth_proof',
      }),
    ],
    typographyStyle: '强动词 benefit 大字 + 单一主强调色高亮核心指标（tabular-nums）',
    layoutNotes: 'Slot 1 建信任、Slot 2 一图一动词、背景跨帧贯通，在搜索三联图下形成极强整体感。',
    promptRecipe:
      'Strava benchmark panoramic app store poster, sleek continuous deep slate to vibrant orange gradient backdrop, tactile floating hero route and metric UI card bleeding slightly across frame edge for 3D depth, clean upper 20% headroom, zero heavy phone bezel',
    previewUrl: STUDIO_ASSETS.editorialAi,
  },

  {
    id: 'tpl_capcut_creator',
    name: 'CapCut · 暗底创作前后对比模板',
    nameEn: 'CapCut · Creator Before/After Studio',
    sourceAppName: 'CapCut (Bytedance)',
    appleAppId: '1500855883',
    googlePlayPackageId: 'com.lemon.lvoverseas',
    storeRank: {
      en: 'App Store & Play Photo/Video Top 3 · ★ 4.6',
      zh: 'App Store & Google Play 摄影录像 Top 3 · ★ 4.6',
    },
    category: '视频与创作工具',
    sector: 'productivity',
    track: 'app_editorial',
    palette: ['#09090B', '#18181B', '#06B6D4', '#A855F7', '#FFFFFF'],
    backdropCss: 'linear-gradient(160deg, #09090B 0%, #18181B 60%, #1E1B4B 100%)',
    copyStrategy: {
      titleFormula: {
        en: 'Brand + explicit category ("CapCut: Video & Photo Editor") — captures both video and photo search volume',
        zh: '品牌名 + 双核心品类（视频与图片编辑），同时吃透剪辑与修图双流量池',
      },
      firstThreeLinesStrategy: {
        en: 'Leads with "All-in-one video editor with AI captions, trending templates, and pro effects — free and easy to use."',
        zh: '前三行直给“一键 AI 字幕、爆款模板、专业特效、免费易上手”，精准击中短视频创作者“想快出片”的刚需。',
      },
      whyThisCopyWorks: {
        en: 'Creator tools win on speed-to-wow: proving a beginner can produce studio-grade video in 1 tap beats listing 50 timeline features.',
        zh: '创作类工具的核心转化点是“出片效率”：证明新手一键也能出大片，比罗列 50 个剪辑参数管用得多。',
      },
    },
    backdropSpec: {
      en: 'Pure pro-editor obsidian black (#09090B) so vibrant video frames and timeline tracks pop with cinema contrast',
      zh: '专业剪辑纯黑暗底（#09090B），让高饱和成片画面与青紫时间轴轨道电影感拉满',
    },
    compositionSpec: {
      en: 'Top 18% bold crisp white hook · lower 82% vivid video preview frame docked directly above a zoomed timeline bar',
      zh: '顶部 18% 锐利纯白大字 · 下方 82% 高颜值视频预览画幅 + 底部放大特写时间轴轨',
    },
    playFeatureSpec: {
      en: 'Vivid creator preview frame left, sleek multi-track timeline & AI caption card right, center clean',
      zh: '左侧高颜值成片画幅、右侧精致多轨时间轴与 AI 字幕卡片，中央净空',
    },
    slotBlueprints: [
      makeSlot({
        slot: 1,
        role: { en: 'Slot 1 · Studio-Grade Output + Timeline', zh: '第 1 张 · 大片成片 + 极简时间轴' },
        whatItShows: {
          en: 'Eye-catching cinematic video frame paired with a clean, approachable multi-track timeline below',
          zh: '电影感十足的成片画面 + 下方一目了然的简洁时间轴，同时传达“专业”与“好上手”',
        },
        compositionGuide: {
          en: 'Obsidian black studio canvas. Top 18% sharp white title. Center 55% vivid cinematic portrait/scene frame, bottom 25% zoomed crisp timeline track with glowing cyan playhead.',
          zh: '纯黑专业影棚底，顶部 18% 锐利白字；中部 55% 放高颜值电影感成片画面，底部 25% 放放大后的清爽时间轴与青色播放指针。',
        },
        whyThisWorks: {
          en: 'Creators judge an editor by the visual quality of the output first, and check the timeline second to see if it looks intuitive.',
          zh: '创作者先看“能剪出多好看的片”，再看“界面是不是直观好操作”。成片+简洁时间轴一屏双赢。',
        },
        replicationSteps: {
          en: '1) Use a genuinely stunning sample photo/video inside your editor frame. 2) Keep timeline tracks clean (2–3 layers max).',
          zh: '1）编辑器里务必放入高颜值样片（成片好看决定一半点击率）；2）时间轴只保留 2–3 条核心轨道避免杂乱。',
        },
        headlineFormula: { en: 'Edit Like a Pro Fast', zh: '轻松剪辑 一秒出大片' },
        promptHint: 'Pro dark video editor App Store poster, obsidian black backdrop, vibrant cinematic travel video frame above sleek glowing cyan-accented multi-track timeline, top 18% headroom.',
        framing: 'core_ui',
      }),
      makeSlot({
        slot: 2,
        role: { en: 'Slot 2 · 1-Tap AI Magic (Captions / Cutout)', zh: '第 2 张 · 一键 AI 字幕/抠图魔法' },
        whatItShows: {
          en: 'Split Before/After or bold auto-generated dynamic captions popping over the video',
          zh: '竖线对比前后效果或动感自动 AI 字幕弹出，1 秒看懂“省时黑科技”',
        },
        compositionGuide: {
          en: 'Clean vertical split slider (Before vs After) or 1.3× zoomed kinetic subtitle styling over vivid subject.',
          zh: '用极简竖向对比滑块呈现“原片 vs AI 精修”，或将自动生成的潮流动态字幕放大 1.3 倍叠加在主体上。',
        },
        whyThisWorks: {
          en: 'Before/After is the highest-converting visual pattern in Photo & Video—zero explanation needed to prove immediate value.',
          zh: '“前后对比”是摄影剪辑类转化率最高、理解成本最低的视觉公式，一眼看懂工具带来的质变。',
        },
        replicationSteps: {
          en: '1) Pick your #1 time-saving AI feature (auto-captions, background removal, color grade). 2) Show unmistakable Before → After.',
          zh: '1）挑最省时的 1 个 AI 魔法（自动字幕/智能抠像/一键调色）；2）做强烈的“前后对比”视觉差。',
        },
        headlineFormula: { en: 'Auto Captions & AI Cutout', zh: '智能字幕 一键 AI 抠像' },
        promptHint: 'Dark creator studio poster showing crisp vertical Before/After AI background removal and bold glowing auto-captions over vibrant portrait.',
        framing: 'zoom_card',
      }),
      makeSlot({
        slot: 3,
        role: { en: 'Slot 3 · Trending Templates Gallery', zh: '第 3 张 · 爆款同款模板一键套用' },
        whatItShows: {
          en: 'Vibrant staggered grid of ready-to-use trending video templates',
          zh: '错落有致的潮流卡点模板瀑布流，告诉新手“不会剪也能一键套模板”',
        },
        compositionGuide: {
          en: 'Clean 2-column staggered template cards with subtle play indicators and vibrant cover photography.',
          zh: '双列错落排布高颜值模板封面卡片，暗底衬托亮片，传递“海量爆款同款随手用”。',
        },
        whyThisWorks: {
          en: 'Removes intimidation for beginners—most casual users install video editors specifically to drop their clips into trending templates.',
          zh: '彻底消除新手的剪辑畏难心理：大量普通用户装剪辑软件就是为了直接套爆款卡点模板。',
        },
        replicationSteps: {
          en: '1) Showcase 4–6 of your most aesthetic ready-made templates. 2) Keep cover frames cohesive and colorful.',
          zh: '1）精选 4–6 张高颜值现成模板做成瀑布流；2）封面色调协调亮眼。',
        },
        headlineFormula: { en: '1-Tap Trending Templates', zh: '海量爆款 一键套模板' },
        promptHint: 'Staggered vibrant video template cards gallery floating over obsidian dark canvas with subtle cyan highlights, modern creator app poster.',
        framing: 'panoramic_bridge',
      }),
      makeSlot({
        slot: 4,
        role: { en: 'Slot 4 · Effects, Filters & Audio', zh: '第 4 张 · 电影滤镜与潮流音效' },
        whatItShows: {
          en: 'Floating filter/LUT strip + glowing audio beat markers synced to video',
          zh: '悬浮滤镜胶片条 + 音乐节拍踩点波形，展现精细质感与丰富素材库',
        },
        compositionGuide: {
          en: 'Horizontal floating filter thumbnails + crisp cyan/purple waveform bar layered cleanly over the lower frame.',
          zh: '横向悬浮电影滤镜预览条 + 青紫双色音频踩点波形，层次利落有专业后期感。',
        },
        whyThisWorks: {
          en: 'Convinces intermediate creators that the app has deep finishing polish (color, sound, transitions).',
          zh: '向进阶创作者证明软件不止能粗剪，调色、转场、音乐踩点一应俱全。',
        },
        replicationSteps: {
          en: '1) Pair your filter/preset bar with an audio waveform or transition preview. 2) Keep labels minimal.',
          zh: '1）把滤镜预设条和音乐波形组合呈现；2）去掉小字说明，靠色彩质感说话。',
        },
        headlineFormula: { en: 'Cinema Filters & Beats', zh: '电影滤镜 踩点特效' },
        promptHint: 'Sleek dark editor UI showing glowing color grading filter strip and purple-cyan audio beat waveform beneath vibrant frame.',
        framing: 'zoom_card',
      }),
      makeSlot({
        slot: 5,
        role: { en: 'Slot 5 · 4K Export & Direct Share', zh: '第 5 张 · 4K 极速导出直发全平台' },
        whatItShows: {
          en: 'Crisp 4K 60fps export badge + effortless 1-tap sharing workflow',
          zh: '4K 60fps 高清无损导出刻度卡，给创作者最安心的交付保障',
        },
        compositionGuide: {
          en: 'Centered clean dark export card featuring bold "4K · 60fps" typography and smooth progress arc.',
          zh: '居中放极简深色导出设置卡，突出“4K · 60fps”等宽大字与流畅导出进度环，干脆利落收尾。',
        },
        whyThisWorks: {
          en: 'Export quality (resolution, frame rate, speed) is the #1 technical question creators check before switching editors.',
          zh: '导出清晰度与帧率是创作者最关心的技术底线，第 5 张明牌展示 4K 60fps 直接打消后顾之忧。',
        },
        replicationSteps: {
          en: '1) Highlight your highest export quality or instant sharing flow. 2) Use clean monospace spec callouts.',
          zh: '1）展示最高导出规格（4K/无损/多格式）或极速分享体验；2）用等宽字体强化专业感。',
        },
        headlineFormula: { en: 'Export in Crisp 4K 60fps', zh: '4K 高清 极速导出' },
        promptHint: 'Minimalist obsidian dark export card showcasing crisp 4K 60fps badge and luminous cyan completion ring, pro creative app poster.',
        framing: 'depth_proof',
      }),
    ],
    typographyStyle: '锐利高对比白字 + 青紫微光功能标签，暗底衬出高饱和成片',
    layoutNotes: '用「大片成片+简洁时间轴 → 前后对比 AI 魔法 → 爆款模板库 → 滤镜音效 → 4K 导出」五步击穿新手与进阶创作者。',
    promptRecipe:
      'CapCut benchmark dark creator studio App Store poster, pure obsidian black backdrop, vibrant cinematic video frame docked cleanly above glowing cyan multi-track timeline, crisp top 18% white headline headroom, zero heavy phone bezel',
    previewUrl: STUDIO_ASSETS.darkPro,
  },

  {
    id: 'tpl_calm_wellness',
    name: 'Calm · 氛围沉浸治愈模板',
    nameEn: 'Calm · Atmospheric Wellness Serenity',
    sourceAppName: 'Calm (Apple App of the Year)',
    appleAppId: '571800810',
    googlePlayPackageId: 'com.calm.android',
    storeRank: {
      en: 'App Store & Play #1 Sleep & Meditation · ★ 4.8',
      zh: 'App Store & Google Play 冥想睡眠畅销榜 #1 · ★ 4.8',
    },
    category: '健康与生活方式',
    sector: 'consumer',
    track: 'app_editorial',
    palette: ['#0F2942', '#1D4ED8', '#38BDF8', '#A78BFA', '#F8FAFC'],
    backdropCss: 'linear-gradient(170deg, #0D1B3E 0%, #1E40AF 52%, #312E81 100%)',
    copyStrategy: {
      titleFormula: {
        en: 'Single emotional state word ("Calm") — the product name IS the promised feeling',
        zh: '单一情绪结果词命名（Calm），名字本身就是用户想要获得的感受',
      },
      firstThreeLinesStrategy: {
        en: 'Opens with "Join the millions experiencing better sleep, lower stress, and less anxiety" — social proof + 3 concrete emotional reliefs.',
        zh: '前三行用“千万用户信赖 + 睡得更香、缓解压力、减少焦虑”三大精准痛点直击失眠与高压人群。',
      },
      whyThisCopyWorks: {
        en: 'Lifestyle & wellness users buy an emotional atmosphere, not UI buttons. Soft serenity in both copy and color immediately lowers heart rate.',
        zh: '生活方式与治愈类应用卖的是“情绪氛围”而不是功能按钮，视觉与文案一秒让人静下来就已经赢了。',
      },
    },
    backdropSpec: {
      en: 'Serene twilight-indigo to aurora-blue smooth atmospheric gradient with soft dreamy depth',
      zh: '静谧暮夜靛蓝到极光蓝柔和渐变底，自带呼吸感与入睡氛围',
    },
    compositionSpec: {
      en: 'Top 24% airy thin-to-semibold serene headline · lower 74% translucent glass audio/breathing card floating over atmospheric nature art',
      zh: '顶部 24% 舒展轻盈标题 · 下方 74% 半透明磨砂音频/呼吸卡片悬浮于静谧自然景致之上',
    },
    playFeatureSpec: {
      en: 'Dreamy twilight lake gradient with soft glowing breathing circle left and serene soundscape card right',
      zh: '静谧暮色湖面渐变底，左侧柔和呼吸光环、右侧睡前音景卡片，中央净空',
    },
    slotBlueprints: [
      makeSlot({
        slot: 1,
        role: { en: 'Slot 1 · Instant Emotional Atmosphere', zh: '第 1 张 · 一秒入静的情绪氛围钩子' },
        whatItShows: {
          en: 'Serene glowing breathing ring / twilight nature soundscape player floating peacefully',
          zh: '静谧暮夜自然风景与柔光呼吸引导/音频播放卡，看一眼就想深呼吸',
        },
        compositionGuide: {
          en: 'Deep calming twilight-blue gradient. Generous top 24% airy white headline with wide line-height. Lower 74% soft translucent glass player card over dreamy lake/starlight art.',
          zh: '深邃柔和的暮夜靛蓝渐变底，顶部留足 24% 舒展空间放轻盈白字；下方 74% 用半透明磨砂音频卡片叠加静谧星夜/湖泊景致。',
        },
        whyThisWorks: {
          en: 'In a noisy app store full of loud red/yellow banners, serene twilight minimalism acts as a visual oasis that stops stressed users cold.',
          zh: '在满屏高饱和红黄叫卖的应用商店里，极静谧的蓝紫氛围感就像一片视觉绿洲，瞬间戳中焦虑/失眠用户。',
        },
        replicationSteps: {
          en: '1) Lead with emotional mood, not cluttered UI. 2) Use generous whitespace/line-height and translucent glass layers.',
          zh: '1）首图先造情绪氛围，隐藏复杂导航栏；2）加大字距行距与磨砂透明层次营造高级呼吸感。',
        },
        headlineFormula: { en: 'Sleep Deeper Tonight', zh: '静享今夜 深度好眠' },
        promptHint: 'Calm benchmark serene wellness app store poster, dreamy twilight indigo-to-aurora blue atmospheric gradient, translucent frosted glass sleep soundscape player floating over peaceful starlit lake, airy top 24% headroom.',
        framing: 'hero_popout',
      }),
      makeSlot({
        slot: 2,
        role: { en: 'Slot 2 · Curated Sleep & Sound Library', zh: '第 2 张 · 精选助眠故事与白噪音库' },
        whatItShows: {
          en: 'Cozy illustrated audio cards (Rain on Leaves, Sleep Stories, Deep Focus)',
          zh: '高质感插画音频专辑卡片（林间雨声、睡前故事、深度白噪音），展示丰富内容库',
        },
        compositionGuide: {
          en: 'Clean 2×2 grid of dreamy illustrated audio cover cards with subtle duration tags (15 min / 30 min).',
          zh: '2×2 整齐排布高审美插画音频封面，只保留极克制的时长标签（15 分钟 / 30 分钟），一眼看懂内容丰富度。',
        },
        whyThisWorks: {
          en: 'Content-driven subscription apps must look rich and bespoke—gorgeous cover art immediately justifies a recurring subscription.',
          zh: '内容订阅类 App 必须靠“高质感内容矩阵”撑起付费价值，精美封面一眼让人觉得值回票价。',
        },
        replicationSteps: {
          en: '1) Showcase 4 bespoke illustrated content covers. 2) Keep text labels short and poetic.',
          zh: '1）精选 4 张高颜值内容/音景封面做 2×2 矩阵；2）标题简短有画面感。',
        },
        headlineFormula: { en: 'Sleep Stories & Rain Sounds', zh: '睡前故事 自然白噪' },
        promptHint: 'Serene 2x2 grid of dreamy illustrated sleep story and nature soundscape audio cards floating over deep twilight blue backdrop.',
        framing: 'core_ui',
      }),
      makeSlot({
        slot: 3,
        role: { en: 'Slot 3 · Guided Breathing & Quick Relief', zh: '第 3 张 · 3 分钟快速减压呼吸引导' },
        whatItShows: {
          en: 'Luminous expanding breathing circle ("Inhale… Exhale…") for instant stress relief',
          zh: '柔和发光的呼吸引导光环特写，证明“只需 3 分钟就能缓解焦虑”',
        },
        compositionGuide: {
          en: 'Centered concentric soft-glow breathing halo occupying 60% of lower frame on smooth indigo-violet backdrop.',
          zh: '居中放柔和同心光晕呼吸环占下半区 60%，背景极净，视觉焦点 100% 落在平静节奏上。',
        },
        whyThisWorks: {
          en: 'Addresses daytime anxiety alongside nighttime sleep—doubling the moments of day a user reaches for the app.',
          zh: '从“晚上助眠”拓展到“白天随时 3 分钟减压”，直接把用户的使用频次翻倍。',
        },
        replicationSteps: {
          en: '1) Spotlight your quickest 1–3 minute relief tool. 2) Use soft concentric glow instead of hard lines.',
          zh: '1）突出最快见效的 1–3 分钟核心轻功能；2）用柔和光晕替代生硬线条。',
        },
        headlineFormula: { en: 'Breathe & Unwind Fast', zh: '三分钟 找回平静' },
        promptHint: 'Minimalist luminous concentric breathing meditation circle glowing softly on serene deep indigo-violet twilight backdrop.',
        framing: 'zoom_card',
      }),
      makeSlot({
        slot: 4,
        role: { en: 'Slot 4 · Personalized Daily Programs', zh: '第 4 张 · 个性化每日定制计划' },
        whatItShows: {
          en: 'Clean daily check-in & personalized mood/goal path (Better Sleep, Less Stress, Focus)',
          zh: '简洁每日心情打卡与个性化目标路径，体现“懂你的专属陪伴”',
        },
        compositionGuide: {
          en: 'Soft frosted goal-selection pills stacked cleanly with gentle checkmarks and warm moonlight highlights.',
          zh: '柔和磨砂目标胶囊与每日心情曲线整齐排布，点缀温暖月光色高亮。',
        },
        whyThisWorks: {
          en: 'Personalization increases perceived relevance—users feel the app adapts specifically to their life.',
          zh: '个性化定制感能大幅提升用户贴合度预期，让产品从“通用音频播放器”升级为“专属疗愈伙伴”。',
        },
        replicationSteps: {
          en: '1) Show your mood check-in or personalized recommendation card. 2) Keep pill choices clean (3–4 options).',
          zh: '1）展示心情记录或个性化推荐界面；2）选项控制在 3–4 个以内保持清爽。',
        },
        headlineFormula: { en: 'Tailored to Your Mood', zh: '专属计划 温柔陪伴' },
        promptHint: 'Translucent frosted glass personalized wellness goals and daily mood check-in cards floating on calm twilight aurora backdrop.',
        framing: 'depth_proof',
      }),
      makeSlot({
        slot: 5,
        role: { en: 'Slot 5 · Mindful Progress & Reminders', zh: '第 5 张 · 温和记录与睡前提醒' },
        whatItShows: {
          en: 'Peaceful weekly mindful minutes summary + gentle bedtime wind-down reminder',
          zh: '柔和的每周冥想/睡眠时长复盘与温柔睡前提醒，完成长期习惯闭环',
        },
        compositionGuide: {
          en: 'Minimalist translucent stats ring ("42 Mindful Mins") + gentle bedtime chime card on serene dusk gradient.',
          zh: '极简磨砂周报统计环搭配温柔睡前提醒卡片，用平静而笃定的视觉收尾。',
        },
        whyThisWorks: {
          en: 'Closes with tangible progress without aggressive gamification—matching the calm brand promise.',
          zh: '用克制温和的进度反馈证明长期效果，不制造打卡焦虑，与品牌治愈调性高度统一。',
        },
        replicationSteps: {
          en: '1) Show gentle weekly progress or bedtime reminders. 2) Keep tone encouraging and pressure-free.',
          zh: '1）展示温和的周统计或睡前提醒；2）语气放松无压力。',
        },
        headlineFormula: { en: 'Build a Calmer Routine', zh: '点滴积累 养成好眠' },
        promptHint: 'Peaceful translucent weekly mindfulness progress ring and bedtime reminder card over serene dusk indigo gradient.',
        framing: 'depth_proof',
      }),
    ],
    typographyStyle: '轻盈舒展无衬线大字 + 宽行距留白，蓝紫暮夜渐变营造治愈氛围',
    layoutNotes: '氛围感先行，用「暮夜入静钩子 → 精美音景库 → 呼吸引导 → 个性化陪伴 → 温和复盘」打造高付费转化健康生活模板。',
    promptRecipe:
      'Calm Apple App of the Year serene wellness App Store poster, smooth twilight indigo to aurora blue atmospheric gradient, translucent frosted glass meditation and sleep card floating peacefully, airy top 24% headroom, zero harsh edges, zero heavy phone bezel',
    previewUrl: STUDIO_ASSETS.editorialAi,
  },
];
