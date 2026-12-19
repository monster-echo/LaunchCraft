import type {
  RealStoreListingSnapshot,
  StoreTemplate,
  TemplateSlotSpec,
} from '../types/storeListing';

export interface RawCatalogEntry {
  chart: string;
  rank: number;
  listing: RealStoreListingSnapshot;
}

type Archetype =
  | 'game_puzzle'
  | 'game_action_strategy'
  | 'app_productivity'
  | 'app_creator'
  | 'app_consumer';

function detectArchetype(listing: RealStoreListingSnapshot, chart: string): Archetype {
  const hay = `${listing.primaryGenre} ${(listing.genres || []).join(' ')} ${chart} ${listing.trackName}`.toLowerCase();
  if (/game|游戏/.test(listing.primaryGenre.toLowerCase())) {
    if (/puzzle|match|word|board|card|trivia|screw|merge|casual|益智|消除|桌游|休闲/.test(hay)) {
      return 'game_puzzle';
    }
    return 'game_action_strategy';
  }
  if (/photo|video|graphics|design|music|entertainment|摄影|录像|设计|剪辑/.test(hay)) {
    return 'app_creator';
  }
  if (/productivity|business|developer|utilities|reference|education|效率|工具|商务|教育/.test(hay)) {
    return 'app_productivity';
  }
  return 'app_consumer';
}

const ARCHETYPE_PALETTES: Record<Archetype, string[]> = {
  game_puzzle: ['#0B1B4D', '#2563EB', '#F59E0B', '#10B981', '#F8FAFC'],
  game_action_strategy: ['#0F172A', '#DC2626', '#F59E0B', '#38BDF8', '#F8FAFC'],
  app_productivity: ['#F8FAFC', '#0B0F19', '#2563EB', '#64748B', '#FFFFFF'],
  app_creator: ['#09090B', '#18181B', '#06B6D4', '#A855F7', '#FFFFFF'],
  app_consumer: ['#0F172A', '#16A34A', '#38BDF8', '#F97316', '#FFFFFF'],
};

const ARCHETYPE_BACKDROPS: Record<Archetype, string> = {
  game_puzzle: 'linear-gradient(155deg, #0B1B4D 0%, #2563EB 60%, #1E293B 100%)',
  game_action_strategy: 'linear-gradient(155deg, #0F172A 0%, #1E3A8A 55%, #991B1B 100%)',
  app_productivity: 'linear-gradient(180deg, #F8FAFC 0%, #E2E8F0 100%)',
  app_creator: 'linear-gradient(160deg, #09090B 0%, #18181B 60%, #312E81 100%)',
  app_consumer: 'linear-gradient(155deg, #0F172A 0%, #0369A1 60%, #0D9488 100%)',
};

function buildArchetypeSlots(
  archetype: Archetype,
  appName: string
): TemplateSlotSpec[] {
  const isGame = archetype === 'game_puzzle' || archetype === 'game_action_strategy';
  const framings: TemplateSlotSpec['framing'][] = [
    'hero_popout',
    'core_ui',
    'zoom_card',
    'panoramic_bridge',
    'depth_proof',
  ];

  const templates: Record<
    Archetype,
    Array<{
      roleZh: string;
      roleEn: string;
      compZh: string;
      compEn: string;
      whyZh: string;
      whyEn: string;
      repZh: string;
      repEn: string;
      hlZh: string;
      hlEn: string;
    }>
  > = {
    game_puzzle: [
      {
        roleZh: '第 1 张 · 满屏局中爽点钩子',
        roleEn: 'Slot 1 · Climax Gameplay Hook',
        compZh: '无手机外框满屏直出高密度实机棋盘占 80%，顶部或底部压高对比大字条，20% 缩略图 1 秒看懂玩法。',
        compEn: 'Full-bleed frameless oversized gameplay board (80% coverage) with bold high-contrast headline readable at 20% search scale.',
        whyZh: '休闲益智用户在搜索页 3 秒内决定点击，直接展示正在连消/拆解的高潮帧比登录页转化率高 30%+。',
        whyEn: 'Casual puzzle players decide in <3s; showing an active combo climax outperforms static menus by 30%+.',
        repZh: `参照「${appName}」首图密度：去掉缩小手机框，放大你的核心棋盘并加入 1 个动态操作反馈。`,
        repEn: `Mirror ${appName} Slot 1 density: drop outer bezel, enlarge your core board, and capture an active mid-move moment.`,
        hlZh: '一秒上手 极速解压',
        hlEn: 'Match & Clear Fast',
      },
      {
        roleZh: '第 2 张 · 核心循环与规则清晰度',
        roleEn: 'Slot 2 · Core Loop Clarity',
        compZh: '居中正视展示清晰局中态，搭配单一点击手势或高亮提示，不靠说明书就能看懂操作因果。',
        compEn: 'Straight-on unobstructed mid-level board with a single visual cue showing action → reward.',
        whyZh: '承接首图爽感后立刻回答“怎么玩”，彻底打消休闲玩家“太复杂学不会”的顾虑。',
        whyEn: 'Answers "How do I play?" immediately after Slot 1 hooks curiosity, removing learning friction.',
        repZh: `对照「${appName}」第 2 张：挑一张布局清爽、一眼能看出下一步怎么赢的实机局面。`,
        repEn: `Mirror ${appName} Slot 2: capture a clean mid-game board with one obvious winning move.`,
        hlZh: '巧妙拆解 顺滑通关',
        hlEn: 'Clever Puzzle Flow',
      },
      {
        roleZh: '第 3 张 · 进阶机关与关卡深度',
        roleEn: 'Slot 3 · Depth & Special Mechanics',
        compZh: '展示高密度叠层、特殊障碍机关或主题变体关卡，在搜索三联图最后一格建立耐玩度认知。',
        compEn: 'Showcase denser multi-layer levels or special blockers to close the 3-up search strip with proven depth.',
        whyZh: '第 3 张决定核心益智用户是否觉得“值得长期留存”，避免显得像 5 分钟玩腻的小游戏。',
        whyEn: 'Proves long-term depth so puzzle fans know it won’t get repetitive after five minutes.',
        repZh: `对照「${appName}」第 3 张：展示你中后期最有特色的机关或高完成度玩法画面。`,
        repEn: `Mirror ${appName} Slot 3: feature your standout mid-to-late level mechanic or theme.`,
        hlZh: '百变机关 烧脑进阶',
        hlEn: 'Challenge Yourself',
      },
      {
        roleZh: '第 4 张 · 强力道具破局特效',
        roleEn: 'Slot 4 · Power-Up & Booster VFX',
        compZh: '局部放大 1.25× 聚焦道具触发瞬间的爆裂/消除特效，搭配简洁视觉气泡强化爽感。',
        compEn: 'Zoom 1.25× onto an active booster smashing or clearing obstacles with vivid particle sparks.',
        whyZh: '视觉化的道具清屏特效让玩家确信卡关时有爽快解法，大幅提升下载安全感。',
        whyEn: 'Action VFX proves tough levels feel empowering rather than frustrating.',
        repZh: `对照「${appName}」第 4 张：放大你最爽的 1 个道具并做出触发瞬间的粒子特效。`,
        repEn: `Mirror ${appName} Slot 4: enlarge your signature booster mid-activation with glowing VFX.`,
        hlZh: '强力道具 轻松破局',
        hlEn: 'Unleash Smart Boosters',
      },
      {
        roleZh: '第 5 张 · 收集图鉴 / 每日离线畅玩',
        roleEn: 'Slot 5 · Collection & Daily Retention',
        compZh: '展示高完成度皮肤图鉴、装潢成品或每日锦标赛奖杯（绝不放空荡荡的 0% 锁头）。',
        compEn: 'Highlight a richly unlocked collection, completed room, or daily trophy board (never empty locked slots).',
        whyZh: '用丰厚收集成果与离线/每日活动收口，打消最后顾虑促成安装。',
        whyEn: 'Closes with tangible progression rewards and daily/offline freedom.',
        repZh: `对照「${appName}」第 5 张：展示高完成度收藏成品或每日挑战激励界面。`,
        repEn: `Mirror ${appName} Slot 5: showcase 80%+ unlocked rewards or daily challenge milestones.`,
        hlZh: '每日挑战 离线畅玩',
        hlEn: 'Collect & Play Offline',
      },
    ],
    game_action_strategy: [
      {
        roleZh: '第 1 张 · 强冲突/高潮战斗钩子',
        roleEn: 'Slot 1 · High-Impact Action Hook',
        compZh: '满屏 82% 展示技能对撞、冷暖反差战场或角色破框冲锋，顶部/底部 18% 配极粗大标题。',
        compEn: 'Full-bleed 82% high-energy combat/world climax with bold 18% headline zone and zero heavy bezels.',
        whyZh: '动作与策略玩家第一眼看美术精度、视角与战斗张力，首图直给大场面最能拉升点击率。',
        whyEn: 'Action & strategy players immediately judge art craft, camera angle, and intensity from Slot 1.',
        repZh: `参照「${appName}」首图张力：截取你最具电影感的大招对撞或核心基地高光帧。`,
        repEn: `Mirror ${appName} Slot 1: capture your most cinematic combat clash or hero focal scene.`,
        hlZh: '热血开战 极限爽感',
        hlEn: 'Epic Battles Live',
      },
      {
        roleZh: '第 2 张 · 核心角色/阵容/建设系统',
        roleEn: 'Slot 2 · Heroes, Gear & Base Building',
        compZh: '三角站位英雄群像或 3/4 等距城建全景，清晰展示养成与收集深度。',
        compEn: 'Triangular hero lineup or isometric base progression view showcasing rich progression.',
        whyZh: '回答“我能养成什么/收集什么”，激发中重度玩家的长期投入欲。',
        whyEn: 'Shows tangible progression and playable variety that drives mid-core retention.',
        repZh: `对照「${appName}」第 2 张：挑 3 位辨识度最高的英雄或满级核心建筑居中呈现。`,
        repEn: `Mirror ${appName} Slot 2: spotlight your 3 most iconic characters or upgraded base.`,
        hlZh: '百变英雄 自由搭配',
        hlEn: 'Build Your Squad',
      },
      {
        roleZh: '第 3 张 · 多模式与大地图格局',
        roleEn: 'Slot 3 · Modes & World Scale',
        compZh: '斜切分屏或高空大地图视角展示多种玩法模式与宏大世界观。',
        compEn: 'Clean diagonal split or wide strategic world map proving content breadth.',
        whyZh: '在搜索三联图第 3 格证明玩法丰富，覆盖独狼与社交开黑两类受众。',
        whyEn: 'Proves rich variety across solo and multiplayer modes inside the Search 3-up.',
        repZh: `对照「${appName}」第 3 张：用大地图或双模式对比展现游戏体量。`,
        repEn: `Mirror ${appName} Slot 3: highlight multiple game modes or world map scale.`,
        hlZh: '多元模式 宏大战场',
        hlEn: 'Explore Vast Worlds',
      },
      {
        roleZh: '第 4 张 · 终极技能与策略逆转',
        roleEn: 'Slot 4 · Ultimate Skills & Tactics',
        compZh: '1.3× 局部近景特写觉醒大招、连携技能或关键战局逆转瞬间。',
        compEn: '1.3× close-up of a signature ultimate ability or decisive tactical combo.',
        whyZh: '强化操作上限与策略爽感，打动高价值核心玩家。',
        whyEn: 'Appeals to competitive players seeking skill expression and clutch moments.',
        repZh: `对照「${appName}」第 4 张：放大最具冲击力的必杀技或关键策略界面。`,
        repEn: `Mirror ${appName} Slot 4: zoom into your highest-impact skill or tactical payoff.`,
        hlZh: '极限操作 一招制胜',
        hlEn: 'Master Epic Combos',
      },
      {
        roleZh: '第 5 张 · 联盟社交与赛季荣耀',
        roleEn: 'Slot 5 · Alliances & Ranked Glory',
        compZh: '排位徽章、联盟集结或小队胜利欢呼画面，配简洁号召短句收尾。',
        compEn: 'Ranked crest, alliance rally, or squad victory celebration closing the funnel.',
        whyZh: '竞技荣誉感与好友组队是动作/SLG 游戏最稳的长期留存锚点。',
        whyEn: 'Social competition and ranked status anchor long-term retention.',
        repZh: `对照「${appName}」第 5 张：展示排位段位、联盟或组队开黑荣耀瞬间。`,
        repEn: `Mirror ${appName} Slot 5: feature ranked tiers, guild wars, or squad victory.`,
        hlZh: '好友集结 冲击巅峰',
        hlEn: 'Team Up & Conquer',
      },
    ],
    app_productivity: [
      {
        roleZh: '第 1 张 · 一句话定义核心价值',
        roleEn: 'Slot 1 · Clear Value Identity',
        compZh: '极净浅灰白或深炭影棚底，顶部 22% 几何无衬线大标题，下方 1.35× 放大悬浮核心主卡片。',
        compEn: 'Clean architectural studio canvas, top 22% crisp headline, 1.35× zoomed floating hero UI card.',
        whyZh: '效率工具最忌把满屏小字硬塞进手机框；放大核心卡片能瞬间立住大厂专业与呼吸感。',
        whyEn: 'Zooming into one focal card avoids tiny unreadable UI and projects Apple Design Award craft.',
        repZh: `参照「${appName}」首图克制感：填好真实示例数据，只放大展示最核心的 1 个模块。`,
        repEn: `Mirror ${appName} Slot 1: populate with crisp realistic sample data and zoom 1.35× into your hero module.`,
        hlZh: '极简高效 一键直达',
        hlEn: 'Work Smarter Faster',
      },
      {
        roleZh: '第 2 张 · 真实高频场景模板',
        roleEn: 'Slot 2 · Real-World Workflow',
        compZh: '展示填满真实日程/文档/AI 结果的结构化界面，仅用 1–2 个克制强调色标出重点。',
        compEn: 'Structured workspace populated with realistic daily tasks/docs and restrained accent tags.',
        whyZh: '让用户一眼看到“拿来就能用”，直接代入自己的日常工作流。',
        whyEn: 'Concrete sample workflows let users picture their own work inside the app immediately.',
        repZh: `对照「${appName}」第 2 张：选用户最高频的 1 个工作流做成开箱即用样例。`,
        repEn: `Mirror ${appName} Slot 2: showcase your #1 everyday workflow with scannable items.`,
        hlZh: '真实场景 开箱即用',
        hlEn: 'Built for Daily Flow',
      },
      {
        roleZh: '第 3 张 · 智能提效 / 模块化组合',
        roleEn: 'Slot 3 · Smart Automation & AI',
        compZh: '2–3 张轻盈浮层卡片错落叠放，高亮 1 个最省时间的 AI 或快捷操作入口。',
        compEn: '2–3 stacked frosted cards highlighting your smartest automation or AI shortcut.',
        whyZh: '展示效率倍增的差异化亮点，同时保持界面清爽不显复杂。',
        whyEn: 'Proves modern leverage and depth without overwhelming new users.',
        repZh: `对照「${appName}」第 3 张：突出最省时间的智能汇总/快捷操作能力。`,
        repEn: `Mirror ${appName} Slot 3: spotlight your top time-saving AI or shortcut action.`,
        hlZh: '智能协同 效率翻倍',
        hlEn: 'Automate Busywork',
      },
      {
        roleZh: '第 4 张 · 多视图与清晰复盘',
        roleEn: 'Slot 4 · Views & Analytics',
        compZh: '居中呈现高留白日历、统计图表或清晰列表，采用等宽数字体现精密感。',
        compEn: 'Generously padded calendar, chart, or recap dashboard using crisp tabular numbers.',
        whyZh: '向重度效率用户证明内容再多也能井井有条、一眼掌控全局。',
        whyEn: 'Reassures power users that the tool scales cleanly as their data grows.',
        repZh: `对照「${appName}」第 4 张：展示最干净的统计复盘、日历或分类视图。`,
        repEn: `Mirror ${appName} Slot 4: display your cleanest insights, calendar, or organized view.`,
        hlZh: '清晰复盘 全局掌控',
        hlEn: 'Clarity at a Glance',
      },
      {
        roleZh: '第 5 张 · 跨端同步与隐私可靠',
        roleEn: 'Slot 5 · Sync, Widgets & Privacy',
        compZh: '手机 + 桌面小组件/多端同步和谐排布，收口传达稳定与数据安全。',
        compEn: 'Harmonious mobile + widget/cross-device sync card closing on reliability and privacy.',
        whyZh: '多端无缝同步与隐私可控是效率工具付费转化的关键临门一脚。',
        whyEn: 'Cross-device sync and privacy control remove the final barrier to adoption.',
        repZh: `对照「${appName}」第 5 张：展示小组件、云同步或隐私安全掌控。`,
        repEn: `Mirror ${appName} Slot 5: feature widgets, cloud sync, or privacy controls.`,
        hlZh: '多端同步 隐私可控',
        hlEn: 'Synced & Private',
      },
    ],
    app_creator: [
      {
        roleZh: '第 1 张 · 高颜值成片 + 简洁操作条',
        roleEn: 'Slot 1 · Studio Output + Clean Controls',
        compZh: '深色影棚暗底衬出高饱和成片画幅占 55%，下方紧贴放大后的极简时间轴/调参条。',
        compEn: 'Obsidian dark backdrop framing a vibrant output image/video above a clean zoomed control bar.',
        whyZh: '创作工具用户先看“能出多好看的片”，再看“界面是不是好上手”，一屏同时回答两个问题。',
        whyEn: 'Creators judge output quality first and UI approachability second—this answers both instantly.',
        repZh: `参照「${appName}」首图：务必换上高颜值样片，底部只留 2–3 条核心控制轨。`,
        repEn: `Mirror ${appName} Slot 1: use a stunning sample photo/clip paired with minimal controls.`,
        hlZh: '轻松创作 一秒出大片',
        hlEn: 'Create Like a Pro',
      },
      {
        roleZh: '第 2 张 · 前后对比 / 一键 AI 魔法',
        roleEn: 'Slot 2 · Before/After AI Magic',
        compZh: '竖向对比滑块或 1.3× 放大特写展示原片→精修/抠图/字幕的瞬间质变。',
        compEn: 'Clean Before/After split or 1.3× zoomed AI effect proving instant transformation.',
        whyZh: '“前后对比”是摄影视频类转化率最高、零理解成本的视觉公式。',
        whyEn: 'Before/After is the highest-converting visual proof in photo & video.',
        repZh: `对照「${appName}」第 2 张：把你最惊艳的一键功能做成清晰的前后对比图。`,
        repEn: `Mirror ${appName} Slot 2: showcase your #1 one-tap transformation as Before → After.`,
        hlZh: '一键精修 瞬间焕新',
        hlEn: '1-Tap AI Magic',
      },
      {
        roleZh: '第 3 张 · 爆款模板与灵感库',
        roleEn: 'Slot 3 · Ready-Made Templates',
        compZh: '错落瀑布流展示 4–6 张高颜值现成模板封面，消除新手的创作畏难感。',
        compEn: 'Staggered gallery of 4–6 vibrant ready-to-use templates lowering beginner friction.',
        whyZh: '大量普通用户下载创作工具就是为了直接套现成爆款模板。',
        whyEn: 'Convinces beginners they can produce great results in seconds via templates.',
        repZh: `对照「${appName}」第 3 张：精选最吸睛的预设/滤镜/模板做成整齐画廊。`,
        repEn: `Mirror ${appName} Slot 3: display your most aesthetic presets or templates.`,
        hlZh: '海量模板 一键同款',
        hlEn: 'Trending Templates',
      },
      {
        roleZh: '第 4 张 · 专业滤镜、音效与精调',
        roleEn: 'Slot 4 · Pro Polish & Effects',
        compZh: '悬浮滤镜胶片条 + 波形/曲线特写，展现精细后期能力。',
        compEn: 'Floating filter strip + waveform/curve callout demonstrating pro finishing depth.',
        whyZh: '向进阶创作者证明不止能套模板，细节调参同样强大。',
        whyEn: 'Wins over intermediate creators looking for fine-grained control.',
        repZh: `对照「${appName}」第 4 张：展示滤镜条、调色盘或音频踩点细节。`,
        repEn: `Mirror ${appName} Slot 4: highlight filters, color grading, or audio tools.`,
        hlZh: '电影质感 精细调校',
        hlEn: 'Pro Filters & Sound',
      },
      {
        roleZh: '第 5 张 · 高清极速导出与分享',
        roleEn: 'Slot 5 · Crisp Export & Share',
        compZh: '居中深色导出规格卡，用等宽大字突出高清/无损/一键分享。',
        compEn: 'Centered dark export card highlighting high-res specs and 1-tap sharing.',
        whyZh: '导出清晰度与速度是创作者决定留存的关键技术底线。',
        whyEn: 'Export quality and speed seal the decision for serious creators.',
        repZh: `对照「${appName}」第 5 张：明牌展示最高导出画质或一键发布流程。`,
        repEn: `Mirror ${appName} Slot 5: spotlight your top export resolution and instant share.`,
        hlZh: '高清无损 极速导出',
        hlEn: 'Export in Crisp 4K',
      },
    ],
    app_consumer: [
      {
        roleZh: '第 1 张 · 情绪结果与强信任锚点',
        roleEn: 'Slot 1 · Emotional Outcome Hook',
        compZh: '高辨识度品牌渐变底 + 顶部 22% 情绪大字，下方悬浮放大 1.3× 的核心结果/数据/氛围卡片。',
        compEn: 'Signature brand backdrop, top 22% outcome headline, 1.3× floating hero result/atmosphere card.',
        whyZh: '消费与生活类 App 卖的是“更好的自己/更省心的生活”，首图直接给结果情绪比罗列菜单更打动人。',
        whyEn: 'Consumer apps sell an outcome or feeling—leading with the payoff beats listing menu tabs.',
        repZh: `参照「${appName}」首图：用你的标志性品牌色铺底，首图只讲最强情绪回报。`,
        repEn: `Mirror ${appName} Slot 1: lead with your signature brand color and #1 user outcome.`,
        hlZh: '轻松开启 美好改变',
        hlEn: 'Feel Better Every Day',
      },
      {
        roleZh: '第 2 张 · 核心轻交互特写',
        roleEn: 'Slot 2 · Effortless Core Action',
        compZh: '放大展示单一高频核心卡片（记录/点选/追踪），一屏只讲 1 个动词绝不贪多。',
        compEn: 'Zoom into one crisp core interaction card—strictly one verb per frame.',
        whyZh: '证明日常使用零负担、30 秒就能完成一次正反馈交互。',
        whyEn: 'Proves everyday usage is effortless and immediately rewarding.',
        repZh: `对照「${appName}」第 2 张：只放大 1 个最轻快的核心操作界面。`,
        repEn: `Mirror ${appName} Slot 2: isolate your single cleanest daily interaction.`,
        hlZh: '轻简操作 即刻上手',
        hlEn: 'Simple & Intuitive',
      },
      {
        roleZh: '第 3 张 · 进度成长与社交激励',
        roleEn: 'Slot 3 · Progress & Community',
        compZh: '清晰打卡曲线、成就徽章或高颜值分享卡片，拉高长期坚持与晒圈意愿。',
        compEn: 'Clean streak chart, milestone badge, or shareable result card boosting retention.',
        whyZh: '回答“怎么帮我坚持用下去”，把工具升级为有正反馈的长期习惯。',
        whyEn: 'Shows how the app keeps users motivated beyond day 3.',
        repZh: `对照「${appName}」第 3 张：展示成长进度环、打卡记录或精美分享卡。`,
        repEn: `Mirror ${appName} Slot 3: highlight progress rings, streaks, or shareable cards.`,
        hlZh: '可见成长 持续相伴',
        hlEn: 'Track Real Progress',
      },
      {
        roleZh: '第 4 张 · 丰富内容与个性化推荐',
        roleEn: 'Slot 4 · Personalized Discovery',
        compZh: '整齐的精选内容卡片矩阵或个性化推荐标签，展现内容厚度与贴合度。',
        compEn: 'Clean curated discovery grid or personalized goal pills demonstrating rich breadth.',
        whyZh: '让用户感到内容丰富且懂自己，大幅提高订阅转化率。',
        whyEn: 'Demonstrates tailored relevance and rich value worthy of subscription.',
        repZh: `对照「${appName}」第 4 张：展示精选内容库、路线发现或个性化推荐。`,
        repEn: `Mirror ${appName} Slot 4: feature curated library, discovery, or personalization.`,
        hlZh: '懂你所需 专属推荐',
        hlEn: 'Tailored Just for You',
      },
      {
        roleZh: '第 5 张 · 桌面组件、手表与隐私守护',
        roleEn: 'Slot 5 · Widgets, Sync & Trust',
        compZh: '悬浮桌面小组件、手表联动或隐私安全承诺，温暖笃定地完成下载闭环。',
        compEn: 'Floating home-screen widget, wearable sync, or privacy assurance sealing trust.',
        whyZh: '小组件与隐私承诺自带高频陪伴与安全感，顺滑促成最终安装。',
        whyEn: 'Widgets and privacy assurance close the trust loop naturally.',
        repZh: `对照「${appName}」第 5 张：展示桌面小组件、多设备同步或隐私保护。`,
        repEn: `Mirror ${appName} Slot 5: showcase widgets, wearable sync, or privacy care.`,
        hlZh: '贴心组件 每日相伴',
        hlEn: 'Always Ready With You',
      },
    ],
  };

  return templates[archetype].map((item, idx) => ({
    slot: (idx + 1) as 1 | 2 | 3 | 4 | 5,
    role: { zh: item.roleZh, en: item.roleEn },
    whatItShows: {
      zh: `${appName} 真实上架第 ${idx + 1} 张商店截图参考`,
      en: `Live ${appName} App Store screenshot #${idx + 1}`,
    },
    compositionGuide: { zh: item.compZh, en: item.compEn },
    whyThisWorks: { zh: item.whyZh, en: item.whyEn },
    replicationSteps: { zh: item.repZh, en: item.repEn },
    headlineFormula: { zh: item.hlZh, en: item.hlEn },
    framing: framings[idx],
    promptHint: `${isGame ? 'Commercial mobile game' : 'Commercial editorial app'} store poster inspired by ${appName} Slot ${idx + 1} composition density and conversion hierarchy, adapted 100% to the user's own art style and brand palette, zero heavy phone bezel.`,
  }));
}

export function buildTemplateFromCatalogEntry(entry: RawCatalogEntry): StoreTemplate {
  const { listing, chart, rank } = entry;
  const archetype = detectArchetype(listing, chart);
  const isGame = archetype === 'game_puzzle' || archetype === 'game_action_strategy';
  const sector: StoreTemplate['sector'] = isGame
    ? 'game'
    : archetype === 'app_productivity' || archetype === 'app_creator'
      ? 'productivity'
      : 'consumer';

  return {
    id: `tpl_cat_${listing.storeId}`,
    name: `${listing.trackName}`,
    nameEn: `${listing.trackName}`,
    sourceAppName: `${listing.trackName} (${listing.developer})`,
    appleAppId: listing.storeId,
    realListing: listing,
    copyStrategy: {
      titleFormula: {
        en: `Live title "${listing.trackName}" anchors brand identity cleanly in ${listing.primaryGenre}.`,
        zh: `真实上架标题「${listing.trackName}」将品牌辨识度与 ${listing.primaryGenre} 品类心智精准结合。`,
      },
      firstThreeLinesStrategy: {
        en: 'Leads with the #1 player/user outcome in the opening lines before the store "More" fold.',
        zh: '详情页折叠前的前三行直接交代核心价值与最大卖点，确保不展开也能看懂为什么下载。',
      },
      whyThisCopyWorks: {
        en: `Proven live store performer (${chart} #${rank}${listing.rating ? ` · ★ ${listing.rating}` : ''}) balancing crisp hooks with authentic proof.`,
        zh: `真实榜单验证（${chart} #${rank}${listing.rating ? ` · ★ ${listing.rating}` : ''}），用短句钩子配合清晰场景说明降低用户决策成本。`,
      },
    },
    storeRank: {
      en: `${chart} #${rank} · ${listing.primaryGenre}${listing.rating ? ` · ★ ${listing.rating}` : ''}`,
      zh: `${chart} #${rank} · ${listing.primaryGenre}${listing.rating ? ` · ★ ${listing.rating}` : ''}`,
    },
    category: listing.primaryGenre,
    sector,
    track: isGame ? 'game_popout' : 'app_editorial',
    palette: ARCHETYPE_PALETTES[archetype],
    backdropCss: ARCHETYPE_BACKDROPS[archetype],
    backdropSpec: {
      en: `Live ${listing.primaryGenre} benchmark canvas from ${listing.trackName} (${listing.screenshots.length} real screenshots).`,
      zh: `基于 ${listing.trackName}（${listing.developer}）真实线上 ${listing.screenshots.length} 张商店截图构建的 ${listing.primaryGenre} 商业参考底图。`,
    },
    compositionSpec: {
      en: isGame
        ? 'Full-bleed 78%–82% gameplay focal area + crisp high-contrast headline readable at 20% search scale.'
        : 'Clean 22% headline headroom + 1.3× zoomed focal UI module with restrained brand accents.',
      zh: isGame
        ? '无框 78%–82% 高密度实机画面 + 缩略图 1 秒可读高反差大标题。'
        : '顶部 22% 极简标题安全区 + 1.3× 放大核心界面卡片与克制品牌强调色。',
    },
    slotBlueprints: buildArchetypeSlots(archetype, listing.trackName),
    typographyStyle: isGame
      ? '粗体高对比展示大字 + 强视线锚点横幅'
      : '现代几何无衬线大标题 + 克制字距留白',
    layoutNotes: `真实上架标杆（${chart} #${rank}，${listing.developer}），内置 5 张实拍商店截图与逐图复刻指导。`,
    promptRecipe: `Commercial ${listing.primaryGenre} store listing poster inspired by the composition density and conversion hierarchy of top-chart ${listing.trackName}, adapted 100% to the user's own art style and brand palette, zero heavy phone bezel, zero fake store badges.`,
    previewUrl: listing.screenshots[0] || listing.iconUrl,
  };
}
