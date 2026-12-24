// 6 套差异化题材专属矢量 SVG 图标包（映射至 10 套沉浸式主题）
// 替代通用系统彩色 Emoji，让每种题材从顶栏、状态条、底栏到创作坞都呈现完全统一的视觉气质。
(function () {
  const NS = window.NS;

  const THEME_STYLE_META = {
    editorial_sage:   { pack: 'modern',  lightBg: true,  prefix: '',        saved: '已保存' },
    obsidian_dark:    { pack: 'modern',  lightBg: false, prefix: '',        saved: '已保存' },
    urban_coffee:     { pack: 'modern',  lightBg: true,  prefix: '手记 · ', saved: '已保存' },
    xianxia_ink:      { pack: 'guofeng', lightBg: true,  prefix: '灵台 · ', saved: '已录卷' },
    history_imperial: { pack: 'guofeng', lightBg: true,  prefix: '秘阁 · ', saved: '已归档' },
    cyberpunk_neon:   { pack: 'cyber',   lightBg: false, prefix: 'SYS://',  saved: 'SYNCED' },
    rules_horror:     { pack: 'horror',  lightBg: false, prefix: '[档案] ', saved: '已封存' },
    gothic_horror:    { pack: 'horror',  lightBg: false, prefix: '夜幕 · ', saved: '已缄封' },
    romance_rose:     { pack: 'romance', lightBg: true,  prefix: '信笺 · ', saved: '已珍藏' },
    fantasy_arcane:   { pack: 'arcane',  lightBg: false, prefix: '星轨 · ', saved: '已铭刻' },
  };

  function wrap(inner) {
    return '<svg class="ns-ic" viewBox="0 0 24 24" aria-hidden="true">' + inner + '</svg>';
  }

  const PACKS = {
    modern: {
      theme:      '<circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1.2" fill="currentColor"/><circle cx="13" cy="8.5" r="1.2" fill="currentColor"/><circle cx="15.5" cy="12" r="1.2" fill="currentColor"/><path d="M12 16.5a2 2 0 0 0 2-2h-1.5"/>',
      settings:   '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
      shelf:      '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
      engine:     '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
      continue:   '<path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>',
      expand:     '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>',
      review:     '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
      illustrate: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
      storyboard: '<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="12" y1="3" x2="12" y2="21"/>',
      chat:       '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
    },
    guofeng: {
      // 古风：竹简、毛笔、卷轴、印章、山水画、连环画格
      theme:      '<circle cx="12" cy="12" r="9"/><path d="M12 3a4.5 4.5 0 0 1 0 9 4.5 4.5 0 0 0 0 9"/><circle cx="12" cy="7.5" r="1" fill="currentColor"/><circle cx="12" cy="16.5" r="1"/>',
      settings:   '<rect x="4" y="4" width="16" height="16" rx="1"/><rect x="8" y="8" width="8" height="8"/><path d="M12 4v4M12 16v4M4 12h4M16 12h4"/>',
      shelf:      '<rect x="4" y="3" width="4" height="18" rx="1"/><rect x="10" y="3" width="4" height="18" rx="1"/><rect x="16" y="3" width="4" height="18" rx="1"/><line x1="3" y1="8" x2="21" y2="8"/><line x1="3" y1="16" x2="21" y2="16"/>',
      engine:     '<path d="M12 2c2.5 4 6 6.5 6 11a6 6 0 1 1-12 0c0-4.5 3.5-7 6-11z"/><path d="M12 10v6"/>',
      continue:   '<path d="M19 3c-2 2-5 6-8 10l-3 5c-.5 1-2 2-4 2 0-2 1-3.5 2-4l5-3c4-3 8-6 10-8z"/><path d="M13 7l4 4"/>',
      expand:     '<rect x="5" y="4" width="14" height="16" rx="1"/><path d="M3 6h2M3 18h2M19 6h2M19 18h2"/><line x1="9" y1="9" x2="15" y2="9"/><line x1="9" y1="13" x2="15" y2="13"/>',
      review:     '<rect x="5" y="5" width="14" height="14" rx="1"/><path d="M9 9h6v6H9z"/><path d="M12 2v3M12 19v3"/>',
      illustrate: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 16l5-5 4 4 3-3 6 4"/><circle cx="16.5" cy="8.5" r="1.5"/>',
      storyboard: '<rect x="3" y="4" width="18" height="16" rx="1"/><line x1="9" y1="4" x2="9" y2="20"/><line x1="15" y1="4" x2="15" y2="20"/><line x1="3" y1="12" x2="21" y2="12"/>',
      chat:       '<path d="M4 5h16v11H9l-5 4V5z"/><line x1="8" y1="9" x2="16" y2="9"/><line x1="8" y1="12.5" x2="13" y2="12.5"/>',
    },
    cyber: {
      // 赛博：棱镜芯片、六边形节点、终端光标、矩阵扩展、防火墙、光学镜头
      theme:      '<polygon points="12 2 21 7 21 17 12 22 3 17 3 7 12 2"/><polyline points="3 7 12 12 21 7"/><line x1="12" y1="22" x2="12" y2="12"/>',
      settings:   '<rect x="7" y="7" width="10" height="10"/><path d="M9 2v5M15 2v5M9 17v5M15 17v5M2 9h5M2 15h5M17 9h5M17 15h5"/>',
      shelf:      '<polygon points="4 4 18 4 20 7 20 20 4 20"/><line x1="8" y1="9" x2="16" y2="9"/><line x1="8" y1="13" x2="14" y2="13"/>',
      engine:     '<polygon points="12 2 20 6 20 18 12 22 4 18 4 6"/><polyline points="13 7 9 12 13 12 11 17"/>',
      continue:   '<polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/>',
      expand:     '<path d="M3 8V3h5M21 8V3h-5M3 16v5h5M21 16v5h-5"/><rect x="9" y="9" width="6" height="6"/>',
      review:     '<polygon points="12 2 20 6 20 13 12 22 4 13 4 6"/><polyline points="9 12 11 14 15 10"/>',
      illustrate: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 3l3 6M21 12l-6 3M12 21l-3-6M3 12l6-3"/>',
      storyboard: '<path d="M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z"/>',
      chat:       '<polygon points="3 5 21 5 21 16 10 16 5 20 5 16 3 16"/><line x1="7" y1="9" x2="17" y2="9"/><line x1="7" y1="12.5" x2="13" y2="12.5"/>',
    },
    horror: {
      // 规则怪谈/恐怖：档案封存、诡异之眼、警告印章、拍立得相框、胶片
      theme:      '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/><circle cx="15" cy="8" r="1" fill="currentColor"/>',
      settings:   '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="11" cy="18" r="2"/>',
      shelf:      '<path d="M4 4h11l5 5v11H4z"/><path d="M15 4v5h5"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
      engine:     '<path d="M12 3 2 20h20L12 3z"/><line x1="12" y1="10" x2="12" y2="14"/><circle cx="12" cy="17" r=".8" fill="currentColor"/>',
      continue:   '<path d="M20 4c-4 1-8 4-11 9l-3 6 6-3c5-3 8-7 9-11z"/><line x1="4" y1="20" x2="10" y2="20"/>',
      expand:     '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>',
      review:     '<path d="M12 3 2 20h20L12 3z"/><line x1="12" y1="9" x2="12" y2="14"/><circle cx="12" cy="17.2" r=".8" fill="currentColor"/>',
      illustrate: '<rect x="4" y="3" width="16" height="18" rx="1"/><rect x="7" y="6" width="10" height="9"/><line x1="9" y1="18" x2="15" y2="18"/>',
      storyboard: '<rect x="2" y="4" width="20" height="16" rx="1"/><line x1="6" y1="4" x2="6" y2="20"/><line x1="18" y1="4" x2="18" y2="20"/><line x1="2" y1="9" x2="6" y2="9"/><line x1="2" y1="15" x2="6" y2="15"/><line x1="18" y1="9" x2="22" y2="9"/><line x1="18" y1="15" x2="22" y2="15"/>',
      chat:       '<rect x="3" y="4" width="18" height="12" rx="1"/><path d="M7 16v4l4-4"/><circle cx="9" cy="10" r="1"/><circle cx="12" cy="10" r="1"/><circle cx="15" cy="10" r="1"/>',
    },
    romance: {
      // 言情：花瓣/星芒、钢笔心笺、爱心盾、精致画框
      theme:      '<path d="M12 4c2 0 3.5 1.5 3.5 3.5S14 11 12 11s-3.5-1.5-3.5-3.5S10 4 12 4z"/><path d="M12 11c2.5 0 4.5 2 4.5 4.5S14.5 20 12 20s-4.5-2-4.5-4.5S9.5 11 12 11z"/><path d="M5 10c1.5-1.5 4-1.5 5.5 0M19 10c-1.5-1.5-4-1.5-5.5 0"/>',
      settings:   '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>',
      shelf:      '<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M12 15.5s-3.5-2.2-3.5-4.5a2 2 0 0 1 3.5-1.3A2 2 0 0 1 15.5 11c0 2.3-3.5 4.5-3.5 4.5z"/>',
      engine:     '<path d="M12 3l2.2 6.2L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-1.8z"/>',
      continue:   '<path d="M18.5 3.5a2.5 2.5 0 0 1 2 4L8 20l-5 1 1-5Z"/><path d="M14 6l4 4"/>',
      expand:     '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
      review:     '<path d="M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z"/><path d="m9.5 12 1.8 1.8 3.2-3.3"/>',
      illustrate: '<rect x="3" y="4" width="18" height="16" rx="4"/><circle cx="9" cy="9.5" r="1.5"/><path d="m21 15-4.5-4.5L7 20"/>',
      storyboard: '<rect x="3" y="4" width="8" height="16" rx="2"/><rect x="13" y="4" width="8" height="7" rx="2"/><rect x="13" y="13" width="8" height="7" rx="2"/>',
      chat:       '<path d="M20 11.5c0 4.1-3.6 7.5-8 7.5-1.2 0-2.4-.2-3.4-.7L4 20l1.4-3.7A7.2 7.2 0 0 1 4 11.5C4 7.4 7.6 4 12 4s8 3.4 8 7.5z"/><path d="M12 8.5l.8 1.8 1.9.7-1.9.7-.8 1.8-.8-1.8-1.9-.7 1.9-.7z"/>',
    },
    arcane: {
      // 西幻：星辰魔典、法杖星芒、符文护盾、水晶镜框
      theme:      '<polygon points="12 2 14.8 8.6 22 9.3 16.5 14 18.2 21 12 17.3 5.8 21 7.5 14 2 9.3 9.2 8.6 12 2"/>',
      settings:   '<circle cx="12" cy="12" r="8"/><polygon points="12 6 15 12 12 18 9 12 12 6"/><circle cx="12" cy="12" r="1.5"/>',
      shelf:      '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M12 7l1 2.5L15.5 10.5 13 11.5 12 14l-1-2.5-2.5-1 2.5-1z"/>',
      engine:     '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
      continue:   '<path d="M15 4l5 5-11 11H4v-5L15 4z"/><path d="M5 5l1.2 2.5L9 8.5"/>',
      expand:     '<path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><polygon points="12 7 15 12 12 17 9 12 12 7"/>',
      review:     '<path d="M12 2 4 5v6c0 5.5 3.4 9.6 8 11 4.6-1.4 8-5.5 8-11V5l-8-3z"/><polygon points="12 7.5 14.2 12 12 16.5 9.8 12 12 7.5"/>',
      illustrate: '<polygon points="12 3 20 8 20 16 12 21 4 16 4 8 12 3"/><circle cx="12" cy="12" r="3"/>',
      storyboard: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="2.2" fill="var(--bg2)"/>',
      chat:       '<path d="M21 12a8.5 8.5 0 0 1-12.5 7.5L3 21l1.5-5A8.5 8.5 0 1 1 21 12z"/><path d="M12 8l1 2.2 2.2 1-2.2 1-1 2.2-1-2.2-2.2-1 2.2-1z"/>',
    },
  };

  function meta(themeId) {
    return THEME_STYLE_META[themeId] || THEME_STYLE_META.editorial_sage;
  }

  function svg(name, themeId) {
    const id = themeId || document.body.getAttribute('data-theme') || 'editorial_sage';
    const m = meta(id);
    const pack = PACKS[m.pack] || PACKS.modern;
    return wrap(pack[name] || PACKS.modern[name] || '');
  }


  // 11 套主题专属轮廓 + 1.1px 极细游丝环绕流光引擎
  // 幽灵行者双 Z 不规则战术框（赛博）、简洁趴趴小猫（鼠尾草）、手账虚线缝边（奶油手账）等
  function statusFrameSvg(themeId, widthPx) {
    const id = themeId || document.body.getAttribute('data-theme') || 'editorial_sage';
    const W = Math.max(150, Math.round(widthPx || 216));
    const H = 38;
    const uid = 'sf_' + id + '_' + W;

    function silkDef(c1, c2) {
      return (
        `<linearGradient id="${uid}_silk" x1="0%" y1="0%" x2="100%" y2="0%">` +
          `<stop offset="0%" stop-color="${c1}" stop-opacity="0"/>` +
          `<stop offset="50%" stop-color="${c2}" stop-opacity="0.95"/>` +
          `<stop offset="100%" stop-color="${c1}" stop-opacity="0"/>` +
        `</linearGradient>`
      );
    }

    if (id === 'cyberpunk_neon') {
      // 赛博朋克 2077 HUD 风格：利落单斜切角矩形框 + 警示猩红主描边 + 电光青战术角标与 1.1px 流光
      const c = 8;
      const body = `M 4 5 L ${W - c - 2} 5 L ${W - 4} ${5 + c} L ${W - 4} 33 L ${4 + c} 33 L 4 ${33 - c} Z`;
      const svg =
        `<svg class="sf-svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">` +
        `<defs>${silkDef('#FF2E4C', '#00F0FF')}</defs>` +
        // 2077 标志性暗绯黑玻璃底
        `<path d="${body}" fill="rgba(18,7,11,0.92)" stroke="rgba(255,46,76,0.62)" stroke-width="1"/>` +
        // 左侧警示红短竖条（HUD 模块锚点）
        `<rect x="7" y="10" width="2.2" height="12" fill="#FF2E4C" opacity="0.9"/>` +
        // 右上角与左下角极简电光青角标
        `<path d="M ${W - 22} 7.5 L ${W - 12} 7.5 L ${W - 7} 12.5" fill="none" stroke="#00F0FF" stroke-width="1.15" opacity="0.88"/>` +
        `<path d="M 14 30.5 L 28 30.5" fill="none" stroke="#00F0FF" stroke-width="1.15" opacity="0.72"/>` +
        // 极细 1.1px 红青游丝沿切角边轨环绕流动
        `<path class="sf-orbit sf-orbit-fast" pathLength="100" d="${body}" fill="none" stroke="url(#${uid}_silk)" stroke-width="1.15" stroke-linecap="round"/>` +
        `</svg>`;
      return { svg, padLeft: 16, padRight: 16 };
    }

    if (id === 'editorial_sage') {
      // 小清新·鼠尾草：简洁圆角气泡 + 顶边趴趴小猫（不占内部空间）+ 1.1px 细绿游丝流光
      const body = `M 16 5 L ${W - 16} 5 A 14 14 0 0 1 ${W - 16} 33 L 16 33 A 14 14 0 0 1 16 5 Z`;
      const svg =
        `<img class="sf-charm-cat" src="img/charm_sage_cat.png" alt="" aria-hidden="true"/>` +
        `<svg class="sf-svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">` +
        `<defs>${silkDef('#BFE3C8', '#4A936E')}</defs>` +
        `<path d="${body}" fill="#F7FAF6" stroke="rgba(47,111,94,0.26)" stroke-width="1" stroke-linejoin="round"/>` +
        `<path class="sf-orbit" pathLength="100" d="${body}" fill="none" stroke="url(#${uid}_silk)" stroke-width="1.1" stroke-linecap="round"/>` +
        `</svg>`;
      return { svg, padLeft: 12, padRight: 12 };
    }

    if (id === 'kawaii_journal') {
      // 奶油手账：暖棕描边 + 虚线内缝边 + 1.1px 蜜桃细丝流光
      const body = `M 14 5 L ${W - 14} 5 Q ${W - 4} 5 ${W - 4} 15 L ${W - 4} 23 Q ${W - 4} 33 ${W - 14} 33 L 14 33 Q 4 33 4 23 L 4 15 Q 4 5 14 5 Z`;
      const inner = `M 15 7.5 L ${W - 15} 7.5 Q ${W - 6.5} 7.5 ${W - 6.5} 15.5 L ${W - 6.5} 22.5 Q ${W - 6.5} 30.5 ${W - 15} 30.5 L 15 30.5 Q 6.5 30.5 6.5 22.5 L 6.5 15.5 Q 6.5 7.5 15 7.5 Z`;
      const svg =
        `<svg class="sf-svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">` +
        `<defs>${silkDef('#FBC6D6', '#DC7893')}</defs>` +
        `<path d="${body}" fill="#FFFCFD" stroke="rgba(162,102,124,0.52)" stroke-width="1.35" stroke-linejoin="round"/>` +
        `<path d="${inner}" fill="none" stroke="rgba(220,120,147,0.44)" stroke-width="0.9" stroke-dasharray="3 2.5"/>` +
        `<path class="sf-orbit" pathLength="100" d="${body}" fill="none" stroke="url(#${uid}_silk)" stroke-width="1.15" stroke-linecap="round"/>` +
        `</svg>`;
      return { svg, padLeft: 14, padRight: 14 };
    }

    if (id === 'xianxia_ink') {
      // 仙侠·水墨宣纸：宋刻双栏宣纸玉牌框 + 1.1px 黛青朱砂游丝
      const body = `M 10 5 L ${W - 10} 5 L ${W - 5} 10 L ${W - 5} 28 L ${W - 10} 33 L 10 33 L 5 28 L 5 10 Z`;
      const inner = `M 12 7.5 L ${W - 12} 7.5 L ${W - 7.5} 12 L ${W - 7.5} 26 L ${W - 12} 30.5 L 12 30.5 L 7.5 26 L 7.5 12 Z`;
      const svg =
        `<svg class="sf-svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">` +
        `<defs>${silkDef('#88B8B3', '#2B5B5E')}</defs>` +
        `<path d="${body}" fill="#FAF7F0" stroke="rgba(43,91,94,0.42)" stroke-width="1.1"/>` +
        `<path d="${inner}" fill="none" stroke="rgba(43,91,94,0.16)" stroke-width="0.75"/>` +
        `<path class="sf-orbit" pathLength="100" d="${body}" fill="none" stroke="url(#${uid}_silk)" stroke-width="1.15" stroke-linecap="round"/>` +
        `</svg>`;
      return { svg, padLeft: 14, padRight: 14 };
    }

    if (id === 'rules_horror') {
      const body = `M 8 5 L ${W - 14} 5 L ${W - 4} 14 L ${W - 4} 33 L 14 33 L 4 24 L 4 9 Z`;
      const svg =
        `<svg class="sf-svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">` +
        `<defs>${silkDef('#FDE68A', '#D9A621')}</defs>` +
        `<path d="${body}" fill="#151A16" stroke="rgba(217,166,33,0.38)" stroke-width="1"/>` +
        `<path class="sf-orbit" pathLength="100" d="${body}" fill="none" stroke="url(#${uid}_silk)" stroke-width="1.1" stroke-linecap="round"/>` +
        `</svg>`;
      return { svg, padLeft: 16, padRight: 14 };
    }

    if (id === 'gothic_horror') {
      const body = `M 16 6 L ${W - 16} 6 Q ${W - 8} 6 ${W - 4} 19 Q ${W - 8} 32 ${W - 16} 32 L 16 32 Q 8 32 4 19 Q 8 6 16 6 Z`;
      const svg =
        `<svg class="sf-svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">` +
        `<defs>${silkDef('#FDA4AF', '#BE123C')}</defs>` +
        `<path d="${body}" fill="#180E13" stroke="rgba(190,18,60,0.45)" stroke-width="1"/>` +
        `<path class="sf-orbit" pathLength="100" d="${body}" fill="none" stroke="url(#${uid}_silk)" stroke-width="1.1" stroke-linecap="round"/>` +
        `</svg>`;
      return { svg, padLeft: 16, padRight: 16 };
    }

    if (id === 'romance_rose') {
      const body = `M 16 5 L ${W - 16} 5 A 14 14 0 0 1 ${W - 16} 33 L 16 33 A 14 14 0 0 1 16 5 Z`;
      const svg =
        `<svg class="sf-svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">` +
        `<defs>${silkDef('#FBCFE8', '#D96B90')}</defs>` +
        `<path d="${body}" fill="#FFF7FA" stroke="rgba(194,89,112,0.28)" stroke-width="1"/>` +
        `<path class="sf-orbit" pathLength="100" d="${body}" fill="none" stroke="url(#${uid}_silk)" stroke-width="1.1" stroke-linecap="round"/>` +
        `</svg>`;
      return { svg, padLeft: 14, padRight: 14 };
    }

    if (id === 'history_imperial') {
      const body = `M 12 6 L ${W - 12} 6 L ${W - 12} 32 L 12 32 Z`;
      const svg =
        `<svg class="sf-svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">` +
        `<defs>${silkDef('#F3D38C', '#B88328')}</defs>` +
        `<rect x="4" y="4" width="6" height="30" rx="2.5" fill="#7A5024" stroke="#4D3012" stroke-width="0.9"/>` +
        `<rect x="${W - 10}" y="4" width="6" height="30" rx="2.5" fill="#7A5024" stroke="#4D3012" stroke-width="0.9"/>` +
        `<path d="${body}" fill="#F6ECD6" stroke="rgba(133,91,42,0.42)" stroke-width="1"/>` +
        `<path class="sf-orbit" pathLength="100" d="${body}" fill="none" stroke="url(#${uid}_silk)" stroke-width="1.1" stroke-linecap="round"/>` +
        `</svg>`;
      return { svg, padLeft: 15, padRight: 15 };
    }

    if (id === 'fantasy_arcane') {
      const body = `M 16 6 L ${W - 16} 6 L ${W - 4} 19 L ${W - 16} 32 L 16 32 L 4 19 Z`;
      const svg =
        `<svg class="sf-svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">` +
        `<defs>${silkDef('#C4B5FD', '#D4AF37')}</defs>` +
        `<path d="${body}" fill="rgba(22,18,44,0.92)" stroke="rgba(167,139,250,0.38)" stroke-width="1"/>` +
        `<path class="sf-orbit" pathLength="100" d="${body}" fill="none" stroke="url(#${uid}_silk)" stroke-width="1.1" stroke-linecap="round"/>` +
        `</svg>`;
      return { svg, padLeft: 16, padRight: 16 };
    }

    if (id === 'urban_coffee') {
      const body = `M 16 5 L ${W - 16} 5 A 14 14 0 0 1 ${W - 16} 33 L 16 33 A 14 14 0 0 1 16 5 Z`;
      const svg =
        `<svg class="sf-svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">` +
        `<defs>${silkDef('#E8C39E', '#B46A32')}</defs>` +
        `<path d="${body}" fill="#FAF4EC" stroke="rgba(111,78,55,0.28)" stroke-width="1"/>` +
        `<path class="sf-orbit" pathLength="100" d="${body}" fill="none" stroke="url(#${uid}_silk)" stroke-width="1.1" stroke-linecap="round"/>` +
        `</svg>`;
      return { svg, padLeft: 14, padRight: 14 };
    }

    // obsidian_dark
    const body = `M 16 5 L ${W - 16} 5 A 14 14 0 0 1 ${W - 16} 33 L 16 33 A 14 14 0 0 1 16 5 Z`;
    const svg =
      `<svg class="sf-svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">` +
      `<defs>${silkDef('#93C5FD', '#6D8CFF')}</defs>` +
      `<path d="${body}" fill="#141A29" stroke="rgba(109,140,255,0.34)" stroke-width="1"/>` +
      `<path class="sf-orbit" pathLength="100" d="${body}" fill="none" stroke="url(#${uid}_silk)" stroke-width="1.1" stroke-linecap="round"/>` +
      `</svg>`;
    return { svg, padLeft: 14, padRight: 14 };
  }

  NS.themeIcons = { svg, meta, statusFrameSvg };
})();
