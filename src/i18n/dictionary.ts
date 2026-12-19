export type Locale = 'en' | 'zh';

export interface StudioStrings {
  nav: {
    import: string;
    studio: string;
    templates: string;
    mcp: string;
    pricing: string;
    signIn: string;
    saveCloud: string;
    saving: string;
    saved: string;
    signInToSave: string;
  };
  intake: {
    eyebrow: string;
    headline: string;
    repoPlaceholder: string;
    ideaPlaceholder: string;
    uploadTitle: string;
    analyzeCta: string;
    analyzingCta: string;
    openStudio: string;
    newProject: string;
    stageApple: string;
    stagePlay: string;
    stageHarmony: string;
  };
  studio: {
    canvasTitle: string;
    search3Up: string;
    productPage: string;
    guidesOn: string;
    guidesOff: string;
    exportPng: string;
    editMeta: string;
    closeMeta: string;
    chatTitle: string;
    chatPlaceholder: string;
    chatSend: string;
    chatGenerating: string;
    chatUndo: string;
    quickPrompts: { label: string; prompt: string }[];
    overlayToggle: string;
    overlayEnabled: string;
    overlayPosition: string;
    overlayTop: string;
    overlayCenter: string;
    overlayBottom: string;
    overlayWeight: string;
    overlayScale: string;
    overlayAlign: string;
    overlayAlignLeft: string;
    overlayAlignCenter: string;
    overlayColor: string;
    overlayBezel: string;
    bezelNone: string;
    bezelIphone: string;
    bezelIpad: string;
    bezelAndroid: string;
    bezelIphoneComplianceWarn: string;
    applyOverlayAll: string;
    localizeMultiSize: string;
    activeLocaleLabel: string;
    sourceLocale: string;
    top10Overseas: string;
    translateAllSlots: string;
    translatingSlots: string;
    derivedSizesLabel: string;
    exportBatchZip: string;
    searchLocalesPlaceholder: string;
  };
  templates: {
    title: string;
    all: string;
    game: string;
    app: string;
    extractTitle: string;
    extractInputPlaceholder: string;
    extractUpload: string;
    extractCta: string;
    extracting: string;
    useInStudio: string;
  };
  mcp: {
    title: string;
    publishCta: string;
    copyConfig: string;
    copied: string;
    auditTitle: string;
    contactTitle: string;
    checkAdsTxt: string;
    onlyIssues: string;
  };
  pricing: {
    title: string;
    subtitle: string;
    monthly: string;
    annual: string;
    saveBadge: string;
    perMonth: string;
    billedAnnually: string;
    compareTitle: string;
    activePlanLabel: string;
    selectPlan: string;
    currentPlan: string;
    checkoutTitle: string;
    checkoutConfirm: string;
  };
}

export const DICTIONARY: Record<Locale, StudioStrings> = {
  en: {
    nav: {
      import: 'Import',
      studio: 'Studio',
      templates: 'Templates',
      mcp: 'MCP & Audit',
      pricing: 'Pricing',
      signIn: 'Sign in',
      saveCloud: 'Sync Cloud',
      saving: 'Syncing...',
      saved: 'Synced',
      signInToSave: 'Sign in to Sync',
    },
    intake: {
      eyebrow: 'App Store · Google Play · HarmonyOS',
      headline: 'Ship store-ready visuals & MCP from one link',
      repoPlaceholder: 'https://github.com/owner/repo',
      ideaPlaceholder: 'Optional: 1-line hook (e.g. Offline 3D screw puzzle, IAA rewarded only)',
      uploadTitle: 'Drop raw screenshots (PNG / JPG)',
      analyzeCta: 'Analyze with Gemini',
      analyzingCta: 'Analyzing repo & frames...',
      openStudio: 'Open Visual Studio',
      newProject: 'New App',
      stageApple: '6.3" Dynamic Island · 1206×2622',
      stagePlay: 'Feature Graphic · 1024×500',
      stageHarmony: 'AppGallery · 1080×1920',
    },
    studio: {
      canvasTitle: 'Storefront Visual Canvas',
      search3Up: '20% Search 3-Up',
      productPage: 'Store Page',
      guidesOn: '15% Safe Guides',
      guidesOff: 'Show Guides',
      exportPng: 'Export 24-bit PNG',
      editMeta: 'Fields',
      closeMeta: 'Done',
      chatTitle: 'Gemini Visual Copilot',
      chatPlaceholder: 'Tell Gemini how to edit this screenshot or rewrite copy...',
      chatSend: 'Send',
      chatGenerating: 'Nano Banana 3 rendering...',
      chatUndo: 'Revert',
      quickPrompts: [
        {
          label: '3D Pop-Out VFX',
          prompt:
            'Elevate this screenshot with subtle 3D pop-out particles and crisp studio rim lighting while keeping 80% real gameplay visibility and zero black phone bezels.',
        },
        {
          label: 'Apple Editorial Glass',
          prompt:
            'Restyle into a clean Apple Design Award editorial showcase with warm studio off-white gradient and a 1.35x zoomed floating glass card with 1px edge highlight.',
        },
        {
          label: '20% Thumb Contrast',
          prompt:
            'Increase foreground contrast and upper 20% headroom clarity so this slot reads instantly at 20% App Store search thumbnail scale.',
        },
        {
          label: 'Shorter Hook Copy',
          prompt:
            'Rewrite the active slot headline and subline into a punchy 2-4 word high-conversion hook compliant with store guidelines.',
        },
      ],
      overlayToggle: 'Overlay & Bezel',
      overlayEnabled: 'Deterministic Type Overlay',
      overlayPosition: 'Position',
      overlayTop: 'Top',
      overlayCenter: 'Center',
      overlayBottom: 'Bottom',
      overlayWeight: 'Weight',
      overlayScale: 'Scale',
      overlayAlign: 'Align',
      overlayAlignLeft: 'Left',
      overlayAlignCenter: 'Center',
      overlayColor: 'Color',
      overlayBezel: 'Device Bezel',
      bezelNone: 'Frameless',
      bezelIphone: 'iPhone',
      bezelIpad: 'iPad',
      bezelAndroid: 'Android',
      bezelIphoneComplianceWarn:
        'Compliance notice: iPhone bezel on Google Play or HarmonyOS risks store rejection.',
      applyOverlayAll: 'Apply to 5 Slots',
      localizeMultiSize: 'Localize & Multi-Size',
      activeLocaleLabel: 'Preview Locale',
      sourceLocale: 'Source',
      top10Overseas: 'Top 10 Overseas',
      translateAllSlots: 'Translate All 5 Slots (1 Call)',
      translatingSlots: 'Translating 5 slots...',
      derivedSizesLabel: 'Multi-Size Auto-Derivation',
      exportBatchZip: 'Export Batch ZIP',
      searchLocalesPlaceholder: 'Search 80+ store locales (e.g. ja, de-DE, ar-SA)...',
    },
    templates: {
      title: 'Top-App Visual Templates',
      all: 'All',
      game: 'Game Pop-Out',
      app: 'Editorial App',
      extractTitle: 'Clone Style from Any Top App',
      extractInputPlaceholder: 'Reference app name (e.g. Linear, Royal Match)',
      extractUpload: 'Drop reference store screenshot',
      extractCta: 'Extract Template',
      extracting: 'Extracting DNA...',
      useInStudio: 'Apply in Studio',
    },
    mcp: {
      title: 'Compliance & Web MCP',
      publishCta: 'Publish MCP',
      copyConfig: 'Copy IDE JSON',
      copied: 'Copied',
      auditTitle: 'Pre-Flight Redlines',
      contactTitle: 'Contact & app-ads.txt',
      checkAdsTxt: 'Probe app-ads.txt',
      onlyIssues: 'Issues only',
    },
    pricing: {
      title: 'Transparent pricing for every launch',
      subtitle: 'Generate three-platform assets, iterate with Gemini + Nano Banana 3, and ship via Web MCP.',
      monthly: 'Monthly',
      annual: 'Annual',
      saveBadge: 'Save 20%',
      perMonth: '/ mo',
      billedAnnually: 'billed annually',
      compareTitle: 'Plan specifications',
      activePlanLabel: 'Active Workspace Plan',
      selectPlan: 'Choose Plan',
      currentPlan: 'Current Plan',
      checkoutTitle: 'Confirm Workspace Upgrade',
      checkoutConfirm: 'Activate Plan',
    },
  },
  zh: {
    nav: {
      import: '导入',
      studio: '视觉画布',
      templates: '模板吸图',
      mcp: '合规与 MCP',
      pricing: '定价',
      signIn: 'Google 登录',
      saveCloud: '同步云端',
      saving: '同步中...',
      saved: '已同步',
      signInToSave: '登录后同步',
    },
    intake: {
      eyebrow: 'Apple App Store · Google Play · 鸿蒙 AppGallery',
      headline: '丢入仓库或截图，直出三端海报与 MCP',
      repoPlaceholder: 'https://github.com/owner/repo',
      ideaPlaceholder: '可选：一句话补充卖点（如：纯激励视频无内购 3D 解压益智）',
      uploadTitle: '拖入或上传实机截图（PNG / JPG）',
      analyzeCta: 'Gemini 智能分析',
      analyzingCta: '正在解析仓库与画面...',
      openStudio: '进入视觉画布',
      newProject: '新建项目',
      stageApple: '6.3" 灵动岛 · 1206×2622',
      stagePlay: '置顶大图 · 1024×500',
      stageHarmony: '鸿蒙商店 · 1080×1920',
    },
    studio: {
      canvasTitle: '三端实景视觉画布',
      search3Up: '20% 搜索三联',
      productPage: '商店详情页',
      guidesOn: '15% 安全区',
      guidesOff: '显示安全线',
      exportPng: '导出无 Alpha PNG',
      editMeta: '字段微调',
      closeMeta: '收起字段',
      chatTitle: 'Gemini 视觉对话优化',
      chatPlaceholder: '直接告诉 Gemini 怎么改这张截图或优化标题...',
      chatSend: '发送',
      chatGenerating: 'Nano Banana 3 渲染中...',
      chatUndo: '撤回此图',
      quickPrompts: [
        {
          label: '3D 破框爽感',
          prompt:
            '用商业级 3D 破框粒子与柔和轮廓光升级这张截图，保持 80% 实机清晰度，彻底去除黑厚手机边框与假角标。',
        },
        {
          label: 'Apple 杂志玻璃风',
          prompt:
            '改造成 Apple Design Award 极简杂志视觉，浅暖灰白影棚渐变底 + 1.35 倍放大悬浮毛玻璃卡片与 1px 边缘光。',
        },
        {
          label: '强化 20% 缩略图对比',
          prompt:
            '增强画面主体对比度并清理顶部 20% 留白区，确保在 App Store 搜索页 20% 缩略图下 1 秒看懂玩法。',
        },
        {
          label: '精炼大字钩子',
          prompt:
            '帮我把当前槽位的大字标题和副标题改写得更有停滑钩子，严格符合三端字符与鸿蒙防违禁词规范。',
        },
      ],
      overlayToggle: '文字与设备框',
      overlayEnabled: '确定性文字叠加 ($0)',
      overlayPosition: '位置',
      overlayTop: '顶部',
      overlayCenter: '居中',
      overlayBottom: '底部',
      overlayWeight: '字重',
      overlayScale: '字号',
      overlayAlign: '对齐',
      overlayAlignLeft: '居左',
      overlayAlignCenter: '居中',
      overlayColor: '字色',
      overlayBezel: '设备边框',
      bezelNone: '无边框',
      bezelIphone: 'iPhone',
      bezelIpad: 'iPad',
      bezelAndroid: 'Android',
      bezelIphoneComplianceWarn:
        '合规提示：在 Google Play 或鸿蒙商店使用 iPhone 边框可能触发拒审。',
      applyOverlayAll: '应用到全部 5 槽位',
      localizeMultiSize: '出海多语言与多尺寸',
      activeLocaleLabel: '预览语言',
      sourceLocale: '源语言',
      top10Overseas: '出海 Top 10',
      translateAllSlots: '一键翻译全部 5 槽位 (1 次调用)',
      translatingSlots: '正在翻译全部槽位...',
      derivedSizesLabel: '多尺寸自动派生',
      exportBatchZip: '导出全量批次 ZIP',
      searchLocalesPlaceholder: '搜索 80+ 商店语言（如 ja、de-DE、ar-SA）...',
    },
    templates: {
      title: '大厂标杆视觉模板库',
      all: '全部',
      game: '游戏破框轨道',
      app: '工具杂志轨道',
      extractTitle: '优秀 App 吸图转模板',
      extractInputPlaceholder: '参考应用名称（如 Linear、Royal Match）',
      extractUpload: '上传优秀 App 商店海报',
      extractCta: '一键吸图提取',
      extracting: '正在解析色板与构图...',
      useInStudio: '在画布中套用',
    },
    mcp: {
      title: '过审红线与 Web MCP',
      publishCta: '发布 MCP',
      copyConfig: '复制 IDE 配置',
      copied: '已复制',
      auditTitle: '自动化防拒审检查',
      contactTitle: '开发者信息与 app-ads.txt',
      checkAdsTxt: '探测 app-ads.txt',
      onlyIssues: '仅看异常',
    },
    pricing: {
      title: '清晰透明的发版方案',
      subtitle: '用 Gemini 对话 + Nano Banana 3 快速产出三端过审素材，并通过 Web MCP 直连你的开发流。',
      monthly: '按月付费',
      annual: '按年付费',
      saveBadge: '省 20%',
      perMonth: '/ 月',
      billedAnnually: '按年结算',
      compareTitle: '方案能力对比',
      activePlanLabel: '当前工作台版本',
      selectPlan: '选择此方案',
      currentPlan: '当前使用中',
      checkoutTitle: '确认升级工作台方案',
      checkoutConfirm: '立即生效',
    },
  },
};
