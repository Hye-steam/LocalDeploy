// LocalDeploy 统一黑紫风图标包（小说模块不再有题材主题切换）。
(function () {
  const NS = window.NS;

  const META = { pack: 'modern', lightBg: false, prefix: '', saved: '已保存' };

  function wrap(inner) {
    return '<svg class="ns-ic" viewBox="0 0 24 24" aria-hidden="true">' + inner + '</svg>';
  }

  const ICONS = {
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
  };

  function meta() {
    return META;
  }

  function svg(name) {
    return wrap(ICONS[name] || '');
  }

  // 统一黑紫状态胶囊：深紫玻璃底 + 紫色游丝流光
  function statusFrameSvg(themeId, widthPx) {
    const W = Math.max(150, Math.round(widthPx || 216));
    const H = 38;
    const uid = 'sf_localdeploy_dark_' + W;
    const body = 'M 16 5 L ' + (W - 16) + ' 5 A 14 14 0 0 1 ' + (W - 16) + ' 33 L 16 33 A 14 14 0 0 1 16 5 Z';
    const svg =
      '<svg class="sf-svg" viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="100%" preserveAspectRatio="none" aria-hidden="true">' +
      '<defs><linearGradient id="' + uid + '_silk" x1="0%" y1="0%" x2="100%" y2="0%">' +
      '<stop offset="0%" stop-color="#C4B5FD" stop-opacity="0"/>' +
      '<stop offset="50%" stop-color="#A78BFA" stop-opacity="0.95"/>' +
      '<stop offset="100%" stop-color="#C4B5FD" stop-opacity="0"/>' +
      '</linearGradient></defs>' +
      '<path d="' + body + '" fill="#150E26" stroke="rgba(167,139,250,0.40)" stroke-width="1"/>' +
      '<path class="sf-orbit" pathLength="100" d="' + body + '" fill="none" stroke="url(#' + uid + '_silk)" stroke-width="1.1" stroke-linecap="round"/>' +
      '</svg>';
    return { svg, padLeft: 14, padRight: 14 };
  }

  NS.themeIcons = { svg, meta, statusFrameSvg };
})();
