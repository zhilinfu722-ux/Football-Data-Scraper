import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const zh = {
  navbar: {
    logo: '足球预测',
    home: '首页',
    predictions: '预测',
    matches: '比赛',
    teams: '球队',
    leagues: '联赛',
    profile: '个人中心',
    settings: '设置',
    signOut: '退出登录',
    signIn: '登录',
    signUp: '注册'
  },
  home: {
    heroTitle: '足球预测',
    heroSubtitle: '基于 AI 的全球各大联赛足球比赛预测，提供带置信度评分的精准预测参考。',
    viewPredictions: '查看预测',
    liveMatches: '实时比赛',
    featuresTitle: '为什么选择我们的预测？',
    features: [
      {
        title: 'AI 驱动的预测',
        description: '先进的机器学习算法分析球队表现、历史数据和统计规律，生成准确的预测。'
      },
      {
        title: '多类投注盘口',
        description: '全面覆盖胜/平/负、双方进球、大小球及亚洲盘口等多种投注市场。'
      },
      {
        title: '实时更新',
        description: '数据每小时通过自动化工作流更新，确保你始终掌握最新信息。'
      },
      {
        title: '置信度评分',
        description: '每条预测都附带基于统计分析和历史表现得出的置信度评分。'
      },
      {
        title: '历史数据分析',
        description: '提供 2020 至 2025 年完整的球队统计、交锋记录与表现趋势。'
      },
      {
        title: '全球赛事覆盖',
        description: '覆盖欧洲主要联赛、国际赛事及新兴足球市场。'
      }
    ],
    stats: {
      todayMatches: '今日比赛',
      highConfidence: '高置信度',
      leaguesCovered: '覆盖联赛'
    },
    predictionsSection: '今日预测',
    viewAll: '查看全部',
    noPredictions: '今日暂无预测',
    leaguesSection: '支持的联赛',
    leagues: [
      { name: '英超', country: '🏴󠁧󠁢󠁥󠁮󠁧󠁿' },
      { name: '西甲', country: '🇪🇸' },
      { name: '意甲', country: '🇮🇹' },
      { name: '德甲', country: '🇩🇪' },
      { name: '法甲', country: '🇫🇷' },
      { name: '欧冠', country: '🌍' }
    ],
    ctaTitle: '准备好开始了吗？',
    ctaSubtitle: '加入数千名信任我们 AI 预测服务的用户，让投注决策更明智。',
    getStartedFree: '免费开始',
    browsePredictions: '浏览预测'
  },
  predictions: {
    title: '足球预测',
    subtitle: '针对即将开始的足球比赛，提供带置信度评分的 AI 精准预测参考',
    tabs: {
      upcoming: '近期',
      today: '今天',
      tomorrow: '明天',
      highConfidence: '高置信度',
      all: '全部预测'
    },
    filters: {
      title: '筛选',
      league: '联赛',
      allLeagues: '全部联赛',
      minConfidence: '最低置信度',
      maxConfidence: '最高置信度',
      fromDate: '起始日期',
      toDate: '结束日期'
    },
    sort: {
      label: '排序：',
      confidence: '置信度',
      date: '日期',
      homeWinProbability: '主队胜率',
      awayWinProbability: '客队胜率'
    },
    leagueOptions: {
      premier: '英超',
      laLiga: '西甲',
      serieA: '意甲',
      bundesliga: '德甲',
      ligue1: '法甲',
      championsLeague: '欧冠'
    },
    loading: '加载中...',
    count: '{{count}} 条预测',
    empty: '暂无可用的预测',
    loadMore: '加载更多预测'
  },
  matches: {
    title: '足球比赛',
    subtitle: '来自各大联赛的实时和即将开始的足球比赛',
    placeholder: '比赛将在此处展示'
  },
  teams: {
    title: '球队',
    searchPlaceholder: '按名称或国家搜索球队...',
    noTeamsFound: '未找到球队',
    noTeamsAvailable: '暂无球队数据',
    tryAdjusting: '请尝试调整搜索关键词',
    willAppear: '数据加载完成后球队将显示在此处',
    founded: '成立年份：{{year}}',
    fetchFailed: '获取球队数据失败'
  },
  leagues: {
    title: '联赛',
    searchPlaceholder: '按名称或国家搜索联赛...',
    noLeaguesFound: '未找到联赛',
    noLeaguesAvailable: '暂无联赛数据',
    tryAdjusting: '请尝试调整搜索关键词',
    willAppear: '数据加载完成后联赛将显示在此处',
    season: '赛季：{{season}}',
    fetchFailed: '获取联赛数据失败'
  },
  login: {
    or: '或',
    title: '登录你的账户',
    createAccountLink: '创建新账户',
    emailLabel: '电子邮箱',
    passwordLabel: '密码',
    emailPlaceholder: '请输入邮箱',
    passwordPlaceholder: '请输入密码',
    signingIn: '登录中...',
    signIn: '登录',
    forgotPassword: '忘记密码？'
  },
  register: {
    title: '创建你的账户',
    signInLink: '登录已有账户',
    usernameLabel: '用户名',
    emailLabel: '电子邮箱',
    passwordLabel: '密码',
    usernamePlaceholder: '请输入用户名',
    emailPlaceholder: '请输入邮箱',
    passwordPlaceholder: '请输入密码',
    creatingAccount: '创建中...',
    createAccount: '创建账户',
    termsIntro: '创建账户即表示你同意我们的',
    termsOfService: '服务条款',
    and: '和',
    privacyPolicy: '隐私政策'
  },
  profile: {
    pleaseSignIn: '请先登录',
    needSignIn: '你需要登录才能查看个人资料',
    memberSince: '注册时间：{{date}}',
    signOut: '退出登录',
    savedPredictions: '已保存的预测',
    settings: '设置',
    noSavedPredictions: '暂无已保存的预测',
    startSaving: '开始保存预测，它们会显示在这里',
    predictionLabel: '预测：{{winner}}',
    confidenceLabel: '置信度：{{confidence}}%',
    emailNotifications: '邮件通知',
    darkMode: '深色模式',
    comingSoon: '即将推出',
    fetchFailed: '获取已保存的预测失败',
    signedOutSuccess: '已成功退出登录',
    signOutFailed: '退出登录失败'
  },
  predictionCard: {
    confidence: '{{value}}% 置信度',
    vs: 'VS',
    match: '比赛',
    prediction: '预测结果',
    home: '主队',
    draw: '平局',
    away: '客队',
    viewMatchDetails: '查看比赛详情',
    savePrediction: '保存预测'
  },
  auth: {
    registrationSuccess: '注册成功！请查收邮件完成账户验证。',
    registrationFailed: '注册失败',
    signedInSuccessfully: '登录成功！',
    signInFailed: '登录失败',
    signedOutSuccessfully: '已成功退出登录！',
    signOutFailed: '退出登录失败'
  },
  predictionsContext: {
    fetchFailed: '获取预测数据失败',
    fetchTodayFailed: '获取今日预测失败',
    fetchTomorrowFailed: '获取明日预测失败',
    fetchHighConfidenceFailed: '获取高置信度预测失败',
    saveSuccess: '预测保存成功！',
    saveFailed: '保存预测失败'
  }
};

i18n.use(initReactI18next).init({
  resources: {
    zh: { translation: zh }
  },
  lng: 'zh',
  fallbackLng: 'zh',
  interpolation: {
    escapeValue: false
  }
});

export default i18n;
