// NovelStudio 页面层：统一 LocalDeploy 黑紫风（无题材主题切换）。
(function () {
  const NS = window.NS;
  const $ = (id) => document.getElementById(id);
  const esc = NS.esc;

  // ============================================================ 统一黑紫风（唯一风格）

  const THEMES = [
    {
      id: 'localdeploy_dark',
      name: 'LocalDeploy 黑紫',
      short: '黑紫',
      desc: '统一黑紫风格',
      swatches: ['#0A0514', '#150E26', '#A78BFA', '#F1EAFF'],
      metaColor: '#0A0514',
    },
  ];

  const S = {
    view: 'shelf',
    book: null,
    chapter: null,
    chapters: [],
    tab: 'text',
    settingTab: 'char',
    settingFile: null,
    settingEditing: false,
    settings: null,
    editorText: '',
    saveTimer: null,
    saveState: '已保存',
    busyTask: '',
    lastExpandSel: null,
    lastExpandRange: null,
    lastContinue: null,
    lastExpand: null,
    reviewMode: 'consistency',
    reviewItems: [],
    activeBackend: null,
    engineTimer: null,
    modal: null,
    drawer: null,
    hubMode: 'text',
    hubMirror: 'hf-mirror',
    hubQuery: '',
    hubLoading: false,
    hubError: '',
    hubResults: null,
    hubDetailItem: null,
    hubDetailLoading: false,
    hubDetailNotes: '',
    hubDetailTrans: '',
    hubDetailTransLoading: false,
    hubDetailShowTrans: false,
    hubDetailTransCache: {},
    hubDetailImages: [],
    hubDetailTriggers: [],
    hubDetailFiles: [],
    hubDetailError: '',
    hubDetailCache: {},
    hubExpandedRepo: '',
    hubFilesCache: {},
    hubFilesError: {},
    hubFilesLoading: '',
    hubCategory: 'all',
    hubBaseModel: 'Anima',
    hubSort: 'downloads',
    hubDirectUrl: '',
    hubDl: null,
  };

  function settings() { return S.settings; }

  function findTheme() {
    return THEMES[0];
  }

  // 旧版本存下的 book.meta.theme / settings.theme / 跟随系统深浅色一律忽略，
  // 小说模块只保留统一黑紫风，避免旧题材主题（如规则怪谈）复活。
  function activeThemeId() {
    return THEMES[0].id;
  }

  // ============================================================ 阅读/编辑进度缓存记忆
  const PROG_KEY = 'ns_read_progress_v1';
  function readProgStore() {
    try {
      const raw = localStorage.getItem(PROG_KEY);
      if (raw) {
        const obj = JSON.parse(raw);
        if (obj && typeof obj === 'object') return obj;
      }
    } catch (e) {}
    return { lastChapters: {}, pos: {}, readerMode: 'paged' };
  }
  function writeProgStore(obj) {
    try { localStorage.setItem(PROG_KEY, JSON.stringify(obj)); } catch (e) {}
  }
  function saveLastChapter(book, chapter) {
    if (!book || !chapter) return;
    const p = readProgStore();
    p.lastChapters = p.lastChapters || {};
    p.lastChapters[book] = chapter;
    writeProgStore(p);
  }
  function getLastChapter(book) {
    const p = readProgStore();
    return (p.lastChapters && p.lastChapters[book]) || '';
  }
  function saveReadPos(book, chapter, data) {
    if (!book || !chapter) return;
    const p = readProgStore();
    p.pos = p.pos || {};
    const key = book + '::' + chapter;
    p.pos[key] = Object.assign({}, p.pos[key] || {}, data, { ts: Date.now() });
    p.lastChapters = p.lastChapters || {};
    p.lastChapters[book] = chapter;
    writeProgStore(p);
  }
  function loadReadPos(book, chapter) {
    if (!book || !chapter) return null;
    const p = readProgStore();
    return (p.pos && p.pos[book + '::' + chapter]) || null;
  }
  function getReaderMode() {
    const p = readProgStore();
    return p.readerMode === 'scroll' ? 'scroll' : 'paged';
  }
  function setReaderMode(mode) {
    const p = readProgStore();
    p.readerMode = (mode === 'scroll') ? 'scroll' : 'paged';
    writeProgStore(p);
  }
  function captureCurrentProgress() {
    if (S.view !== 'writing' || !S.book || !S.chapter) return;
    if (S.immersive && S.tab === 'text') {
      const mode = getReaderMode();
      if (mode === 'paged') {
        const total = Math.max(1, S.readerTotalPages || 1);
        const pg = Math.max(0, Math.min(total - 1, S.readerPage || 0));
        const ratio = total <= 1 ? 0 : (pg / (total - 1));
        saveReadPos(S.book, S.chapter, { ratio, page: pg, readerMode: 'paged' });
      } else {
        const sb = $('readerScrollBox');
        if (sb) {
          const maxS = Math.max(1, sb.scrollHeight - sb.clientHeight);
          saveReadPos(S.book, S.chapter, { ratio: Math.min(1, Math.max(0, sb.scrollTop / maxS)), scrollTop: sb.scrollTop, readerMode: 'scroll' });
        }
      }
      return;
    }
    const main = $('main');
    if (main && S.tab === 'text') {
      const maxS = Math.max(1, main.scrollHeight - main.clientHeight);
      saveReadPos(S.book, S.chapter, { ratio: Math.min(1, Math.max(0, main.scrollTop / maxS)), scrollTop: main.scrollTop });
    }
  }
  window.addEventListener('pagehide', captureCurrentProgress);
  document.addEventListener('visibilitychange', () => { if (document.hidden) captureCurrentProgress(); });

  function applyUiPrefs() {
    const st = settings() || NS.store.readSettings();
    const ui = st.uiPrefs || {};
    const scale = ui.uiScale || 'sm';
    if (scale === 'sm') document.body.removeAttribute('data-ui-scale');
    else document.body.setAttribute('data-ui-scale', scale);
    document.documentElement.style.setProperty('--ed-fs', (Number(ui.editorFontSize) || 17) + 'px');
    document.documentElement.style.setProperty('--ed-lh', String(Number(ui.editorLineHeight) || 1.9));
    document.body.setAttribute('data-ed-indent', ui.autoIndent ? '1' : '0');
    document.body.classList.toggle('immersive-writing', !!S.immersive && S.view === 'writing');
    // 屏幕常亮
    if (NS.setKeepScreenOn) {
      NS.setKeepScreenOn(!!(ui.keepScreenOn && S.view === 'writing'));
    }
    // 清除旧版浮动退出按钮（新版沉浸阅读采用点击屏幕中央呼出菜单）
    const oldFab = $('immersiveExitFab');
    if (oldFab) oldFab.remove();
    // 注入 AI/用户自定义 CSS
    let styleEl = $('nsCustomCssTag');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'nsCustomCssTag';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = st.customCss || '';
  }

  function applySeamlessMarquee(boxSel, trackSel, pxPerSec) {
    setTimeout(() => {
      const box = document.querySelector(boxSel);
      const track = document.querySelector(trackSel);
      if (!box || !track) return;
      const raw = track.getAttribute('data-raw') || track.textContent || '';
      track.setAttribute('data-raw', raw);
      track.classList.remove('scrolling-loop', 'scrolling');
      track.innerHTML = esc(raw);
      const textW = track.scrollWidth;
      if (textW > box.clientWidth + 4) {
        track.innerHTML = '<span class="mq-copy">' + esc(raw) + '</span><span class="mq-copy">' + esc(raw) + '</span>';
        const copyW = textW + 34;
        const dur = Math.max(5.5, Math.min(26, copyW / (pxPerSec || 36)));
        track.style.setProperty('--mq-dur', dur.toFixed(1) + 's');
        track.classList.add('scrolling-loop');
      }
    }, 35);
  }

  function setupTopMarquee() {
    applySeamlessMarquee('#topTitleWrap .pill-marquee', '#topTitleWrap .pill-marquee-track', 34);
  }

  function setupStatusMarquee() {
    applySeamlessMarquee('#statusPillBar .cap-marquee', '#statusPillBar .cap-marquee-track', 32);
  }


  function tIcon(name) {
    return NS.themeIcons ? NS.themeIcons.svg(name, activeThemeId()) : '';
  }

  function tMeta() {
    return NS.themeIcons ? NS.themeIcons.meta(activeThemeId()) : { pack: 'modern', lightBg: false, prefix: '', saved: '已保存' };
  }

  function renderBrandTitle(themeId, mini) {
    const cls = 'brand-art' + (mini ? ' brand-art-mini' : '');
    const mark =
      '<svg class="ba-svg" viewBox="0 0 18 18" width="14" height="14" aria-hidden="true" style="flex-shrink:0;color:#A78BFA">' +
      '<path d="M12.6 11.8A5.4 5.4 0 0 1 6.2 5.4a5.4 5.4 0 1 0 6.4 6.4Z" fill="currentColor" opacity=".25"/>' +
      '<path d="M12.6 11.8A5.4 5.4 0 0 1 6.2 5.4a5.4 5.4 0 1 0 6.4 6.4Z" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/></svg>';
    return '<div class="' + cls + '">' + mark + '<span class="ba-en">LocalDeploy</span></div>';
  }

  function applyTheme() {
    const th = THEMES[0];
    document.body.setAttribute('data-theme', th.id);
    const metaTag = document.querySelector('meta[name="theme-color"]');
    if (metaTag) metaTag.setAttribute('content', th.metaColor);
    if (NS.setStatusBar) NS.setStatusBar(th.metaColor, false);
    const cb = $('chatBtn'); if (cb) cb.innerHTML = NS.themeIcons ? NS.themeIcons.svg('chat', th.id) : '💬';
    const mb = $('menuBtn'); if (mb) mb.innerHTML = NS.themeIcons ? NS.themeIcons.svg('settings', th.id) : '⚙️';
    const navMap = { shelf: 'shelf', engine: 'engine', settings: 'settings' };
    document.querySelectorAll('#tabbar .tab').forEach((btn) => {
      const v = btn.getAttribute('data-view');
      const ic = btn.querySelector('.ic');
      if (ic && navMap[v] && NS.themeIcons) ic.innerHTML = NS.themeIcons.svg(navMap[v], th.id);
    });
    if (S.view === 'shelf' || S.view === 'home') setTopTitle(renderBrandTitle(th.id, false), true);
  }

  // ============================================================ 路由 / 顶栏 / 动态状态胶囊

  function setView(view) {
    captureCurrentProgress();
    S.view = view;
    if (view !== 'writing') S.statusExpanded = false;
    if (view !== 'writing') {
      S.immersive = false;
      document.body.classList.remove('immersive-writing');
      const fab = $('immersiveExitFab'); if (fab) fab.remove();
      if (NS.setKeepScreenOn) NS.setKeepScreenOn(false);
    }
    if (S.engineTimer) { clearInterval(S.engineTimer); S.engineTimer = null; }
    render();
  }

  function setTopTitle(htmlOrText, isHtml) {
    const wrap = $('topTitleWrap');
    if (!wrap) return;
    if (isHtml) {
      wrap.innerHTML = htmlOrText;
    } else {
      wrap.innerHTML = '<div id="topTitle">' + esc(htmlOrText) + '</div>';
    }
  }

  function setBusy(label) {
    S.busyTask = label || '';
    renderStatusPill();
  }

  function activeImageEngineInfo(st) {
    const cfg = st || settings() || NS.store.readSettings();
    const kind = (cfg.engine && cfg.engine.backend) || 'local_dream';
    if (kind === 'kengine') {
      const ks = NS.kengine ? NS.kengine.status() : { running: false, libAvailable: false };
      return { kind: 'kengine', label: 'Kengine', running: !!ks.running, detail: ks };
    }
    if (kind === 'remote') {
      const rc = (cfg.engine && cfg.engine.remote) || {};
      const ready = !!(rc.baseUrl && String(rc.baseUrl).trim());
      return { kind: 'remote', label: '云端生图', running: ready, detail: rc };
    }
    if (kind === 'anima') {
      const ready = !!(cfg.engine && cfg.engine.animaReady);
      return { kind: 'anima', label: 'Anima-cpu', running: ready, detail: {} };
    }
    const ls = NS.engine.status();
    return { kind: 'local_dream', label: '内置生图', running: !!ls.running, detail: ls };
  }

  function renderStatusPill() {
    const bar = $('statusPillBar');
    if (!bar) return;
    if (S.view !== 'writing' && S.view !== 'shelf') {
      bar.classList.add('hidden');
      bar.innerHTML = '';
      return;
    }
    const st = settings() || NS.store.readSettings();
    const eng = activeImageEngineInfo(st);
    const modelName = st.defaultTextBackend || ((st.textBackends && st.textBackends[0] && st.textBackends[0].name) || '未配置模型');
    const dailyWords = (st.dailyStats && st.dailyStats.words) || 0;
    const dailyTarget = Number(st.dailyTarget) || 4000;
    const hasBackend = st.textBackends && st.textBackends.length > 0;

    let dotCls = 'pulse-dot';
    let mainText = '';
    let badgeText = '';

    if (S.busyTask) {
      dotCls += ' busy';
      mainText = S.busyTask;
      badgeText = modelName;
    } else {
      if (!hasBackend) dotCls += ' err';
      const tm = tMeta();
      const engTxt = eng.label + (eng.running ? '就绪' : '待机');
      mainText = (tm.prefix || '') + modelName + ' · ' + engTxt + ' · 今日 +' + dailyWords + '/' + dailyTarget + '字';
      const saveLabel = (!S.saveState || S.saveState === '已保存') ? (tm.saved || '已保存') : S.saveState;
      badgeText = S.view === 'writing' ? saveLabel : findTheme(activeThemeId()).short;
    }

    const tid = activeThemeId();
    const mkFrame = (w) => (NS.themeIcons && NS.themeIcons.statusFrameSvg) ? NS.themeIcons.statusFrameSvg(tid, w) : { svg: '', padLeft: 12, padRight: 12 };
    const mountExactFrame = () => {
      requestAnimationFrame(() => {
        const cap = bar.querySelector('.status-capsule.sf-framed');
        if (!cap) return;
        const realW = Math.round(cap.getBoundingClientRect().width) || 216;
        const fr = mkFrame(realW);
        const oldSvg = cap.querySelector('.sf-svg');
        if (oldSvg) oldSvg.outerHTML = fr.svg;
        else cap.insertAdjacentHTML('afterbegin', fr.svg);
        cap.style.paddingLeft = fr.padLeft + 'px';
        cap.style.paddingRight = fr.padRight + 'px';
        setupStatusMarquee();
      });
    };

    bar.classList.remove('hidden');
    if (S.view === 'writing' && S.tab === 'text') {
      const fr0 = mkFrame(S.statusExpanded ? 340 : 200);
      if (S.statusExpanded) {
        bar.innerHTML = '<div class="status-row">' +
          '<div class="status-capsule sf-framed expanded" style="padding-left:' + fr0.padLeft + 'px;padding-right:' + fr0.padRight + 'px" data-act="toggleStatusCapsule">' +
            fr0.svg +
            '<span class="' + dotCls + '"></span>' +
            '<span class="cap-marquee"><span class="cap-marquee-track">' + esc(mainText) + '</span></span>' +
            '<span class="cap-badge">' + esc(badgeText) + '</span>' +
            '<button class="cap-ctrl-btn" data-act="openStatusControl">控制台</button>' +
          '</div>' +
        '</div>';
      } else {
        bar.innerHTML = '<div class="status-row">' +
          '<div class="status-capsule sf-framed compact" style="padding-left:' + fr0.padLeft + 'px;padding-right:' + fr0.padRight + 'px" data-act="toggleStatusCapsule">' +
            fr0.svg +
            '<span class="' + dotCls + '"></span>' +
            '<span class="cap-marquee"><span class="cap-marquee-track">' + esc(mainText) + '</span></span>' +
          '</div>' +
          '<div class="status-quick-tools">' +
            '<button class="sq-btn" data-act="autoFormatChapter">✨排版</button>' +
            '<button class="sq-btn" data-act="openChapterHistory">🕰历史</button>' +
            '<button class="sq-btn acc" data-act="toggleImmersive">📖阅读</button>' +
          '</div>' +
        '</div>';
      }
      mountExactFrame();
      return;
    }
    const frShelf = mkFrame(340);
    bar.innerHTML = '<div class="status-capsule sf-framed" style="padding-left:' + frShelf.padLeft + 'px;padding-right:' + frShelf.padRight + 'px" data-act="openStatusControl">' +
      frShelf.svg +
      '<span class="' + dotCls + '"></span>' +
      '<span class="cap-text">' + esc(mainText) + '</span>' +
      '<span class="cap-badge">' + esc(badgeText) + '</span>' +
      '</div>';
    mountExactFrame();
  }

  function openStatusControlSheet() {
    const st = NS.store.readSettings();
    S.settings = st;
    const eng = activeImageEngineInfo(st);
    const dailyWords = (st.dailyStats && st.dailyStats.words) || 0;
    const dailyTarget = Number(st.dailyTarget) || 4000;
    const pct = Math.min(100, Math.round(dailyWords / Math.max(1, dailyTarget) * 100));

    const backendChips = (st.textBackends || []).map((b) =>
      '<button class="btn sm ' + (b.name === st.defaultTextBackend ? 'primary' : 'ghost') + '" data-act="quickPickBackend" data-name="' + esc(b.name) + '">' + esc(b.name) + '</button>'
    ).join('') || '<span class="muted">请先到「模型」页添加文本模型</span>';

    openOverlay(
      '<div class="grab"></div><h3>快捷控制台</h3>' +
      '<div class="card">' +
        '<div class="row" style="margin-bottom:6px"><b style="font-size:14px">今日码字进度</b><div class="spacer"></div><span class="sub">' + dailyWords + ' / ' + dailyTarget + ' 字 (' + pct + '%)</span></div>' +
        '<div style="height:6px;background:var(--bg3);border-radius:3px;overflow:hidden;margin-bottom:10px"><div style="height:100%;width:' + pct + '%;background:var(--acc)"></div></div>' +
        '<div class="row"><label style="font-size:13px;color:var(--fg2)">每日目标</label><input type="number" id="quickDailyTarget" value="' + dailyTarget + '" style="width:110px;padding:6px 10px">' +
        '<button class="btn sm ghost" data-act="saveDailyTarget">更新目标</button>' +
        '<button class="btn sm" data-act="resetDailyWords">归零</button></div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="card-title" style="margin-bottom:8px">切换文本模型</div>' +
        '<div class="row">' + backendChips + '</div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="row">' +
          '<span class="status-dot ' + (eng.running ? 'green' : 'yellow') + '"></span>' +
          '<div style="flex:1"><div style="font-weight:600;font-size:14px">' + (eng.kind === 'remote' ? (eng.running ? '云端生图 API 已就绪' : '云端生图 API 未配置') : (eng.label + (eng.running ? ' 引擎运行中' : ' 引擎待机'))) + '</div>' +
          '<div class="sub">' + (eng.kind === 'remote'
            ? (eng.running ? esc((eng.detail && eng.detail.model) || 'OpenAI 兼容接口') : '点击右侧前往配置 Base URL 与 Key')
            : (eng.kind === 'kengine'
              ? (eng.running ? esc((st.kengine && st.kengine.modelType) || 'anima_turbo') + ' · ' + esc(((st.kengine && st.kengine.quant) || 'int8').toUpperCase()) : (st.kengine && st.kengine.modelDir ? '目录：' + esc(NS.fs.baseName(st.kengine.modelDir)) : '未选择 Metheus 模型目录'))
              : (eng.running ? esc(eng.detail.type || 'sdxl') + ' · 闲置 10 分钟自动卸载' : (st.engine.model ? '已选模型：' + esc(NS.fs.baseName(st.engine.model)) : '未选择模型')))) + '</div></div>' +
          (eng.kind === 'remote'
            ? '<button class="btn sm ghost" data-act="goModelImageFromSheet">配置</button>'
            : (eng.running
              ? '<button class="btn sm danger" data-act="quickEngineStop">卸载</button>'
              : '<button class="btn sm primary" data-act="quickEngineStart">加载</button>')) +
        '</div>' +
      '</div>' +
      '<div class="actions">' +
        '<button class="btn primary sm" data-act="openAssistant">💬 AI 创作助手</button>' +
        (S.view === 'writing' ? '<button class="btn sm" data-act="toggleImmersive">🧘 ' + (S.immersive ? '退出沉浸阅读' : '沉浸阅读') + '</button>' : '') +
        (S.view === 'writing' && S.book ? '<button class="btn sm" data-act="backupBookNow">💾 备份整本</button>' : '') +
        '<button class="btn sm" data-act="goEngineFromSheet">⚡ 模型</button>' +
        '<button class="btn sm" data-act="goSettingsFromSheet">⚙️ 设置</button>' +
      '</div>'
    );
  }


  window.__onBack = function () {
    try {
      if (S.modal) { closeOverlay(); return true; }
      if (S.drawer) { closeDrawer(); return true; }
      if (S.view === 'writing' && S.immersive) {
        if (typeof ACTIONS !== 'undefined' && ACTIONS.toggleImmersive) {
          ACTIONS.toggleImmersive();
        } else {
          S.immersive = false;
          render();
        }
        return true;
      }
      if (S.view === 'engine' && S.modelTab === 'hub' && S.hubDetailItem) {
        S.hubDetailItem = null;
        renderEngine();
        return true;
      }
      if (S.view === 'writing') { flushEditor(); setView('shelf'); return true; }
      if (S.view !== 'shelf') { setView('shelf'); return true; }
    } catch (err) {
      if (S.view === 'writing' && S.immersive) {
        S.immersive = false;
        try { render(); } catch (_) {}
        return true;
      }
    }
    return false;
  };

  function openDrawer(html) {
    closeDrawer();
    S.drawer = true;
    const mask = document.createElement('div');
    mask.className = 'drawer-mask'; mask.id = 'drawerMask';
    mask.addEventListener('click', closeDrawer);
    const el = document.createElement('div');
    el.className = 'drawer'; el.innerHTML = html;
    document.body.appendChild(mask); document.body.appendChild(el);
  }
  function closeDrawer() {
    S.drawer = null;
    const m = $('drawerMask'); if (m) m.remove();
    const d = document.querySelector('.drawer'); if (d) d.remove();
  }

  function flushEditor() {
    if (S.saveTimer) { clearTimeout(S.saveTimer); S.saveTimer = null; }
    if (S.book && S.chapter && S.tab === 'text') {
      NS.store.writeChapter(S.book, S.chapter, S.editorText);
      S.settings = NS.store.readSettings();
      S.saveState = '已保存';
    }
  }

  // 全局事件委托（含长按防误触）
  let lpTimer = null, lpFired = false;
  document.addEventListener('click', function (e) {
    if (lpFired) { lpFired = false; e.preventDefault(); e.stopPropagation(); return; }
    if (e.target.closest('.del-ch')) return;
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const act = t.getAttribute('data-act');
    const fn = ACTIONS[act];
    if (fn) { e.preventDefault(); fn(t, e); }
  });
  document.addEventListener('touchstart', function (e) {
    const t = e.target.closest('[data-long]');
    if (!t) return;
    lpFired = false;
    lpTimer = setTimeout(function () {
      lpFired = true;
      if (navigator.vibrate) navigator.vibrate(30);
      const fn = ACTIONS[t.getAttribute('data-long')];
      if (fn) fn(t, e);
    }, 550);
  }, { passive: true });
  document.addEventListener('touchend', function () { if (lpTimer) clearTimeout(lpTimer); lpTimer = null; }, { passive: true });
  document.addEventListener('touchmove', function () { if (lpTimer) clearTimeout(lpTimer); lpTimer = null; }, { passive: true });
  document.addEventListener('contextmenu', function (e) { if (e.target.closest('[data-long]')) e.preventDefault(); });

  document.addEventListener('click', function (e) {
    const d = e.target.closest('.del-ch');
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const fn = ACTIONS['deleteChapter'];
    if (fn) fn(d, e);
  }, true);

  // ============================================================ 书架

  function coverColor(seed) {
    const palette = ['#7C3AED', '#6D28D9', '#A78BFA', '#9333EA', '#5B21B6', '#8B5CF6', '#4C1D95'];
    let h = 0; for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return palette[h % palette.length];
  }

  function scanPhoneForBooks(onDone, onProgress) {
    const roots = ['/sdcard/Download', '/sdcard/Documents', '/sdcard/Books', '/sdcard/小说'];
    const skip = new Set([
      'android', 'dsh-go', 'novelstudio', 'baidunetdisk', 'tencent', 'miui', 'pictures', 'music', 'movies', 'quarkdownloads',
      '游戏', 'game', 'games', 'gamehub', 'winlator', 'eggns', 'emulator', 'roms', 'rom', 'steam', 'pc', 'switch', 'psp', 'yuzu', 'suyu', 'citron', 'rpg',
    ]);
    const ignored = new Set(((S.settings && S.settings.ignoredScanPaths) || []).map((p) => String(p)));
    const isSkippedName = (name) => skip.has(String(name || '').toLowerCase());
    const seen = new Set(); const found = [];
    const queue = roots.filter((r) => NS.fs.exists(r)).map((r) => ({ dir: r, depth: 0 }));
    let visited = 0;
    function step() {
      const t0 = Date.now();
      while (queue.length && Date.now() - t0 < 40) {
        const { dir, depth } = queue.shift();
        if (seen.has(dir) || ignored.has(dir)) continue; seen.add(dir);
        if (isSkippedName(NS.fs.baseName(dir))) continue;
        let list = []; try { list = NS.fs.list(dir); } catch (e) { continue; }
        visited++;
        const hasCards = NS.fs.exists(NS.fs.join(dir, 'cards.json'));
        const mdCount = list.filter((f) => !f.isDir && /\.md$|\.txt$/i.test(f.name)).length;
        const bookDirs = list.filter((f) => f.isDir && NS.fs.exists(NS.fs.join(dir, f.name, 'cards.json')));
        if (hasCards || mdCount >= 3) {
          found.push({ path: dir, name: NS.fs.baseName(dir), legacy: hasCards, files: mdCount });
          continue;
        }
        if (bookDirs.length) {
          for (const d of bookDirs) {
            const dp = NS.fs.join(dir, d.name);
            if (!seen.has(dp)) { seen.add(dp); found.push({ path: dp, name: d.name, legacy: true, files: 0 }); }
          }
          continue;
        }
        if (depth < 2) {
          for (const e of list) {
            if (!e.isDir || isSkippedName(e.name) || e.name.startsWith('.')) continue;
            queue.push({ dir: NS.fs.join(dir, e.name), depth: depth + 1 });
          }
        }
      }
      if (onProgress) onProgress(visited, found.length);
      if (queue.length) { setTimeout(step, 0); return; }
      if (onDone) onDone(found);
    }
    step();
  }


  function renderHome() {
    setTopTitle(renderBrandTitle(activeThemeId(), false), true);
    const books = NS.store.listBooks();
    const card = (act, icon, title, desc) =>
      '<div class="scan-card" data-act="' + act + '"><span class="ic">' + icon + '</span><div class="t"><b>' + title + '</b>' + desc + '</div><span>›</span></div>';
    $('main').innerHTML =
      '<div class="h2">模块</div><div class="grouped-list">' +
      card('navChat', '💬', 'AI 聊天', '本地模型对话 · 角色 Pals') +
      card('navNovel', '📚', '小说创作', books.length + ' 本书 · 角色卡 / 世界书 / 伏笔 / AI 续写') +
      card('navImage', '🎨', '本地生图', '生图工作台 · Anima-cpu / SD1.5 内置引擎') +
      card('navModels', '⚡', '模型管理', '文本模型 / 生图底模 / LoRA 下载与加载') +
      card('navSettings', '⚙️', '设置', '续写参数 / 引擎与权限') +
      '</div>';
  }


  // ============================================================ AI 聊天 / Pals（适配 PocketPal 功能）
  const PAL_PRESETS = [
    { id: 'assistant', name: '助手', prompt: '你是一个乐于助人的 AI 助手，回答简洁自然，使用简体中文。' },
    { id: 'vanta', name: 'Vanta', prompt: '你是 Vanta，黑发紫瞳的猫耳女仆助手。说话简短亲切，用简体中文，称呼用户为 Y。' },
  ];
  function loadPals() {
    try {
      const extra = JSON.parse(localStorage.getItem('ld_pals_v1') || '[]');
      return PAL_PRESETS.concat(Array.isArray(extra) ? extra : []);
    } catch (e) { return PAL_PRESETS.slice(); }
  }
  function currentPal() {
    const pals = loadPals();
    return pals.find((x) => x.id === S.chatPalId) || pals[0];
  }
  function loadChatMsgs(palId) {
    try { return JSON.parse(localStorage.getItem('ld_chat_' + palId) || '[]'); } catch (e) { return []; }
  }
  function saveChatMsgs() {
    try { localStorage.setItem('ld_chat_' + currentPal().id, JSON.stringify(S.chatMsgs.slice(-100))); } catch (e) {}
  }
  function renderChat() {
    const pals = loadPals();
    const pal = currentPal();
    if (!S.chatMsgs) S.chatMsgs = loadChatMsgs(pal.id);
    const st = settings();
    const cfg = (st.textBackends || []).find((b) => b.name === st.defaultTextBackend) || (st.textBackends || [])[0];
    const llamaName = (st.llama && (st.llama.modelName || (st.llama.modelPath || '').split('/').pop())) || '';
    const lsHead = (NS.llama && NS.llama.status) ? NS.llama.status() : null;
    const modelName = (lsHead && lsHead.running && lsHead.modelName) ? lsHead.modelName
      : (cfg ? (cfg.model || cfg.name || '未选择模型') : '本地模型 · 未加载');
    const modelLabel = modelName === 'local' ? (llamaName || '本地模型 · 未加载') : modelName;
    let html = '<div class="ld-chat">' +
      '<div class="ld-chat-head"><button class="ld-head-menu" data-act="ldMenu" aria-label="菜单">☰</button>' +
      '<div class="ld-head-main" data-act="ldPickModel"><div class="ld-head-title">聊天</div><div class="ld-chat-model">' + esc(modelLabel) + '</div></div><button class="ld-head-menu" data-act="chatNewSession" aria-label="新开会话"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button></div>' +
      '<div class="ld-chat-pals">' +
      pals.map((x) => '<button class="ld-pal' + (x.id === pal.id ? ' on' : '') + '" data-act="chatPal" data-id="' + esc(x.id) + '">' + esc(x.name) + '</button>').join('') +
      '<button class="ld-pal ghost" data-act="chatNewPal">＋ 新角色</button></div>' +
      '<div class="ld-chat-msgs" id="chatMsgs">';
    if (!S.chatMsgs.length) html += '<div class="ld-chat-empty"><div class="big">💬</div><p>和 ' + esc(pal.name) + ' 聊聊吧</p></div>';
    const ppChat = pocketPrefs();
    S.chatMsgs.forEach((m, idx) => {
      const mine = m.role === 'user';
      let bodyHtml;
      if (!m.content) bodyHtml = '<span class="ld-typing"><i></i><i></i><i></i></span> ' + (S.thinkMode ? '正在思考' : '生成中');
      else if (!mine && /<think>/.test(m.content)) {
        const tm = m.content.match(/<think>([\s\S]*?)(<\/think>|$)/);
        const think = tm ? tm[1].trim() : '';
        const rest = m.content.replace(/<think>[\s\S]*?(<\/think>|$)/, '').trim();
        bodyHtml = (think ? '<details class="ld-thinkbox" open><summary>思考</summary><div>' + esc(think) + '</div></details>' : '') + esc(rest);
      } else bodyHtml = esc(m.content);
      html += '<div class="ld-msg ' + (mine ? 'mine' : 'theirs') + '"><div class="ld-bubble">' + bodyHtml + '</div>' +
        (!mine && m.content ? '<div class="ld-msgbar">' +
          '<button data-act="chatSpeak" data-idx="' + idx + '" aria-label="朗读">' + (S.speakingIdx === idx ? '⏹' : '▶') + '</button>' +
          '<button data-act="chatCopy" data-idx="' + idx + '" aria-label="复制">⧉</button>' +
          (m.stats ? '<span class="ld-stats">' + esc(m.stats) + '</span>' : '') +
          '<button data-act="chatMsgMenu" data-idx="' + idx + '" aria-label="更多">···</button></div>' : '') +
        '</div>';
    });
    html += '</div>' +
      '<div class="ld-composer"><button class="ld-think' + (S.thinkMode ? ' on' : '') + '" data-act="ldThinkToggle" aria-label="思考开关">💭思考</button><textarea id="chatInput" rows="1" placeholder="' + (S.voiceListening ? '正在聆听，请说话…' : '输入消息') + '"></textarea>' +
      ((ppChat.voiceInput || ppChat.handsFree)
        ? '<button class="ld-mic' + (S.voiceListening || S.handsFreeActive ? ' on' : '') + '" data-act="chatMic" aria-label="语音输入">' + (S.voiceListening ? '🔴' : '🎤') + '</button>'
        : '') +
      (S.chatBusy
        ? '<button class="ld-send" data-act="chatStop" aria-label="停止">■</button>'
        : '<button class="ld-send" data-act="chatSend" aria-label="发送">↑</button>') + '</div></div>';
    $('main').innerHTML = html;
    const box = $('chatMsgs');
    if (box) box.scrollTop = box.scrollHeight;
    const input = $('chatInput');
    if (input) input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); } });
  }
  // 联网搜索：按设置 provider+key 经原生 HTTP 桥搜索（避开 WebView CORS），结果注入 system
  async function webSearchContext(query) {
    const pp = pocketPrefs();
    if (!pp.searchConsent || !pp.searchKey) return '';
    const count = Math.max(1, Math.min(10, pp.searchResults || 5));
    try {
      let items = [];
      if ((pp.searchProvider || 'Brave') === 'Tavily') {
        const res = await NS.http.request('POST', 'https://api.tavily.com/search',
          { 'Content-Type': 'application/json' },
          JSON.stringify({ api_key: pp.searchKey, query, max_results: count, search_depth: 'basic', include_answer: true }));
        if (res.status >= 400) throw new Error('Tavily HTTP ' + res.status);
        const j = JSON.parse(res.body || '{}');
        if (j.answer) items.push('摘要：' + j.answer);
        (j.results || []).forEach((r, i) => items.push((i + 1) + '. ' + (r.title || '') + '\n' + (r.content || '') + '\n' + (r.url || '')));
      } else {
        const url = 'https://api.search.brave.com/res/v1/web/search?q=' + encodeURIComponent(query) + '&count=' + count;
        const res = await NS.http.request('GET', url,
          { 'Accept': 'application/json', 'X-Subscription-Token': pp.searchKey }, '');
        if (res.status >= 400) throw new Error('Brave HTTP ' + res.status);
        const j = JSON.parse(res.body || '{}');
        ((j.web && j.web.results) || []).forEach((r, i) =>
          items.push((i + 1) + '. ' + (r.title || '') + '\n' + String(r.description || '').replace(/<[^>]+>/g, '') + '\n' + (r.url || '')));
      }
      if (!items.length) return '';
      return '以下是联网搜索结果（回答时可引用，并注明来源链接）：\n' + items.join('\n\n').slice(0, 6000);
    } catch (e) {
      NS.toast('联网搜索失败，已直接回答：' + (e.message || e));
      return '';
    }
  }
  // 语音识别结果回调（bridge.js 转发原生层结果）
  window.__ldVoiceResult = function (text, error) {
    S.voiceListening = false;
    if (error || !text) {
      if (S.handsFreeActive) { S.handsFreeActive = false; NS.toast('免提已停止：' + (error || '没有识别到内容')); }
      else if (error) NS.toast(error);
      if (S.view === 'chat') renderChat();
      return;
    }
    if (S.view !== 'chat') { S.chatMsgs = null; setView('chat'); }
    const input = $('chatInput');
    if (input) input.value = text;
    if (S.handsFreeActive) sendChat();
    else if (S.view === 'chat') renderChat(), ($('chatInput') || {}).value = text;
  };
  // TTS 朗读结束回调：免提模式下继续聆听，形成 识别→发送→朗读→再识别 循环
  window.__ldTtsDone = function () {
    S.speakingIdx = -1;
    if (S.handsFreeActive && !S.chatBusy) {
      S.voiceListening = true;
      if (S.view === 'chat') renderChat();
      NS.speech.startVoice();
    } else if (S.view === 'chat') renderChat();
  };
  function syncNativePrefs() {
    const pp = pocketPrefs();
    NS.setAutoRelease(!!pp.autoRelease);
    if (pp.apiServer) NS.apiServer.start(pp.apiPort || 8080, !!pp.apiLan, pp.apiKey || '');
    else NS.apiServer.stop();
  }
  async function sendChat() {
    const input = $('chatInput');
    const text = input ? input.value.trim() : '';
    if (!text || S.chatBusy) return;
    const pal = currentPal();
    S.chatMsgs.push({ role: 'user', content: text });
    S.chatBusy = true;
    renderChat();
    const st = settings();
    const cfg = (st.textBackends || []).find((b) => b.name === st.defaultTextBackend) || (st.textBackends || [])[0];
    const ls0 = (NS.llama && NS.llama.status) ? NS.llama.status() : null;
    if (!cfg && !(ls0 && ls0.running)) { S.chatBusy = false; NS.toast('先在模型页选择并加载本地模型'); renderChat(); return; }
    const backend = cfg ? NS.textBackend.create(cfg) : null;
    S.activeBackend = backend;
    const reply = { role: 'assistant', content: '' };
    S.chatMsgs.push(reply);
    renderChat();
    try {
      const searchCtx = await webSearchContext(text);
      const sysContent = searchCtx ? (pal.prompt + '\n\n' + searchCtx) : pal.prompt;
      const msgs = [{ role: 'system', content: sysContent }].concat(S.chatMsgs.slice(0, -1).slice(-8));
      const ls = (NS.llama && NS.llama.status) ? NS.llama.status() : null;
      if (ls && ls.running && NS.llama.complete) {
        const msgs2 = msgs.map((m, i) => (i === msgs.length - 1 && m.role === 'user')
          ? { role: m.role, content: m.content + (S.thinkMode ? ' /think' : ' /no_think') } : m);
        const prompt = msgs2.map((m) => '<|im_start|>' + m.role + '\n' + m.content + '<|im_end|>').join('\n') +
          '\n<|im_start|>assistant\n' + (S.thinkMode ? '<think>\n' : '');
        let streamed = S.thinkMode ? '<think>\n' : ''; const t0 = Date.now(); let tFirst = 0; let nTok = 0;
        const res = await NS.llama.complete({ prompt, maxTokens: 1024, temperature: 0.7 }, (piece) => {
          streamed += piece; nTok++; if (!tFirst) tFirst = Date.now();
          reply.content = streamed.replace(/<\|im_end\|>[\s\S]*$/, '');
          renderChat();
        });
        reply.content = String((res && (res.text || res.content)) || '').replace(/<\|im_end\|>[\s\S]*$/, '').replace(S.thinkMode ? /^$/ : /<think>[\s\S]*?<\/think>/g, '').trim();
        if (res && res.error) throw new Error(res.error);
        if (nTok > 1 && tFirst) {
          const secs = Math.max(0.1, (Date.now() - tFirst) / 1000);
          reply.stats = Math.round(secs * 1000 / nTok) + '毫秒/token, ' + (nTok / secs).toFixed(2) + ' tokens/秒, ' + (tFirst - t0) + '毫秒 TTFT';
        }
      } else {
        await backend.chat(msgs, { onDelta: (piece) => { reply.content += piece; renderChat(); } });
      }
      if (!reply.content) reply.content = '（模型没有返回内容）';
    } catch (e) {
      reply.content = reply.content || ('出错了：' + (e.message || e));
    }
    S.chatBusy = false;
    S.activeBackend = null;
    saveChatMsgs();
    renderChat();
    // 文本转语音 / 免提：回复完成后朗读；免提在朗读结束回调里继续聆听
    const ppAfter = pocketPrefs();
    if ((ppAfter.tts || S.handsFreeActive) && reply.content && !/^出错了/.test(reply.content)) {
      S.speakingIdx = S.chatMsgs.length - 1;
      renderChat();
      NS.speech.speak(reply.content);
    } else if (S.handsFreeActive) {
      S.voiceListening = true;
      renderChat();
      NS.speech.startVoice();
    }
  }


  function renderPalsPage() {
    setTopTitle('Pals');
    const pals = loadPals();
    $('main').innerHTML = '<div class="ld-list">' + pals.map((x) =>
      '<div class="ld-item" data-act="chatPalGo" data-id="' + esc(x.id) + '"><div class="ld-item-t">✨ ' + esc(x.name) + '</div><div class="ld-item-s">' + esc(x.prompt.slice(0, 60)) + '</div></div>').join('') +
      '<button class="btn primary" data-act="chatNewPal" style="margin-top:12px">＋ 新建角色</button></div>';
  }
  function renderBench() {
    setTopTitle('基准测试');
    const st = settings();
    const cfg = (st.textBackends || []).find((b) => b.name === st.defaultTextBackend) || (st.textBackends || [])[0];
    $('main').innerHTML = '<div class="ld-list"><div class="ld-item"><div class="ld-item-t">当前模型</div><div class="ld-item-s">' +
      esc(cfg ? (cfg.model || cfg.name) : '未配置') + '</div></div>' +
      '<button class="btn primary" data-act="benchRun" id="benchBtn">开始测试</button>' +
      '<div class="ld-item" id="benchResult" style="margin-top:12px"><div class="ld-item-s">测首字延迟和生成速度</div></div></div>';
  }
  async function runBench() {
    const st = settings();
    const cfg = (st.textBackends || []).find((b) => b.name === st.defaultTextBackend) || (st.textBackends || [])[0];
    const box = $('benchResult'); const btn = $('benchBtn');
    if (!cfg) { NS.toast('还没有配置文本模型接口'); return; }
    if (btn) btn.disabled = true;
    let chars = 0; let firstAt = 0; const t0 = performance.now();
    try {
      const backend = NS.textBackend.create(cfg);
      await backend.chat([{ role: 'user', content: '请用中文写一段约200字的自我介绍。' }], { onDelta: (piece) => { if (!firstAt) firstAt = performance.now(); chars += piece.length; } });
      const total = (performance.now() - t0) / 1000;
      const gen = firstAt ? (performance.now() - firstAt) / 1000 : total;
      if (box) box.innerHTML = '<div class="ld-item-t">结果</div><div class="ld-item-s">首字延迟 ' + ((firstAt - t0) / 1000).toFixed(2) + ' 秒<br>生成 ' + chars + ' 字，用时 ' + gen.toFixed(2) + ' 秒<br>速度约 ' + (gen > 0 ? (chars / gen).toFixed(1) : '-') + ' 字/秒</div>';
    } catch (e) {
      if (box) box.innerHTML = '<div class="ld-item-s">出错了：' + esc(e.message || e) + '</div>';
    }
    if (btn) btn.disabled = false;
  }
  function renderAbout() {
    setTopTitle('关于');
    $('main').innerHTML = '<div class="ld-list"><div class="ld-item"><div class="ld-item-t">LocalDeploy v0.6.0</div>' +
      '<div class="ld-item-s">本地模型聊天 · 角色 Pals · 小说创作 · 本地生图<br>生图引擎为内置 SdMnn（MNN，Apache-2.0）</div></div></div>';
  }
  function renderShelf() {
    setTopTitle(renderBrandTitle(activeThemeId(), false), true);
    const books = NS.store.listBooks();
    let html = '<div class="shelf-top"><div class="search-box"><span class="ic">🔍</span>' +
      '<input id="shelfSearch" placeholder="搜索书架" value="' + esc(S.shelfQuery || '') + '"></div>' +
      '<button class="btn primary sm" data-act="newBook">＋ 新建</button></div>';

    const q = (S.shelfQuery || '').trim().toLowerCase();
    const shown = q ? books.filter((b) => (b.title || '').toLowerCase().includes(q)) : books;
    if (!shown.length) {
      html += '<div class="empty"><div class="big">📚</div><p>' + (q ? '没有匹配的书' : '书架还是空的') + '</p>' + (q ? '' : '<button class="btn primary" data-act="newBook">新建第一本书</button>') + '</div>';
    }
    for (const b of shown) {
      const chapters = NS.store.listChapters(b.slug);
      const words = NS.store.getBookTotalWords(b.slug, chapters);
      const target = Number(b.meta.targetWords) || 300000;
      const pct = Math.min(100, Math.round(words / target * 100));
      const first = (b.title || '?').slice(0, 1);
      html += '<div class="book-row" data-act="openBook" data-slug="' + esc(b.slug) + '" data-long="bookMenu" data-lslug="' + esc(b.slug) + '">' +
        '<div class="cov" style="background:linear-gradient(160deg,' + coverColor(b.slug) + ',#1a1f2c)">' + esc(first) + '</div>' +
        '<div class="inf"><div class="t">' + esc(b.title) + '</div>' +
        '<div class="m">' + chapters.length + ' 章 · ' + (words >= 10000 ? (words / 10000).toFixed(1) + ' 万字' : words + ' 字') + '</div>' +
        '<div class="p"><div class="bar"><i style="width:' + pct + '%"></i></div><span>' + pct + '%</span></div></div></div>';
    }

    if (S.scanFound && S.scanFound.length) {
      html += '<div class="row" style="justify-content:space-between;align-items:center">' +
          '<div class="h2" style="margin:12px 0 6px">在手机里发现了 ' + S.scanFound.length + ' 个小说文件夹</div>' +
          '<button class="btn ghost sm" data-act="scanDismissAll" style="padding:3px 9px;font-size:11.5px">收起</button>' +
        '</div>';
      for (const f of S.scanFound) {
        html += '<div class="scan-card"><span class="ic">📂</span><div class="t"><b>' + esc(f.name) + '</b>' +
          esc(f.path) + (f.legacy ? ' · 含角色卡/世界书' : ' · ' + f.files + ' 个文本') + '</div>' +
          '<div class="row" style="gap:5px;flex-shrink:0">' +
            '<button class="btn ghost sm" data-act="scanIgnore" data-path="' + esc(f.path) + '" style="padding:5px 8px;font-size:11.5px" title="忽略此目录并记住">忽略</button>' +
            '<button class="btn sm" data-act="scanImport" data-path="' + esc(f.path) + '">导入</button>' +
          '</div></div>';
      }
    }
    const ignoredCount = ((S.settings && S.settings.ignoredScanPaths) || []).length;
    html += '<div class="h2">导入书稿</div><div class="grouped-list">' +
      '<div class="scan-card" data-act="pickTxtFile"><span class="ic">📄</span><div class="t"><b>导入单个 TXT / MD 小说</b>自动识别 UTF-8 / GBK 编码并智能按「第X章」分章</div><span>›</span></div>' +
      '<div class="scan-card" data-act="pickImport"><span class="ic">📁</span><div class="t"><b>选择文件夹导入</b>支持单本 TXT/MD 目录，或含 cards.json 的酒馆/旧书目录</div><span>›</span></div>' +
      '<div class="scan-card" data-act="rescan"><span class="ic">🔍</span><div class="t"><b>扫描手机里的小说</b>在 Download / Documents 里找含多个章节的文件夹</div><span>›</span></div>' +
      '<div class="scan-card" data-act="importLegacy"><span class="ic">⌨️</span><div class="t"><b>手动输入路径</b>知道文件夹在哪时直接填</div><span>›</span></div>' +
      (ignoredCount ? '<div class="scan-card" data-act="scanClearIgnored"><span class="ic">♻️</span><div class="t"><b>恢复已忽略的目录（' + ignoredCount + ' 个）</b>取消屏蔽后可重新扫描出来</div><span>›</span></div>' : '') +
      (S.scanBusy ? '<div class="muted" id="scanProg" style="margin:6px 0">扫描中… 已检查 ' + (S.scanVisited || 0) + ' 个目录</div>' : '');
    $('main').innerHTML = html;
    const si = $('shelfSearch');
    if (si) si.addEventListener('input', () => { S.shelfQuery = si.value; const pos = si.selectionStart; renderShelf(); const n = $('shelfSearch'); n.focus(); n.setSelectionRange(pos, pos); });
  }

  function scanImportFolder(path) {
    if (NS.fs.exists(NS.fs.join(path, 'cards.json'))) {
      try { const slug = NS.store.importLegacy(path); S.settings = NS.store.readSettings(); openBook(slug); NS.toast('导入完成'); }
      catch (e) { NS.toast(e.message || '导入失败'); }
      return;
    }
    const name = NS.fs.baseName(path);
    try {
      const slug = NS.store.createBook(name);
      const files = NS.fs.list(path).filter((f) => !f.isDir && /\.md$|\.txt$/i.test(f.name)).sort((a, b) => NS.store.compareChapterNames(a.name, b.name));
      for (const f of files) {
        const text = NS.fs.read(NS.fs.join(path, f.name));
        const cname = NS.store.createChapter(slug, f.name.replace(/\.txt$/i, '.md'));
        NS.store.writeChapter(slug, cname, text, true);
      }
      openBook(slug); NS.toast('已导入 ' + files.length + ' 章');
    } catch (e) { NS.toast(e.message || '导入失败'); }
  }

  // ============================================================ 写作台（方案 C 轻盈编辑台）

  function openBook(slug) {
    S.book = slug;
    S.chapters = NS.store.listChapters(slug);
    if (!S.chapters.length) {
      const name = NS.store.createChapter(slug);
      S.chapters = NS.store.listChapters(slug);
      S.chapter = name;
    } else {
      const last = getLastChapter(slug);
      S.chapter = (last && S.chapters.indexOf(last) >= 0) ? last : S.chapters[S.chapters.length - 1];
    }
    S.tab = 'text';
    S.saveState = '已保存';
    S.editorText = NS.store.readChapter(slug, S.chapter);
    saveLastChapter(slug, S.chapter);
    setView('writing');
  }

  function renderTriggerStripHtml() {
    if (!S.book || !S.chapter) return '';
    const scanned = NS.contextAssembler.scanTriggers(S.book, S.chapter, S.editorText);
    const chips = [];
    if (scanned.blueprint) {
      chips.push('<button class="trig-chip" data-act="tabBlueprint">🗺️ 本章蓝图已载入</button>');
    }
    for (const c of scanned.matchedChars.slice(0, 6)) {
      chips.push('<button class="trig-chip" data-act="jumpCharCard" data-path="' + esc(c.path) + '">👤 ' + esc(c.name) + '</button>');
    }
    for (const f of scanned.matchedForeshadows.slice(0, 4)) {
      chips.push('<button class="trig-chip amber" data-act="viewForeshadow" data-idx="' + f.idx + '">⚡ 伏笔：' + esc(f.title) + '</button>');
    }
    if (!chips.length) return '';
    return '<div class="trigger-strip" id="triggerStrip">' + chips.join('') + '</div>';
  }

  function formatReaderParagraphs(text) {
    const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    const out = [];
    for (const raw of lines) {
      const t = raw.trim();
      if (!t) continue;
      out.push('<p>' + esc(t) + '</p>');
    }
    return out.length ? out.join('') : '<p style="color:var(--fg3)">（本章暂无正文内容）</p>';
  }

  function paginateChapterToHtml(chapterTitle, text, boxW, boxH) {
    const rawLines = String(text || '').replace(/\r\n/g, '\n').split('\n');
    const paras = [];
    for (const r of rawLines) {
      const t = r.trim();
      if (t) paras.push(t);
    }
    if (!paras.length) {
      return ['<div class="rd-title">' + esc(chapterTitle) + '</div><p style="color:var(--fg3)">（本章暂无正文内容）</p>'];
    }

    const m = document.createElement('div');
    m.className = 'rd-measure';
    m.style.width = boxW + 'px';
    document.body.appendChild(m);

    const pages = [];
    let curHtml = '<div class="rd-title">' + esc(chapterTitle) + '</div>';
    m.innerHTML = curHtml;

    const pushPage = () => {
      if (curHtml) pages.push(curHtml);
      curHtml = '';
      m.innerHTML = '';
    };

    const queue = paras.map((t) => ({ text: t, cont: false }));
    let guard = 0;
    while (queue.length && guard < 4000) {
      guard++;
      const item = queue.shift();
      const cls = item.cont ? ' class="rd-cont"' : '';
      const pHtml = '<p' + cls + '>' + esc(item.text) + '</p>';
      m.innerHTML = curHtml + pHtml;
      if (m.scrollHeight <= boxH) {
        curHtml += pHtml;
        continue;
      }
      // Binary search exact split point that fits inside remaining height
      let lo = 0, hi = item.text.length, best = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (mid === 0) { lo = 1; continue; }
        m.innerHTML = curHtml + '<p' + cls + '>' + esc(item.text.slice(0, mid)) + '</p>';
        if (m.scrollHeight <= boxH) {
          best = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      if (best > 0) {
        curHtml += '<p' + cls + '>' + esc(item.text.slice(0, best)) + '</p>';
        pushPage();
        const rest = item.text.slice(best).replace(/^\s+/, '');
        if (rest) queue.unshift({ text: rest, cont: true });
      } else {
        // Nothing of this paragraph fits on current page -> start fresh page
        if (curHtml) {
          pushPage();
          queue.unshift(item);
        } else {
          // Extremely small height fallback: force at least 1 char
          curHtml = '<p' + cls + '>' + esc(item.text.slice(0, 1)) + '</p>';
          pushPage();
          const rest = item.text.slice(1);
          if (rest) queue.unshift({ text: rest, cont: true });
        }
      }
    }
    if (curHtml) pages.push(curHtml);
    m.remove();
    return pages.length ? pages : ['<div class="rd-title">' + esc(chapterTitle) + '</div>'];
  }

  function renderImmersiveReader(chapterTitle) {
    const mode = getReaderMode();
    const animMode = (readProgStore().pageAnim === 'none') ? 'none' : 'slide';
    const idx = S.chapters.indexOf(S.chapter);
    const hasPrev = idx > 0;
    const hasNext = idx >= 0 && idx < S.chapters.length - 1;
    const hudCls = S.readerHudVisible ? '' : ' reader-hud-hidden';

    let stageHtml = '';
    if (mode === 'paged') {
      stageHtml = '<div class="reader-paged-viewport" id="readerPagedViewport">' +
        '<div class="reader-3pane" id="reader3Pane">' +
          '<div class="rd-page" id="rdPanePrev"></div>' +
          '<div class="rd-page" id="rdPaneCurr"></div>' +
          '<div class="rd-page" id="rdPaneNext"></div>' +
        '</div>' +
      '</div>';
    } else {
      const bodyHtml = '<div class="rd-title">' + esc(chapterTitle) + '</div>' + formatReaderParagraphs(S.editorText);
      stageHtml = '<div class="reader-scroll-box" id="readerScrollBox">' + bodyHtml +
        '<div class="reader-scroll-nav">' +
          '<button class="btn ghost sm" data-act="readerPrevChapter"' + (hasPrev ? '' : ' disabled') + '>← 上一章</button>' +
          '<button class="btn ghost sm" data-act="readerNextChapter"' + (hasNext ? '' : ' disabled') + '>下一章 →</button>' +
        '</div>' +
      '</div>';
    }

    const html = '<div class="immersive-reader" id="immersiveReader">' +
      '<div class="reader-stage" id="readerStage">' + stageHtml + '</div>' +
      '<div class="reader-footer">' +
        '<span class="rf-left">' + esc(chapterTitle) + '</span>' +
        '<span class="rf-right" id="readerFooterStat">1/1 0.0%</span>' +
      '</div>' +
      '<div class="reader-hud-top' + hudCls + '" id="readerHudTop">' +
        '<button class="btn ghost sm" data-act="toggleImmersive">← 退出阅读</button>' +
        '<div class="rh-title">' + esc(chapterTitle) + '</div>' +
        '<button class="btn primary sm" data-act="toggleImmersive">✏️ 编辑</button>' +
      '</div>' +
      '<div class="reader-hud-bottom' + hudCls + '" id="readerHudBottom">' +
        '<div class="reader-hud-row">' +
          '<button class="btn ghost sm" data-act="readerPrevChapter"' + (hasPrev ? '' : ' disabled') + '>上一章</button>' +
          '<button class="btn sm ' + (mode === 'paged' ? 'primary' : 'ghost') + '" data-act="toggleReaderMode">' + (mode === 'paged' ? '📖 翻页中' : '📜 滑动中') + '</button>' +
          (mode === 'paged' ? '<button class="btn ghost sm" data-act="togglePageAnim">' + (animMode === 'none' ? '⚡ 瞬切' : '✨ 丝滑') + '</button>' : '') +
          '<button class="btn ghost sm" data-act="readerNextChapter"' + (hasNext ? '' : ' disabled') + '>下一章</button>' +
        '</div>' +
        '<div class="reader-hud-row">' +
          '<button class="btn ghost sm" data-act="openDrawer">📑 目录</button>' +
          '<button class="btn ghost sm" data-act="readerFontDelta" data-delta="-1">A-</button>' +
          '<button class="btn ghost sm" data-act="readerFontDelta" data-delta="1">A+</button>' +
        '</div>' +
      '</div>' +
    '</div>';

    $('main').innerHTML = html;

    const saved = loadReadPos(S.book, S.chapter);
    const updateHudDom = () => {
      const t = $('readerHudTop'), b = $('readerHudBottom');
      if (t) t.classList.toggle('reader-hud-hidden', !S.readerHudVisible);
      if (b) b.classList.toggle('reader-hud-hidden', !S.readerHudVisible);
    };

    if (mode === 'paged') {
      const vp = $('readerPagedViewport');
      const paneWrap = $('reader3Pane');
      const pPrev = $('rdPanePrev');
      const pCurr = $('rdPaneCurr');
      const pNext = $('rdPaneNext');
      const stat = $('readerFooterStat');

      let pages = [];
      let animating = false;
      let saveDelayTimer = null;

      const scheduleSave = (pg, total) => {
        if (saveDelayTimer) clearTimeout(saveDelayTimer);
        saveDelayTimer = setTimeout(() => {
          const ratio = total <= 1 ? 0 : (pg / (total - 1));
          saveReadPos(S.book, S.chapter, { ratio, page: pg, readerMode: 'paged' });
        }, 260);
      };

      const render3Panes = (pg) => {
        const total = pages.length || 1;
        S.readerPage = pg;
        S.readerTotalPages = total;
        pPrev.innerHTML = pg > 0 ? pages[pg - 1] : '';
        pCurr.innerHTML = pages[pg] || '';
        pNext.innerHTML = pg < total - 1 ? pages[pg + 1] : '';
        paneWrap.style.transition = 'none';
        paneWrap.style.transform = 'translate3d(-33.333333%, 0, 0)';
        const pct = total <= 1 ? 100 : ((pg + 1) / total * 100);
        if (stat) stat.textContent = (pg + 1) + '/' + total + '  ' + pct.toFixed(1) + '%';
        scheduleSave(pg, total);
      };

      const stepPage = (dir, fromDrag) => {
        if (animating) return;
        const total = pages.length || 1;
        const target = S.readerPage + dir;
        if (target < 0) {
          if (hasPrev) { S._readerStartAtEnd = true; ACTIONS.readerPrevChapter(); }
          else {
            paneWrap.style.transition = 'transform 0.16s ease-out';
            paneWrap.style.transform = 'translate3d(-33.333333%, 0, 0)';
            NS.toast('已经是第一章第一页');
          }
          return;
        }
        if (target >= total) {
          if (hasNext) { S._readerStartAtEnd = false; ACTIONS.readerNextChapter(); }
          else {
            paneWrap.style.transition = 'transform 0.16s ease-out';
            paneWrap.style.transform = 'translate3d(-33.333333%, 0, 0)';
            NS.toast('已经是最后一章最后一页');
          }
          return;
        }
        if (animMode === 'none' && !fromDrag) {
          render3Panes(target);
          return;
        }
        animating = true;
        const destX = dir > 0 ? '-66.666667%' : '0%';
        paneWrap.style.transition = 'transform 0.18s cubic-bezier(0.22, 1, 0.36, 1)';
        paneWrap.style.transform = 'translate3d(' + destX + ', 0, 0)';
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          animating = false;
          render3Panes(target);
        };
        paneWrap.addEventListener('transitionend', finish, { once: true });
        setTimeout(finish, 220);
      };

      requestAnimationFrame(() => {
        if (!vp) return;
        const cs = window.getComputedStyle(pCurr);
        const padL = parseFloat(cs.paddingLeft) || 16;
        const padR = parseFloat(cs.paddingRight) || 16;
        const padT = parseFloat(cs.paddingTop) || 10;
        const padB = parseFloat(cs.paddingBottom) || 6;
        const innerW = Math.max(200, vp.clientWidth - padL - padR);
        const innerH = Math.max(200, vp.clientHeight - padT - padB);
        pages = paginateChapterToHtml(chapterTitle, S.editorText, innerW, innerH);

        let initPg = 0;
        if (S._readerStartAtEnd) {
          initPg = pages.length - 1;
          S._readerStartAtEnd = false;
        } else if (saved) {
          if (typeof saved.ratio === 'number' && !isNaN(saved.ratio)) {
            initPg = Math.max(0, Math.min(pages.length - 1, Math.round(saved.ratio * (pages.length - 1))));
          } else if (typeof saved.page === 'number') {
            initPg = Math.max(0, Math.min(pages.length - 1, saved.page));
          }
        }
        render3Panes(initPg);
      });

      // 1:1 跟手左右拖拽翻页 + 点击左右区域翻页
      let sx = 0, sy = 0, dragging = false, lastDx = 0, startTime = 0, vw = 360;
      vp.addEventListener('touchstart', (ev) => {
        if (animating || !ev.touches || !ev.touches.length) return;
        sx = ev.touches[0].clientX;
        sy = ev.touches[0].clientY;
        lastDx = 0;
        dragging = false;
        startTime = Date.now();
        vw = vp.clientWidth || window.innerWidth || 360;
      }, { passive: true });

      vp.addEventListener('touchmove', (ev) => {
        if (animating || !ev.touches || !ev.touches.length) return;
        const dx = ev.touches[0].clientX - sx;
        const dy = ev.touches[0].clientY - sy;
        if (!dragging) {
          if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.1) {
            dragging = true;
            if (S.readerHudVisible) { S.readerHudVisible = false; updateHudDom(); }
            paneWrap.style.transition = 'none';
          } else {
            return;
          }
        }
        lastDx = dx;
        // 边缘阻尼：首页右滑或末页左滑时减阻
        let effDx = dx;
        if ((S.readerPage === 0 && !hasPrev && dx > 0) || (S.readerPage >= pages.length - 1 && !hasNext && dx < 0)) {
          effDx = dx * 0.25;
        }
        paneWrap.style.transform = 'translate3d(calc(-33.333333% + ' + effDx.toFixed(1) + 'px), 0, 0)';
      }, { passive: true });

      vp.addEventListener('touchend', () => {
        if (!dragging) return;
        const dt = Math.max(1, Date.now() - startTime);
        const velocity = Math.abs(lastDx) / dt;
        const threshold = velocity > 0.35 ? 24 : vw * 0.22;
        if (Math.abs(lastDx) > threshold) {
          stepPage(lastDx < 0 ? 1 : -1, true);
        } else {
          paneWrap.style.transition = 'transform 0.16s cubic-bezier(0.22, 1, 0.36, 1)';
          paneWrap.style.transform = 'translate3d(-33.333333%, 0, 0)';
        }
        setTimeout(() => { dragging = false; }, 30);
      }, { passive: true });

      vp.addEventListener('click', (ev) => {
        if (dragging || animating) return;
        const x = ev.clientX;
        const w = window.innerWidth || 360;
        if (S.readerHudVisible) {
          S.readerHudVisible = false;
          updateHudDom();
          return;
        }
        if (x < w * 0.34) stepPage(-1, false);
        else if (x > w * 0.66) stepPage(1, false);
        else { S.readerHudVisible = !S.readerHudVisible; updateHudDom(); }
      });
    } else {
      const sb = $('readerScrollBox');
      const stat = $('readerFooterStat');
      const updateScrollStat = () => {
        if (!sb) return 0;
        const maxS = Math.max(1, sb.scrollHeight - sb.clientHeight);
        const ratio = Math.min(1, Math.max(0, sb.scrollTop / maxS));
        if (stat) stat.textContent = (ratio * 100).toFixed(1) + '%';
        return ratio;
      };
      requestAnimationFrame(() => {
        if (!sb) return;
        if (saved && typeof saved.ratio === 'number' && !isNaN(saved.ratio)) {
          const maxS = Math.max(0, sb.scrollHeight - sb.clientHeight);
          sb.scrollTop = Math.round(saved.ratio * maxS);
        }
        updateScrollStat();
      });
      let sTimer = null;
      sb.addEventListener('scroll', () => {
        const ratio = updateScrollStat();
        if (sTimer) clearTimeout(sTimer);
        sTimer = setTimeout(() => {
          saveReadPos(S.book, S.chapter, { ratio, scrollTop: sb.scrollTop, readerMode: 'scroll' });
        }, 260);
      }, { passive: true });
      sb.addEventListener('click', (ev) => {
        if (ev.target && ev.target.closest('button')) return;
        S.readerHudVisible = !S.readerHudVisible;
        updateHudDom();
      });
    }
  }

  function autoSizeEditor(ed) {
    if (!ed) return;
    const minH = Math.round((window.innerHeight || 720) * 0.66);
    ed.style.height = 'auto';
    ed.style.height = Math.max(minH, ed.scrollHeight + 24) + 'px';
  }

  function renderWriting() {
    const meta = NS.store.readBookMeta(S.book);
    const chapterTitle = S.chapter ? S.chapter.replace(/\.md$/, '') : '未命名';
    const bookLabel = meta.title || S.book;
    setTopTitle(
      '<button class="top-chapter-pill" data-act="openDrawer">' +
      '<span class="pill-marquee"><span class="pill-marquee-track">《' + esc(bookLabel) + '》 · ' + esc(chapterTitle) + '</span></span>' +
      '<span class="caret">▾</span></button>',
      true
    );
    setupTopMarquee();

    if (S.immersive && S.tab === 'text') {
      renderImmersiveReader(chapterTitle);
      return;
    }

    const words = (S.editorText || '').replace(/\s/g, '').length;
    const idx = S.chapters.indexOf(S.chapter);
    const dailyWords = (S.settings && S.settings.dailyStats && S.settings.dailyStats.words) || 0;

    let html = '<div class="seg writing-nav">' +
      '<button class="tab' + (S.tab === 'text' ? ' active' : '') + '" data-act="tabText">正文</button>' +
      '<button class="tab' + (S.tab === 'blueprint' ? ' active' : '') + '" data-act="tabBlueprint">蓝图</button>' +
      '<button class="tab' + (S.tab === 'settings' ? ' active' : '') + '" data-act="tabSettings">设定</button>' +
      '<button class="tab' + (S.tab === 'gallery' ? ' active' : '') + '" data-act="tabGallery">图集</button>' +
      '</div>';

    if (S.tab === 'text') {
      html += '<div class="editor-card">' +
        '<input class="chapter-title-input" id="chapterTitle" value="' + esc(chapterTitle) + '" placeholder="章节标题">' +
        '<div class="writing-metrics">' +
          '<span>本章 <b id="wcNow">' + words + '</b> 字</span>' +
          '<span>第 <b>' + (idx + 1) + '</b>/' + S.chapters.length + ' 章</span>' +
          '<span>今日 <b id="wcToday">+' + dailyWords + '</b> 字</span>' +
          '<span class="spacer"></span>' +
          '<span id="saveHint">' + esc(S.saveState || '已保存') + '</span>' +
        '</div>' +
        renderTriggerStripHtml() +
        '<textarea id="editor" spellcheck="false" placeholder="从这里开始写……"></textarea>' +
      '</div>';
      html += '<div class="writing-dock-wrap">' +
        '<div class="writing-dock">' +
        '<button class="dock-btn primary-act" data-act="continue"><span class="dic">' + tIcon('continue') + '</span><span>续写</span></button>' +
        '<button class="dock-btn" data-act="expand"><span class="dic">' + tIcon('expand') + '</span><span>扩写</span></button>' +
        '<button class="dock-btn" data-act="review"><span class="dic">' + tIcon('review') + '</span><span>审稿</span></button>' +
        '<button class="dock-btn" data-act="openAssistant"><span class="dic">' + tIcon('chat') + '</span><span>对话</span></button>' +
        '<button class="dock-btn" data-act="illustrate"><span class="dic">' + tIcon('illustrate') + '</span><span>配图</span></button>' +
        '<button class="dock-btn" data-act="storyboard"><span class="dic">' + tIcon('storyboard') + '</span><span>分镜</span></button>' +
      '</div></div>';
    } else if (S.tab === 'blueprint') {
      html += renderBlueprintPanel();
    } else if (S.tab === 'settings') {
      html += renderSettingsPanel();
    } else if (S.tab === 'gallery') {
      html += renderBookGalleryPanel();
    }

    $('main').innerHTML = html;

    if (S.tab === 'text') {
      const ed = $('editor');
      ed.value = S.editorText;
      autoSizeEditor(ed);

      // 恢复上次阅读/编辑滚动位置
      const mainEl = $('main');
      const saved = loadReadPos(S.book, S.chapter);
      if (mainEl) {
        requestAnimationFrame(() => {
          autoSizeEditor(ed);
          if (saved && typeof saved.ratio === 'number' && !isNaN(saved.ratio)) {
            const maxS = Math.max(0, mainEl.scrollHeight - mainEl.clientHeight);
            mainEl.scrollTop = Math.round(saved.ratio * maxS);
          } else {
            mainEl.scrollTop = 0;
          }
        });
        if (!mainEl._nsProgBound) {
          mainEl._nsProgBound = true;
          let msTimer = null;
          mainEl.addEventListener('scroll', () => {
            if (S.view !== 'writing' || S.tab !== 'text' || S.immersive) return;
            if (msTimer) clearTimeout(msTimer);
            msTimer = setTimeout(() => {
              const maxS = Math.max(1, mainEl.scrollHeight - mainEl.clientHeight);
              saveReadPos(S.book, S.chapter, { ratio: Math.min(1, Math.max(0, mainEl.scrollTop / maxS)), scrollTop: mainEl.scrollTop });
            }, 220);
          }, { passive: true });
        }
      }

      ed.addEventListener('input', function () {
        S.editorText = ed.value;
        autoSizeEditor(ed);
        S.saveState = '编辑中…';
        const sh = $('saveHint'); if (sh) sh.textContent = '编辑中…';
        renderStatusPill();
        if (S.saveTimer) clearTimeout(S.saveTimer);
        S.saveTimer = setTimeout(function () {
          NS.store.saveChapterSnapshot(S.book, S.chapter, NS.store.readChapter(S.book, S.chapter));
          NS.store.writeChapter(S.book, S.chapter, S.editorText);
          S.settings = NS.store.readSettings();
          S.saveState = '已保存';
          const w = $('wcNow'); if (w) w.textContent = (S.editorText || '').replace(/\s/g, '').length;
          const wt = $('wcToday'); if (wt) wt.textContent = '+' + ((S.settings.dailyStats && S.settings.dailyStats.words) || 0);
          const sh2 = $('saveHint'); if (sh2) sh2.textContent = '已保存';
          renderStatusPill();
        }, 900);
      });
      const ct = $('chapterTitle');
      ct.addEventListener('change', function () {
        const t = ct.value.trim();
        if (!t || t + '.md' === S.chapter) return;
        const newName = t.endsWith('.md') ? t : t + '.md';
        if (NS.fs.exists(NS.fs.join(NS.store.chaptersDir(S.book), newName))) { NS.toast('已有同名章节'); return; }
        flushEditor();
        NS.fs.rename(NS.fs.join(NS.store.chaptersDir(S.book), S.chapter), NS.fs.join(NS.store.chaptersDir(S.book), newName));
        // 同步重命名本章蓝图（如存在）
        const oldBp = NS.store.readBlueprint(S.book, S.chapter);
        if (oldBp) {
          NS.store.writeBlueprint(S.book, newName, oldBp);
          NS.fs.del(NS.fs.join(NS.store.settingDir(S.book), '章纲', S.chapter));
        }
        const m = NS.store.readBookMeta(S.book);
        m.chapters = (m.chapters || []).map((n) => n === S.chapter ? newName : n);
        if (m.wordCounts && typeof m.wordCounts[S.chapter] === 'number') {
          m.wordCounts[newName] = m.wordCounts[S.chapter];
          delete m.wordCounts[S.chapter];
        }
        NS.store.writeBookMeta(S.book, m);
        S.chapter = newName; S.chapters = NS.store.listChapters(S.book);
        render();
        NS.toast('已重命名');
      });
    } else if (S.tab === 'blueprint') {
      const bp = $('blueprintEditor');
      if (bp) bp.value = NS.store.readBlueprint(S.book, S.chapter);
    }
  }

  function renderBlueprintPanel() {
    const chTitle = S.chapter ? S.chapter.replace(/\.md$/, '') : '';
    return '<div class="card">' +
      '<div class="row" style="margin-bottom:8px"><div class="card-title" style="margin:0;flex:1">本章蓝图 · ' + esc(chTitle) + '</div>' +
      '<button class="btn ghost sm" data-act="fillBlueprintTpl">填入三段模板</button></div>' +
      '<div class="muted" style="margin-bottom:10px">写清「从哪接 / 本章要写 / 哪些别写」，AI 续写、扩写和审稿时会自动以高优先级注入，防止跑偏。</div>' +
      '<textarea id="blueprintEditor" style="min-height:46vh" placeholder="## 从哪接&#10;承接上一章末尾的……&#10;&#10;## 本章要写&#10;1. 核心冲突：&#10;2. 角色反应：&#10;3. 章末钩子：&#10;&#10;## 哪些别写&#10;不要提前揭露……"></textarea>' +
      '<div class="actions"><button class="btn primary" data-act="saveBlueprint">保存蓝图</button></div>' +
    '</div>';
  }

  function renderBookGalleryPanel() {
    const files = NS.store.galleryFiles(S.book);
    let html = '<div class="row" style="margin-bottom:10px"><div class="muted" style="flex:1">本书图集 · ' + files.length + ' 张</div>' +
      '<button class="btn ghost sm" data-act="illustrate">🎨 配图</button>' +
      '<button class="btn ghost sm" data-act="storyboard">🎞️ 分镜</button></div>';
    if (!files.length) {
      html += '<div class="empty"><div class="big">🖼️</div><p>本书还没有插图或分镜。<br>点上方「配图」或「分镜」开始创作。</p></div>';
    } else {
      html += '<div class="gallery-grid">' + files.map((f) =>
        '<div class="gallery-card">' +
          '<img src="' + window.__nsImgSrc(f.path) + '" data-act="viewImg" data-path="' + esc(f.path) + '">' +
          '<button class="gallery-del-btn" data-act="deleteGalleryImg" data-path="' + esc(f.path) + '" title="删除图片">✕</button>' +
        '</div>').join('') + '</div>';
    }
    return html;
  }

  function openChapterDrawer() {
    const chapters = S.chapters;
    const wcMap = NS.store.getChapterWordCounts(S.book, chapters);
    let list = '';
    let words = 0;
    chapters.forEach((n, i) => {
      const wc = Number(wcMap[n]) || 0;
      words += wc;
      list += '<div class="chapter-row' + (n === S.chapter ? ' active' : '') + '" data-act="pickChapter" data-name="' + esc(n) + '">' +
        '<div class="num">' + (i + 1) + '</div><div class="nm">' + esc(n.replace(/\.md$/, '')) + '</div><div class="wc">' + (wc || '') + '</div>' +
        '<span class="del-ch" data-act="deleteChapter" data-name="' + esc(n) + '">✕</span></div>';
    });
    openDrawer('<div class="dh"><div class="t">' + esc(NS.store.readBookMeta(S.book).title) + '</div>' +
      '<div class="s">' + chapters.length + ' 章 · ' + (words >= 10000 ? (words / 10000).toFixed(1) + ' 万字' : words + ' 字') + '</div></div>' +
      '<div class="list">' + list + '</div>' +
      '<div class="df" style="display:flex;flex-direction:column;gap:8px">' +
        '<button class="btn primary" data-act="newChapter">＋ 新建章节</button>' +
        '<div class="row" style="gap:6px">' +
          '<button class="btn sm ghost" style="flex:1" data-act="resortBookChapters">⇅ 重排目录</button>' +
          '<button class="btn sm ghost" style="flex:1" data-act="openTrashModal">🗑 回收站</button>' +
          '<button class="btn sm ghost" style="flex:1" data-act="openExportModal">📤 导出</button>' +
        '</div>' +
      '</div>');
  }

  function renderSettingsPanel() {
    const slug = S.book;
    const tabs = [['char', '角色'], ['lore', '世界书'], ['foreshadow', '伏笔'], ['outline', '大纲'], ['style', '文风']];
    let html = '<div class="seg" style="margin:6px 0 12px">' + tabs.map(([k, label]) =>
      '<button class="tab' + (S.settingTab === k ? ' active' : '') + '" data-act="settingTab" data-tab="' + k + '">' + label + '</button>').join('') + '</div>';

    if (S.settingTab === 'foreshadow') {
      const items = NS.store.listForeshadowing(slug);
      const pending = items.filter((x) => !x.resolved).length;
      html += '<div class="row" style="margin-bottom:10px"><div class="muted" style="flex:1">伏笔追踪：共 ' + items.length + ' 条（未回收 ' + pending + ' 条），触发词命中后自动在正文顶部提醒并注入 AI。</div>' +
        '<div class="row" style="gap:6px"><button class="btn ghost sm" data-act="importSetting" data-kind="foreshadow">📥 导入</button><button class="btn ghost sm" data-act="aiGenSetting" data-kind="foreshadow">✨ AI生成</button><button class="btn primary sm" data-act="newForeshadow">＋ 新建</button></div></div>';
      if (!items.length) {
        html += '<div class="empty"><div class="big">⚡</div><p>还没有记录伏笔。<br>记下线索与触发词，写到相关剧情时自动提醒回收。</p></div>';
      }
      for (const it of items) {
        const sub = '触发词：' + it.keys.join('/') + (it.targetChapter ? ' · 计划：' + it.targetChapter : '') + (it.note ? ' · ' + it.note.slice(0, 28) : '');
        html += '<div class="setting-card" data-act="viewForeshadow" data-idx="' + it.idx + '">' +
          '<div class="av' + (it.resolved ? '' : ' amber') + '">⚡</div>' +
          '<div class="inf"><div class="t">' + esc(it.title) + '</div><div class="s">' + esc(sub) + '</div></div>' +
          '<span class="tag' + (it.resolved ? ' done' : '') + '">' + (it.resolved ? '已回收' : '未回收') + '</span></div>';
      }
      return html;
    }

    if (S.settingTab === 'outline' || S.settingTab === 'style') {
      const isOutline = S.settingTab === 'outline';
      const text = isOutline ? NS.store.readOutline(slug) : NS.store.readStyle(slug);
      html += '<div class="muted" style="margin-bottom:8px">' + (isOutline ? '全书大纲。写细了 AI 续写时才知道往哪走。' : '文风规则。每轮续写都会完整注入。') + '</div>';
      if (S.settingEditing) {
        html += '<textarea id="settingEditor" style="min-height:56vh"></textarea>' +
          '<div class="row" style="margin-top:10px"><button class="btn primary" data-act="saveSettingFile">保存</button><button class="btn" data-act="cancelSettingEdit">取消</button></div>';
      } else {
        html += '<div class="card" style="white-space:pre-wrap;line-height:1.8;min-height:120px" data-act="editSettingInline">' + (esc(text) || '<span class="muted">还没写，点这里编辑</span>') + '</div>' +
          '<div class="row" style="gap:8px;margin-top:8px"><button class="btn" data-act="editSettingInline">✎ 编辑</button><button class="btn ghost sm" data-act="importSetting" data-kind="' + (isOutline ? 'outline' : 'style') + '">📥 导入</button><button class="btn primary sm" data-act="aiGenSetting" data-kind="' + (isOutline ? 'outline' : 'style') + '">✨ AI生成</button></div>';
      }
      setTimeout(() => { const e = $('settingEditor'); if (e) e.value = text; });
      return html;
    }

    const isChar = S.settingTab === 'char';
    const items = isChar ? NS.store.listCharacters(slug) : NS.store.listWorldbook(slug);
    html += '<div class="row" style="margin-bottom:10px"><div class="muted" style="flex:1">' + (isChar ? '角色卡：人设、口吻、生图锚点。' : '世界书：常驻或按触发词注入。') + '</div>' +
      '<div class="row" style="gap:6px"><button class="btn ghost sm" data-act="importSetting" data-kind="' + (isChar ? 'char' : 'lore') + '">📥 导入</button><button class="btn ghost sm" data-act="aiGenSetting" data-kind="' + (isChar ? 'char' : 'lore') + '">✨ AI生成</button><button class="btn primary sm" data-act="newSettingFile">＋ 新建</button></div></div>';
    for (const it of items) {
      const nm = isChar ? it.name : it.title;
      const sub = isChar ? ((it.role || '角色') + ' · ' + (it.persona || '').slice(0, 40)) : ((it.constant ? '常驻' : '触发：' + it.keys.slice(0, 3).join('/')) + ' · ' + (it.content || '').slice(0, 30));
      html += '<div class="setting-card" data-act="pickSettingFile" data-path="' + esc(it.path) + '">' +
        '<div class="av">' + esc((nm || '?').slice(0, 1)) + '</div>' +
        '<div class="inf"><div class="t">' + esc(nm) + '</div><div class="s">' + esc(sub) + '</div></div>' +
        (isChar && it.tags ? '<span class="tag">锁脸</span>' : '') + '</div>';
    }
    if (S.settingFile) {
      const it = items.find((x) => x.path === S.settingFile);
      if (it) {
        const nm = isChar ? it.name : it.title;
        html += '<div class="h2">编辑：' + esc(nm) + '</div><textarea id="settingEditor" style="min-height:52vh"></textarea>' +
          '<div class="row" style="margin-top:10px"><button class="btn primary" data-act="saveSettingFile">保存</button>' +
          '<button class="btn" data-act="closeSettingEdit">收起</button><button class="btn danger sm" data-act="deleteSettingFile">删除</button></div>';
        setTimeout(() => { const e = $('settingEditor'); if (e) e.value = NS.fs.read(S.settingFile); });
      }
    }
    return html;
  }

  function openForeshadowModal(idx) {
    const items = NS.store.listForeshadowing(S.book);
    const isNew = idx == null || idx < 0 || !items[idx];
    const it = isNew ? { title: '', keys: [], targetChapter: '', note: '', resolved: false } : items[idx];
    openOverlay(
      '<div class="grab"></div><h3>' + (isNew ? '新建伏笔' : '编辑伏笔') + '</h3>' +
      '<label class="field">伏笔标题<input type="text" id="fsTitle" value="' + esc(it.title) + '" placeholder="例如：黑色怀表里的字条"></label>' +
      '<label class="field">触发词（用顿号或逗号分隔）<input type="text" id="fsKeys" value="' + esc((it.keys || []).join('、')) + '" placeholder="怀表、字条、钟楼"></label>' +
      '<label class="field">计划回收章节（可选）<input type="text" id="fsTarget" value="' + esc(it.targetChapter || '') + '" placeholder="例如：第012章"></label>' +
      '<label class="field">线索说明<textarea id="fsNote" rows="3" placeholder="埋下时的细节与预计回收方式">' + esc(it.note || '') + '</textarea></label>' +
      '<div class="actions">' +
        '<button class="btn primary" data-act="saveForeshadow" data-idx="' + (isNew ? '-1' : idx) + '">保存</button>' +
        (!isNew ? '<button class="btn ghost" data-act="toggleForeshadow" data-idx="' + idx + '">' + (it.resolved ? '标为未回收' : '✓ 标为已回收') + '</button>' : '') +
        (!isNew ? '<button class="btn danger sm" data-act="deleteForeshadow" data-idx="' + idx + '">删除</button>' : '') +
      '</div>'
    );
  }

  // ============================================================ 弹层基础

  function openOverlay(html) {
    S.modal = true;
    const ov = $('overlay');
    ov.innerHTML = '<div class="panel">' + html + '</div>';
    ov.classList.remove('hidden');
    ov.onclick = function (e) { if (e.target === ov) closeOverlay(); };
  }
  function closeOverlay() { S.illQueueOpen = false;
    if (S.activeBackend && typeof S.activeBackend.cancel === 'function') {
      try { S.activeBackend.cancel(); } catch (e) {}
      S.activeBackend = null;
    }
    setBusy('');
    S.modal = null;
    $('overlay').classList.add('hidden');
    $('overlay').innerHTML = '';
  }

  // ============================================================ 续写面板

  function renderSegmentsHtml(assembled) {
    if (!assembled || !assembled.segments) return '';
    return '<div class="seg-list">' + assembled.segments.map((s) =>
      '<div class="seg-item' + (s.included ? '' : ' off') + '"><span>' + esc(s.name) + '</span><span>' + s.chars + ' 字 · ' + s.tokens + ' tok' + (s.included ? '' : ' · 本轮未装入') + '</span></div>').join('') + '</div>';
  }

  function openContinuePanel() {
    flushEditor();
    openOverlay(
      '<div class="grab"></div><h3>AI 续写</h3>' +
      '<div class="muted" id="ctxSegs">本轮上下文：点击「开始续写」后显示（已自动载入本章蓝图与触发伏笔）</div>' +
      '<div class="stream-box" id="streamBox" style="margin-top:8px"></div>' +
      '<label class="field" style="margin-top:8px">额外要求（可空）<textarea id="contInstr" rows="2" placeholder="例如：接着写主角推开铁门后的对话"></textarea></label>' +
      '<div class="actions"><button class="btn primary" id="btnStartCont" data-act="startContinue">开始续写</button>' +
      '<button class="btn danger hidden" id="btnStopCont" data-act="stopGen">停止</button>' +
      '<button class="btn" data-act="adoptContinue" id="btnAdopt" disabled>采纳追加</button>' +
      '<button class="btn ghost" data-act="retryContinue" id="btnRetry" disabled>重写</button>' +
      '<div class="spacer"></div></div>'
    );
    S.lastContinue = null;
  }

  async function startContinue() {
    const box = $('streamBox');
    const segs = $('ctxSegs');
    const btnStart = $('btnStartCont');
    const btnStop = $('btnStopCont');
    box.textContent = '';
    $('btnAdopt').disabled = true;
    $('btnRetry').disabled = true;
    if (btnStart) btnStart.disabled = true;
    if (btnStop) btnStop.classList.remove('hidden');
    setBusy('✦ 续写生成中…');
    const instr = ($('contInstr') && $('contInstr').value.trim()) || undefined;
    try {
      const res = await NS.writingService.continueWrite({
        slug: S.book, chapterName: S.chapter, instruction: instr,
        onBackend: (b) => { S.activeBackend = b; },
        onAssembled: (asm) => { if (segs) segs.innerHTML = renderSegmentsHtml(asm); },
        onDelta: (d) => { if (box) { box.textContent += d; box.scrollTop = box.scrollHeight; } },
      });
      S.activeBackend = null;
      S.lastContinue = res;
      if (box) box.textContent = res.cleaned;
      if (segs) segs.innerHTML = renderSegmentsHtml(res.assembled);
      if ($('btnAdopt')) $('btnAdopt').disabled = !res.cleaned;
      if ($('btnRetry')) $('btnRetry').disabled = false;
      if (res.aborted) NS.toast('已停止生成，可采纳已输出部分');
    } catch (e) {
      S.activeBackend = null;
      if (e && e.partialText) {
        const cleaned = NS.outputCleaner.clean(e.partialText);
        const addition = NS.outputCleaner.seam(S.editorText, cleaned);
        S.lastContinue = { text: e.partialText, cleaned, addition, entry: null };
        if (box) box.textContent = cleaned + '\n\n[连接中断：' + (e.message || e) + '，可采纳已输出部分]';
        if ($('btnAdopt')) $('btnAdopt').disabled = !cleaned;
      } else if (box) {
        box.textContent = (e && e.aborted) ? '已停止生成' : ('出错了：' + (e.message || e));
      }
      if ($('btnRetry')) $('btnRetry').disabled = false;
    } finally {
      setBusy('');
      if (btnStart) btnStart.disabled = false;
      if (btnStop) btnStop.classList.add('hidden');
    }
  }

  function adoptContinue() {
    if (!S.lastContinue) return;
    const addition = S.lastContinue.addition;
    NS.store.appendChapter(S.book, S.chapter, addition);
    S.settings = NS.store.readSettings();
    if (S.lastContinue.entry) NS.writingService.logAdopt(S.book, 'continue', S.lastContinue.entry.time);
    S.editorText = NS.store.readChapter(S.book, S.chapter);
    closeOverlay();
    render();
    NS.toast('已追加到章节末尾');
  }

  // ============================================================ 方案 B 风格审稿与对比抽屉

  function openReviewPanel() {
    flushEditor();
    S.reviewItems = [];
    openOverlay(
      '<div class="grab"></div><h3>AI 审稿与逐段对比</h3>' +
      '<div class="seg" style="margin-bottom:10px">' +
        '<button class="tab' + (S.reviewMode === 'consistency' ? ' active' : '') + '" data-act="setReviewMode" data-mode="consistency">🛡️ 一致性守卫</button>' +
        '<button class="tab' + (S.reviewMode === 'naturalize' ? ' active' : '') + '" data-act="setReviewMode" data-mode="naturalize">✨ 自然化去AI味</button>' +
      '</div>' +
      '<div class="muted" id="revDesc">' + (S.reviewMode === 'consistency'
        ? '对照角色卡、世界书、蓝图与伏笔，排查人设崩坏、时间线矛盾或偏离章纲之处。'
        : '识别翻译腔、AI 套话与生硬总结，提供更贴合中文网文叙事的改写建议。') + '</div>' +
      '<div id="revCtxSegs"></div>' +
      '<div class="actions" style="margin-bottom:10px">' +
        '<button class="btn primary" id="btnStartRev" data-act="startReview">开始审查</button>' +
        '<button class="btn danger hidden" id="btnStopRev" data-act="stopGen">停止</button>' +
      '</div>' +
      '<div id="revResults"></div>'
    );
  }

  function renderReviewCards() {
    const box = $('revResults');
    if (!box) return;
    if (!S.reviewItems.length) {
      box.innerHTML = '<div class="card muted">太棒了！本轮审查未发现明显问题。</div>';
      return;
    }
    box.innerHTML = S.reviewItems.map((it, i) => {
      if (it.skipped) return '';
      return '<div class="diff-card" id="revCard_' + i + '">' +
        '<div class="diff-head"><span class="pill">' + esc(it.category) + '</span><span class="muted" style="flex:1">' + esc(it.issue) + '</span></div>' +
        '<div class="diff-grid">' +
          '<div class="diff-col"><div class="diff-label">原稿</div>' + esc(it.original) + '</div>' +
          '<div class="diff-col rev"><div class="diff-label">建议稿</div>' + esc(it.revised) + '</div>' +
        '</div>' +
        '<div class="actions" style="margin-top:8px">' +
          (it.adopted
            ? '<span class="pill" style="background:var(--acc-soft);color:var(--ok)">✓ 已采纳替换</span>'
            : '<button class="btn primary sm" data-act="adoptReviewItem" data-idx="' + i + '">采纳替换</button><button class="btn sm" data-act="skipReviewItem" data-idx="' + i + '">跳过</button>') +
        '</div>' +
      '</div>';
    }).join('');
  }

  async function startReview() {
    const box = $('revResults');
    const segs = $('revCtxSegs');
    const btnStart = $('btnStartRev');
    const btnStop = $('btnStopRev');
    if (box) box.innerHTML = '<div class="card muted">正在逐段审查本章正文…</div>';
    if (btnStart) btnStart.disabled = true;
    if (btnStop) btnStop.classList.remove('hidden');
    setBusy(S.reviewMode === 'consistency' ? '✦ 一致性审查中…' : '✦ 自然化审查中…');
    try {
      const res = await NS.writingService.reviewChapter({
        slug: S.book,
        chapterName: S.chapter,
        mode: S.reviewMode,
        onBackend: (b) => { S.activeBackend = b; },
        onAssembled: (asm) => { if (segs) segs.innerHTML = renderSegmentsHtml(asm); },
      });
      S.activeBackend = null;
      S.reviewItems = res.items.map((x) => Object.assign({ adopted: false, skipped: false, refTime: res.entry && res.entry.time }, x));
      renderReviewCards();
    } catch (e) {
      S.activeBackend = null;
      if (box) box.innerHTML = '<div class="card muted" style="color:var(--bad)">' + ((e && e.aborted) ? '已停止审查' : ('审查失败：' + esc(e.message || e))) + '</div>';
    } finally {
      setBusy('');
      if (btnStart) btnStart.disabled = false;
      if (btnStop) btnStop.classList.add('hidden');
    }
  }

  // ============================================================ 配图面板

  const DEFAULT_IMG_RECIPES = [
    {
      id: 'builtin_anima',
      name: 'Anima Turbo 快速精绘',
      tag: 'Anima 二次元',
      builtin: true,
      steps: 8,
      cfg: 1.0,
      ratio: '3:4',
      framing: '',
      suffix: 'masterpiece, best quality, anime illustration',
      neg: 'lowres, bad anatomy, bad hands, missing fingers, worst quality, low quality, blurry, watermark, text, censored, mosaic censoring',
    },
    {
      id: 'builtin_anima_fast',
      name: 'Anima 极速 6 步（低温快图）',
      tag: 'Anima 6步',
      builtin: true,
      steps: 6,
      cfg: 1.0,
      ratio: '3:4',
      framing: '',
      suffix: 'masterpiece, best quality, anime illustration',
      neg: 'lowres, bad anatomy, bad hands, worst quality, low quality, blurry, watermark, text',
    },
    {
      id: 'builtin_moss_uncensored',
      name: 'MOSS 去码写实（CFG 3.5）',
      tag: 'MOSS 去码',
      builtin: true,
      steps: 20,
      cfg: 3.5,
      ratio: '3:4',
      framing: '',
      suffix: '',
      neg: 'censored, mosaic censoring, bar censor, pixelated, blur, watermark, text, low quality, worst quality, bad anatomy',
    },
    {
      id: 'builtin_flux_fast',
      name: 'FLUX 快速草图',
      tag: 'FLUX 快图',
      builtin: true,
      steps: 8,
      cfg: 1.0,
      ratio: '3:4',
      framing: '',
      suffix: '',
      neg: '',
    },
    {
      id: 'builtin_sdxl_hd',
      name: 'SDXL 高清精绘',
      tag: 'SDXL 精绘',
      builtin: true,
      steps: 24,
      cfg: 6.0,
      ratio: '3:4',
      framing: '',
      suffix: 'best quality, highly detailed',
      neg: 'lowres, bad anatomy, bad hands, extra digits, worst quality, low quality, blurry, watermark, text, censored',
    },
  ];

  function allImgRecipes() {
    const st = settings() || {};
    const custom = Array.isArray(st.imgRecipes) ? st.imgRecipes : [];
    return DEFAULT_IMG_RECIPES.concat(custom);
  }

  function snapshotIllParams() {
    return {
      recipeId: (S.ill && S.ill.recipeId) || '',
      steps: parseInt(($('illSteps') && $('illSteps').value) || (S.ill && S.ill.steps) || (S.settings.sd && S.settings.sd.steps) || 20, 10) || 20,
      cfg: parseFloat(($('illCfg') && $('illCfg').value) || (S.ill && S.ill.cfg) || (S.settings.sd && S.settings.sd.cfg) || 3.5) || 3.5,
      ratio: ($('illRatio') && $('illRatio').value) || (S.ill && S.ill.ratio) || (S.settings && S.settings.defaultRatio) || '3:4',
      framing: ($('illFraming') && $('illFraming').value) || '',
      neg: ($('illNeg') && $('illNeg').value) !== undefined && $('illNeg') ? $('illNeg').value : ((S.ill && S.ill.neg) || ''),
      suffix: ($('illSuffix') && $('illSuffix').value) !== undefined && $('illSuffix') ? $('illSuffix').value : ((S.ill && S.ill.suffix) || ''),
    };
  }

  function applyRecipeValuesToPanel(p) {
    if (!p) return;
    if (S.ill) {
      S.ill.recipeId = p.id || p.recipeId || '';
      S.ill.steps = p.steps;
      S.ill.cfg = p.cfg;
      S.ill.ratio = p.ratio;
      S.ill.neg = p.neg || '';
      S.ill.suffix = p.suffix || '';
    }
    if ($('illSteps')) $('illSteps').value = String(p.steps);
    if ($('illCfg')) $('illCfg').value = String(p.cfg);
    if ($('illRatio') && p.ratio) $('illRatio').value = p.ratio;
    if ($('illFraming') && p.framing !== undefined) $('illFraming').value = p.framing || '';
    if ($('illNeg')) $('illNeg').value = p.neg || '';
    if ($('illSuffix')) $('illSuffix').value = p.suffix || '';
    if ($('illRecipeSel') && (p.id || p.recipeId)) $('illRecipeSel').value = p.id || p.recipeId;
    document.querySelectorAll('.recipe-tag').forEach((el) => {
      el.classList.toggle('active', el.getAttribute('data-rid') === (p.id || p.recipeId));
    });
    syncParamPillsDom();
    updateTokenCount();
  }

  function buildRecipeBarHtml() {
    const list = allImgRecipes();
    const curId = (S.ill && S.ill.recipeId) || '';
    const opts = '<option value="">— 选择配方 —</option>' + list.map((r) =>
      '<option value="' + esc(r.id) + '"' + (r.id === curId ? ' selected' : '') + '>' + esc(r.name) + (r.builtin ? '' : '（自定义）') + '</option>'
    ).join('');
    const quickTags = list.slice(0, 4).map((r) =>
      '<button class="recipe-tag' + (r.id === curId ? ' active' : '') + '" data-act="applyImgRecipe" data-rid="' + esc(r.id) + '">' + esc(r.tag || r.name) + '</button>'
    ).join('');
    const showParams = !!(S.ill && S.ill.showParams);
    return '<div class="recipe-box">' +
      '<div class="recipe-row">' +
        '<select id="illRecipeSel" class="recipe-sel">' + opts + '</select>' +
        '<button class="recipe-btn acc" data-act="saveImgRecipe">存配方</button>' +
        '<button class="recipe-btn" data-act="restoreImgRecipe">复原</button>' +
        '<button class="recipe-btn" data-act="toggleIllParams" title="展开/收起参数与负面词">⚙</button>' +
      '</div>' +
      '<div class="recipe-tags">' + quickTags +
        (curId && !list.find((r) => r.id === curId && r.builtin)
          ? '<button class="recipe-tag" data-act="delImgRecipe" data-rid="' + esc(curId) + '" style="color:var(--bad)">删除当前</button>'
          : '') +
      '</div>' +
      '<div class="recipe-params' + (showParams ? '' : ' hidden') + '" id="illParamsDrawer">' +
        '<div class="row" style="gap:8px">' +
          '<label class="field" style="flex:1;margin:0">步数 Steps<input type="number" id="illSteps" min="1" max="80" value="' + esc(String((S.ill && S.ill.steps) || 20)) + '"></label>' +
          '<label class="field" style="flex:1;margin:0">引导 CFG<input type="number" id="illCfg" step="0.5" min="1" max="20" value="' + esc(String((S.ill && S.ill.cfg) || 3.5)) + '"></label>' +
        '</div>' +
        '<label class="field" style="margin:0">正向画质后缀<input type="text" id="illSuffix" value="' + esc((S.ill && S.ill.suffix) || '') + '" placeholder="可选，如 masterpiece, best quality"></label>' +
        '<label class="field" style="margin:0">负面提示词（CFG ≥ 3 生效）<textarea id="illNeg" rows="2" placeholder="censored, mosaic censoring, bar censor, bad anatomy...">' + esc((S.ill && S.ill.neg) || '') + '</textarea></label>' +
      '</div>' +
    '</div>';
  }

  const ASSET_CATS = [
    { key: 'char', label: '角色' },
    { key: 'scene', label: '场景' },
    { key: 'pose', label: '姿态·表情' },
    { key: 'outfit', label: '服装' },
    { key: 'prop', label: '道具' },
    { key: 'fx', label: '光影·片段' },
  ];

  const BUILTIN_ASSET_SNIPPETS = {
    scene: [
      ['教室窗边', 'sunlit classroom window, afternoon light, floating dust'],
      ['雨夜霓虹街', 'rainy night neon street, wet asphalt reflections, cyberpunk city'],
      ['古风庭院', 'traditional Chinese courtyard garden, wooden pavilion, lantern glow'],
      ['卧室暖灯', 'cozy bedroom interior, warm bedside lamp, soft curtains'],
      ['咖啡馆', 'quiet cafe interior, wooden table, window bokeh, morning sunlight'],
    ],
    pose: [
      ['回眸微笑', 'looking back over shoulder, gentle smile, soft eyes'],
      ['托腮沉思', 'resting chin on hand, thoughtful expression, sitting'],
      ['张开双臂', 'arms outstretched, joyful expression, dynamic pose'],
      ['低头害羞', 'looking down, light blush, shy expression, slightly parted lips'],
      ['拔剑对峙', 'holding sword forward, fierce gaze, dynamic action stance'],
    ],
    outfit: [
      ['水手制服', 'navy sailor school uniform, pleated skirt, red ribbon'],
      ['碎花连衣裙', 'light floral summer dress, ruffled hem, delicate lace'],
      ['古风长袍', 'flowing traditional hanfu robe, embroidered silk, wide sleeves'],
      ['日常毛衣', 'oversized knit sweater, cozy casual outfit'],
      ['黑色礼服', 'elegant black evening dress, slim fit, satin texture'],
    ],
    prop: [
      ['古书绘卷', 'open ancient leather-bound book, glowing parchment pages'],
      ['油纸伞', 'traditional oil-paper umbrella, cherry blossom petals'],
      ['咖啡杯', 'ceramic coffee cup with faint steam'],
      ['长剑', 'ornate silver sword, engraved blade, metallic sheen'],
      ['花束', 'fresh bouquet of white roses and baby breath'],
    ],
    fx: [
      ['电影逆光', 'cinematic rim lighting, soft lens flare, shallow depth of field'],
      ['丁达尔光', 'volumetric god rays, glowing dust particles, atmospheric haze'],
      ['花瓣飘落', 'drifting cherry blossom petals, gentle breeze, motion blur'],
      ['柔焦梦幻', 'soft dreamy glow, pastel color palette, delicate brushwork'],
      ['高对比暗调', 'dramatic chiaroscuro lighting, deep shadows, moody atmosphere'],
    ],
  };

  function getAssetSnippetsForCat(cat) {
    if (cat === 'char') {
      const chars = NS.store.listCharacters(S.book) || [];
      return chars.map((c) => [c.name, c.tags || c.appearance || '', c.name]);
    }
    const builtins = BUILTIN_ASSET_SNIPPETS[cat] || [];
    const custom = ((S.settings && S.settings.assetSnippets && S.settings.assetSnippets[cat]) || [])
      .map((x) => [x.label, x.text, '']);
    return builtins.concat(custom);
  }

  function buildAssetBarHtml() {
    const activeCat = (S.ill && S.ill.assetCat) || 'char';
    const tabsHtml = ASSET_CATS.map((c) =>
      '<button class="asset-tab' + (c.key === activeCat ? ' active' : '') + '" data-act="switchAssetCat" data-cat="' + c.key + '">' + esc(c.label) + '</button>'
    ).join('');
    const list = getAssetSnippetsForCat(activeCat);
    let chipsHtml = '';
    if (!list.length && activeCat === 'char') {
      chipsHtml = '<span class="muted" style="font-size:11px;padding:2px 4px">本书暂无角色卡，先去设置页添加角色即可在此一键插入</span>';
    } else {
      chipsHtml = list.map((it) => {
        const lbl = it[0] || '';
        const txt = it[1] || '';
        const charName = it[2] || '';
        return '<button class="asset-chip" data-act="insertAssetSnippet" data-txt="' + esc(txt) + '" data-char="' + esc(charName) + '" title="' + esc(txt) + '">' +
          (charName ? '👤 ' : '') + esc(lbl) +
        '</button>';
      }).join('');
    }
    if (activeCat !== 'char') {
      chipsHtml += '<button class="asset-chip add" data-act="addAssetSnippet" data-cat="' + activeCat + '">＋ 存片段</button>';
    }
    return '<div class="asset-box" id="assetBox">' +
      '<div class="asset-tabs">' + tabsHtml + '</div>' +
      '<div class="asset-chips">' + chipsHtml + '</div>' +
    '</div>';
  }

  function refreshAssetBarDom() {
    const box = $('assetBox');
    if (!box) return;
    box.outerHTML = buildAssetBarHtml();
  }

  const ILL_RATIOS = ['3:4', '4:3', '1:1', '9:16', '16:9'];
  const ILL_FRAMINGS = [
    ['', '无'],
    ['upper_body', '半身'],
    ['full_body', '全身'],
  ];

  function framingLabel(v) {
    const f = ILL_FRAMINGS.find((x) => x[0] === (v || ''));
    return f ? f[1] : '无';
  }

  function buildParamPillsHtml() {
    const ratio = (S.ill && S.ill.ratio) || (S.settings && S.settings.defaultRatio) || '3:4';
    const framing = (S.ill && S.ill.framing) || '';
    const steps = (S.ill && S.ill.steps) || 20;
    const cfg = (S.ill && S.ill.cfg) || 3.5;
    const info = activeImageEngineInfo();
    return '<div class="param-pills" id="illParamPills">' +
      '<button class="param-pill" data-act="cycleIllRatio">画幅 <span class="p-val" id="pillRatioVal">' + esc(ratio) + '</span></button>' +
      '<button class="param-pill" data-act="cycleIllFraming">景别 <span class="p-val" id="pillFramingVal">' + esc(framingLabel(framing)) + '</span></button>' +
      '<button class="param-pill" data-act="toggleIllParams">步数 <span class="p-val" id="pillStepsVal">' + esc(String(steps)) + '</span></button>' +
      '<button class="param-pill" data-act="toggleIllParams">CFG <span class="p-val" id="pillCfgVal">' + esc(String(cfg)) + '</span></button>' +
      '<button class="param-pill" data-act="goModelImageFromSheet"><span class="p-dot ' + (info.running ? 'ok' : 'warn') + '"></span>' + esc(info.label) + '</button>' +
    '</div>';
  }

  function syncParamPillsDom() {
    const p = snapshotIllParams();
    if ($('pillRatioVal')) $('pillRatioVal').textContent = p.ratio;
    if ($('pillFramingVal')) $('pillFramingVal').textContent = framingLabel(p.framing);
    if ($('pillStepsVal')) $('pillStepsVal').textContent = String(p.steps);
    if ($('pillCfgVal')) $('pillCfgVal').textContent = String(p.cfg);
  }

  S.illQueue = S.illQueue || [];
  S.illQueueRunning = false;
  S.illQueueStop = false;
  S.illQueueOpen = false;

  function ensureQueueBadgeEl() {
    let el = $('illQueueBadge');
    if (!el) {
      el = document.createElement('button');
      el.id = 'illQueueBadge';
      el.className = 'queue-fab hidden';
      el.setAttribute('data-act', 'openIllQueueModal');
      document.body.appendChild(el);
    }
    return el;
  }

  function updateQueueBadge() {
    const el = ensureQueueBadgeEl();
    const list = S.illQueue || [];
    if (!list.length) {
      el.classList.add('hidden');
      return;
    }
    const pendingCount = list.filter((x) => x.status === 'queued' || x.status === 'running').length;
    const doneCount = list.filter((x) => x.status === 'done').length;
    el.classList.remove('hidden');
    if (S.illQueueRunning) {
      const running = list.find((x) => x.status === 'running');
      const timeTag = running && running.elapsedSec != null ? (' ' + running.elapsedSec + 's') : '';
      el.innerHTML = '<span class="q-dot"></span>生图中' + timeTag + ' · ' + doneCount + '/' + list.length;
    } else if (pendingCount > 0) {
      el.innerHTML = '🗂 待跑 ' + pendingCount;
    } else {
      el.innerHTML = '✅ 队列 ' + doneCount + ' 完成';
    }
  }

  function buildQueueModalHtml() {
    const list = S.illQueue || [];
    const itemsHtml = list.length ? list.map((t) => {
      const pillCls = t.status === 'running' ? 'running' : (t.status === 'done' ? 'done' : (t.status === 'error' ? 'error' : ''));
      const pillTxt = t.status === 'running' ? '生成中' : (t.status === 'done' ? '完成' : (t.status === 'error' ? '失败' : '已排入'));
      const pctVal = t.status === 'running' ? Math.max(4, Math.min(99, Number(t.pct) || 6)) : 0;
      return '<div class="queue-item" data-qid="' + esc(t.id || '') + '">' +
        '<div class="queue-thumb">' + (t.thumb ? '<img src="' + t.thumb + '" alt="">' : (t.status === 'running' ? '⏳' : '🎨')) + '</div>' +
        '<div class="queue-info">' +
          '<div class="queue-title">' + esc(t.title || '分镜任务') + '</div>' +
          '<div class="queue-sub" data-qsub="' + esc(t.id || '') + '">' + esc(t.sub || t.prompt || '') + '</div>' +
          (t.status === 'running' ? '<div class="queue-prog-track"><div class="queue-prog-fill" data-qfill="' + esc(t.id || '') + '" style="width:' + pctVal + '%"></div></div>' : '') +
        '</div>' +
        '<span class="queue-pill ' + pillCls + '">' + pillTxt + '</span>' +
      '</div>';
    }).join('') : '<div class="card muted" style="font-size:12px">队列为空。在章节配图里点「加入队列」或「全部入队」即可后台顺序出图。</div>';

    return '<div class="grab"></div><h3>后台生图队列（' + list.length + '）</h3>' +
      '<div class="row" style="gap:6px;margin-bottom:10px">' +
        (S.illQueueRunning
          ? '<button class="btn danger sm" data-act="stopIllQueue">⏹ 停止后续任务</button>'
          : '<button class="btn primary sm" data-act="startIllQueue">▶ 开始队列</button>') +
        '<button class="btn ghost sm" data-act="clearDoneIllQueue">清空已完成</button>' +
      '</div>' +
      '<div id="illQueueList" style="max-height:55vh;overflow-y:auto">' + itemsHtml + '</div>';
  }

  function refreshQueueModalIfOpen() {
    updateQueueBadge();
    if (S.illQueueOpen && $('illQueueList')) {
      openOverlay(buildQueueModalHtml());
      S.illQueueOpen = true;
    }
  }

  function fmtGenSecs(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    if (s < 60) return s + 's';
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m + '分' + (r < 10 ? '0' : '') + r + '秒';
  }

  function createGenProgressTracker(opts) {
    const steps = Math.max(1, Number(opts && opts.steps) || 8);
    const cfg = Number(opts && opts.cfg) || 1.0;
    const effSteps = steps * (cfg > 1.05 ? 2 : 1);
    // Anima-cpu runs minutes on phone CPU; the old 2.6s/step estimate
    // (Kengine NPU) made the bar hit 70%+ during model loading.
    const isAnima = /anima/i.test(String((opts && opts.backendName) || ''));
    let msPerStep = isAnima ? 22000 : 2600;
    try {
      const saved = Number(localStorage.getItem(isAnima ? 'ns_anima_ms_per_step' : 'ns_keng_ms_per_step'));
      if (saved >= 400 && saved <= 120000) msPerStep = saved;
    } catch (_) {}
    const estTotalMs = Math.max(8000, effSteps * msPerStep + 5000);
    const t0 = Date.now();
    let stopped = false;

    function readNativeHint() {
      let stage = '';
      let step = 0;
      let total = 0;
      let pct = -1;
      try {
        if (NS.kengine && typeof NS.kengine.status === 'function') {
          const st = NS.kengine.status() || {};
          if (st.genStage) stage = String(st.genStage);
          if (st.genStep > 0) step = Number(st.genStep);
          if (st.genTotalSteps > 0) total = Number(st.genTotalSteps);
          if (typeof st.genPct === 'number' && st.genPct >= 0) pct = Math.round(st.genPct);
        }
      } catch (_) {}
      if (!stage && NS.kengine && typeof NS.kengine.log === 'function') {
        try {
          const raw = String(NS.kengine.log() || '').trim();
          const lines = raw.split(/\r?\n/).filter(Boolean);
          const last = lines.length ? lines[lines.length - 1] : '';
          const mStep = last.match(/(\d+)\s*\/\s*(\d+)/);
          if (mStep) {
            step = Number(mStep[1]);
            total = Number(mStep[2]);
            stage = 'NPU 采样 ' + step + '/' + total + ' 步';
          } else if (/qvae|vae|decode|解码/i.test(last)) {
            stage = 'VAE 图像解码中';
          } else if (/text|encode|token|编码/i.test(last)) {
            stage = '文本提示词编码中';
          } else if (/load|init|权重|加载/i.test(last)) {
            stage = '加载 NPU 权重中';
          }
        } catch (_) {}
      }
      if (isAnima && window.__nsAnimaHint) {
        const h = window.__nsAnimaHint;
        if (h.stage) stage = h.stage;
        if (h.step > 0) step = h.step;
        if (h.total > 0) total = h.total;
      }
      return { stage, step, total, pct };
    }

    function tick() {
      if (stopped) return;
      const elapsedMs = Date.now() - t0;
      const elapsedSec = Math.floor(elapsedMs / 1000);
      const hint = readNativeHint();
      let pct = hint.pct;
      let etaSec = -1;
      if (hint.step > 0 && hint.total > 0) {
        pct = Math.max(8, Math.min(96, Math.round((hint.step / hint.total) * 88) + 6));
        const perStep = elapsedMs / hint.step;
        etaSec = Math.max(1, Math.round(((hint.total - hint.step) * perStep + 3500) / 1000));
      } else if (pct < 0) {
        if (isAnima) {
          // 真实阶段进度：无采样步数时不编百分比，只按阶段给粗略位置，
          // 已用时与最后输出行在 stageText/etaText 里显示。
          pct = /解码|decode/i.test(hint.stage) ? 92
            : /采样|生图中/.test(hint.stage) ? 50
            : /加载|编码/.test(hint.stage) ? 15 : 8;
          etaSec = -1;
        } else {
          const ratio = elapsedMs / estTotalMs;
          pct = ratio <= 0.85
            ? Math.max(5, Math.round(ratio * 88))
            : Math.min(95, Math.round(75 + (1 - Math.exp(-(ratio - 0.85) * 1.4)) * 20));
          const rem = Math.round((estTotalMs - elapsedMs) / 1000);
          if (rem > 1) etaSec = rem;
        }
      }
      const stageText = hint.stage || (elapsedSec < 4 ? '初始化 / 文本编码' : (isAnima ? 'Anima CPU 生成中（等引擎输出）' : (pct >= 88 ? 'VAE 图像解码收尾' : 'NPU 推理采样中')));
      const etaText = etaSec > 0 ? ('预计还剩 ~' + fmtGenSecs(etaSec))
        : isAnima ? (elapsedSec > 600 ? '已超过10分钟，可点取消后降到512×512重试' : '手机CPU生成较慢，512约几分钟')
        : '正在解码 / 收尾…';
      if (opts && typeof opts.onTick === 'function') {
        opts.onTick({ elapsedSec, pct, stageText, etaText, text: stageText + ' · 已用 ' + fmtGenSecs(elapsedSec) + ' · ' + etaText });
      }
    }

    tick();
    const timer = setInterval(tick, 650);
    return {
      finish(ok) {
        if (stopped) return;
        stopped = true;
        clearInterval(timer);
        if (ok) {
          const totalMs = Math.max(2000, Date.now() - t0);
          const measured = Math.max(400, Math.min(120000, Math.round(Math.max(1000, totalMs - 4000) / effSteps)));
          try { localStorage.setItem(isAnima ? 'ns_anima_ms_per_step' : 'ns_keng_ms_per_step', String(Math.round(msPerStep * 0.4 + measured * 0.6))); } catch (_) {}
        }
      },
    };
  }

  async function runIllQueueWorker() {
    if (S.illQueueRunning) return;
    S.illQueueRunning = true;
    S.illQueueStop = false;
    NS.setKeepScreenOn(true);
    updateQueueBadge();
    try {
      while (!S.illQueueStop) {
        const task = (S.illQueue || []).find((x) => x.status === 'queued');
        if (!task) break;
        task.status = 'running';
        task.sub = '正在提交引擎生成…';
        refreshQueueModalIfOpen();
        try {
          const backend = NS.imageGen.create(S.settings);
          const chars = task.chars || [];
          const built = await NS.promptCompressor.build({
            scenePrompt: task.prompt,
            characters: chars.map((c) => ({ name: c.name, tags: c.tags })),
            framing: task.framing || '',
            countTokens: async (text) => (await backend.countTokens(text)).count,
          });
          const refChars = chars.filter((c) => c.refImage).slice(0, 3);
          const refImagesB64 = [];
          for (const rc of refChars) {
            const refPath = rc.refImage.startsWith('/') ? rc.refImage : NS.fs.join(NS.store.bookDir(task.book), rc.refImage);
            if (NS.fs.exists(refPath)) {
              const b64 = await compressRefImage(refPath);
              if (b64) refImagesB64.push(b64);
            }
          }
          const finalPrompt = task.suffix ? (built.prompt + ', ' + task.suffix) : built.prompt;
          const qSteps = task.steps || 8;
          const qCfg = task.cfg || 1.0;
          const qTracker = createGenProgressTracker({
            steps: qSteps,
            cfg: qCfg,
            onTick: (info) => {
              task.elapsedSec = info.elapsedSec;
              task.pct = info.pct;
              task.sub = info.text;
              updateQueueBadge();
              if (S.illQueueOpen) {
                const subEl = document.querySelector('[data-qsub="' + task.id + '"]');
                if (subEl) subEl.textContent = info.text;
                const fillEl = document.querySelector('[data-qfill="' + task.id + '"]');
                if (fillEl) fillEl.style.width = info.pct + '%';
              }
            },
          });
          let res;
          try {
            res = await backend.generate({
              prompt: finalPrompt,
              negativePrompt: task.neg || '',
              aspectRatio: task.ratio || '3:4',
              steps: qSteps,
              cfg: qCfg,
              scheduler: (S.settings.sd && S.settings.sd.scheduler) || undefined,
              seed: (chars.find((c) => c.seed != null) || {}).seed,
              referenceImageB64: refImagesB64[0] || undefined,
              referenceImagesB64: refImagesB64.length ? refImagesB64 : undefined,
              denoiseStrength: (S.settings.sd && S.settings.sd.denoise) || undefined,
            });
            qTracker.finish(true);
          } catch (genErr) {
            qTracker.finish(false);
            throw genErr;
          }
          task.thumb = res.dataUrl;
          task.status = 'done';
          // 自动存入该书图集/插图目录
          try {
            const ts = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14) + '_' + Math.floor(Math.random() * 100);
            const dir = NS.fs.join(NS.store.galleryDir(task.book), '插图');
            const outPath = NS.fs.join(dir, 'queue-' + ts + '.jpg');
            NS.writeBase64ToFile(res.dataUrl.split(',')[1], outPath);
            task.savedPath = outPath;
            task.sub = '已存图集 · ' + res.width + '×' + res.height + ' · ' + res.seconds + 's';
          } catch (_) {
            task.sub = res.width + '×' + res.height + ' · ' + res.seconds + 's';
          }
          NS.toast('队列完成：' + task.title);
        } catch (e) {
          task.status = 'error';
          task.sub = '失败：' + ((e && e.message) ? e.message : String(e));
        }
        refreshQueueModalIfOpen();
      }
    } finally {
      S.illQueueRunning = false;
      S.illQueueStop = false;
      NS.setKeepScreenOn(false);
      refreshQueueModalIfOpen();
    }
  }

  function defaultRecipeForActiveModel() {
    const kType = String((S.settings && S.settings.kengine && S.settings.kengine.modelType) || 'anima_turbo').toLowerCase();
    const recipes = allImgRecipes();
    const pick = (id) => recipes.find((r) => r.id === id);
    if (kType.includes('anima')) return pick('builtin_anima') || recipes[0];
    if (kType.includes('moss')) return pick('builtin_moss_uncensored') || recipes[0];
    if (kType.includes('flux') || kType.includes('klein') || kType.includes('krea') || kType.includes('zimage')) return pick('builtin_flux_fast') || recipes[0];
    if (kType.includes('sdxl')) return pick('builtin_sdxl_hd') || recipes[0];
    return pick('builtin_anima') || recipes[0];
  }

  function openIllustratePanel() {
    flushEditor();
    const matched = defaultRecipeForActiveModel();
    const savedRec = (S.settings && S.settings.lastImgRecipeId)
      ? allImgRecipes().find((r) => r.id === S.settings.lastImgRecipeId)
      : null;
    const kType = String((S.settings && S.settings.kengine && S.settings.kengine.modelType) || 'anima_turbo').toLowerCase();
    // 若当前底模是 Anima/FLUX/Krea 等 Turbo 模型，但上次残留了高步数 MOSS/SDXL 配方，自动切回匹配底模的配方
    const savedMismatch = savedRec && kType.includes('anima') && (savedRec.id === 'builtin_moss_uncensored' || savedRec.id === 'builtin_sdxl_hd');
    const initRec = (!savedRec || savedMismatch) ? matched : savedRec;
    S.ill = {
      scenes: [], selected: null, prompt: '', chars: [], framing: (initRec && initRec.framing) || '',
      result: null, refPath: '',
      recipeId: (initRec && initRec.id) || 'builtin_anima',
      steps: (initRec && initRec.steps) || 8,
      cfg: (initRec && initRec.cfg) || 1.0,
      ratio: (initRec && initRec.ratio) || (S.settings && S.settings.defaultRatio) || '3:4',
      suffix: (initRec && initRec.suffix) || '',
      neg: (initRec && initRec.neg) || 'lowres, bad anatomy, bad hands, missing fingers, worst quality, low quality, blurry, watermark, text',
      showParams: false,
      assetCat: 'char',
    };
    S._illSnapshot = null;
    const chars = NS.store.listCharacters(S.book);
    openOverlay(
      '<div class="grab"></div><h3>章节配图</h3>' +
      '<div class="row"><button class="btn primary" data-act="extractScenes">从本章提取场景</button>' +
      '<span class="muted" id="engineHint"></span></div>' +
      '<div id="sceneList" style="margin-top:8px"></div>' +
      buildRecipeBarHtml() +
      buildAssetBarHtml() +
      '<label class="field">英文提示词（场景）<textarea id="illPrompt" rows="3" placeholder="1girl, red floral dress, ..."></textarea></label>' +
      '<div class="muted" style="font-weight:600;margin-bottom:4px">角色锁脸（勾选后自动拼接角色卡「生图锚点」）</div>' +
      '<div class="row" id="charChecks" style="margin-top:4px">' + chars.map((c) =>
        '<label class="chip-check"><input type="checkbox" data-char="' + esc(c.name) + '"> ' + esc(c.name) + '</label>').join('') + '</div>' +
      buildParamPillsHtml() +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">' +
        '<span class="muted" style="font-size:10.5px">点按胶囊切换参数 · 点步数/CFG 展开微调</span>' +
        '<span class="token-count" id="tokCount"></span>' +
      '</div>' +
      '<select id="illFraming" class="hidden"><option value="">无</option><option value="upper_body">半身</option><option value="full_body">全身</option></select>' +
      '<select id="illRatio" class="hidden"><option value="3:4">3:4</option><option value="4:3">4:3</option><option value="1:1">1:1</option><option value="9:16">9:16</option><option value="16:9">16:9</option></select>' +
      '<div class="actions">' +
      '<button class="btn primary" id="btnGenIll" data-act="generateIll"' + (S._directGenRunning ? ' disabled' : '') + '>' + (S._directGenRunning ? '生成中…' : '生成图片') + '</button>' +
      '<button class="btn ghost" data-act="enqueueCurrentIll">加入队列</button>' +
      '<button class="btn ghost" data-act="enqueueAllScenes">全部入队</button>' +
      '<button class="btn" data-act="saveIll" id="btnSaveIll" disabled>存图集</button>' +
      '<button class="btn" data-act="insertIll" id="btnInsertIll" disabled>插入本章</button>' +
      '<button class="btn" data-act="setRefIll" id="btnSetRef" disabled>设为角色参考图</button>' +
      '</div>' +
      '<div id="illResult"></div>'
    );
    refreshEngineHint();
    setTimeout(() => {
      const p = $('illPrompt');
      if (p) p.addEventListener('input', updateTokenCount);
      ['charChecks', 'illFraming'].forEach((id) => {
        const el = $(id);
        if (el) el.addEventListener('change', updateTokenCount);
      });
      const rSel = $('illRecipeSel');
      if (rSel) {
        rSel.addEventListener('change', () => {
          const id = rSel.value || '';
          if (!id) return;
          const r = allImgRecipes().find((x) => x.id === id);
          if (!r) return;
          if (!S._illSnapshot) S._illSnapshot = snapshotIllParams();
          applyRecipeValuesToPanel(r);
          S.settings.lastImgRecipeId = r.id;
          NS.store.saveSettings(S.settings);
          NS.toast('已套用配方：' + r.name);
        });
      }
      ['illSteps', 'illCfg'].forEach((id) => {
        const el = $(id);
        if (el) el.addEventListener('input', syncParamPillsDom);
      });
      updateTokenCount();
    }, 50);
  }

  async function refreshEngineHint() {
    const h = $('engineHint');
    if (!h) return;
    const info = activeImageEngineInfo();
    if (info.running) { h.textContent = '● ' + info.label + ' 运行中'; h.style.color = 'var(--ok)'; }
    else { h.textContent = '● ' + info.label + ' 未启动（点顶部状态胶囊或去引擎页加载）'; h.style.color = 'var(--warn)'; }
  }

  function selectedCharList() {
    const names = [];
    document.querySelectorAll('#charChecks input:checked').forEach((c) => names.push(c.getAttribute('data-char')));
    const all = NS.store.listCharacters(S.book);
    return names.map((n) => all.find((c) => c.name === n)).filter(Boolean);
  }

  async function updateTokenCount() {
    const el = $('tokCount');
    const p = $('illPrompt');
    if (!el || !p) return;
    const chars = selectedCharList().map((c) => ({ name: c.name, tags: c.tags }));
    const framing = ($('illFraming') && $('illFraming').value) || '';
    const backend = NS.imageGen.create(S.settings);
    let countTokens = null;
    try {
      const st = await backend.status();
      if (st.state === 'ready') countTokens = async (text) => (await backend.countTokens(text)).count;
    } catch (e) {}
    try {
      const built = await NS.promptCompressor.build({ scenePrompt: p.value, characters: chars, framing, countTokens });
      el.textContent = '角色 ' + built.parts.chars + ' · 景别 ' + built.parts.framing + ' · 质量 ' + built.parts.quality + ' · 场景 ' + built.parts.scene + ' / ' + built.totalTokens + '/' + built.maxTokens;
      el.className = 'token-count' + (built.totalTokens > built.maxTokens ? ' over' : '');
    } catch (e) {}
  }

  async function extractScenes() {
    const box = $('sceneList');
    box.innerHTML = '<div class="muted">提取中…</div>';
    setBusy('✦ 场景提取中…');
    try {
      const scenes = await NS.writingService.extractScenes({ slug: S.book, chapterName: S.chapter });
      S.ill.scenes = scenes;
      box.innerHTML = scenes.map((s, i) =>
        '<div class="scene-item' + (S.ill.selected === i ? ' active' : '') + '" data-act="pickScene" data-idx="' + i + '">' +
        '<div>' + esc(s.descZh) + '</div><div class="muted">' + esc(s.promptEn) + '</div>' +
        '<div class="muted">' + esc((s.characters || []).join('、')) + '</div></div>').join('') || '<div class="muted">没有提取到场景</div>';
      if (!scenes.length) return;
      pickScene({ getAttribute: () => '0' });
    } catch (e) {
      box.innerHTML = '<div class="muted">提取失败：' + esc(e.message || e) + '</div>';
    } finally {
      setBusy('');
    }
  }

  function pickScene(el) {
    const i = parseInt(el.getAttribute('data-idx'), 10) || 0;
    S.ill.selected = i;
    const s = S.ill.scenes[i];
    if (!s) return;
    const p = $('illPrompt');
    if (p) p.value = s.promptEn || '';
    document.querySelectorAll('#charChecks input').forEach((cb) => {
      cb.checked = (s.characters || []).includes(cb.getAttribute('data-char'));
    });
    document.querySelectorAll('#sceneList .scene-item').forEach((d, k) => d.classList.toggle('active', k === i));
    updateTokenCount();
  }

  function compressRefImage(path) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = function () {
        try {
          const maxSide = 1024;
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (w > maxSide || h > maxSide) {
            const scale = maxSide / Math.max(w, h);
            w = Math.max(1, Math.round(w * scale));
            h = Math.max(1, Math.round(h * scale));
          }
          const cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          cv.getContext('2d').drawImage(img, 0, 0, w, h);
          const dataUrl = cv.toDataURL('image/jpeg', 0.85);
          resolve(dataUrl.split(',')[1] || '');
        } catch (e) {
          resolve(NS.base64OfFile(path));
        }
      };
      img.onerror = function () { resolve(NS.base64OfFile(path)); };
      img.src = window.__nsImgSrc(path);
    });
  }

  // ============================================================ 共用生图管线（章节配图 + 生图工作台共用一套）
  const GEN_RATIO_SIZE = {
    '1:1': [512, 512], '3:4': [512, 768], '4:3': [768, 512],
    '9:16': [416, 736], '16:9': [736, 416],
  };

  function friendlyGenError(e) {
    if (e && e.aborted) return '已取消生图';
    const msg = String((e && e.message) || e || '未知错误');
    if (/未就绪|还没|先.*下载|未下载|下齐/.test(msg)) return msg;
    if (/cancel|abort/i.test(msg)) return '已取消生图';
    return '生成失败：' + msg;
  }

  function genProgressHtml() {
    return '<div class="gen-prog-box">' +
      '<div class="gen-prog-head"><span id="genProgStage">正在准备引擎…</span><span id="genProgPct">6%</span></div>' +
      '<div class="gen-prog-sub" id="genProgSub">已用 0s · 正在估算剩余时间…</div>' +
      '<div class="gen-prog-track"><div class="gen-prog-fill" id="genProgFill"></div></div>' +
      '<button class="btn ghost sm" data-act="animaCancelGen" style="margin-top:8px">取消生图</button>' +
    '</div>';
  }

  // opts: { scenePrompt, characters:[{name,tags}], framing, suffix, neg,
  //         ratio, steps, cfg, seed, refImagesB64 }
  // 进度写入页面上的 genProg* 元素（配图面板与工作台共用同一组 id，
  // 两处不会同时可见）；取消走 animaCancelGen + S._directGenCancelled。
  async function runImageGeneration(opts) {
    const backend = NS.imageGen.create(S.settings);
    const st = await backend.status();
    if (st.state !== 'ready') {
      throw new Error('生图引擎未就绪：' + (st.message || '请先一键下载生图模型，下完自动识别'));
    }
    const built = await NS.promptCompressor.build({
      scenePrompt: opts.scenePrompt || '',
      characters: opts.characters || [],
      framing: opts.framing || '',
      countTokens: async (text) => (await backend.countTokens(text)).count,
    });
    const ratio = opts.ratio || '3:4';
    const size = GEN_RATIO_SIZE[ratio] || GEN_RATIO_SIZE['3:4'];
    const finalPrompt = opts.suffix && opts.suffix.trim()
      ? (built.prompt + ', ' + opts.suffix.trim())
      : built.prompt;
    const refImagesB64 = opts.refImagesB64 || [];
    const req = {
      prompt: finalPrompt,
      negativePrompt: opts.neg || '',
      aspectRatio: ratio,
      width: size[0],
      height: size[1],
      steps: opts.steps,
      cfg: opts.cfg,
      scheduler: S.settings.sd && S.settings.sd.scheduler,
      seed: opts.seed,
      referenceImageB64: refImagesB64[0] || undefined,
      referenceImagesB64: refImagesB64.length ? refImagesB64 : undefined,
      denoiseStrength: S.settings.sd && S.settings.sd.denoise,
    };
    S._directGenCancelled = false;
    NS.setKeepScreenOn(true);
    const tracker = createGenProgressTracker({
      steps: req.steps,
      cfg: req.cfg,
      backendName: backend.name || '',
      onTick: (info) => {
        const stEl = $('genProgStage'); if (stEl) stEl.textContent = info.stageText;
        const pctEl = $('genProgPct'); if (pctEl) pctEl.textContent = info.pct + '%';
        const subEl = $('genProgSub'); if (subEl) subEl.textContent = '已用 ' + fmtGenSecs(info.elapsedSec) + ' · ' + info.etaText;
        const fillEl = $('genProgFill'); if (fillEl) fillEl.style.width = info.pct + '%';
      },
    });
    S._directGenTracker = tracker;
    try {
      const res = await backend.generate(req);
      if (S._directGenCancelled) {
        const err = new Error('已取消生图'); err.aborted = true; throw err;
      }
      tracker.finish(true);
      return res;
    } catch (e) {
      tracker.finish(false);
      if (S._directGenCancelled && !(e && e.aborted)) {
        const err = new Error('已取消生图'); err.aborted = true; throw err;
      }
      throw e;
    } finally {
      if (S._directGenTracker === tracker) S._directGenTracker = null;
      NS.setKeepScreenOn(false);
    }
  }

  async function generateIll() {
    if (S._directGenRunning || S.illQueueRunning) {
      NS.toast('当前已有图片正在生成，请稍候或点「加入队列」排队');
      return;
    }
    S._directGenRunning = true;
    const genBtn = $('btnGenIll');
    if (genBtn) { genBtn.disabled = true; genBtn.textContent = '生成中…'; }
    const box = $('illResult');
    box.innerHTML = '<div class="muted">生成中…</div>';
    $('btnSaveIll').disabled = true; $('btnInsertIll').disabled = true; $('btnSetRef').disabled = true;
    setBusy('✦ 正在生图…');
    try {
      const chars = selectedCharList();
      const framing = ($('illFraming') && $('illFraming').value) || '';
      const ratio = ($('illRatio') && $('illRatio').value) || S.settings.defaultRatio || '3:4';
      const refChars = chars.filter((c) => c.refImage).slice(0, 3);
      const refImagesB64 = [];
      for (const rc of refChars) {
        const refPath = rc.refImage.startsWith('/') ? rc.refImage : NS.fs.join(NS.store.bookDir(S.book), rc.refImage);
        if (NS.fs.exists(refPath)) {
          const b64 = await compressRefImage(refPath);
          if (b64) refImagesB64.push(b64);
        }
      }
      const curP = snapshotIllParams();
      box.innerHTML = genProgressHtml();
      const res = await runImageGeneration({
        scenePrompt: $('illPrompt').value,
        characters: chars.map((c) => ({ name: c.name, tags: c.tags })),
        framing,
        suffix: curP.suffix || '',
        neg: curP.neg || '',
        ratio,
        steps: curP.steps || S.settings.sd.steps,
        cfg: curP.cfg || S.settings.sd.cfg,
        seed: (chars.find((c) => c.seed != null) || {}).seed,
        refImagesB64,
      });
      S.ill.result = res;
      box.innerHTML = '<img class="preview-img" src="' + res.dataUrl + '">' +
        '<div class="muted">' + res.width + '×' + res.height + ' · ' + res.seconds + ' 秒 · seed ' + res.seed + (res.usedReference ? ' · 参考图重绘' : '') + '</div>';
      $('btnSaveIll').disabled = false; $('btnInsertIll').disabled = false; $('btnSetRef').disabled = false;
    } catch (e) {
      box.innerHTML = '<div class="muted" style="color:var(--bad)">' + esc(friendlyGenError(e)) + '</div>';
    } finally {
      S._directGenRunning = false;
      const genBtn2 = $('btnGenIll');
      if (genBtn2) { genBtn2.disabled = false; genBtn2.textContent = '生成图片'; }
      setBusy('');
    }
  }

  // ============================================================ 生图工作台（一等入口，无小说/章节也能直接生图）
// ---- 提示词模板库（自建精选，Danbooru 风格 tags；现成中英库多为
// GPL/非商用许可，未直接抄录）+ 中文提示词翻译 ----
const WB_TEMPLATES = [
{ cat: '人物', name: 'Vanta 猫耳女仆', tags: '1girl, black long curly hair, purple eyes, black cat ears, white maid headdress, black and white lolita maid dress, black cat tail'},
{ cat: '人物', name: '黑长直少女', tags: '1girl, long black hair, straight hair, brown eyes, gentle smile'},
{ cat: '人物', name: '银发红瞳', tags: '1girl, silver hair, red eyes, pale skin, expressionless'},
{ cat: '人物', name: '双马尾', tags: '1girl, twintails, hair ribbons, fang, cheerful'},
{ cat: '服装', name: 'JK 制服', tags: 'school uniform, sailor collar, pleated skirt, thighhighs, loafers'},
{ cat: '服装', name: '汉服', tags: 'hanfu, chinese clothes, wide sleeves, hair ornament, tassel'},
{ cat: '服装', name: '旗袍', tags: 'china dress, side slit, hair bun, earrings'},
{ cat: '服装', name: '女仆装', tags: 'maid outfit, maid headdress, apron, frills'},
{ cat: '服装', name: '泳装海边', tags: 'bikini, beach, ocean, summer, wet hair, sunlight'},
{ cat: '服装', name: '晚礼服', tags: 'evening gown, elegant dress, jewelry, gloves'},
{ cat: '场景', name: '赛博朋克街道', tags: 'cyberpunk city, neon lights, rainy street, night, reflections'},
{ cat: '场景', name: '治愈日常', tags: 'cozy room, window sunlight, cat, coffee, warm atmosphere'},
{ cat: '场景', name: '樱花校园', tags: 'cherry blossoms, school, spring, petals falling'},
{ cat: '场景', name: '海边黄昏', tags: 'beach, sunset, golden hour, waves, sky'},
{ cat: '场景', name: '古风庭院', tags: 'chinese garden, pavilion, bamboo, mist, lanterns'},
{ cat: '画风', name: '精致二次元', tags: 'masterpiece, best quality, detailed, anime style'},
{ cat: '画风', name: '水彩风', tags: 'watercolor, soft colors, painterly'},
{ cat: '画风', name: '厚涂', tags: 'thick painting, rich colors, detailed shading'},
{ cat: '光影', name: '逆光', tags: 'backlighting, rim light, lens flare'},
{ cat: '光影', name: '夜景霓虹', tags: 'night, neon glow, city lights, bokeh'},
{ cat: '光影', name: '柔光', tags: 'soft lighting, warm light, gentle shadows'},
{ cat: 'NSFW', name: '黑色比基尼', tags: 'black bikini, cleavage, navel, wet skin, beach'},
{ cat: 'NSFW', name: '内衣', tags: 'lingerie, lace bra, panties, garter belt, thighhighs'},
{ cat: 'NSFW', name: '吊带睡裙', tags: 'nightgown, spaghetti straps, bare shoulders, bedroom, bed'},
{ cat: 'NSFW', name: '渔网袜高跟鞋', tags: 'fishnet stockings, high heels, legs, sitting'},
{ cat: 'NSFW', name: '湿发脸红', tags: 'wet hair, blush, sweat, seductive smile, half-closed eyes'},
{ cat: 'NSFW', name: '温泉', tags: 'onsen, steam, towel, wet skin, blush, night'},
{ cat: 'NSFW', name: '泳池夜景', tags: 'pool, night, wet skin, bikini, water droplets, moonlight'},
{ cat: 'NSFW', name: '躺床诱惑', tags: 'lying on bed, bedroom, looking at viewer, seductive pose, bare shoulders'},
{ cat: 'NSFW', name: '浴室', tags: 'bathroom, bathtub, steam, wet hair, towel'},
];
const WB_NEG_TEMPLATES = [
{ name: '通用负面', tags: 'lowres, bad anatomy, bad hands, missing fingers, worst quality, low quality, blurry, watermark, text'},
{ name: '防畸形手', tags: 'bad hands, extra fingers, missing fingers, fused fingers, deformed hands'},
{ name: '防多余人物', tags: 'multiple girls, extra person, duplicate, crowd'},
];
const ZH_TAG_DICT = [
['猫耳', 'cat ears'], ['女仆', 'maid outfit'], ['黑发', 'black hair'], ['紫瞳', 'purple eyes'],
['长发', 'long hair'], ['短发', 'short hair'], ['双马尾', 'twintails'], ['银发', 'silver hair'],
['红瞳', 'red eyes'], ['蓝瞳', 'blue eyes'], ['少女', '1girl'], ['女孩', '1girl'], ['美女', 'beautiful girl'],
['比基尼', 'bikini'], ['泳装', 'swimsuit'], ['海边', 'beach'], ['海滩', 'beach'], ['黄昏', 'sunset'],
['日落', 'sunset'], ['制服', 'school uniform'], ['汉服', 'hanfu'], ['旗袍', 'china dress'],
['赛博朋克', 'cyberpunk city, neon lights'], ['夜景', 'night, city lights'], ['樱花', 'cherry blossoms'],
['温泉', 'onsen, steam'], ['卧室', 'bedroom'], ['浴室', 'bathroom'], ['泳池', 'pool'],
['湿发', 'wet hair'], ['脸红', 'blush'], ['微笑', 'smile'], ['治愈', 'cozy, warm atmosphere'],
['日常', 'daily life'], ['咖啡', 'coffee'], ['猫', 'cat'], ['雨', 'rain'], ['雪', 'snow'],
['森林', 'forest'], ['城市', 'city'], ['街道', 'street'], ['阳光', 'sunlight'], ['月光', 'moonlight'],
['内衣', 'lingerie'], ['睡裙', 'nightgown'], ['高跟鞋', 'high heels'], ['渔网袜', 'fishnet stockings'],
['丝袜', 'thighhighs'], ['裙子', 'dress'], ['礼服', 'evening gown'], ['古风', 'chinese style'],
['水彩', 'watercolor'], ['逆光', 'backlighting, rim light'],
];
function zhPromptToTags(text) {
const s = String(text || '');
if (!/[一-鿿]/.test(s)) return s;
const tags = [];
let rest = s;
for (const [zh, en] of ZH_TAG_DICT) {
if (rest.includes(zh)) { tags.push(en); rest = rest.split(zh).join(' ');}
}
const ascii = rest.replace(/[一-鿿，。、；：！？（）《》“”‘’]/g, ' ').replace(/\s+/g, ' ').trim();
if (ascii) tags.push(ascii);
// 未识别中文保留原文：Qwen3 编码器懂中文，直输也有一定理解
const leftZh = rest.replace(/[^一-鿿]/g, '');
if (leftZh &&!tags.length) return s;
return tags.join(', ') || s;
}
async function translatePromptIfZh(text) {
const s = String(text || '').trim();
if (!/[一-鿿]/.test(s)) return s;
try {
const ls = NS.llama && NS.llama.status && NS.llama.status();
if (ls && ls.running && NS.llama.complete) {
const res = await Promise.race([
NS.llama.complete({ prompt: '把下面的中文生图描述翻译成英文 Danbooru tags，逗号分隔，只输出 tags：\n' + s, maxTokens: 200, temperature: 0.2}),
new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 30000)),
]);
const out = String((res && (res.text || res.content)) || res || '').trim();
if (out && /[a-zA-Z]/.test(out)) return out.replace(/^```.*$/gm, '').trim();
}
} catch (e) {}
return zhPromptToTags(s);
}
function wbMyTemplates() {
try { return JSON.parse(localStorage.getItem('ld_wb_my_templates') || '[]');} catch (e) { return [];}
}
function wbTemplatesHtml() {
const wb = wbState();
const q = (wb.tplQuery || '').trim().toLowerCase();
const all = WB_TEMPLATES.concat(wbMyTemplates().map((t) => ({ cat: '我的模板', name: t.name, tags: t.tags})));
const cats = [...new Set(all.map((t) => t.cat))];
let html = '<div class="h2">提示词模板（点选拼接，可多选）</div><div class="card">' +
'<input id="wbTplSearch" placeholder="搜索模板：如 女仆 / bikini / 夜景" value="' + esc(wb.tplQuery || '') + '" style="width:100%;margin-bottom:8px">' +
'<div class="row" style="gap:6px;margin-bottom:6px"><button class="btn ghost sm" data-act="wbTplClear">清空提示词</button>' +
'<button class="btn ghost sm" data-act="wbTplSaveMine">把当前提示词存为我的模板</button></div>';
for (const cat of cats) {
const items = all.filter((t) => t.cat === cat &&
(!q || t.name.toLowerCase().includes(q) || t.tags.toLowerCase().includes(q) || cat.includes(q)));
if (!items.length) continue;
const folded = cat === 'NSFW' &&!wb.showNsfw &&!q;
html += '<div style="margin:8px 0 4px;font-weight:600;font-size:13px">' + esc(cat) +
(cat === 'NSFW'? ' <button class="btn ghost sm" data-act="wbTplNsfw">' + (folded? '展开': '折叠') + '</button>': '') + '</div>';
if (!folded) {
html += '<div class="row" style="flex-wrap:wrap;gap:6px">' + items.map((t) =>
'<button class="btn ghost sm" data-act="wbTplAdd" data-tags="' + esc(t.tags) + '">' + esc(t.name) + '</button>').join('') + '</div>';
}
}
html += '<div style="margin:10px 0 4px;font-weight:600;font-size:13px">负面词模板</div><div class="row" style="flex-wrap:wrap;gap:6px">' +
WB_NEG_TEMPLATES.map((t) => '<button class="btn ghost sm" data-act="wbTplNeg" data-tags="' + esc(t.tags) + '">' + esc(t.name) + '</button>').join('') +
'</div></div>';
return html;
}

  function wbState() {
    if (!S.wb) {
      S.wb = {
        prompt: '', neg: '',
        ratio: '1:1',
        result: null, savedPath: '', error: '',
      };
    }
    return S.wb;
  }

  function wbSaveDir() {
    return S.book
      ? NS.fs.join(NS.store.galleryDir(S.book), '插图')
      : NS.fs.join(NS.paths.root, '生图工作台');
  }

  function wbDlProgressHtml(dl, textId, fillId) {
    if (!dl) return '';
    if (dl.status === 'downloading') {
      const pct = dl.total > 0 ? Math.min(100, Math.round(dl.done * 100 / dl.total)) : 0;
      return '<div style="margin-top:8px;font-size:12px" id="' + textId + '">下载中 ' +
        esc(dl.name || '') + (dl.count > 1 ? '（' + (dl.idx + 1) + '/' + dl.count + '）' : '') +
        ' ' + esc(fmtBytes(dl.done)) +
        (dl.total > 0 ? ' / ' + esc(fmtBytes(dl.total)) + ' (' + pct + '%)' : '') +
        (dl.speedMB > 0 ? ' · ' + dl.speedMB.toFixed(2) + ' MB/s' : '') + '</div>' +
        '<div class="gen-prog-track" style="margin-top:6px"><div class="gen-prog-fill" id="' + fillId + '" style="width:' + pct + '%"></div></div>';
    }
    if (dl.status === 'error') {
      return '<div class="muted" style="margin-top:8px;color:var(--bad)">下载失败：' +
        esc(dl.error || '') + '，再点一键下载可断点续传。</div>';
    }
    return '';
  }

  function renderWorkbench() {
    setTopTitle('🎨 生图工作台');
    const wb = wbState();
    // 进来先自动识别一遍：模型下齐/解压完不用手动选，状态以实测为准
    const scan = autoDetectAll(settings(), false);
    const st = settings();
    const eng = st.engine || {};
    const kind = eng.backend || 'local_dream';
    const aw = scan.anima || scanAnimaWinky();
    const animaTotal = ANIMA_FILES.reduce((a, f) => a + f.size, 0);
    const sdReady = scan.runnable.length > 0;
    const sdName = eng.model ? NS.fs.baseName(eng.model)
      : (scan.runnable[0] ? scan.runnable[0].name : '');
    const winkyReady = !!(aw.winky.fast || aw.winky.detailed);
    const animaDlBusy = !!(S.animaDl && S.animaDl.status === 'downloading');
    const winkyDlBusy = !!(S.winkyDl && S.winkyDl.status === 'downloading');
    const hubDlBusy = !!(S.hubDl && S.hubDl.status === 'downloading');
    const genBusy = !!S._directGenRunning;
    const kindLabel = kind === 'anima' ? 'Anima-cpu'
      : kind === 'remote' ? '云端 API'
      : kind === 'kengine' ? 'Kengine' : 'SD1.5 内置';

    const row = (title, sub, right) =>
      '<div class="row" style="justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-top:1px solid var(--line)">' +
        '<div style="flex:1;min-width:0"><div style="font-size:13px;font-weight:600">' + title + '</div>' +
        '<div class="muted" style="font-size:11.5px">' + sub + '</div></div>' + right + '</div>';

    let html = '<div class="h2">引擎状态 · 当前：' + esc(kindLabel) + '</div><div class="card" style="padding-top:4px;padding-bottom:4px">';

    // Anima-cpu
    html += row(
      '🌸 Anima-cpu（天玑主力）',
      aw.animaReady
        ? '整套已就绪 ' + aw.animaHave.length + '/' + ANIMA_FILES.length + ' 个文件，可直接生图'
        : '未下齐 ' + aw.animaHave.length + '/' + ANIMA_FILES.length + ' 个文件 · 整套约 ' +
          fmtBytes(animaTotal) + '，镜像一键下载，下完自动识别',
      aw.animaReady
        ? (kind === 'anima' ? '<span class="pill">当前引擎</span>'
          : '<button class="btn primary sm" data-act="switchImgBackend" data-kind="anima">设为引擎</button>')
        : '<button class="btn primary sm" data-act="animaDownload"' + (animaDlBusy ? ' disabled' : '') + '>' +
          (animaDlBusy ? '下载中…' : '⚡ 一键下载整套') + '</button>',
    );
    html += wbDlProgressHtml(S.animaDl, 'wbAnimaDlText', 'wbAnimaDlFill');

    // SD1.5
    html += row(
      '⚡ SD1.5 轻量（MNN）',
      sdReady ? esc(sdName) + ' 已就绪，更快出图'
        : '未下载 · Anything V5 约 1.19GB，镜像一键下载，下完自动解压识别',
      sdReady
        ? (kind === 'local_dream' ? '<span class="pill">当前引擎</span>'
          : '<button class="btn primary sm" data-act="switchImgBackend" data-kind="local_dream">设为引擎</button>')
        : '<button class="btn primary sm" data-act="mnnDownload" data-file="AnythingV5.zip"' +
          (hubDlBusy ? ' disabled' : '') + '>' + (hubDlBusy ? '下载中…' : '一键下载') + '</button>',
    );
    if (hubDlBusy) {
      const pct = S.hubDl.total > 0 ? Math.min(100, Math.round(S.hubDl.done * 100 / S.hubDl.total)) : 0;
      html += '<div style="margin-top:8px;font-size:12px" id="hubDlText">下载中 ' + esc(fmtBytes(S.hubDl.done)) +
        (S.hubDl.total > 0 ? ' / ' + esc(fmtBytes(S.hubDl.total)) + ' (' + pct + '%)' : '') + '</div>' +
        '<div class="gen-prog-track" style="margin-top:6px"><div class="gen-prog-fill" id="hubDlBar" style="width:' + pct + '%"></div></div>';
    }

    // Winky
    html += row(
      '🔍 WinkyUpscaler2 ×4 放大（可选）',
      winkyReady
        ? '已就绪：' + [aw.winky.fast ? 'Fast' : '', aw.winky.detailed ? 'Detailed' : ''].filter(Boolean).join(' / ')
        : '未下载 · Fast 版仅 6.5MB，出图后 4 倍放大',
      winkyReady ? '<span class="pill">已就绪</span>'
        : '<button class="btn primary sm" data-act="winkyDownload" data-key="fast"' +
          (winkyDlBusy ? ' disabled' : '') + '>' + (winkyDlBusy ? '下载中…' : '一键下载') + '</button>',
    );
    html += wbDlProgressHtml(S.winkyDl, 'wbWinkyDlText', 'wbWinkyDlFill');
    html += '<label class="switch" style="margin:10px 0 4px"><input type="checkbox" id="wbWinkyToggle"' +
      (eng.winkyUpscale ? ' checked' : '') + (winkyReady ? '' : ' disabled') +
      '> 生图后自动 ×4 放大' + (winkyReady ? '' : '（先下载 Fast 版）') + '</label>' +
      '<label class="field" style="margin:6px 0 8px">放大模型<select id="wbWinkyModel">' +
      WINKY_MODELS.map((m) => '<option value="' + m.key + '"' +
        ((eng.winkyModel || 'fast') === m.key ? ' selected' : '') + '>' + esc(m.name) + '</option>').join('') +
      '</select></label>';
    html += '<div class="row" style="padding:4px 0 8px"><button class="btn ghost sm" data-act="wbGoModels">⚡ 模型管理（更多底模 / 卸载）›</button></div>';
    html += '</div>';

    if (!aw.animaReady && !sdReady && kind !== 'remote' && kind !== 'kengine') {
      html += '<div class="card" style="border-color:var(--acc)"><b>先下载生图模型就能开始</b>' +
        '<div class="muted" style="font-size:12px;margin-top:4px">推荐点上方「⚡ 一键下载整套」下 Anima-cpu（约 ' +
        fmtBytes(animaTotal) + '，镜像下载），下完自动识别选中，回来填提示词就能生成，不用建小说。</div></div>';
    }

    // 提示词与生成
    html += '<div class="h2">生图</div><div class="card">' +
      '<label class="field">提示词（可中文 / 英文 / 混输，中文会自动转英文 tags）<textarea id="wbPrompt" rows="3" placeholder="例：黑发紫瞳猫耳女仆，海边黄昏 / 1girl, black hair, purple eyes, maid dress, sunset">' +
        esc(wb.prompt) + '</textarea></label>' +
      '<label class="field">负面提示词（可选，留空用默认）<textarea id="wbNeg" rows="2" placeholder="lowres, bad anatomy, bad hands, blurry, watermark, text">' +
        esc(wb.neg) + '</textarea></label>' +
      '<div class="muted" style="font-size:12px;margin-bottom:6px">画幅</div>' +
      '<div class="seg" style="margin-bottom:12px">' +
        ILL_RATIOS.map((r) => '<button class="tab' + (wb.ratio === r ? ' active' : '') +
          '" data-act="wbRatio" data-ratio="' + r + '">' + r + '</button>').join('') +
      '</div>' +
      '<button class="btn primary" id="btnGenWb" data-act="wbGenerate" style="width:100%"' +
        (genBusy ? ' disabled' : '') + '>' + (genBusy ? '生成中…' : '🎨 生成图片') + '</button>' +
      '<div id="wbResult" style="margin-top:10px">';
    if (genBusy) {
      html += genProgressHtml();
    } else if (wb.result) {
      html += '<img class="preview-img" src="' + wb.result.dataUrl + '">' +
        '<div class="muted">' + wb.result.width + '×' + wb.result.height + ' · ' +
          wb.result.seconds + ' 秒 · seed ' + wb.result.seed + '</div>' +
        '<div class="actions row" style="margin-top:8px">' +
          '<button class="btn primary sm" data-act="wbSave"' + (wb.savedPath ? ' disabled' : '') + '>' +
            (wb.savedPath ? '✓ 已保存' : (S.book ? '💾 存到本书图集' : '💾 保存图片')) + '</button>' +
          (wb.savedPath ? '<span class="muted" style="font-size:11px;word-break:break-all">' + esc(wb.savedPath) + '</span>' : '') +
        '</div>';
    } else if (wb.error) {
      html += '<div class="muted" style="color:var(--bad)">' + esc(wb.error) + '</div>';
    } else {
      html += '<div class="muted">填好提示词（中文也行），点「生成图片」即可。默认512×512/4步最快，3:4为512×768/8步预计更久。生成结果会显示在这里，可保存到' +
        (S.book ? '本书图集' : '生图工作台图集') + '。</div>';
    }
    html += '</div></div>';

    html += wbTemplatesHtml();
    // 最近保存
    try {
      const dir = wbSaveDir();
      const files = (NS.fs.list(dir) || [])
        .filter((f) => !f.isDir && /\.(jpe?g|png|webp)$/i.test(f.name))
        .sort((a, b) => (b.mtime || 0) - (a.mtime || 0))
        .slice(0, 6);
      if (files.length) {
        html += '<div class="h2">最近保存</div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">' +
          files.map((f) => {
            const path = NS.fs.join(dir, f.name);
            return '<img src="' + window.__nsImgSrc(path) + '" data-act="wbViewImg" data-path="' + esc(path) +
              '" style="width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:10px" alt="' + esc(f.name) + '">';
          }).join('') + '</div>';
      }
    } catch (e) {}

    $('main').innerHTML = html;

    const pEl = $('wbPrompt');
    if (pEl) pEl.addEventListener('input', () => { wbState().prompt = pEl.value; });
    const tplSearch = $('wbTplSearch');
    if (tplSearch) tplSearch.addEventListener('input', () => { wbState().tplQuery = tplSearch.value; const v = tplSearch.value; renderWorkbench(); const el2 = $('wbTplSearch'); if (el2) { el2.focus(); el2.setSelectionRange(v.length, v.length); } });
    const nEl = $('wbNeg');
    if (nEl) nEl.addEventListener('input', () => { wbState().neg = nEl.value; });
    const wTog = $('wbWinkyToggle');
    if (wTog) wTog.addEventListener('change', () => {
      const st2 = settings(); st2.engine = st2.engine || {};
      st2.engine.winkyUpscale = !!wTog.checked;
      NS.store.saveSettings(st2);
      NS.toast(wTog.checked ? '已开启生图后 ×4 放大' : '已关闭 ×4 放大');
    });
    const wSel = $('wbWinkyModel');
    if (wSel) wSel.addEventListener('change', () => {
      const st2 = settings(); st2.engine = st2.engine || {};
      st2.engine.winkyModel = wSel.value;
      NS.store.saveSettings(st2);
      autoDetectAll(settings(), false);
      renderWorkbench();
    });
  }

  async function generateWorkbench() {
    if (S._directGenRunning || S.illQueueRunning) {
      NS.toast('当前已有图片正在生成，请稍候');
      return;
    }
    const wb = wbState();
    if ($('wbPrompt')) wb.prompt = $('wbPrompt').value;
    if ($('wbNeg')) wb.neg = $('wbNeg').value;
    if (!wb.prompt.trim()) {
      NS.toast('先填提示词，例如：黑发紫瞳猫耳女仆，海边黄昏');
      return;
    }
    const scan = autoDetectAll(settings(), false);
    const st = settings();
    const kind = (st.engine && st.engine.backend) || 'local_dream';
    const aw = scan.anima || scanAnimaWinky();
    if (kind === 'anima' && !aw.animaReady) {
      wb.error = 'Anima 模型还没下齐（' + aw.animaHave.length + '/' + ANIMA_FILES.length +
        '）：点上方「⚡ 一键下载整套」（约 2.0GB，镜像），下完自动识别后就能直接生成。';
      renderWorkbench();
      return;
    }
    if (kind === 'local_dream' && !scan.runnable.length) {
      wb.error = 'SD1.5 模型还没下载：点上方 SD1.5 的「一键下载」，或改下 Anima-cpu 整套，下完自动识别后就能直接生成。';
      renderWorkbench();
      return;
    }
    wb.error = '';
    wb.savedPath = '';
    S._directGenRunning = true;
    setBusy('✦ 正在生图…');
    renderWorkbench();
    try {
      const isAnima = kind === 'anima';
      const finalPrompt = await translatePromptIfZh(wb.prompt);
      if (finalPrompt !== wb.prompt) NS.toast('中文提示词已转英文：' + finalPrompt.slice(0, 80));
      const res = await runImageGeneration({
        scenePrompt: finalPrompt,
        characters: [],
        framing: '',
        suffix: '',
        neg: wb.neg.trim() ||
          'lowres, bad anatomy, bad hands, missing fingers, worst quality, low quality, blurry, watermark, text',
        ratio: wb.ratio || '3:4',
        steps: isAnima ? (wb.ratio === '1:1' ? 4 : 8)
          : kind === 'local_dream' ? 20
          : (st.sd && st.sd.steps) || 8,
        cfg: isAnima ? 1.0
          : kind === 'local_dream' ? 7
          : (st.sd && st.sd.cfg) || 1.0,
        seed: undefined,
        refImagesB64: [],
      });
      wb.result = res;
      wb.error = '';
    } catch (e) {
      wb.error = friendlyGenError(e);
    } finally {
      S._directGenRunning = false;
      setBusy('');
      if (S.view === 'workbench') renderWorkbench();
    }
  }

  function saveWorkbenchImage() {
    const wb = wbState();
    if (!wb.result || wb.savedPath) return null;
    try {
      const dir = wbSaveDir();
      NS.fs.mkdir(dir);
      const ts = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
      const path = NS.fs.join(dir, 'workbench-' + ts + '.jpg');
      NS.writeBase64ToFile(wb.result.dataUrl.split(',')[1], path);
      wb.savedPath = path;
      NS.toast(S.book ? '已存到本书图集' : '已保存到生图工作台图集');
      if (S.view === 'workbench') renderWorkbench();
      return path;
    } catch (e) {
      NS.toast('保存失败：' + (e.message || e));
      return null;
    }
  }

  function saveIllToGallery() {
    if (!S.ill.result) return null;
    const ts = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const dir = NS.fs.join(NS.store.galleryDir(S.book), '插图');
    const path = NS.fs.join(dir, 'illust-' + ts + '.jpg');
    NS.writeBase64ToFile(S.ill.result.dataUrl.split(',')[1], path);
    return path;
  }

  function insertIll() {
    const path = saveIllToGallery();
    if (!path) return;
    const rel = '图集/插图/' + NS.fs.baseName(path);
    NS.store.appendChapter(S.book, S.chapter, '\n\n![' + (S.ill.scenes[S.ill.selected] ? S.ill.scenes[S.ill.selected].descZh : '插图') + '](' + rel + ')\n');
    S.editorText = NS.store.readChapter(S.book, S.chapter);
    NS.toast('已保存并插入本章');
    closeOverlay(); render();
  }

  function setRefIll() {
    if (!S.ill.result) return;
    const chars = selectedCharList();
    if (!chars.length) { NS.toast('先勾选一个角色'); return; }
    const c = chars[0];
    const dir = NS.fs.join(NS.store.galleryDir(S.book), '参考');
    NS.fs.mkdir(dir);
    const path = NS.fs.join(dir, c.name + '.jpg');
    NS.writeBase64ToFile(S.ill.result.dataUrl.split(',')[1], path);
    const rel = '图集/参考/' + c.name + '.jpg';
    let text = NS.fs.read(c.path);
    if (/^参考图[：:]/m.test(text)) text = text.replace(/^参考图[：:].*$/m, '参考图：' + rel);
    else if (/^##\s*生图锚点/m.test(text)) text = text.replace(/^(##\s*生图锚点.*)$/m, '$1\n参考图：' + rel);
    else text += '\n\n## 生图锚点\n参考图：' + rel + '\n';
    NS.fs.write(c.path, text);
    NS.toast('已设为 ' + c.name + ' 的参考图');
  }

  // ============================================================ 分镜面板

  function openStoryboardPanel() {
    flushEditor();
    S.sb = { panels: [], images: [], result: null };
    openOverlay(
      '<div class="grab"></div><h3>漫画分镜</h3>' +
      '<label class="field">拆分文本（默认当前章正文）<textarea id="sbText" rows="4"></textarea></label>' +
      '<div class="actions"><label style="font-size:13px">格数 <select id="sbCount"><option>2</option><option>3</option><option selected>4</option></select></label>' +
      '<button class="btn primary" data-act="sbPlan">拆格</button>' +
      '<button class="btn" data-act="sbGenerate" id="btnSbGen" disabled>生成全部并合成</button>' +
      '</div>' +
      '<div id="sbList" style="margin-top:8px"></div><div id="sbResult"></div>'
    );
    setTimeout(() => { const t = $('sbText'); if (t) t.value = S.editorText || ''; }, 50);
  }

  async function sbPlan() {
    const box = $('sbList');
    box.innerHTML = '<div class="muted">拆格中…</div>';
    setBusy('✦ 分镜拆格中…');
    try {
      const panels = await NS.writingService.storyboardPlan({
        slug: S.book, text: $('sbText').value, panelCount: parseInt($('sbCount').value, 10) || 4,
      });
      S.sb.panels = panels;
      box.innerHTML = panels.map((p, i) =>
        '<div class="scene-item"><div><b>第' + (i + 1) + '格</b> ' + esc(p.shot) + '</div>' +
        '<div class="muted">' + esc(p.promptEn) + '</div>' +
        '<div>' + esc(p.dialogue || p.narration || '') + '</div></div>').join('');
      $('btnSbGen').disabled = false;
    } catch (e) {
      box.innerHTML = '<div class="muted">拆格失败：' + esc(e.message || e) + '</div>';
    } finally {
      setBusy('');
    }
  }

  async function sbGenerate() {
    const box = $('sbResult');
    if (!S.sb.panels.length) return;
    box.innerHTML = '<div class="muted">逐格生成中…</div>';
    setBusy('✦ 逐格生成分镜…');
    try {
      const backend = NS.imageGen.create(S.settings);
      const st = await backend.status();
      if (st.state !== 'ready') throw new Error('生图引擎未就绪');
      const allChars = NS.store.listCharacters(S.book);
      const images = [];
      for (let i = 0; i < S.sb.panels.length; i++) {
        const p = S.sb.panels[i];
        box.innerHTML = '<div class="muted">生成第 ' + (i + 1) + '/' + S.sb.panels.length + ' 格…</div>';
        const chars = (p.characters || []).map((n) => allChars.find((c) => c.name === n)).filter(Boolean);
        const built = await NS.promptCompressor.build({
          scenePrompt: p.promptEn, characters: chars.map((c) => ({ name: c.name, tags: c.tags })),
          framing: '', countTokens: async (text) => (await backend.countTokens(text)).count,
        });
        const res = await backend.generate({
          prompt: built.prompt, negativePrompt: '', aspectRatio: '3:4',
          steps: S.settings.sd.steps, cfg: S.settings.sd.cfg, scheduler: S.settings.sd.scheduler,
          seed: (chars.find((c) => c.seed != null) || {}).seed,
        });
        images.push(res.dataUrl);
        await new Promise((r) => setTimeout(r, 1500));
      }
      S.sb.images = images;
      const composed = await NS.comic.compose(S.sb.panels.map((p, i) => Object.assign({ dataUrl: images[i] }, p)), { title: S.chapter || '' });
      S.sb.result = composed;
      const ts = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
      const path = NS.fs.join(NS.store.galleryDir(S.book), '分镜', 'comic-' + ts + '.jpg');
      NS.writeBase64ToFile(composed.dataUrl.split(',')[1], path);
      box.innerHTML = '<img class="preview-img" src="' + composed.dataUrl + '"><div class="muted">已存到 图集/分镜/' + NS.fs.baseName(path) + '</div>';
    } catch (e) {
      box.innerHTML = '<div class="muted" style="color:var(--bad)">失败：' + esc(e.message || e) + '</div>';
    } finally {
      setBusy('');
    }
  }

  // ============================================================ 引擎页（内置生图 + Kengine）

  const KENGINE_MODEL_GROUPS = [
    {
      group: 'Anima（动漫 / 轻小说）',
      hint: '二次元画风干净、LoRA 生态丰富，轻小说插画首选。',
      items: [
        ['anima_turbo', 'Anima Turbo v1.1', '约 5.7GB · 推荐主力'],
        ['anima_turbo_v12', 'Anima Turbo v1.2', '细节与手部优化'],
        ['anima_aesthetic', 'Anima Aesthetic', '唯美轻小说插画风'],
      ],
    },
    {
      group: 'MOSS-Image（文生图 / 汉字渲染）',
      hint: '中英文长句理解强；要负面词生效请将 CFG 调至 ≥ 3.0。',
      items: [
        ['moss_image', 'MOSS-Image SFT', '写实与二次元全能'],
        ['moss_image_fast', 'MOSS-Image Fast 8-step', '8 步快速出图'],
      ],
    },
    {
      group: 'FLUX.2 Klein（轻量高速 / 多图锁脸）',
      hint: '支持多参考图一致锁脸与快速草图。',
      items: [
        ['flux2_klein_4b', 'FLUX.2 Klein 4B', '轻量 · 手机甜点'],
        ['flux2_klein_9b', 'FLUX.2 Klein 9B', '旗舰 · 高质锁脸'],
      ],
    },
    {
      group: 'Z-Image（极速出图）',
      hint: '极速采样出图，适合快速批量试构图。',
      items: [
        ['z_image_turbo', 'Z-Image Turbo', '极速生图底座'],
      ],
    },
    {
      group: 'Krea 2（写实 / 高质插画）',
      hint: '光影质感与写实人物表现强，建议 INT8。',
      items: [
        ['krea2_turbo', 'Krea 2 Turbo', '写实 / 电影感插画'],
      ],
    },
    {
      group: 'SDXL（海量 LoRA / 社区微调）',
      hint: 'CivitAI 生态最全，兼容海量角色与画风 LoRA。',
      items: [
        ['sdxl', 'SDXL 1.0 通用底座', '通用微调与 LoRA 兼容'],
        ['sdxl_illustrious', 'Illustrious XL', '二次元精品微调系'],
        ['sdxl_noobai', 'NoobAI XL', '轻小说 / 动漫高频系'],
        ['sdxl_pony', 'Pony Diffusion V6', '强提示词遵循系'],
        ['sdxl_juggernaut', 'Juggernaut XL', '电影感写实人像系'],
      ],
    },
    {
      group: 'Qwen 2.1（图生图 / 局部编辑）',
      hint: '擅长指令式修图、换装与画面局部调整。',
      items: [
        ['qwen_image_21_turbo', 'Qwen Image 2.1 Turbo', 'INT8 图生图编辑'],
      ],
    },
  ];

  const KENGINE_MODELS = KENGINE_MODEL_GROUPS.reduce((acc, g) => acc.concat(g.items), []);

  const KENGINE_QUANTS = [
    ['int8', 'INT8（推荐）', '速度最快且体积减半，MOSS / Krea / Klein 默认'],
    ['fp16', 'FP16（原样）', '最高画质无损精度，Anima 默认'],
    ['q4', 'Q4（极省空间）', '极致省内存与存储（SDXL 除外）'],
  ];

  const KENGINE_SKIP_DIRS = new Set(['tok', 'lora', 'loras', 'onnx', 'sam', 'tags', 'plamo', 'manifest.json']);

  const KENGINE_BUNDLE_MAP = [
    { key: 'anima_turbo', label: 'Anima Turbo', group: 'Anima（动漫 / 轻小说）', dirs: ['anima', 'anima_bundle'] },
    { key: 'moss_image', label: 'MOSS-Image', group: 'MOSS-Image（文生图 / 汉字渲染）', dirs: ['moss', 'moss_bundle'] },
    { key: 'flux2_klein_4b', label: 'FLUX.2 Klein 4B', group: 'FLUX.2 Klein（轻量高速 / 多图锁脸）', dirs: ['klein', 'klein_bundle'] },
    { key: 'z_image_turbo', label: 'Z-Image Turbo', group: 'Z-Image（极速出图）', dirs: ['zimage', 'zimage_bundle'] },
    { key: 'krea2_turbo', label: 'Krea 2 Turbo', group: 'Krea 2（写实 / 高质插画）', dirs: ['krea', 'krea_bundle'] },
    { key: 'sdxl', label: 'SDXL 1.0', group: 'SDXL（海量 LoRA / 社区微调）', dirs: ['sdxl', 'sdxl_bundle'] },
    { key: 'qwen_image_21_turbo', label: 'Qwen Image 2.1', group: 'Qwen 2.1（图生图 / 局部编辑）', dirs: ['qwen', 'qwen_bundle'] },
  ];

  function findKengineModelMeta(val) {
    for (let i = 0; i < KENGINE_MODEL_GROUPS.length; i++) {
      const g = KENGINE_MODEL_GROUPS[i];
      for (let j = 0; j < g.items.length; j++) {
        const it = g.items[j];
        if (it[0] === val) return { group: g.group, hint: g.hint, key: it[0], title: it[1], sub: it[2] || '' };
      }
    }
    return null;
  }

  function findKengineModelGroup(val) {
    for (let i = 0; i < KENGINE_MODEL_GROUPS.length; i++) {
      const g = KENGINE_MODEL_GROUPS[i];
      if (g.items.some(([v]) => v === val)) return g;
    }
    return KENGINE_MODEL_GROUPS[0];
  }

  function classifyLocalImageModel(name) {
    const low = String(name || '').toLowerCase();
    if (low.includes('anima')) return 'Anima（动漫 / 轻小说）';
    if (low.includes('moss')) return 'MOSS-Image（文生图 / 汉字渲染）';
    if (low.includes('flux') || low.includes('klein')) return 'FLUX.2 Klein（轻量高速 / 多图锁脸）';
    if (low.includes('zimage') || low.includes('z-image') || low.includes('z_image')) return 'Z-Image（极速出图）';
    if (low.includes('krea')) return 'Krea 2（写实 / 高质插画）';
    if (low.includes('qwen')) return 'Qwen 2.1（图生图 / 局部编辑）';
    if (low.includes('sdxl') || low.includes('pony') || low.includes('illustrious') || low.includes('noob') || low.includes('animagine') || low.includes('juggernaut')) {
      return 'SDXL（海量 LoRA / 社区微调）';
    }
    return '其他本地模型';
  }

  function detectQuantFromNames(names) {
    const joined = (names || []).join(' ').toLowerCase();
    if (/(\b|_|-)(int4|w4a\d+|q4|q4_k|q4_0|nf4)(\b|_|\.|\-)/.test(joined)) return 'q4';
    if (/(\b|_|-)(int8|w8a\d+|q8|q8_0|fp8|e4m3)(\b|_|\.|\-)/.test(joined)) return 'int8';
    if (/(\b|_|-)(fp16|f16|bf16)(\b|_|\.|\-)/.test(joined)) return 'fp16';
    return '';
  }

  function guessPresetKeyFromName(name) {
    const low = String(name || '').toLowerCase();
    if (low.includes('anima')) return 'anima_turbo';
    if (low.includes('moss')) return 'moss_image';
    if (low.includes('klein') || low.includes('flux')) return 'flux2_klein_4b';
    if (low.includes('krea')) return 'krea2_turbo';
    if (low.includes('zimage') || low.includes('z_image') || low.includes('z-image')) return 'z_image_turbo';
    if (low.includes('sdxl') || low.includes('illustrious') || low.includes('noob') || low.includes('pony')) return 'sdxl';
    return '';
  }


  function scanModelStorageSummary(kcfg) {
    const items = [];
    let totalBytes = 0;
    const calcBytes = (p) => {
      if (!p || !NS.fs) return 0;
      if (NS.fs.dirSize) return Number(NS.fs.dirSize(p) || 0);
      try { const st = NS.fs.stat(p); return Number((st && st.size) || 0); } catch (_) { return 0; }
    };
    const mDir = (kcfg && kcfg.modelDir) || (NS.fs && NS.fs.exists('/sdcard/NovelStudio/models/metheus') ? '/sdcard/NovelStudio/models/metheus' : '');
    if (mDir && NS.fs && NS.fs.exists(mDir) && NS.fs.list) {
      let top = [];
      try { top = NS.fs.list(mDir) || []; } catch (_) {}
      const byLower = {};
      top.forEach((f) => { if (f && f.name) byLower[f.name.toLowerCase()] = f; });
      const used = new Set();

      // 成套 Metheus 底座（自动配对合并）
      const pairs = [
        { title: 'Krea 2 Turbo 底座', dirs: ['krea', 'krea_bundle'], tag: '底座' },
        { title: 'Anima Turbo 底座', dirs: ['anima', 'anima_bundle'], tag: '底座' },
        { title: 'MOSS-Image 底座', dirs: ['moss', 'moss_bundle'], tag: '底座' },
        { title: 'FLUX.2 Klein 底座', dirs: ['klein', 'klein_bundle'], tag: '底座' },
        { title: 'Z-Image Turbo 底座', dirs: ['zimage', 'zimage_bundle'], tag: '底座' },
        { title: 'SDXL 底座', dirs: ['sdxl', 'sdxl_bundle'], tag: '底座' },
      ];
      pairs.forEach((pr) => {
        const hitPaths = [];
        const hitNames = [];
        let sz = 0;
        pr.dirs.forEach((dn) => {
          if (byLower[dn]) {
            used.add(dn);
            const full = NS.fs.join(mDir, byLower[dn].name);
            hitPaths.push(full);
            hitNames.push(byLower[dn].name);
            sz += calcBytes(full);
          }
        });
        if (hitPaths.length) {
          totalBytes += sz;
          items.push({ id: 'pair:' + pr.dirs[0], title: pr.title, sub: hitNames.join(' + '), paths: hitPaths, size: sz, category: 'base', protected: false });
        }
      });

      // 可清理辅助工具
      const tools = [
        { dn: 'plamo', title: 'PLaMo 翻译组件', desc: '可删 · 已由 ML Kit / AI 精翻替代' },
        { dn: 'sam', title: 'MobileSAM 分割组件', desc: '可删 · 纯文生图不需要' },
        { dn: 'tags', title: 'Tags 标签反推组件', desc: '可删 · 纯文生图不需要' },
      ];
      tools.forEach((tl) => {
        if (byLower[tl.dn]) {
          used.add(tl.dn);
          const full = NS.fs.join(mDir, byLower[tl.dn].name);
          const sz = calcBytes(full);
          totalBytes += sz;
          items.push({ id: 'tool:' + tl.dn, title: tl.title, sub: tl.desc, paths: [full], size: sz, category: 'tool', protected: false });
        }
      });

      // 共用保护项
      ['tok', 'onnx', 'manifest.json'].forEach((pn) => {
        if (byLower[pn]) {
          used.add(pn);
          const full = NS.fs.join(mDir, byLower[pn].name);
          const sz = calcBytes(full);
          totalBytes += sz;
          items.push({ id: 'keep:' + pn, title: pn === 'tok' ? 'Tokenizer 分词器 (tok)' : (pn === 'onnx' ? '共用 VAE / ONNX 解码器 (onnx)' : 'manifest.json 清单'), sub: '共用文件 · 建议保留', paths: [full], size: sz, category: 'keep', protected: true });
        }
      });
    }

    // 独立下载的单文件（GGUF / 生图底模 / LoRA）
    const singleDirs = [
      { dir: '/sdcard/NovelStudio/models', tag: '文本 GGUF' },
      { dir: '/sdcard/NovelStudio/models/image', tag: '生图底模' },
      { dir: '/sdcard/NovelStudio/models/loras', tag: 'LoRA 插件' },
    ];
    singleDirs.forEach((sd) => {
      if (!NS.fs || !NS.fs.exists(sd.dir) || !NS.fs.list) return;
      try {
        (NS.fs.list(sd.dir) || []).forEach((f) => {
          if (!f || f.isDir || !f.name) return;
          if (!/\.(gguf|safetensors|ckpt|pt|bin|part)$/i.test(f.name)) return;
          const full = NS.fs.join(sd.dir, f.name);
          const sz = Number(f.size) || calcBytes(full);
          totalBytes += sz;
          items.push({ id: 'file:' + full, title: f.name, sub: sd.tag + (f.name.endsWith('.part') ? ' · 未下完断点' : ''), paths: [full], size: sz, category: 'file', protected: false });
        });
      } catch (_) {}
    });

    items.sort((a, b) => {
      if (a.protected !== b.protected) return a.protected ? 1 : -1;
      return (b.size || 0) - (a.size || 0);
    });
    return { totalBytes, items };
  }

  function scanKengineAutoMount(dir) {
    const quantsByPath = {};
    const quantsByKey = {};
    let firstModelPath = '';
    let firstKey = '';
    let count = 0;
    if (!dir || !NS.fs || !NS.fs.list) {
      return { count: 0, quantsByPath, quantsByKey, firstModelPath: '', firstKey: '', firstQuant: '' };
    }
    try {
      const top = NS.fs.list(dir) || [];
      top.forEach((f) => {
        if (!f || !f.name) return;
        const n = f.name;
        const low = n.toLowerCase();
        // 忽略非生图辅助目录
        if (low === 'lora' || low === 'loras' || low === 'tok' || low === 'tags' || low === 'sam' || low === 'plamo' || low === 'onnx') return;
        if (!f.isDir && !/\.(safetensors|gguf|ckpt|bin|pt)$/i.test(n)) return;
        const full = NS.fs.join(dir, n);
        const key = guessPresetKeyFromName(n);
        const names = [n];
        if (f.isDir) {
          try {
            const inner = NS.fs.list(full) || [];
            inner.forEach((sf) => { if (sf && sf.name) names.push(sf.name); });
          } catch (_) {}
        }
        const q = detectQuantFromNames(names);
        if (q) {
          quantsByPath[full] = q;
          if (key && !quantsByKey[key]) quantsByKey[key] = q;
        }
        count++;
        if (!firstModelPath) { firstModelPath = full; firstKey = key; }
      });
    } catch (_) {}
    const firstQuant = quantsByPath[firstModelPath] || (firstKey ? quantsByKey[firstKey] : '') || '';
    return { count, quantsByPath, quantsByKey, firstModelPath, firstKey, firstQuant };
  }

  function scanDownloadedImageModels(kcfg) {
    const seen = new Set();
    const entries = [];
    const addEntry = (val, label, group, sub, quant) => {
      if (!val || seen.has(val)) return;
      seen.add(val);
      entries.push({ value: val, label, group: group || classifyLocalImageModel(label), sub: sub || '', quant: quant || '', installed: true });
    };
    const isWeight = (n) => /\.(safetensors|gguf|ckpt|pt)$/i.test(String(n || ''));
    const scanDirs = [];
    if (kcfg && kcfg.modelDir) scanDirs.push(kcfg.modelDir);
    if (!scanDirs.includes('/sdcard/NovelStudio/models/image') && NS.fs && NS.fs.exists && NS.fs.exists('/sdcard/NovelStudio/models/image')) {
      scanDirs.push('/sdcard/NovelStudio/models/image');
    }

    // 真实下载目录（原生 DownloadEngine 落盘，经 listLocalModels 读回）：
    // VFS 里看不到这些文件，只扫 NS.fs 会误报「已就绪 0 套」。
    try {
      const realFiles = (NS.downloader && NS.downloader.listModels)
        ? (NS.downloader.listModels('/sdcard/NovelStudio/models/image') || []) : [];
      const aux = /(vae|text[_-]?encoder|qwen[_-]?3[_-]?0?6b|mmproj|tokenizer)/i;
      const shards = [];
      realFiles.forEach((f) => {
        if (!f || !f.name || f.isPart || !isWeight(f.name)) return;
        const low = f.name.toLowerCase();
        if (aux.test(low)) return; // VAE/文本编码器是底模组件，不单独算一套
        if (/^\d+\.(safetensors|ckpt|pt)$/i.test(f.name)) { shards.push(f); return; }
        const key = guessPresetKeyFromName(f.name);
        const label = f.name.replace(/\.(safetensors|gguf|ckpt|pt)$/i, '');
        addEntry(key || f.path || ('/sdcard/NovelStudio/models/image/' + f.name),
          label, classifyLocalImageModel(f.name),
          (f.size > 0 ? fmtBytes(f.size) : '已下载') + ' · 自动识别目录',
          detectQuantFromNames([f.name]));
      });
      if (shards.length) {
        const sz = shards.reduce((a, f) => a + (Number(f.size) || 0), 0);
        addEntry('downloaded_shards', '已下载底模（' + shards.length + ' 个分片）',
          '其他本地模型', fmtBytes(sz) + ' · 自动识别目录', '');
      }
    } catch (e) {}

    scanDirs.forEach((dir) => {
      if (!dir || !NS.fs || !NS.fs.list) return;
      let list = [];
      try { list = NS.fs.list(dir) || []; } catch (_) { return; }
      const byLower = {};
      list.forEach((f) => { if (f && f.name) byLower[f.name.toLowerCase()] = f; });
      const consumed = new Set();

      // 1. 合并识别成套底座（如 anima + anima_bundle -> 一条 Anima Turbo，精准对上预设 Key）
      KENGINE_BUNDLE_MAP.forEach((bm) => {
        const hits = [];
        const allNames = [];
        bm.dirs.forEach((dn) => {
          if (byLower[dn]) {
            consumed.add(dn);
            hits.push(byLower[dn].name);
            allNames.push(byLower[dn].name);
            if (byLower[dn].isDir) {
              try {
                (NS.fs.list(NS.fs.join(dir, byLower[dn].name)) || []).forEach((sf) => {
                  if (sf && sf.name) allNames.push(sf.name);
                });
              } catch (_) {}
            }
          }
        });
        if (hits.length) {
          const q = detectQuantFromNames(allNames) || (bm.key === 'anima_turbo' ? 'fp16' : 'int8');
          addEntry(bm.key, bm.label, bm.group, hits.join(' + '), q);
        }
      });

      // 2. 扫描该目录下的独立单文件微调底模（跳过 tok / lora / onnx 等系统目录）
      list.forEach((f) => {
        if (!f || !f.name) return;
        const low = f.name.toLowerCase();
        if (consumed.has(low) || KENGINE_SKIP_DIRS.has(low)) return;
        if (!f.isDir && isWeight(f.name)) {
          const full = NS.fs.join(dir, f.name);
          const sz = f.size > 0 ? fmtBytes(f.size) : '单文件底模';
          const q = detectQuantFromNames([f.name]);
          addEntry(full, f.name.replace(/\.(safetensors|gguf|ckpt|pt)$/i, ''), classifyLocalImageModel(f.name), sz, q);
        }
      });
    });
    return entries;
  }

  const AUTO_IMAGE_MODEL_DIR = '/sdcard/NovelStudio/models/image';
  // 已下载模型自动就绪：没手动选目录时，下载目录有模型就自动挂载，不用再选。
  function autoMountDownloadedImageModels(st) {
    const kcfg = (st && st.kengine) || {};
    const local = scanDownloadedImageModels(kcfg);
    if (local.length && st && !kcfg.modelDir) {
      st.kengine = kcfg;
      kcfg.modelDir = AUTO_IMAGE_MODEL_DIR;
      if (!kcfg.modelType || !local.some((x) => x.value === kcfg.modelType)) {
        kcfg.modelType = local[0].value;
      }
      try { NS.store.saveSettings(st); } catch (e) {}
    }
    return local;
  }


  // ---- 全部自动识别：下载后自动扫描/挂载/选中/启动，不用手动选 ----
  // 内置引擎 (MNN CPU/GPU) 真能跑的是 SD1.5 MNN 包（xororz/sd-mnn，
  // 官方预转换，zip 内为 MNN 文件夹）；safetensors 是 Kengine/云端格式，
  // 天玑等非骁龙本机跑不了，必须明确提示而不是假装就绪。
  const MNN_SD15_MODELS = [
    { file: 'AnythingV5.zip', name: 'Anything V5.0', size: '约 1.19 GB', desc: '二次元主力 · SD1.5 MNN · 天玑/骁龙 CPU·GPU 都能跑 · Clip Skip 2', clipSkip: 2 },
    { file: 'AbsoluteReality.zip', name: 'Absolute Reality', size: '约 1.19 GB', desc: '写实人像 · SD1.5 MNN · CPU·GPU 都能跑 · Clip Skip 2', clipSkip: 2 },
    { file: 'ChilloutMix.zip', name: 'ChilloutMix', size: '约 1.20 GB', desc: '写实/人像混合 · SD1.5 MNN · CPU·GPU 都能跑 · Clip Skip 1', clipSkip: 1 },
  ];
  function mnnModelUrl(file) {
    return 'https://hf-mirror.com/xororz/sd-mnn/resolve/main/' + file;
  }
  // ---- Anima-cpu 整套（v0.6.0，天玑主力）+ WinkyUpscaler2 ----
  // 与 Muse VM anima-cpu 同一套文件/参数；镜像优先，原生下载器
  // hf-mirror -> ModelScope -> huggingface.co 回退。模型不打包进 APK。
  const ANIMA_DIR = AUTO_IMAGE_MODEL_DIR + '/anima-cpu';
  const WINKY_DIR = AUTO_IMAGE_MODEL_DIR + '/winky';
  const ANIMA_FILES = [
    { save: 'anima-q4.gguf', name: 'Anima Turbo v1.1 Q4_K_M', size: 1384407168,
      url: 'https://hf-mirror.com/vanes430/Anima-Turbo-V1.1-GGUF/resolve/main/anima-turbo-v1.1-Q4_K_M.gguf' },
    { save: 'qwen3-q4.gguf', name: 'Qwen3-0.6B 文本编码器 Q4_K_S', size: 383270080,
      url: 'https://hf-mirror.com/mradermacher/Qwen3-0.6B-Base-GGUF/resolve/main/Qwen3-0.6B-Base.Q4_K_S.gguf' },
    { save: 'vae.safetensors', name: 'Qwen-Image VAE', size: 253806246,
      url: 'https://hf-mirror.com/Comfy-Org/Qwen-Image/resolve/main/split_files/vae/qwen_image_vae.safetensors' },
    { save: 'taew.safetensors', name: 'TAEHV 轻量 VAE', size: 22642902,
      url: 'https://raw.githubusercontent.com/madebyollin/taehv/0ad83bb8fdc48e9e94138704e939d500a3b43660/safetensors/taew2_1.safetensors' },
  ];
  const WINKY_MODELS = [
    { key: 'fast', save: 'WinkyUpscaler2-Fast_x4_dynamic.onnx', name: 'WinkyUpscaler2 Fast ×4', size: 6491454,
      desc: '轻量 6.5MB · 推荐', url: 'https://raw.githubusercontent.com/zyromay/WinkyUpscaler-2/main/weights/WinkyUpscaler2-Fast_x4_dynamic.onnx' },
    { key: 'detailed', save: 'WinkyUpscaler2-Detailed_x4_dynamic.onnx', name: 'WinkyUpscaler2 Detailed ×4', size: 40904534,
      desc: '画质优先 40.9MB · 更慢', url: 'https://raw.githubusercontent.com/zyromay/WinkyUpscaler-2/main/weights/WinkyUpscaler2-Detailed_x4_dynamic.onnx' },
  ];
  function scanAnimaWinky() {
    const out = { animaReady: false, animaHave: [], animaMissing: [], winky: {} };
    try {
      const list = (NS.downloader && NS.downloader.listModels)
        ? (NS.downloader.listModels(ANIMA_DIR) || []) : [];
      ANIMA_FILES.forEach((f) => {
        const hit = list.find((x) => x.name === f.save && !x.isPart && (x.size || 0) >= f.size * 0.9);
        if (hit) out.animaHave.push(f); else out.animaMissing.push(f);
      });
      out.animaReady = out.animaMissing.length === 0;
    } catch (e) { out.animaMissing = ANIMA_FILES.slice(); }
    try {
      const list = (NS.downloader && NS.downloader.listModels)
        ? (NS.downloader.listModels(WINKY_DIR) || []) : [];
      WINKY_MODELS.forEach((m) => {
        const hit = list.find((x) => x.name === m.save && !x.isPart && (x.size || 0) >= m.size * 0.9);
        if (hit) out.winky[m.key] = { path: WINKY_DIR + '/' + m.save, size: hit.size || m.size };
      });
    } catch (e) {}
    return out;
  }
  const _unzipAsked = new Set();
  function scanAutoModels() {
    const out = { text: [], runnable: [], mismatch: [], zips: [], anima: null };
    try {
      const list = (NS.downloader && NS.downloader.listModels)
        ? (NS.downloader.listModels('/sdcard/NovelStudio/models') || []) : [];
      list.forEach((f) => {
        if (f && !f.isDir && !f.isPart && /\.gguf$/i.test(f.name) && !/mmproj/i.test(f.name)) {
          out.text.push({ name: f.name, path: f.path || ('/sdcard/NovelStudio/models/' + f.name), size: f.size || 0, mtime: f.mtime || 0 });
        }
      });
    } catch (e) {}
    try {
      const list = (NS.downloader && NS.downloader.listModels)
        ? (NS.downloader.listModels(AUTO_IMAGE_MODEL_DIR) || []) : [];
      list.forEach((f) => {
        if (!f || f.isPart) return;
        const path = f.path || (AUTO_IMAGE_MODEL_DIR + '/' + f.name);
        if (f.isDir) {
          if (f.name === 'anima-cpu' || f.name === 'winky') return;
          out.runnable.push({ name: f.name, path, size: f.size || 0, format: 'MNN 文件夹' });
        } else if (/\.zip$/i.test(f.name)) {
          out.zips.push({ name: f.name, path, size: f.size || 0, format: 'MNN 压缩包' });
        } else if (/\.(safetensors|ckpt|pt)$/i.test(f.name)) {
          if (/(vae|text[_-]?encoder|qwen[_-]?3[_-]?0?6b|mmproj|tokenizer)/i.test(f.name)) return;
          out.mismatch.push({ name: f.name, path, size: f.size || 0, format: 'safetensors' });
        }
      });
    } catch (e) {}
    out.text.sort((a, b) => (b.mtime - a.mtime) || (b.size - a.size));
    out.anima = scanAnimaWinky();
    return out;
  }
  function autoDetectAll(st, announce) {
    st = st || settings();
    const scan = scanAutoModels();
    let changed = false;
    // 文本：自动选中已下载 GGUF（未选或所选已不存在时）
    st.llama = st.llama || {};
    if (scan.text.length) {
      const curOk = scan.text.some((x) => x.path === st.llama.modelPath);
      if (!curOk) {
        st.llama.modelPath = scan.text[0].path;
        st.llama.modelName = scan.text[0].name;
        changed = true;
        if (announce) NS.toast('已自动识别文本模型：' + scan.text[0].name);
      }
    }
    // 生图 zip：自动解压（解压完成回调里再自动选中）
    scan.zips.forEach((z) => {
      if (!_unzipAsked.has(z.path)) {
        _unzipAsked.add(z.path);
        if (NS.downloader && NS.downloader.unzip) NS.downloader.unzip(z.path);
      }
    });
    // 生图：自动挂载+选中真能跑的 MNN 模型
    st.engine = st.engine || {};
    if (scan.runnable.length) {
      const chip = chipInfo();
      if (!chip.isSnapdragon && st.engine.backend === 'kengine') { st.engine.backend = 'local_dream'; changed = true; }
      if (!st.engine.backend) { st.engine.backend = 'local_dream'; changed = true; }
      const curOk = scan.runnable.some((x) => x.path === st.engine.model);
      if (!curOk) {
        st.engine.model = scan.runnable[0].path;
        st.engine.type = 'sd15cpu';
        changed = true;
        if (announce) NS.toast('已自动识别生图模型：' + scan.runnable[0].name);
      }
    }
    // Anima-cpu：整套下齐自动识别/选中（只自动切一次，之后尊重手动选择）
    st.engine = st.engine || {};
    const aw = scan.anima || scanAnimaWinky();
    if (!!st.engine.animaReady !== aw.animaReady) { st.engine.animaReady = aw.animaReady; changed = true; }
    if (aw.animaReady && !st.engine.animaAutoSelected &&
        st.engine.backend !== 'remote' && st.engine.backend !== 'kengine') {
      st.engine.backend = 'anima';
      st.engine.animaAutoSelected = true;
      changed = true;
      if (announce) NS.toast('已自动识别 Anima-cpu 整套模型，可直接生图');
    }
    const winkyKey = st.engine.winkyModel === 'detailed' ? 'detailed' : 'fast';
    const winkyPath = (aw.winky[winkyKey] && aw.winky[winkyKey].path) ||
      (aw.winky.fast && aw.winky.fast.path) || (aw.winky.detailed && aw.winky.detailed.path) || '';
    if ((st.engine.winkyPath || '') !== winkyPath) { st.engine.winkyPath = winkyPath; changed = true; }
    try { autoMountDownloadedImageModels(st); } catch (e) {}
    if (changed) { try { NS.store.saveSettings(st); } catch (e) {} }
    return scan;
  }
  // ---- 模型卸载（删文件）：确认 -> deleteLocalFile -> 刷新识别 ----
  function refreshAfterModelUninstall(deletedPath) {
    const st = settings();
    let changed = false;
    if (st.engine && st.engine.model === deletedPath) { st.engine.model = ''; changed = true; }
    if (st.llama && st.llama.modelPath === deletedPath) { st.llama.modelPath = ''; st.llama.modelName = ''; changed = true; }
    if (st.kengine && st.kengine.modelType === deletedPath) { st.kengine.modelType = ''; changed = true; }
    if (st.engine && deletedPath.indexOf('/anima-cpu') >= 0) {
      st.engine.animaReady = false; st.engine.animaAutoSelected = false;
      if (st.engine.backend === 'anima') st.engine.backend = 'local_dream';
      changed = true;
    }
    if (st.engine && deletedPath.indexOf('/winky/') >= 0) { st.engine.winkyPath = ''; changed = true; }
    if (changed) { try { NS.store.saveSettings(st); } catch (e) {} }
    try { autoDetectAll(settings(), false); } catch (e) {}
    if (S.view === 'engine') renderEngine();
    if (S.view === 'workbench') renderWorkbench();
  }
  // RN 侧物理删除完成并刷新本地模型缓存后回调，再重新识别/选中。
  window.__nsLocalFileDeleted = function (path) {
    refreshAfterModelUninstall(String(path || ''));
  };
  function uninstallLocalModelAsk(path, name, size) {
    if (!path) return;
    openOverlay(
      '<div class="grab"></div><h3>确认卸载模型？</h3>' +
      '<div style="font-size:13px;font-weight:650;margin-bottom:4px;word-break:break-all">' + esc(name || NS.fs.baseName(path)) + '</div>' +
      (size > 0 ? '<div class="muted" style="font-size:12px;margin-bottom:8px">预计释放空间：<b>' + esc(fmtBytes(size)) + '</b></div>' : '') +
      '<div class="muted" style="font-size:11px;word-break:break-all;background:var(--bg2);padding:8px 10px;border-radius:10px;margin-bottom:12px">' + esc(path) + '<br>卸载会删除本地模型文件，删除后如需使用要重新下载。</div>' +
      '<div class="actions"><button class="btn danger" data-act="uninstallLocalModelConfirm" data-path="' + esc(path) + '" data-name="' + esc(name || '') + '">确认卸载并删除</button></div>' +
      '<div class="muted" style="text-align:center;margin-top:10px">点空白处取消</div>'
    );
  }
  window.__nsUnzipDone = function (path, ok) {
    _unzipAsked.delete(path);
    if (ok) {
      NS.toast('模型已自动解压并识别');
      autoDetectAll(settings(), true);
    } else {
      NS.toast('模型解压失败，请重新下载 MNN 模型包');
    }
    if (S.view === 'engine') renderEngine();
    if (S.view === 'workbench') renderWorkbench();
  };
  function renderMnnDownloadCard(scan) {
    const hasRunnable = scan && scan.runnable.length;
    return '<div class="card" style="border-color:var(--acc)">' +
      '<div style="font-weight:700">⚡ 轻量选项：SD1.5 MNN 生图模型</div>' +
      '<div class="muted" style="font-size:11.5px;margin:6px 0 10px">' +
        (hasRunnable ? '已自动识别就绪模型，可直接在 APP 内生图。想换画风可再下一套，下载完自动解压、自动选中。'
          : '更快出图/更省电的轻量选择。点一下镜像直下，下载完自动解压、自动识别、自动选中，不用选文件夹。') +
      '</div>' +
      MNN_SD15_MODELS.map((m) => {
        const doneEntry = scan ? scan.runnable.find((x) => x.name.toLowerCase() === m.file.replace(/\.zip$/i, '').toLowerCase()) : null;
        const done = !!doneEntry;
        return '<div class="row" style="justify-content:space-between;align-items:center;gap:8px;padding:7px 0;border-top:1px solid var(--line)">' +
          '<div style="flex:1;min-width:0"><div style="font-size:12.5px;font-weight:600">' + esc(m.name) + ' <span class="muted" style="font-size:11px">' + esc(m.size) + '</span></div>' +
          '<div class="muted" style="font-size:11px">' + esc(m.desc) + '</div></div>' +
          (done ? '<span class="pill">已就绪</span><button class="btn danger sm" data-act="uninstallLocalModel" data-path="' + esc(doneEntry.path) + '" data-name="' + esc(doneEntry.name) + '" data-size="' + (Number(doneEntry.size) || 0) + '" style="flex-shrink:0">卸载模型</button>'
            : '<button class="btn primary sm" data-act="mnnDownload" data-file="' + esc(m.file) + '" style="flex-shrink:0">一键下载</button>') +
        '</div>';
      }).join('') + '</div>';
  }

  function renderAnimaCard(scan) {
    const aw = (scan && scan.anima) || scanAnimaWinky();
    const st = settings(); const eng = st.engine || {};
    const dl = S.animaDl;
    const totalSize = ANIMA_FILES.reduce((a, f) => a + f.size, 0);
    let html = '<div class="card" style="border-color:var(--acc)">' +
      '<div style="font-weight:700">🌸 Anima-cpu 整套（天玑主力 · 内置直跑）</div>' +
      '<div class="muted" style="font-size:11.5px;margin:6px 0 10px">' +
      (aw.animaReady
        ? '整套已就绪并自动选中，APP 内 CPU 直接生图，不用外部软件。512×512 约 4 步、512×768 约 8 步，CFG 1。'
        : 'Anima Turbo Q4 + Qwen3 文本编码器 + VAE/TAE 共约 ' + fmtBytes(totalSize) +
          '，镜像一键下载整套，下完自动识别选中。已就绪 ' + aw.animaHave.length + '/' + ANIMA_FILES.length + ' 个文件。') +
      '<br>Anima 为 CircleStone Labs 非商用许可，模型下载式安装、不打包进 APK。' +
      '</div>';
    ANIMA_FILES.forEach((f) => {
      const have = aw.animaHave.some((x) => x.save === f.save);
      html += '<div class="row" style="justify-content:space-between;align-items:center;gap:8px;padding:5px 0;border-top:1px solid var(--line)">' +
        '<div style="flex:1;min-width:0;font-size:12px">' + esc(f.name) +
        ' <span class="muted" style="font-size:11px">' + esc(fmtBytes(f.size)) + '</span></div>' +
        (have ? '<span class="pill">已就绪</span>' : '<span class="muted" style="font-size:11px">未下载</span>') +
        '</div>';
    });
    if (dl && dl.status === 'downloading') {
      const pct = dl.total > 0 ? Math.min(100, Math.round(dl.done * 100 / dl.total)) : 0;
      html += '<div style="margin-top:10px;font-size:12px">下载中 ' + esc(dl.name || '') +
        '（' + (dl.idx + 1) + '/' + dl.count + '）' + esc(fmtBytes(dl.done)) +
        (dl.total > 0 ? ' / ' + esc(fmtBytes(dl.total)) + ' (' + pct + '%)' : '') +
        (dl.speedMB > 0 ? ' · ' + dl.speedMB.toFixed(2) + ' MB/s' : '') + '</div>' +
        '<div class="gen-prog-track" style="margin-top:6px"><div class="gen-prog-fill" style="width:' + pct + '%"></div></div>';
    } else if (dl && dl.status === 'error') {
      html += '<div class="muted" style="margin-top:10px;color:var(--bad)">下载失败：' + esc(dl.error || '') + '，再点一键下载可断点续传。</div>';
    }
    html += '<div class="actions row" style="margin-top:10px;gap:8px;flex-wrap:wrap">';
    if (!aw.animaReady) {
      html += '<button class="btn primary sm" data-act="animaDownload">⚡ 一键下载 Anima-cpu 整套</button>';
    } else {
      html += (eng.backend === 'anima'
        ? '<span class="pill">当前生图引擎</span>'
        : '<button class="btn primary sm" data-act="switchImgBackend" data-kind="anima">设为生图引擎</button>') +
        '<button class="btn danger sm" data-act="uninstallLocalModel" data-path="' + esc(ANIMA_DIR) +
        '" data-name="Anima-cpu 整套模型" data-size="' + totalSize + '">卸载模型</button>';
    }
    html += '</div></div>';
    // WinkyUpscaler2
    html += '<div class="card">' +
      '<div style="font-weight:700">🔍 WinkyUpscaler2 ×4 放大（可选）</div>' +
      '<div class="muted" style="font-size:11.5px;margin:6px 0 10px">出图后 4 倍放大。默认关闭（放大更慢、图更大）；512 出图后放大效果最好。Apache-2.0，下载式安装。</div>';
    WINKY_MODELS.forEach((m) => {
      const hit = aw.winky[m.key];
      html += '<div class="row" style="justify-content:space-between;align-items:center;gap:8px;padding:7px 0;border-top:1px solid var(--line)">' +
        '<div style="flex:1;min-width:0"><div style="font-size:12.5px;font-weight:600">' + esc(m.name) + '</div>' +
        '<div class="muted" style="font-size:11px">' + esc(m.desc) + '</div></div>' +
        (hit
          ? '<span class="pill">已就绪</span><button class="btn danger sm" data-act="uninstallLocalModel" data-path="' +
            esc(hit.path) + '" data-name="' + esc(m.name) + '" data-size="' + (hit.size || m.size) + '">卸载模型</button>'
          : '<button class="btn primary sm" data-act="winkyDownload" data-key="' + m.key + '">一键下载</button>') +
        '</div>';
    });
    const winkyReady = !!(aw.winky.fast || aw.winky.detailed);
    html += '<label class="switch" style="margin:10px 0 4px"><input type="checkbox" id="winkyUpscaleToggle"' +
      (eng.winkyUpscale ? ' checked' : '') + (winkyReady ? '' : ' disabled') +
      '> 生图后自动 ×4 放大' + (winkyReady ? '' : '（先下载 Fast 版）') + '</label>' +
      '<label class="field" style="margin-top:6px">放大模型<select id="winkyModelSel">' +
      WINKY_MODELS.map((m) => '<option value="' + m.key + '"' +
        ((eng.winkyModel || 'fast') === m.key ? ' selected' : '') + '>' + esc(m.name) + '</option>').join('') +
      '</select></label></div>';
    return html;
  }
  // 顺序下载整套文件（原生下载器单任务），进度写 S.animaDl 并刷新引擎页
  function downloadFileChain(files, dir, stateKey, onAllDone) {
    let idx = 0;
    const next = () => {
      if (idx >= files.length) {
        S[stateKey] = { status: 'done', idx: files.length, count: files.length, done: 0, total: 0, speedMB: 0, name: '' };
        NS.setKeepScreenOn(false);
        const scan = autoDetectAll(settings(), true);
        if (S.view === 'engine') renderEngine();
        if (S.view === 'workbench') renderWorkbench();
        if (onAllDone) onAllDone(scan);
        return;
      }
      const f = files[idx];
      S[stateKey] = { status: 'downloading', idx, count: files.length, done: 0, total: f.size || 0, speedMB: 0, name: f.name || f.save };
      if (S.view === 'engine') renderEngine();
      if (S.view === 'workbench') renderWorkbench();
      NS.setKeepScreenOn(true);
      NS.downloader.start(f.url, dir + '/' + f.save, (ev) => {
        const cur = S[stateKey];
        if (!cur) return;
        if (ev.status === 'downloading') {
          cur.done = ev.done || cur.done;
          cur.total = ev.total || cur.total;
          cur.speedMB = ev.speedMB || 0;
          if (S.view === 'engine') renderEngine();
          if (S.view === 'workbench') {
            const pct = cur.total > 0 ? Math.min(100, Math.round(cur.done * 100 / cur.total)) : 0;
            const tEl = $(stateKey === 'winkyDl' ? 'wbWinkyDlText' : 'wbAnimaDlText');
            const fEl = $(stateKey === 'winkyDl' ? 'wbWinkyDlFill' : 'wbAnimaDlFill');
            if (tEl) tEl.textContent = '下载中 ' + (cur.name || '') +
              (cur.count > 1 ? '（' + (cur.idx + 1) + '/' + cur.count + '）' : '') +
              ' ' + fmtBytes(cur.done) + (cur.total > 0 ? ' / ' + fmtBytes(cur.total) + ' (' + pct + '%)' : '') +
              (cur.speedMB > 0 ? ' · ' + cur.speedMB.toFixed(2) + ' MB/s' : '');
            if (fEl) fEl.style.width = pct + '%';
          }
        } else if (ev.status === 'done') {
          idx += 1;
          next();
        } else {
          S[stateKey] = { status: 'error', idx, count: files.length, done: cur.done, total: cur.total,
            speedMB: 0, name: f.name || f.save, error: ev.error || ev.status || '下载失败' };
          NS.setKeepScreenOn(false);
          NS.toast('下载失败：' + (f.name || f.save));
          if (S.view === 'engine') renderEngine();
          if (S.view === 'workbench') renderWorkbench();
        }
      });
    };
    next();
  }

  function buildGroupedModelOptions(selectedVal, kcfg, showAll) {
    if (!showAll) {
      const local = scanDownloadedImageModels(kcfg);
      if (!local.length) {
        return { html: '<option value="">（未检测到已下载模型）</option>', count: 0 };
      }
      const map = {};
      local.forEach((it) => {
        if (!map[it.group]) map[it.group] = [];
        map[it.group].push(it);
      });
      const order = KENGINE_MODEL_GROUPS.map((g) => g.group).concat(['其他本地模型']);
      const html = order.filter((g) => map[g] && map[g].length).map((g) =>
        '<optgroup label="' + esc(g) + '">' +
          map[g].map((it) =>
            '<option value="' + esc(it.value) + '"' + (it.value === selectedVal ? ' selected' : '') + '>' + esc(it.label) + '</option>'
          ).join('') +
        '</optgroup>'
      ).join('');
      return { html, count: local.length };
    }
    const html = KENGINE_MODEL_GROUPS.map((g) =>
      '<optgroup label="' + esc(g.group) + '">' +
        g.items.map(([v, label]) =>
          '<option value="' + v + '"' + (v === selectedVal ? ' selected' : '') + '>' + esc(label) + '</option>'
        ).join('') +
      '</optgroup>'
    ).join('');
    return { html, count: KENGINE_MODELS.length };
  }

  const TEXT_ENGINE_PRESETS = [
    { key: 'deepseek', label: 'DeepSeek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', contextWindow: 64000, maxTokens: 4000 },
    { key: 'siliconflow', label: '硅基流动', name: '硅基流动', baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-72B-Instruct', contextWindow: 32000, maxTokens: 4000 },
    { key: 'openrouter', label: 'OpenRouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'google/gemini-2.5-pro', contextWindow: 128000, maxTokens: 4000 },
    { key: 'proxy', label: '中转 / 反重力代理', name: '中转代理', baseUrl: 'http://127.0.0.1:8045/v1', model: '', contextWindow: 128000, maxTokens: 4000 },
    { key: 'llamacpp', label: '本地 llama.cpp', name: '本地 llama.cpp', baseUrl: 'http://127.0.0.1:8080/v1', model: 'local-model', contextWindow: 16000, maxTokens: 2000 },
    { key: 'ollama', label: '本地 Ollama', name: '本地 Ollama', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b', contextWindow: 32000, maxTokens: 2000 },
  ];

  const REMOTE_IMG_PRESETS = [
    { key: 'sf_flux', label: '硅基流动 FLUX', baseUrl: 'https://api.siliconflow.cn/v1', model: 'black-forest-labs/FLUX.1-schnell' },
    { key: 'sf_kolors', label: '硅基流动 Kolors', baseUrl: 'https://api.siliconflow.cn/v1', model: 'Kwai-Kolors/Kolors' },
    { key: 'openai_proxy', label: 'OpenAI / 中转代理', baseUrl: 'https://api.openai.com/v1', model: 'gpt-image-1' },
  ];


  const CURATED_HUB_MODELS = [
    {
      id: 'Abiray/Huihui-Qwen3.5-9B-abliterated-GGUF',
      featured: true,
      summary: '9B 参数 · 中文理解与中译英出词极准 · Q4_K_M 仅 5.63 GB · 16GB 手机甜点 · 标准 ChatML · 低拒答',
    },
    {
      id: 'HauhauCS/Gemma4-12B-QAT-Uncensored-HauhauCS-Balanced',
      featured: true,
      summary: '12B 参数 · 官方 QAT 均衡去限制 · Q4_K_M 约 6.9 GB · 叙事文笔细腻 · 支持多模态视觉',
    },
    {
      id: 'culturerevolt/gemma-4-12b-heretic-abliterated-GGUF',
      featured: true,
      summary: '12B 参数 · Heretic 定向处理 + imatrix 校准量化 · 兼顾逻辑与创意写作 · 16GB 推荐 Q4_K_M / IQ4_XS',
    },
    {
      id: 'Abiray/Qwen3.5-9B-abliterated-GGUF',
      featured: true,
      summary: '9B 参数 · Hybrid DeltaNet 架构 · 最高 262K 长上下文 · 原生视觉理解 · 低拒答',
    },
    {
      id: 'Mungert/Qwen3-8B-abliterated-GGUF',
      featured: true,
      summary: '8B 参数 · 经典 Qwen3 中文底座 · 量化档位全 · 内存占用低、出词响应快',
    },
    {
      id: 'bartowski/Dolphin3.0-Llama3.1-8B-GGUF',
      featured: true,
      summary: '8B 参数 · 原生无拒答数据集全量微调（非事后动手术）· 英文提示词与指令遵循稳健',
    },
  ];

  function hubHost() {
    return 'https://hf-mirror.com';
  }

  function fmtBytes(n) {
    const v = Number(n) || 0;
    if (v <= 0) return '未知大小';
    if (v >= 1073741824) return (v / 1073741824).toFixed(2) + ' GB';
    return (v / 1048576).toFixed(1) + ' MB';
  }

  function describeHfModel(item) {
    if (item && item.summary) return item.summary;
    const id = String((item && (item.id || item.modelId)) || '');
    const low = id.toLowerCase();
    const tags = Array.isArray(item && item.tags) ? item.tags.map((t) => String(t).toLowerCase()) : [];
    const parts = [];

    const pm = id.match(/(\d+(?:\.\d+)?)\s*[bB](?![a-zA-Z])/);
    const paramNum = pm ? parseFloat(pm[1]) : 0;
    if (pm) parts.push(pm[1] + 'B 参数');

    if (low.includes('qwen')) parts.push('中文理解与中译英出词强');
    else if (low.includes('gemma')) parts.push('叙事细腻、中英综合均衡');
    else if (low.includes('dolphin')) parts.push('原生无拒答微调、指令遵循稳');
    else if (low.includes('hermes')) parts.push('中立对齐微调、擅长听从预设');
    else if (low.includes('nemo') || low.includes('mistral')) parts.push('长文与角色扮演语感好');
    else if (low.includes('deepseek')) parts.push('中文推理与逻辑强');
    else if (low.includes('llama')) parts.push('英文提示词与通用生态稳');

    if (low.includes('heretic')) parts.push('Heretic 定向减损去限制');
    else if (low.includes('abliterated') || low.includes('uncensored') || low.includes('obliterated')) parts.push('去限制/低拒答');
    if (low.includes('qat')) parts.push('QAT 量化损失小');
    if (low.includes('imatrix') || low.includes('-i1-')) parts.push('imatrix 校准保智商');
    if (low.includes('vl') || low.includes('vision') || tags.includes('image-text-to-text')) parts.push('支持识图多模态');

    if (paramNum > 0) {
      if (paramNum <= 9.5) parts.push('16GB 手机轻量流畅');
      else if (paramNum <= 14.5) parts.push('16GB 手机建议 Q4_K_M / IQ4_XS');
      else parts.push('体积较大，手机端建议低量化或谨慎运行');
    }
    if (item && item.downloads) {
      const dl = Number(item.downloads);
      parts.push('下载 ' + (dl >= 10000 ? (dl / 10000).toFixed(1) + '万' : dl));
    }
    return parts.join(' · ') || 'GGUF 量化模型，展开下方查看各量化档位体积与说明';
  }

  function describeQuantFile(filename) {
    const u = String(filename || '').toUpperCase();
    if (u.includes('MMPROJ')) return '视觉投影组件（如需识图再下）';
    if (u.includes('Q4_K_M')) return '推荐均衡（手机 16GB 首选）';
    if (u.includes('IQ4_XS') || u.includes('Q4_K_S')) return '省内存高性价比';
    if (u.includes('Q4_0')) return 'QAT 轻量高速';
    if (u.includes('Q5_K_M') || u.includes('Q5_K_S')) return '高精度（体积略大）';
    if (u.includes('Q6_K')) return '近无损画质/文笔';
    if (u.includes('Q8_0')) return '8-bit 高精度（内存占用大）';
    if (u.includes('Q3_') || u.includes('IQ3_')) return '极省内存（轻度损失）';
    if (u.includes('Q2_') || u.includes('IQ2_')) return '极限压缩（易降智，不推荐）';
    return 'GGUF 权重文件';
  }

  const HUB_CATEGORIES = [
    { key: 'all', label: '全部 GGUF', query: '', filter: '' },
    { key: 'zh', label: '中文 / 翻译', query: 'chinese', filter: '' },
    { key: 'chat', label: '写作 / 对话', query: '', filter: 'text-generation' },
    { key: 'vision', label: '识图多模态', query: '', filter: 'image-text-to-text' },
    { key: 'small', label: '轻量 ≤9B', query: '8B', filter: '' },
    { key: 'abliterated', label: '低拒答 / 微调', query: 'abliterated', filter: '' },
  ];

  const HUB_BASE_MODELS = [
    { key: 'all', label: '全部底座', civit: '', hf: '' },
    { key: 'Anima', label: 'Anima', civit: 'Anima', hf: 'Anima' },
    { key: 'FLUX.2 Klein', label: 'FLUX.2 Klein', civit: 'Flux.1 D', hf: 'FLUX.2 Klein' },
    { key: 'SDXL', label: 'SDXL', civit: 'SDXL 1.0', hf: 'SDXL' },
    { key: 'SD 1.5', label: 'SD 1.5', civit: 'SD 1.5', hf: 'SD1.5' },
    { key: 'MOSS-Image', label: 'MOSS-Image', civit: '', hf: 'MOSS-Image' },
  ];

  const CURATED_IMAGE_MODELS = [
    {
      source: 'huggingface', id: 'circlestone-labs/Anima', title: 'Anima',
      author: 'circlestone-labs', downloads: 0, likes: 0, base: 'Anima',
      desc: '二次元轻小说插画主力底座，画风干净、角色一致性强，适配大量 LoRA 扩展。',
    },
    {
      source: 'huggingface', id: 'black-forest-labs/FLUX.2-klein-4B', title: 'FLUX.2 Klein 4B',
      author: 'black-forest-labs', downloads: 0, likes: 0, base: 'FLUX.2 Klein',
      desc: '轻量高速写实/综合生图底座，英文长句提示词理解强，适合手机端快速出图。',
    },
    {
      source: 'huggingface', id: 'OpenMOSS-Team/MOSS-Image', title: 'MOSS-Image',
      author: 'OpenMOSS-Team', downloads: 0, likes: 0, base: 'MOSS-Image',
      desc: '支持中文与英文长自然语言描述，中文字渲染能力强（需 CFG≥3.0 负面词才生效）。',
    },
  ];


  // ---- 生图按机型推荐（与文本模型同一套设备档位） ----
  // 档位来自原生 deviceRules 分类（low/mid/high/flagship），经 llamaStatus
  // 桥注入；拿不到档位时按总内存兜底分档。
  function deviceTierInfo() {
    let tier = null; let ramGB = 0;
    try {
      const st = (NS.llama && NS.llama.status) ? NS.llama.status() : {};
      tier = st.deviceTier || null;
      const bytes = st.ramBytes || ((st.recommended && st.recommended.totalMB) ? st.recommended.totalMB * 1048576 : 0);
      if (bytes) ramGB = bytes / 1073741824;
    } catch (e) {}
    if (!tier) {
      if (ramGB >= 11) tier = 'flagship';
      else if (ramGB >= 7.5) tier = 'high';
      else if (ramGB >= 5.5) tier = 'mid';
      else if (ramGB > 0) tier = 'low';
      else tier = 'mid';
    }
    return { tier, ramGB };
  }
  const IMAGE_TIER_REC = {
    low: { label: '低配', engine: '内置生图 · SD 1.5 CPU', base: 'SD 1.5', model: 'SD 1.5 轻量底模', size: '512×512', why: '内存小先保证能出图，512 分辨率最稳；想要更好画质可用云端 API。' },
    mid: { label: '中配', engine: '内置生图 · SDXL MNN', base: 'SDXL', model: 'SDXL / Anima Turbo', size: '768×768', why: '中配跑 SDXL MNN 或 Anima Turbo 速度画质均衡。' },
    high: { label: '高配', engine: '内置生图 · SDXL / Kengine', base: 'Anima', model: 'Anima / FLUX.2 Klein 4B', size: '1024×1024', why: '高配可上 Anima 二次元主力底座或 FLUX.2 Klein 写实底座。' },
    flagship: { label: '旗舰', engine: 'Kengine · NPU', base: 'Anima', model: 'Anima Aesthetic / MOSS-Image / FLUX.2 Klein 4B', size: '1024×1024+', why: '旗舰内存充足，Anima 高画质版、MOSS-Image 中文渲染都可跑满。' },
  };
  // 芯片识别：Kengine 依赖骁龙 Hexagon NPU，天玑/麒麟/Exynos 等用不了，
  // 且 libkengine.so 未打包。非骁龙（含未识别）一律不推荐、不显示 Kengine。
  function chipInfo() {
    let soc = ''; let hw = ''; let chipset = '';
    try {
      const st = (NS.llama && NS.llama.status) ? NS.llama.status() : {};
      soc = String(st.socModel || ''); hw = String(st.hardware || ''); chipset = String(st.chipset || '');
    } catch (e) {}
    const raw = (soc + ' ' + hw + ' ' + chipset).trim();
    const up = raw.toUpperCase();
    let kind = 'unknown'; let label = raw || '未识别芯片';
    if (/SNAPDRAGON|骁龙/.test(up) || /^(SM|SDM|MSM|QCM|QRD)\d/.test(up) || /\bQCOM\b/.test(up)) {
      kind = 'snapdragon'; label = chipset || soc || '骁龙';
    } else if (/DIMENSITY|天玑/.test(up) || /^MT\d{4}/.test(up) || /\bMT\d{4}\b/.test(up)) {
      kind = 'dimensity'; label = chipset || ('天玑（' + soc + '）');
    } else if (/KIRIN|麒麟|HI\d{4}/.test(up)) { kind = 'kirin'; label = chipset || soc; }
    else if (/EXYNOS|S5E\d/.test(up)) { kind = 'exynos'; label = chipset || soc; }
    else if (/TENSOR|GS\d{3}/.test(up)) { kind = 'tensor'; label = chipset || soc; }
    return { kind, label, soc, hardware: hw, chipset, isSnapdragon: kind === 'snapdragon' };
  }
  function imageTierRec() {
    const info = deviceTierInfo();
    const rec = Object.assign({ tier: info.tier, ramGB: info.ramGB }, IMAGE_TIER_REC[info.tier] || IMAGE_TIER_REC.mid);
    const chip = chipInfo();
    rec.chip = chip;
    if (!chip.isSnapdragon) {
      // 非骁龙：去掉 Kengine，改推本机真能跑的内置 MNN/CPU 或云端
      if (info.tier === 'flagship' || info.tier === 'high' || info.tier === 'mid') {
        rec.engine = '内置 Anima-cpu（stable-diffusion.cpp）';
        rec.model = 'Anima Turbo Q4 + WinkyUpscaler2 ×4（可选）';
        rec.size = '512×768';
        rec.why = '本机芯片 ' + chip.label + ' 无骁龙 Hexagon NPU，Kengine 用不了；Anima-cpu 是 GGUF 量化版，天玑 CPU 可直接跑（下方一键下载整套约 2.0GB）。SD1.5 MNN 保留为更快出图的轻量选项。';
      }
    }
    return rec;
  }
  function renderImageTierRecCard() {
    const rec = imageTierRec();
    const ramTxt = rec.ramGB ? (' · 约 ' + rec.ramGB.toFixed(0) + 'GB 内存') : '';
    return '<div class="card" style="border-color:var(--acc)">' +
      '<div class="row" style="align-items:center;gap:8px">' +
        '<div style="flex:1;font-weight:700">📱 本机推荐生图</div>' +
        '<span class="pill" style="background:var(--acc);color:#fff">推荐 · ' + esc(rec.label) + '档</span>' +
      '</div>' +
      '<div class="sub" style="margin-top:6px">检测档位：' + esc(rec.label) + '（' + esc(rec.tier) + '）' + esc(ramTxt) + (rec.chip ? ' · 芯片 ' + esc(rec.chip.label) : '') + '</div>' +
      '<div style="margin-top:6px;font-size:13px">引擎：<strong>' + esc(rec.engine) + '</strong><br>底模：<strong>' + esc(rec.model) + '</strong> · 建议分辨率 ' + esc(rec.size) + '</div>' +
      '<div class="muted" style="font-size:11.5px;margin-top:6px">' + esc(rec.why) + '</div>' +
      '<div class="actions row" style="margin-top:10px">' +
        (rec.chip && !rec.chip.isSnapdragon
          ? '<button class="btn primary sm" data-act="animaDownload">🌸 一键下载 Anima-cpu 整套</button>'
          : '<button class="btn primary sm" data-act="hubJumpImage">🎨 去下载推荐底模</button>') +
      '</div>' +
    '</div>';
  }

  function detectCurrentImageBase() {
    const st = settings() || {};
    const eng = st.engine || {};
    const raw = String((eng.kengine && eng.kengine.modelType) || (eng.localDream && eng.localDream.model) || '').toLowerCase();
    if (raw.includes('anima')) return 'Anima';
    if (raw.includes('flux') || raw.includes('klein')) return 'FLUX.2 Klein';
    if (raw.includes('moss')) return 'MOSS-Image';
    if (raw.includes('xl') || raw.includes('sdxl')) return 'SDXL';
    if (raw.includes('1.5') || raw.includes('sd15')) return 'SD 1.5';
    return 'Anima';
  }

  function hubDestDir() {
    if (S.hubMode === 'lora') return '/sdcard/NovelStudio/models/loras';
    if (S.hubMode === 'image') return '/sdcard/NovelStudio/models/image';
    return '/sdcard/NovelStudio/models';
  }

  function hubApiHost() {
    // HF 搜索/详情/下载统一走国内镜像；原生下载器再按
    // hf-mirror → ModelScope → huggingface.co 顺序回退。
    return 'https://hf-mirror.com';
  }

  function fmtCountShort(n) {
    n = Number(n) || 0;
    if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + '万';
    if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(n);
  }

  function stripHtmlAndMd(raw) {
    if (!raw) return '';
    let s = String(raw);
    // Remove YAML frontmatter
    s = s.replace(/^---[\s\S]*?---\s*/m, '');
    // Strip script/style
    s = s.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '');
    // Line breaks for block tags
    s = s.replace(/<(br|\/p|\/div|\/li|\/h[1-6])[^>]*>/gi, '\n');
    s = s.replace(/<[^>]+>/g, '');
    // Basic HTML entities
    s = s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
    // Remove markdown image tags and simplify links
    s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, '');
    s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
    s = s.replace(/```[\s\S]*?```/g, '');
    s = s.replace(/#+\s*/g, '');
    s = s.replace(/\*\*([^*]+)\*\*/g, '$1');
    s = s.replace(/\*([^*\n]+)\*/g, '$1');
    s = s.replace(/`([^`]+)`/g, '$1');
    s = s.replace(/\n{3,}/g, '\n\n').trim();
    if (s.length > 1800) s = s.slice(0, 1800) + '…';
    return s;
  }

  function guessBaseTag(item) {
    if (item && item.base) return item.base;
    const hay = ((item && (item.title || item.id || item.modelId || '')) + ' ' + ((item && item.tags) ? item.tags.join(' ') : '')).toLowerCase();
    if (hay.includes('anima')) return 'Anima';
    if (hay.includes('flux') || hay.includes('klein')) return 'FLUX.2 Klein';
    if (hay.includes('moss')) return 'MOSS-Image';
    if (hay.includes('sdxl') || hay.includes('illustrious') || hay.includes('pony')) return 'SDXL';
    if (hay.includes('sd 1.5') || hay.includes('sd1.5') || hay.includes('sd15')) return 'SD 1.5';
    if (S.hubMode === 'text') return 'GGUF';
    return S.hubMode === 'lora' ? 'LoRA' : '底模';
  }

  function normalizeHubItem(raw, source) {
    if (source === 'civitai') {
      const vers = Array.isArray(raw.modelVersions) ? raw.modelVersions : [];
      const firstVer = vers[0] || {};
      const imgs = Array.isArray(firstVer.images) ? firstVer.images : [];
      const cover = imgs[0] && imgs[0].url ? imgs[0].url : '';
      return {
        source: 'civitai',
        id: String(raw.id || ''),
        title: raw.name || ('Model #' + raw.id),
        author: (raw.creator && raw.creator.username) || '未知作者',
        downloads: (raw.stats && raw.stats.downloadCount) || 0,
        likes: (raw.stats && raw.stats.thumbsUpCount) || 0,
        base: firstVer.baseModel || (S.hubMode === 'lora' ? 'LoRA' : '底模'),
        desc: stripHtmlAndMd(raw.description || '').slice(0, 120),
        thumb: cover,
        images: imgs.slice(0, 6).map((x) => x.url).filter(Boolean),
        notes: stripHtmlAndMd(raw.description || ''),
        triggers: Array.isArray(firstVer.trainedWords) ? firstVer.trainedWords : [],
        files: vers.slice(0, 3).reduce((acc, v) => {
          (v.files || []).forEach((f) => {
            if (!f || !f.downloadUrl) return;
            acc.push({
              name: f.name || (v.name + '.safetensors'),
              size: (f.sizeKB || 0) * 1024,
              url: f.downloadUrl,
              hint: v.name ? (v.name + (v.baseModel ? ' · ' + v.baseModel : '')) : (f.type || '权重文件'),
            });
          });
          return acc;
        }, []),
        pageUrl: 'https://civitai.com/models/' + raw.id,
      };
    }
    const repoId = raw.id || raw.modelId || '';
    const parts = repoId.split('/');
    return {
      source: 'huggingface',
      id: repoId,
      title: parts.length > 1 ? parts.slice(1).join('/') : repoId,
      author: parts.length > 1 ? parts[0] : (raw.author || '社区'),
      downloads: raw.downloads || 0,
      likes: raw.likes || 0,
      base: guessBaseTag(raw),
      desc: raw.desc || (S.hubMode === 'text' ? describeHfModel(raw) : ((raw.tags || []).slice(0, 4).join(' · '))),
      thumb: raw.thumb || '',
      images: [],
      notes: '',
      triggers: [],
      files: [],
      pageUrl: hubApiHost() + '/' + repoId,
      tags: raw.tags || [],
    };
  }

  function extractFilenameFromUrl(url) {
    try {
      const clean = String(url || '').split('?')[0].split('#')[0];
      const raw = clean.split('/').pop() || '';
      const decoded = decodeURIComponent(raw).replace(/[^\w.\-+()]/g, '_');
      if (decoded && /\.[a-z0-9]{2,12}$/i.test(decoded)) return decoded;
    } catch (_) {}
    return (S.hubMode === 'lora' ? 'lora_' : 'model_') + Date.now() + (S.hubMode === 'text' ? '.gguf' : '.safetensors');
  }

  function isLocalFilePresent(fname) {
    if (!NS.downloader) return false;
    const dirs = [hubDestDir(), '/sdcard/NovelStudio/models', '/sdcard/NovelStudio/models/image', '/sdcard/NovelStudio/models/loras'];
    for (let i = 0; i < dirs.length; i++) {
      const list = NS.downloader.listModels(dirs[i]) || [];
      if (list.some((x) => x.name === fname && !x.isPart)) return true;
    }
    return false;
  }

  function startHubDownloadUrl(url, fname, customDir) {
    if (S.hubDl && S.hubDl.status === 'downloading') {
      NS.toast('已有模型正在下载，请先暂停或等待完成');
      return;
    }
    const dir = customDir || hubDestDir();
    const safeName = String(fname || 'model').split('/').pop().replace(/[\\/:*?"<>|]/g, '_');
    // 官方 HF 直链也改走镜像，才能触发原生层的 ModelScope 回退；
    // 去掉 ?download=true，避免回退拼 ModelScope URL 时带上多余 query。
    let dlUrl = String(url || '');
    dlUrl = dlUrl.replace(/^https:\/\/huggingface\.co\//i, 'https://hf-mirror.com/');
    if (/^https:\/\/(hf-mirror\.com|modelscope\.cn)\//i.test(dlUrl)) {
      dlUrl = dlUrl.replace(/([?&])download=true(&|$)/i, (m, a, b) => (b === '&' ? a : '')).replace(/[?&]$/, '');
    }
    const destPath = dir + '/' + safeName;
    S.hubDl = { id: '', filename: safeName, path: destPath, done: 0, total: 0, speedMB: 0, status: 'downloading', error: '' };
    NS.setKeepScreenOn(true);
    const id = NS.downloader.start(dlUrl, destPath, (ev) => {
      if (!S.hubDl) return;
      S.hubDl.done = ev.done || S.hubDl.done;
      S.hubDl.total = ev.total || S.hubDl.total;
      S.hubDl.speedMB = ev.speedMB || 0;
      S.hubDl.status = ev.status || 'downloading';
      S.hubDl.error = ev.error || '';
      const txtEl = $('hubDlText');
      const barEl = $('hubDlBar');
      if (txtEl && barEl && S.hubDl.status === 'downloading') {
        const pct = S.hubDl.total > 0 ? Math.min(100, Math.round((S.hubDl.done / S.hubDl.total) * 100)) : 0;
        txtEl.textContent = '下载中 ' + fmtBytes(S.hubDl.done) + (S.hubDl.total > 0 ? ' / ' + fmtBytes(S.hubDl.total) + ' (' + pct + '%)' : '') + (S.hubDl.speedMB > 0 ? ' · ' + S.hubDl.speedMB.toFixed(2) + ' MB/s' : '');
        barEl.style.width = pct + '%';
      } else {
        if (S.hubDl.status !== 'downloading') NS.setKeepScreenOn(false);
        if (S.hubDl.status === 'done') {
          NS.toast('下载完成：' + safeName);
          const scan = autoDetectAll(settings(), true);
          if (/\.gguf$/i.test(safeName)) NS.toast('文本模型已自动选中：' + safeName);
          else if (/\.zip$/i.test(safeName) && scan.runnable.length) NS.toast('生图模型已自动识别并选中，可直接生图');
          else if (/\.(safetensors|ckpt|pt)$/i.test(safeName) && !chipInfo().isSnapdragon) NS.toast('注意：safetensors 本机跑不了（需骁龙 Kengine 或云端），天玑请下 SD1.5 MNN');
        }
        if (S.view === 'engine') renderEngine();
        if (S.view === 'workbench') renderWorkbench();
      }
    });
    S.hubDl.id = id;
    if (S.view === 'workbench') renderWorkbench(); else renderEngine();
  }

  const HUB_TRANS_LS_KEY = 'ns_hub_trans_cache_v3';

  function loadHubTransCache() {
    if (S.hubDetailTransCache && Object.keys(S.hubDetailTransCache).length) return S.hubDetailTransCache;
    try {
      const raw = localStorage.getItem(HUB_TRANS_LS_KEY);
      S.hubDetailTransCache = raw ? (JSON.parse(raw) || {}) : {};
    } catch (_) {
      S.hubDetailTransCache = {};
    }
    return S.hubDetailTransCache;
  }

  function saveHubTransCacheEntry(key, val) {
    const cache = loadHubTransCache();
    cache[key] = val;
    const keys = Object.keys(cache);
    if (keys.length > 60) {
      keys.slice(0, keys.length - 60).forEach((k) => delete cache[k]);
    }
    try { localStorage.setItem(HUB_TRANS_LS_KEY, JSON.stringify(cache)); } catch (_) {}
  }

  function firstResolved(promises) {
    return new Promise((resolve, reject) => {
      let failed = 0;
      const errs = [];
      const total = promises.length;
      if (!total) { reject(new Error('无可用翻译源')); return; }
      promises.forEach((p, idx) => {
        Promise.resolve(p).then(resolve, (e) => {
          errs[idx] = (e && e.message) ? e.message : String(e);
          failed++;
          if (failed === total) reject(new Error(errs.join(' / ')));
        });
      });
    });
  }

  function withTimeout(promise, ms, tag) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(tag + ' 超时')), ms);
      Promise.resolve(promise).then(
        (v) => { clearTimeout(timer); resolve(v); },
        (e) => { clearTimeout(timer); reject(e); }
      );
    });
  }

  function translateChunkRace(chunk) {
    const reqMyMemory = withTimeout((async () => {
      const u = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(chunk) + '&langpair=en|zh-CN';
      const r = await NS.http.request('GET', u, { Accept: 'application/json' });
      if (r.status < 200 || r.status >= 300) throw new Error('MyMemory HTTP ' + r.status);
      const j = JSON.parse(r.body || '{}');
      const t = j && j.responseData && j.responseData.translatedText;
      if (!t || typeof t !== 'string' || /MYMEMORY WARNING/i.test(t)) throw new Error('MyMemory 空/限流');
      return t;
    })(), 4500, 'MyMemory');

    const reqGoogle = withTimeout((async () => {
      const u = 'https://translate.googleapis.com/translate_a/single?client=dict-chrome-ex&sl=auto&tl=zh-CN&dt=t&q=' + encodeURIComponent(chunk);
      const r = await NS.http.request('GET', u, { Accept: 'application/json' });
      if (r.status < 200 || r.status >= 300) throw new Error('Google HTTP ' + r.status);
      const j = JSON.parse(r.body || '[]');
      const t = Array.isArray(j[0]) ? j[0].map((s) => (s && s[0]) || '').join('') : '';
      if (!t) throw new Error('Google 空');
      return t;
    })(), 3500, 'Google');

    const reqLingva1 = withTimeout((async () => {
      const u = 'https://lingva.ml/api/v1/auto/zh/' + encodeURIComponent(chunk);
      const r = await NS.http.request('GET', u, { Accept: 'application/json' });
      if (r.status < 200 || r.status >= 300) throw new Error('Lingva1 HTTP ' + r.status);
      const j = JSON.parse(r.body || '{}');
      if (!j || !j.translation) throw new Error('Lingva1 空');
      return j.translation;
    })(), 4500, 'Lingva1');

    const reqLingva2 = withTimeout((async () => {
      const u = 'https://lingva.garudalinux.org/api/v1/auto/zh/' + encodeURIComponent(chunk);
      const r = await NS.http.request('GET', u, { Accept: 'application/json' });
      if (r.status < 200 || r.status >= 300) throw new Error('Lingva2 HTTP ' + r.status);
      const j = JSON.parse(r.body || '{}');
      if (!j || !j.translation) throw new Error('Lingva2 空');
      return j.translation;
    })(), 4500, 'Lingva2');

    // 四路同时竞速：谁最先返回有效中文就用谁！
    return firstResolved([reqGoogle, reqMyMemory, reqLingva1, reqLingva2]);
  }

  function polishAiTransTerms(zh) {
    return String(zh || '')
      .replace(/抱着抱着的/g, 'Hugging Face 上的 ')
      .replace(/拥抱面/g, 'Hugging Face')
      .replace(/我的助推器/g, '我的 Boosty 赞助')
      .replace(/主发起人/g, '主赞助方')
      .replace(/提示指南/g, '提示词指南')
      .replace(/我已经包裹了这章/g, '我总算把这一阶段收尾了')
      .replace(/财务意味着/g, '资金支持来')
      .replace(/在Civitai发布/g, '在 CivitAI 发布')
      .replace(/广告商|adeptailer/gi, 'ADetailer');
  }

  async function translateNotesWithLlm(text) {
    const sysPrompt = '你是一名精通 AI 绘画与开源大模型的专业译者。请把下面的英文模型说明翻译成自然流畅的简体中文。要求：\n1. 严格保留原有换行、列表符号和 Markdown 表格结构；\n2. 保留模型名、触发词和专业术语（如 Hugging Face、CivitAI、Boosty、SDXL、LoRA、CFG、Sampler、ADetailer、DPM++ 等），不要硬译成奇怪词；\n3. 只输出译文正文，不要加开场白、解释或总结。';
    // 1A. 优先用已配置的远程/外部 OpenAI 兼容文本模型接口
    const st = (typeof settings === 'function' ? settings() : null) || S.settings || {};
    const cfg = (st.textBackends || []).find((b) => b && b.name === st.defaultTextBackend && b.baseUrl)
      || (st.textBackends || []).find((b) => b && b.baseUrl);
    if (cfg && NS.textBackend && NS.textBackend.create) {
      try {
        const be = NS.textBackend.create(cfg);
        const out = await withTimeout(
          be.chat(
            [{ role: 'system', content: sysPrompt }, { role: 'user', content: text }],
            { temperature: 0.2, maxTokens: 1600 }
          ),
          18000,
          'LLM'
        );
        const clean = String(out || '').replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/i, '').trim();
        if (clean) return clean;
      } catch (_) {}
    }
    // 1B. 其次尝试当前已加载的内置 llama.cpp 模型
    if (NS.llama && NS.llama.status && NS.llama.complete) {
      try {
        const ls = NS.llama.status();
        if (ls && ls.running) {
          const prompt = sysPrompt + '\n\n原文：\n' + text + '\n\n译文：';
          const res = await withTimeout(
            NS.llama.complete({ prompt, maxTokens: 1200, temperature: 0.2 }),
            25000,
            'LocalLlama'
          );
          const clean = String((res && res.text) || '').trim();
          if (clean) return clean;
        }
      } catch (_) {}
    }
    return '';
  }

  async function translateNotesToZh(rawText) {
    const text = String(rawText || '').slice(0, 2400).trim();
    if (!text) return '';
    // 1. 最优先：文本大模型精翻（已配置 API 或已加载的内置 llama.cpp）
    try {
      const llmZh = await translateNotesWithLlm(text);
      if (llmZh) {
        S.hubDetailTransEngine = 'llm';
        return llmZh;
      }
    } catch (_) {}
    // 2. 其次：四路并行在线竞速（译文质量高于 30MB 离线包）
    try {
      const chunks = [];
      let cur = '';
      text.split('\n').forEach((line) => {
        const cleanLine = line.trim();
        if (!cleanLine) {
          if (cur) { chunks.push(cur); cur = ''; }
          return;
        }
        if (cleanLine.length > 420) {
          if (cur) { chunks.push(cur); cur = ''; }
          for (let k = 0; k < cleanLine.length; k += 400) {
            chunks.push(cleanLine.slice(k, k + 400));
          }
          return;
        }
        if ((cur + ' ' + cleanLine).length > 420 && cur) {
          chunks.push(cur);
          cur = cleanLine;
        } else {
          cur = cur ? (cur + '\n' + cleanLine) : cleanLine;
        }
      });
      if (cur) chunks.push(cur);
      const out = await Promise.all(chunks.map((c) => translateChunkRace(c)));
      const joined = out.join('\n\n').trim();
      if (joined) {
        S.hubDetailTransEngine = 'online';
        return polishAiTransTerms(joined);
      }
    } catch (_) {}
    // 3. 最终兜底：Google ML Kit 端侧离线包 + AI 术语润色（断网或在线全失败时保证有译文）
    if (NS.mlkit && NS.mlkit.available && NS.mlkit.available()) {
      const res = await NS.mlkit.translate(text);
      if (res && res.text && String(res.text).trim()) {
        S.hubDetailTransEngine = 'mlkit';
        return polishAiTransTerms(String(res.text).trim());
      }
    }
    throw new Error('所有翻译通道均不可用');
  }

  async function triggerHubNotesTranslate(forceShow) {
    if (!S.hubDetailItem || !S.hubDetailNotes) return;
    const cacheKey = S.hubDetailItem.source + ':' + S.hubDetailItem.id;
    const cache = loadHubTransCache();
    if (!forceShow && S.hubDetailShowTrans && S.hubDetailTrans) {
      S.hubDetailShowTrans = false;
      renderEngine();
      return;
    }
    if (cache[cacheKey]) {
      S.hubDetailTrans = cache[cacheKey];
      S.hubDetailShowTrans = true;
      renderEngine();
      return;
    }
    if (S.hubDetailTransLoading) return;
    S.hubDetailTransLoading = true;
    renderEngine();
    try {
      const zh = await translateNotesToZh(S.hubDetailNotes);
      if (!zh) throw new Error('返回译文为空');
      saveHubTransCacheEntry(cacheKey, zh);
      S.hubDetailTrans = zh;
      S.hubDetailShowTrans = true;
    } catch (e) {
      NS.toast('翻译失败：' + ((e && e.message) ? e.message : String(e)));
    } finally {
      S.hubDetailTransLoading = false;
      if (S.view === 'engine' && S.modelTab === 'hub' && S.hubDetailItem) renderEngine();
    }
  }

  async function loadHubDetail(item) {
    S.hubDetailItem = item;
    S.hubDetailError = '';
    const cacheKey = item.source + ':' + item.id;
    S.hubDetailTrans = loadHubTransCache()[cacheKey] || '';
    S.hubDetailShowTrans = false;
    S.hubDetailTransLoading = false;
    if (S.hubDetailCache[cacheKey]) {
      const c = S.hubDetailCache[cacheKey];
      S.hubDetailFiles = c.files;
      S.hubDetailNotes = c.notes;
      S.hubDetailImages = c.images;
      S.hubDetailTriggers = c.triggers;
      S.hubDetailLoading = false;
      renderEngine();
      if (S.settings && S.settings.hubAutoTranslate && S.hubDetailNotes) triggerHubNotesTranslate(true);
      return;
    }
    if (item.source === 'civitai') {
      S.hubDetailFiles = item.files || [];
      S.hubDetailNotes = item.notes || '';
      S.hubDetailImages = item.images || [];
      S.hubDetailTriggers = item.triggers || [];
      S.hubDetailCache[cacheKey] = {
        files: S.hubDetailFiles,
        notes: S.hubDetailNotes,
        images: S.hubDetailImages,
        triggers: S.hubDetailTriggers,
      };
      S.hubDetailLoading = false;
      renderEngine();
      if (S.settings && S.settings.hubAutoTranslate && S.hubDetailNotes) triggerHubNotesTranslate(true);
      return;
    }
    S.hubDetailLoading = true;
    S.hubDetailFiles = [];
    S.hubDetailNotes = '';
    S.hubDetailImages = [];
    S.hubDetailTriggers = [];
    renderEngine();
    try {
      const host = hubApiHost();
      const treeUrl = host + '/api/models/' + item.id + '/tree/main?recursive=true';
      const readmeUrl = host + '/' + item.id + '/raw/main/README.md';
      const [treeRes, rmRes] = await Promise.all([
        NS.http.request('GET', treeUrl, { Accept: 'application/json' }),
        NS.http.request('GET', readmeUrl, { Accept: 'text/plain' }).catch(() => ({ status: 0, body: '' })),
      ]);
      if (treeRes.status < 200 || treeRes.status >= 300) throw new Error('HTTP ' + treeRes.status);
      const raw = JSON.parse(treeRes.body || '[]');
      const arr = Array.isArray(raw) ? raw : [];
      const extRe = S.hubMode === 'text' ? /\.(gguf)$/i : /\.(safetensors|ckpt|pt|pth|bin|gguf|onnx)$/i;
      const files = arr
        .filter((x) => x && x.type === 'file' && extRe.test(x.path || ''))
        .map((x) => {
          const relPath = String(x.path);
          const name = relPath.split('/').pop();
          const subDir = relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : '';
          return {
            path: relPath,
            name,
            size: (x.lfs && x.lfs.size) || x.size || 0,
            // 镜像直下（无 query，原生层可拼 ModelScope 回退地址）
            url: host + '/' + item.id + '/resolve/main/' + relPath.split('/').map(encodeURIComponent).join('/'),
            hint: (subDir ? subDir + ' · ' : '') + (S.hubMode === 'text' ? describeQuantFile(name) : (item.base || '权重文件')),
          };
        })
        .sort((a, b) => {
          // 子目录权重（如 Anima 的 split_files/diffusion_models）按路径排，
          // 底模在前、text_encoders/vae 随后；根目录文件仍按大小排量化档位。
          const aSub = a.path.includes('/'), bSub = b.path.includes('/');
          if (aSub || bSub) return a.path.localeCompare(b.path);
          return a.size - b.size;
        });
      const imgs = arr
        .filter((x) => x && x.type === 'file' && /\.(png|jpe?g|webp)$/i.test(x.path || ''))
        .sort((a, b) => String(a.path).split('/').length - String(b.path).split('/').length || String(a.path).localeCompare(String(b.path)))
        .slice(0, 6)
        .map((x) => host + '/' + item.id + '/resolve/main/' + String(x.path).split('/').map(encodeURIComponent).join('/'));
      const notes = (rmRes && rmRes.status >= 200 && rmRes.status < 300) ? stripHtmlAndMd(rmRes.body || '') : '';
      S.hubDetailFiles = files;
      S.hubDetailImages = imgs;
      S.hubDetailNotes = notes;
      S.hubDetailTriggers = [];
      S.hubDetailCache[cacheKey] = { files, images: imgs, notes, triggers: [] };
    } catch (e) {
      S.hubDetailError = (e && e.message) ? e.message : String(e);
    } finally {
      S.hubDetailLoading = false;
      renderEngine();
      if (S.settings && S.settings.hubAutoTranslate && S.hubDetailNotes) triggerHubNotesTranslate(true);
    }
  }

  function renderHubDlBanner() {
    const dl = S.hubDl;
    if (!dl) return '';
    const pct = dl.total > 0 ? Math.min(100, Math.round((dl.done / dl.total) * 100)) : 0;
    const statusText = dl.status === 'downloading'
      ? ('下载中 ' + fmtBytes(dl.done) + (dl.total > 0 ? ' / ' + fmtBytes(dl.total) + ' (' + pct + '%)' : '') + (dl.speedMB > 0 ? ' · ' + dl.speedMB.toFixed(2) + ' MB/s' : ''))
      : (dl.status === 'done' ? '✅ 下载完成：' + dl.path : (dl.status === 'aborted' ? '⏸ 已暂停（保留断点，可再次点下载续传）' : '❌ 失败：' + (dl.error || '网络异常')));
    return '<div class="card" id="hubDlCard" style="border-color:var(--acc);padding:11px 12px;margin:0">' +
      '<div class="row" style="justify-content:space-between;align-items:center;margin-bottom:5px">' +
        '<div style="font-weight:650;font-size:12.5px;word-break:break-all">' + esc(dl.filename) + '</div>' +
        (dl.status === 'downloading'
          ? '<button class="btn danger sm" data-act="hubCancelDl">暂停</button>'
          : '<button class="btn ghost sm" data-act="hubDismissDl">关闭</button>') +
      '</div>' +
      '<div id="hubDlText" class="muted" style="font-size:11.5px;margin-bottom:6px">' + esc(statusText) + '</div>' +
      '<div style="height:6px;border-radius:999px;background:var(--bg3);overflow:hidden">' +
        '<div id="hubDlBar" style="height:100%;width:' + pct + '%;background:var(--acc);transition:width .25s ease"></div>' +
      '</div>' +
    '</div>';
  }


  function renderHubNotesHtml(rawText) {
    const src = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const lines = src.split('\n');
    const parts = [];
    const isTableSep = (s) => /^[\s|:-]+$/.test(s) && s.indexOf('|') >= 0 && s.indexOf('-') >= 0;
    const splitRow = (s) => {
      let t = s.trim();
      if (t.startsWith('|')) t = t.slice(1);
      if (t.endsWith('|')) t = t.slice(0, -1);
      return t.split('|').map((c) => c.trim());
    };
    const isTableRow = (s) => {
      const t = s.trim();
      return t.indexOf('|') >= 0 && (t.match(/\|/g) || []).length >= 2;
    };

    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();
      if (!trimmed) {
        if (parts.length && parts[parts.length - 1] !== '<div class="hub-note-gap"></div>') {
          parts.push('<div class="hub-note-gap"></div>');
        }
        i++;
        continue;
      }
      // Markdown 表格块
      if (isTableRow(trimmed)) {
        const tblLines = [];
        while (i < lines.length && isTableRow(lines[i].trim())) {
          tblLines.push(lines[i].trim());
          i++;
        }
        const rows = tblLines.filter((r) => !isTableSep(r)).map(splitRow);
        if (rows.length) {
          const hasSep = tblLines.length > 1 && isTableSep(tblLines[1]);
          let th = '<div class="hub-md-table-wrap"><table class="hub-md-table">';
          let bodyStart = 0;
          if (hasSep) {
            th += '<thead><tr>' + rows[0].map((c) => '<th>' + esc(c) + '</th>').join('') + '</tr></thead>';
            bodyStart = 1;
          }
          th += '<tbody>';
          for (let r = bodyStart; r < rows.length; r++) {
            th += '<tr>' + rows[r].map((c) => '<td>' + esc(c) + '</td>').join('') + '</tr>';
          }
          th += '</tbody></table></div>';
          parts.push(th);
          continue;
        }
      }
      // 跳过孤立的表格分隔线
      if (isTableSep(trimmed)) {
        i++;
        continue;
      }
      // 标题行
      const hm = trimmed.match(/^#{1,4}\s+(.+)$/);
      if (hm) {
        parts.push('<div class="hub-note-h">' + esc(hm[1]) + '</div>');
        i++;
        continue;
      }
      // 列表项
      const lm = line.match(/^(\s*)(?:[-*•]|\d+[.)])\s+(.+)$/);
      if (lm) {
        const lvl = Math.min(2, Math.floor((lm[1] || '').length / 2));
        parts.push('<div class="hub-note-bullet" style="padding-left:' + (10 + lvl * 12) + 'px">' + esc(lm[2]) + '</div>');
        i++;
        continue;
      }
      parts.push('<div class="hub-note-line">' + esc(trimmed) + '</div>');
      i++;
    }
    return parts.join('');
  }

  function renderHubDetailView() {
    const it = S.hubDetailItem;
    const srcLabel = it.source === 'civitai' ? 'CivitAI' : 'HF 国内镜像';
    let html = '<div class="hub-shell">';
    html += renderHubDlBanner();

    // 顶部返回 + 标题
    html += '<div class="card" style="padding:12px">' +
      '<div class="hub-detail-head">' +
        '<button class="hub-detail-back" data-act="hubCloseDetail" title="返回列表">‹</button>' +
        '<div style="flex:1;min-width:0">' +
          '<div style="font-size:15.5px;font-weight:750;word-break:break-word;line-height:1.25">' + esc(it.title) + '</div>' +
          '<div class="muted" style="font-size:11.5px;margin-top:4px">作者 ' + esc(it.author) + ' · ' + esc(fmtCountShort(it.downloads)) + ' 次下载' + (it.likes ? (' · ❤️ ' + esc(fmtCountShort(it.likes))) : '') + '</div>' +
          '<div class="row" style="gap:6px;margin-top:8px;align-items:center;flex-wrap:wrap">' +
            '<span class="hub-base-tag">' + esc(it.base || guessBaseTag(it)) + '</span>' +
            '<span class="pill" style="font-size:10.5px">' + esc(srcLabel) + '</span>' +
            '<button class="btn ghost sm" data-act="hubOpenDetailPage" style="padding:3px 10px;font-size:11.5px">🌐 打开原页面</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';

    // 样图画廊
    const imgs = S.hubDetailImages || [];
    if (imgs.length) {
      html += '<div class="h2" style="margin:4px 0 0">作者样图（横滑浏览）</div>' +
        '<div class="hub-gallery">' +
          imgs.map((u) => '<img class="hub-gallery-img" src="' + esc(u) + '" loading="lazy" alt="样图" onerror="this.style.opacity=0.25">').join('') +
        '</div>';
    } else if (!S.hubDetailLoading && (S.hubMode === 'lora' || S.hubMode === 'image')) {
      html += '<div class="card muted" style="font-size:12px;padding:10px 12px;margin:0">该仓库暂未附带公开样图，可切换 CivitAI 源或点「打开原页面」查看。</div>';
    }

    // 触发词 chips（CivitAI LoRA 专属）
    const triggers = S.hubDetailTriggers || [];
    if (triggers.length) {
      html += '<div class="h2" style="margin:4px 0 0">推荐触发词（点按复制）</div>' +
        '<div class="row" style="gap:6px;flex-wrap:wrap">' +
          triggers.map((tw) => '<button class="hub-trigger-chip" data-act="hubCopyTrigger" data-word="' + esc(tw) + '">' + esc(tw) + '</button>').join('') +
        '</div>';
    }

    // 原作者解说 / README
    if (S.hubDetailLoading) {
      html += '<div class="card muted" style="font-size:12px">正在拉取作者解说与文件列表…</div>';
    } else if (S.hubDetailNotes) {
      const showingZh = !!(S.hubDetailShowTrans && S.hubDetailTrans);
      const autoTrans = !!(S.settings && S.settings.hubAutoTranslate);
      html += '<div class="row" style="justify-content:space-between;align-items:center;gap:8px;margin:4px 0 0">' +
          '<div class="h2" style="margin:0;flex:1;min-width:0">作者解说' + (showingZh ? ('（中文' + (S.hubDetailTransEngine === 'llm' ? ' · AI精翻' : (S.hubDetailTransEngine === 'online' ? ' · 在线' : (S.hubDetailTransEngine === 'mlkit' ? ' · 离线兜底' : ''))) + '）') : '') + '</div>' +
          '<label style="display:inline-flex;align-items:center;gap:4px;font-size:11.5px;color:var(--ink);cursor:pointer;flex-shrink:0;user-select:none">' +
            '<span>自动翻译</span>' +
            '<input type="checkbox" id="hubAutoTransChk"' + (autoTrans ? ' checked' : '') + ' style="width:15px;height:15px;accent-color:var(--acc);margin:0">' +
          '</label>' +
          '<button class="btn ghost sm" data-act="hubTranslateNotes" style="padding:3px 9px;font-size:11px">' +
            (S.hubDetailTransLoading ? '翻译中…' : (showingZh ? '原文' : '🌐 翻译')) +
          '</button>' +
        '</div>' +
        '<div class="hub-notes-box">' + renderHubNotesHtml(showingZh ? S.hubDetailTrans : S.hubDetailNotes) + '</div>';
    }

    // 文件列表与直下
    html += '<div class="h2" style="margin:4px 0 0">可下载文件（保存至 ' + esc(hubDestDir()) + '/）</div>';
    if (S.hubDetailError) {
      html += '<div class="card" style="color:var(--bad);font-size:12px">' +
        '读取失败：' + esc(S.hubDetailError) +
        '<div style="margin-top:8px"><button class="btn primary sm" data-act="hubRetryDetail">🔄 重试</button></div>' +
      '</div>';
    } else if (!S.hubDetailLoading && !(S.hubDetailFiles || []).length) {
      html += '<div class="card muted" style="font-size:12px">已递归检测仓库子目录，仍未发现可下载的模型权重文件，可点上方「打开原页面」确认。</div>';
    } else {
      (S.hubDetailFiles || []).forEach((f, idx) => {
        const installed = isLocalFilePresent(f.name);
        html += '<div class="hub-file-row">' +
          '<div class="hub-file-info">' +
            '<div class="hub-file-name">' + esc(f.path || f.name) + '</div>' +
            '<div class="hub-file-sub">' + (installed ? '✅ 已安装' : '未安装') + (f.size > 0 ? (' · ' + esc(fmtBytes(f.size))) : '') + (f.hint ? (' · ' + esc(f.hint)) : '') + '</div>' +
          '</div>' +
          '<button class="hub-dl-btn' + (installed ? ' done' : '') + '" data-act="hubDownloadDetailFile" data-idx="' + idx + '">' + (installed ? '重新下载' : '下载') + '</button>' +
        '</div>';
      });
    }

    html += '</div>';
    return html;
  }

  function renderModelHubTab() {
    if (S.hubDetailItem) return renderHubDetailView();

    const mode = S.hubMode || 'text';
    const mirror = S.hubMirror === 'civitai' ? 'civitai' : 'hf-mirror';
    const cat = S.hubCategory || 'all';
    const base = S.hubBaseModel || 'Anima';
    const sort = S.hubSort || 'downloads';
    let html = '<div class="hub-shell">';

    // 1. 顶部三模式紧凑胶囊：文本 GGUF / 生图底模 / LoRA 插件
    html += '<div class="hub-mode-seg">' +
      '<button class="hub-mode-btn' + (mode === 'text' ? ' active' : '') + '" data-act="hubSetMode" data-mode="text">💬 文本 GGUF</button>' +
      '<button class="hub-mode-btn' + (mode === 'image' ? ' active' : '') + '" data-act="hubSetMode" data-mode="image">🎨 生图底模</button>' +
      '<button class="hub-mode-btn' + (mode === 'lora' ? ' active' : '') + '" data-act="hubSetMode" data-mode="lora">🧩 LoRA 插件</button>' +
    '</div>';

    // 2. 横滑筛选胶囊（Nightmare 风格）
    if (mode === 'text') {
      html += '<div class="hub-chips-scroll">' +
        HUB_CATEGORIES.map((c) =>
          '<button class="hub-chip' + (cat === c.key ? ' active' : '') + '" data-act="hubSetCategory" data-cat="' + c.key + '">' + esc(c.label) + '</button>'
        ).join('') +
      '</div>';
    } else {
      html += '<div class="hub-chips-scroll">' +
        HUB_BASE_MODELS.map((b) =>
          '<button class="hub-chip' + (base === b.key ? ' active' : '') + '" data-act="hubSetBaseModel" data-base="' + esc(b.key) + '">' + esc(b.label) + '</button>'
        ).join('') +
      '</div>';
    }

    // 3. 一体化圆角搜索框（关键词 + 公开直链二合一！）
    const placeholder = mode === 'text'
      ? '搜索 GGUF，或直接粘贴 https:// 直链'
      : (mode === 'lora' ? '搜索 LoRA，或粘贴直链下载' : '搜索生图底模，或粘贴直链下载');
    html += '<div class="hub-search-pill">' +
      '<span style="opacity:.6;font-size:13px">🔍</span>' +
      '<input type="text" id="hubSearchInput" value="' + esc(S.hubQuery || '') + '" placeholder="' + esc(placeholder) + '">' +
      '<button class="hub-search-go" data-act="hubSearch">' + (S.hubLoading ? '检索中' : (/^https?:\/\//i.test((S.hubQuery || '').trim()) ? '直下' : '搜索')) + '</button>' +
    '</div>';

    // 4. 源站胶囊 + 排序下拉（单行超清爽）
    html += '<div class="hub-toolbar">' +
      '<div class="hub-src-group">' +
        (mode !== 'text'
          ? '<button class="hub-src-pill' + (mirror === 'civitai' ? ' active' : '') + '" data-act="hubSetMirror" data-mirror="civitai">CivitAI</button>'
          : '') +
        '<button class="hub-src-pill' + (mirror === 'hf-mirror' ? ' active' : '') + '" data-act="hubSetMirror" data-mirror="hf-mirror">国内镜像</button>' +
      '</div>' +
      '<select id="hubSortSel" class="hub-sort-sel">' +
        '<option value="downloads"' + (sort === 'downloads' ? ' selected' : '') + '>最多下载</option>' +
        '<option value="likes"' + (sort === 'likes' ? ' selected' : '') + '>最多点赞</option>' +
        '<option value="lastModified"' + (sort === 'lastModified' ? ' selected' : '') + '>最近更新</option>' +
      '</select>' +
    '</div>';

    // 快捷推荐标签（仅文本模式一行紧凑展示）
    if (mode === 'text') {
      html += '<div class="hub-chips-scroll">' +
        '<button class="hub-chip' + (S.hubResults === null && !S.hubQuery && cat === 'all' ? ' active' : '') + '" data-act="hubQuickTag" data-q="">⭐ 精选推荐</button>' +
        '<button class="hub-chip' + (S.hubQuery === 'Qwen3.5 9B abliterated' ? ' active' : '') + '" data-act="hubQuickTag" data-q="Qwen3.5 9B abliterated">Qwen3.5 9B</button>' +
        '<button class="hub-chip' + (S.hubQuery === 'gemma 4 12b' ? ' active' : '') + '" data-act="hubQuickTag" data-q="gemma 4 12b">Gemma 4 12B</button>' +
        '<button class="hub-chip' + (S.hubQuery === 'Qwen3 8B abliterated' ? ' active' : '') + '" data-act="hubQuickTag" data-q="Qwen3 8B abliterated">Qwen3 8B</button>' +
        '<button class="hub-chip' + (S.hubQuery === 'Dolphin 3.0 8B' ? ' active' : '') + '" data-act="hubQuickTag" data-q="Dolphin 3.0 8B">Dolphin 8B</button>' +
      '</div>';
    } else if (mode === 'image') {
      const rec = imageTierRec();
      html += '<div class="muted" style="font-size:11px;padding:0 4px">📱 本机' + esc(rec.label) + '档推荐：<strong>' + esc(rec.model) + '</strong>（' + esc(rec.engine) + '），带「本机推荐」徽章的底模优先下。</div>';
    } else if (mode === 'lora') {
      const curBase = detectCurrentImageBase();
      html += '<div class="muted" style="font-size:11px;padding:0 4px">当前生图引擎识别底座：<strong>' + esc(curBase) + '</strong> · 点任意卡片可看样图、作者解说与触发词</div>';
    }

    // 5. 下载进度条
    html += renderHubDlBanner();

    // 6. 结果列表（Nightmare 卡片美学）
    let displayList = [];
    if (S.hubResults !== null) {
      displayList = S.hubResults;
    } else if (mode === 'text') {
      displayList = CURATED_HUB_MODELS.map((m) => normalizeHubItem(m, 'huggingface'));
    } else if (mode === 'image') {
      displayList = CURATED_IMAGE_MODELS.map((m) => normalizeHubItem(m, 'huggingface'));
    }

    if (S.hubError) {
      html += '<div class="card" style="color:var(--bad);font-size:12px;margin:0">检索失败：' + esc(S.hubError) + '（可切换 Hugging Face / 国内镜像 / CivitAI 重试）</div>';
    }
    if (S.hubLoading) {
      html += '<div class="card muted" style="font-size:12.5px;text-align:center;padding:22px">正在检索模型列表…</div>';
    } else if (!displayList.length) {
      html += '<div class="card muted" style="font-size:12.5px;text-align:center;padding:20px">' +
        (mode === 'lora' ? '点上方底座胶囊或输入关键词检索 LoRA 插件。' : '未找到匹配仓库，换个关键词或源站试试。') +
      '</div>';
    } else {
      displayList.forEach((it, idx) => {
        const iconFallback = mode === 'lora' ? '🧩' : (mode === 'image' ? '🎨' : '🧠');
        html += '<div class="hub-item-card" data-act="hubOpenDetail" data-idx="' + idx + '">' +
          '<div class="hub-thumb">' +
            (it.thumb
              ? '<img src="' + esc(it.thumb) + '" loading="lazy" alt="" data-fb="' + iconFallback + '" onerror="this.style.display=\'none\';this.parentNode.textContent=this.dataset.fb">'
              : iconFallback) +
          '</div>' +
          '<div class="hub-item-body">' +
            '<div class="hub-item-title">' + esc(it.title) + '</div>' +
            '<div class="hub-item-badges">' +
              '<span class="hub-base-tag">' + esc(it.base || guessBaseTag(it)) + '</span>' +
              (mode === 'image' && (it.base || guessBaseTag(it)) === imageTierRec().base ? '<span class="pill" style="background:var(--acc);color:#fff;font-size:10px">本机推荐</span>' : '') +
              '<span class="hub-item-meta">作者 ' + esc(it.author) +
                (it.downloads ? (' · ' + esc(fmtCountShort(it.downloads)) + ' 下载') : '') +
                (it.likes ? (' · ❤️ ' + esc(fmtCountShort(it.likes))) : '') +
              '</span>' +
            '</div>' +
            (it.desc ? '<div class="hub-item-desc">' + esc(it.desc) + '</div>' : '') +
          '</div>' +
          '<span style="color:var(--muted);font-size:18px;flex-shrink:0">›</span>' +
        '</div>';
      });
    }

    // 7. 本机已下载管理（按当前模式目录展示）
    const curDir = hubDestDir();
    const localFiles = NS.downloader ? (NS.downloader.listModels(curDir) || []) : [];
    html += '<div class="h2" style="margin:6px 0 0">本机已下载（' + esc(curDir) + '/）</div>';
    if (!localFiles.length) {
      html += '<div class="card muted" style="font-size:11.5px;margin:0">暂无已下载文件。下载保存在应用外部目录的 NovelStudio/models 下（Android/data/app.localdeploy/files/NovelStudio/models），可被文件管理器查看。</div>';
    } else {
      localFiles.forEach((lf) => {
        html += '<div class="hub-file-row">' +
          '<div class="hub-file-info">' +
            '<div class="hub-file-name">' + esc(lf.name) + (lf.isPart ? ' <span class="pill">未完成</span>' : '') + '</div>' +
            '<div class="hub-file-sub">' + esc(fmtBytes(lf.size)) + '</div>' +
          '</div>' +
          '<button class="btn danger sm" data-act="hubDeleteLocal" data-path="' + esc(lf.path) + '" data-name="' + esc(lf.name) + '" data-size="' + (Number(lf.size) || 0) + '">卸载模型</button>' +
        '</div>';
      });
    }

    html += '</div>';
    S._hubDisplayed = displayList;
    return html;
  }


  function ldRecommendModel(rec) {
    const gb = rec && rec.totalMB ? rec.totalMB / 1024 : 0;
    const base = 'https://hf-mirror.com/';
    if (gb >= 11) return { gb, name: 'Huihui-Qwen3-8B-abliterated-v2 Q6_K', size: '6.26 GB', why: '12GB 内存顶配无审查，质量最高',
      url: base + 'mradermacher/Huihui-Qwen3-8B-abliterated-v2-GGUF/resolve/main/Huihui-Qwen3-8B-abliterated-v2.Q6_K.gguf',
      file: 'Huihui-Qwen3-8B-abliterated-v2.Q6_K.gguf',
      vl: '带图片选 Qwen3-VL-8B-Instruct-abliterated Q6_K + mmproj-Q8_0（两个文件）' };
    if (gb >= 7) return { gb, name: 'Huihui-Qwen3-8B-abliterated-v2 Q4_K_S', size: '4.47 GB', why: '8GB 内存能跑的最强无审查',
      url: base + 'mradermacher/Huihui-Qwen3-8B-abliterated-v2-GGUF/resolve/main/Huihui-Qwen3-8B-abliterated-v2.Q4_K_S.gguf',
      file: 'Huihui-Qwen3-8B-abliterated-v2.Q4_K_S.gguf',
      vl: '带图片选 Qwen3-VL-8B-Instruct-abliterated Q4_K_S + mmproj-Q8_0（两个文件）' };
    if (gb >= 5) return { gb, name: 'Huihui-Qwen3-4B-abliterated Q4_K_M', size: '约 2.5 GB', why: '6GB 内存最适合的无审查',
      url: base + 'mradermacher/Huihui-Qwen3-4B-abliterated-GGUF/resolve/main/Huihui-Qwen3-4B-abliterated.Q4_K_M.gguf',
      file: 'Huihui-Qwen3-4B-abliterated.Q4_K_M.gguf', vl: '' };
    return { gb, name: 'Qwen3-1.7B-abliterated Q4_K_M', size: '约 1.1 GB', why: '小内存最适合的无审查',
      url: base + 'mradermacher/Qwen3-1.7B-abliterated-GGUF/resolve/main/Qwen3-1.7B-abliterated.Q4_K_M.gguf',
      file: 'Qwen3-1.7B-abliterated.Q4_K_M.gguf', vl: '' };
  }
  function renderEngine() {
    setTopTitle('模型与引擎', false);
    const st = settings();
    const autoScan = autoDetectAll(st, false);
    const tab = S.modelTab || 'text';

    let html = '<div class="seg" style="margin:4px 0 12px">' +
      '<button class="tab' + (tab === 'text' ? ' active' : '') + '" data-act="switchModelTab" data-tab="text">💬 文本模型</button>' +
      '<button class="tab' + (tab === 'image' ? ' active' : '') + '" data-act="switchModelTab" data-tab="image">🎨 生图引擎</button>' +
      '<button class="tab' + (tab === 'hub' ? ' active' : '') + '" data-act="switchModelTab" data-tab="hub">📦 模型下载</button>' +
    '</div>';

    if (tab === 'hub') {
      html += renderModelHubTab();
      $('main').innerHTML = html;
      const inp = $('hubSearchInput');
      if (inp) {
        inp.addEventListener('input', () => { S.hubQuery = inp.value; });
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); ACTIONS.hubSearch(); }
        });
      }

      const sortSel = $('hubSortSel');
      if (sortSel) {
        sortSel.addEventListener('change', () => {
          S.hubSort = sortSel.value || 'downloads';
          ACTIONS.hubSearch(null, true);
        });
      }
      const autoChk = $('hubAutoTransChk');
      if (autoChk) {
        autoChk.addEventListener('change', () => {
          S.settings.hubAutoTranslate = !!autoChk.checked;
          NS.store.saveSettings(S.settings);
          NS.toast(S.settings.hubAutoTranslate ? '已开启：打开详情页自动翻译中文' : '已关闭自动翻译');
          if (S.settings.hubAutoTranslate && S.hubDetailNotes && !S.hubDetailShowTrans) {
            triggerHubNotesTranslate(true);
          }
        });
      }
      return;
    }

    if (tab === 'text') {
      const lStatus = (NS.llama && NS.llama.status) ? NS.llama.status() : { running: false, libAvailable: false };
      const rec = lStatus.recommended || { threads: 6, ctxSize: 4096, batchSize: 512, gpuLayers: 0, temperature: 0.7, maxTokens: 1024, deviceHint: '8 核 · 16GB 内存' };
      st.llama = st.llama || {};
      const lPath = st.llama.modelPath || lStatus.modelPath || '';
      const lName = st.llama.modelName || (lPath ? lPath.split('/').pop() : '');
      const lThreads = st.llama.threads != null ? st.llama.threads : rec.threads;
      const lCtx = st.llama.ctxSize != null ? st.llama.ctxSize : rec.ctxSize;
      const lBatch = st.llama.batchSize != null ? st.llama.batchSize : rec.batchSize;
      const lGpu = st.llama.gpuLayers != null ? st.llama.gpuLayers : rec.gpuLayers;
      const lTemp = st.llama.temperature != null ? st.llama.temperature : rec.temperature;
      const lMaxTok = st.llama.maxTokens != null ? st.llama.maxTokens : rec.maxTokens;

      const ldRec = ldRecommendModel(rec);
      html += '<div class="card" style="border-color:var(--acc)">' +
        '<div style="font-weight:700;font-size:15px;margin-bottom:4px">🔍 本机配置检测</div>' +
        '<div class="sub" style="margin-bottom:8px">' + esc(rec.deviceHint || '未知设备') + '</div>' +
        '<div style="font-size:14px;margin-bottom:4px">最适合的无审查模型：<b>' + esc(ldRec.name) + '</b>（' + esc(ldRec.size) + '）</div>' +
        '<div class="sub" style="margin-bottom:10px">' + esc(ldRec.why) + (ldRec.vl ? '。' + esc(ldRec.vl) : '') + '</div>' +
        '<button class="btn primary sm" data-act="ldRecDownload" data-url="' + esc(ldRec.url) + '" data-file="' + esc(ldRec.file) + '">⬇ 国内镜像下载这个模型</button></div>';
      html += '<div class="ld-add-row">' +
        '<button class="ld-add" data-act="ldAddHF">🤗<span>从 Hugging Face 添加</span><small>国内镜像下载</small></button>' +
        '<button class="ld-add" data-act="llamaPickModel">📂<span>添加本地模型</span><small>选择手机上的 GGUF</small></button>' +
        '<button class="ld-add" data-act="ldAddRemote">🌐<span>添加远端模型</span><small>API 接口</small></button></div>';
      html += '<div class="card" style="border-color:var(--acc)">' +
        '<div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">' +
          '<span class="status-dot ' + (lStatus.running ? 'green' : (lStatus.libAvailable ? 'yellow' : 'red')) + '"></span>' +
          '<div style="flex:1;min-width:0">' +
            '<div style="font-weight:700;font-size:14px">内置 llama.cpp 引擎（直连本地 GGUF）</div>' +
            '<div class="sub">' + (lStatus.running ? ('运行中 · ' + esc(lName || '已加载')) : (lStatus.libAvailable ? '原生库已就绪 · 请选择模型文件加载' : '尚未部署 libllama_jni.so（需放入 lib/arm64-v8a/）')) + '</div>' +
          '</div>' +
        '</div>' +
        (!lStatus.libAvailable
          ? '<div class="muted" style="font-size:11.5px;line-height:1.5;background:var(--bg2);padding:8px 10px;border-radius:10px;margin-bottom:10px">' +
              '提示：源码包已附带 <code>native/llama_jni.cpp</code> 与 <code>native/CMakeLists.txt</code>，用 Android NDK 编译出 <code>libllama_jni.so</code> 放入 <code>lib/arm64-v8a/</code> 后即可直接进程内运行，无需外部端口或启动器。' +
            '</div>'
          : '') +
        '<div style="background:var(--bg2);border:1px solid var(--line);border-radius:12px;padding:9px 10px;margin-bottom:10px">' +
          '<div style="font-size:12px;font-weight:600;margin-bottom:4px">' + (lName ? esc(lName) : '尚未选择 .gguf 模型文件') + '</div>' +
          '<div class="muted" style="font-size:11px;word-break:break-all;margin-bottom:8px">' + (lPath ? esc(lPath) : '不打包模型、不猜路径，请从手机存储中直接选择你已下载的 .gguf 文件') + '</div>' +
          '<div class="row" style="gap:6px;flex-wrap:wrap">' +
            '<button class="btn ghost sm" data-act="llamaPickModel">📂 选择本地 GGUF</button>' +
            '<button class="btn ghost sm" data-act="llamaScanLocal">🔍 扫描手机上的 GGUF</button>' +
          '</div>' +
          (() => {
            let installed = [];
            try {
              installed = scanAutoModels().text;
            } catch (_) {}
            if (!installed.length) return '';
            return '<div style="margin-top:8px;border-top:1px solid var(--line);padding-top:8px">' +
              '<div class="muted" style="font-size:11px;margin-bottom:6px">已自动识别的模型（最新下载的已自动选中）</div>' +
              installed.map((f) => {
                const path = '/sdcard/NovelStudio/models/' + f.name;
                const sz = f.size > 0 ? (f.size >= 1073741824 ? (f.size / 1073741824).toFixed(2) + ' GB' : (f.size / 1048576).toFixed(0) + ' MB') : '';
                const cur = lPath === path;
                return '<div class="row" style="justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--line)">' +
                  '<div style="flex:1;min-width:0"><div style="font-size:11.5px;font-weight:600;word-break:break-all">' + esc(f.name) + '</div>' +
                  '<div class="muted" style="font-size:10.5px">' + esc(sz) + (cur ? ' · 当前选择' : '') + '</div></div>' +
                  '<button class="btn ' + (cur ? 'ghost' : 'primary') + ' sm" data-act="llamaUseScanned" data-path="' + esc(path) + '" data-name="' + esc(f.name) + '" style="padding:3px 10px;font-size:11px;flex-shrink:0">' + (cur ? '已选' : '选择') + '</button></div>';
              }).join('') + '</div>';
          })() +
          ((S.llamaScanResults && S.llamaScanResults.length)
            ? '<div style="margin-top:8px;border-top:1px solid var(--line);padding-top:8px">' +
                '<div class="row" style="justify-content:space-between;align-items:center;margin-bottom:6px">' +
                  '<span class="muted" style="font-size:11px">找到 ' + S.llamaScanResults.length + ' 个 GGUF 文件</span>' +
                  '<button class="btn ghost sm" data-act="llamaClearScan" style="padding:2px 8px;font-size:10.5px">收起</button>' +
                '</div>' +
                S.llamaScanResults.map((f) => {
                  const isMmproj = /mmproj/i.test(f.name);
                  const szStr = f.size > 0 ? (f.size >= 1073741824 ? (f.size / 1073741824).toFixed(2) + ' GB' : (f.size / 1048576).toFixed(0) + ' MB') : '';
                  const shortDir = String(f.path || '').replace(/^\/storage\/emulated\/0\//, '').replace(/^\/sdcard\//, '').split('/').slice(0, -1).join('/');
                  return '<div class="row" style="justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--line)">' +
                    '<div style="flex:1;min-width:0">' +
                      '<div style="font-size:11.5px;font-weight:600;word-break:break-all">' + esc(f.name) + '</div>' +
                      '<div class="muted" style="font-size:10.5px;word-break:break-all">' + (szStr ? esc(szStr) + ' · ' : '') + (isMmproj ? '视觉投影组件 · ' : '') + esc(shortDir) + '</div>' +
                    '</div>' +
                    '<button class="btn primary sm" data-act="llamaUseScanned" data-path="' + esc(f.path) + '" data-name="' + esc(f.name) + '" style="padding:3px 10px;font-size:11px;flex-shrink:0">选用</button>' +
                  '</div>';
                }).join('') +
              '</div>'
            : (S.llamaScanEmpty ? '<div class="muted" style="font-size:11px;margin-top:6px">未在常见目录扫描到 .gguf 文件，可点左侧「选择本地 GGUF」手动挑选。</div>' : '')) +
        '</div>' +
        '<div class="row" style="justify-content:space-between;align-items:center;margin-bottom:6px">' +
          '<span style="font-size:12px;font-weight:600">运行参数（默认按当前手机推荐）</span>' +
          '<button class="btn ghost sm" data-act="llamaResetDefaults" style="padding:3px 9px;font-size:11px">恢复手机推荐</button>' +
        '</div>' +
        '<div class="muted" style="font-size:11px;margin-bottom:8px">检测设备：' + esc(rec.deviceHint || '骁龙多核手机') + '</div>' +
        '<div class="row" style="gap:8px;margin-bottom:6px">' +
          '<label class="field" style="flex:1;margin:0">线程数<input type="number" id="llamaThreads" min="1" max="16" value="' + esc(String(lThreads)) + '"></label>' +
          '<label class="field" style="flex:1;margin:0">上下文窗口<input type="number" id="llamaCtx" min="512" max="32768" step="512" value="' + esc(String(lCtx)) + '"></label>' +
          '<label class="field" style="flex:1;margin:0">Batch<input type="number" id="llamaBatch" min="64" max="2048" step="64" value="' + esc(String(lBatch)) + '"></label>' +
        '</div>' +
        '<div class="row" style="gap:8px;margin-bottom:10px">' +
          '<label class="field" style="flex:1;margin:0">GPU 层数<input type="number" id="llamaGpu" min="0" max="99" value="' + esc(String(lGpu)) + '"></label>' +
          '<label class="field" style="flex:1;margin:0">温度<input type="number" id="llamaTemp" min="0" max="2" step="0.05" value="' + esc(String(lTemp)) + '"></label>' +
          '<label class="field" style="flex:1;margin:0">最大输出<input type="number" id="llamaMaxTok" min="64" max="8192" step="64" value="' + esc(String(lMaxTok)) + '"></label>' +
        '</div>' +
        '<div class="actions row" style="gap:6px">' +
          '<button class="btn primary sm" data-act="llamaStart">▶ 加载模型</button>' +
          '<button class="btn sm" data-act="llamaStop"' + (lStatus.running ? '' : ' disabled') + '>卸载</button>' +
          '<button class="btn ghost sm" data-act="llamaSaveParams">保存参数</button>' +
          '<button class="btn ghost sm" data-act="llamaRefresh">刷新</button>' +
        '</div>' +
        (lStatus.log ? '<div class="log-box" style="margin-top:8px;max-height:110px">' + esc(lStatus.log) + '</div>' : '') +
      '</div>';

      html += '<div class="card">' +
        '<div style="font-weight:600;margin-bottom:6px">一键接入引擎 / 代理预设</div>' +
        '<div class="muted" style="margin-bottom:10px;line-height:1.55">云端 API、本地推理服务，以及反重力 / OneAPI / NewAPI 等 OpenAI 兼容中转代理均统一按引擎接入。填好地址后点「🔄 获取模型」即可自动拉取可用列表。</div>' +
        '<div class="row" style="gap:6px">' +
          TEXT_ENGINE_PRESETS.map((p) =>
            '<button class="btn ghost sm" data-act="addPresetBackend" data-preset="' + p.key + '">＋ ' + esc(p.label) + '</button>'
          ).join('') +
        '</div>' +
      '</div>';

      if ((st.textBackends || []).length) {
        html += '<div class="card">' +
          '<label class="field" style="margin:0">当前默认文本引擎<select id="setDefaultBackend">' +
            (st.textBackends || []).map((b) =>
              '<option value="' + esc(b.name) + '"' + (b.name === st.defaultTextBackend ? ' selected' : '') + '>' + esc(b.name) + (b.model ? ' · ' + esc(b.model) : '') + '</option>'
            ).join('') +
          '</select></label>' +
        '</div>';
      }

      html += '<div class="h2">已配置的文本引擎</div>';
      (st.textBackends || []).forEach((b, i) => {
        const isDef = b.name === st.defaultTextBackend;
        html += '<div class="card" data-bi="' + i + '">' +
          '<div class="row" style="margin-bottom:8px">' +
            '<div class="card-title" style="flex:1;margin:0">' + esc(b.name || '未命名引擎') + (isDef ? ' <span class="pill" style="margin-left:4px">默认</span>' : '') + '</div>' +
            '<button class="btn ghost sm" data-act="fetchModels" data-idx="' + i + '">🔄 获取模型</button>' +
            '<button class="btn danger sm" data-act="delBackend" data-idx="' + i + '">删除</button>' +
          '</div>' +
          '<label class="field">名称<input type="text" data-bf="name" value="' + esc(b.name) + '"></label>' +
          '<label class="field">Base URL<input type="text" data-bf="baseUrl" value="' + esc(b.baseUrl) + '" placeholder="例如 https://api.deepseek.com/v1 或中转地址"></label>' +
          '<label class="field">API Key<input type="password" data-bf="apiKey" value="' + esc(b.apiKey) + '" placeholder="本地模型可留空"></label>' +
          '<div class="row"><label class="field" style="flex:1">模型名<input type="text" data-bf="model" value="' + esc(b.model) + '" placeholder="可点右上角自动获取"></label>' +
          '<label class="field" style="width:96px">窗口<input type="number" data-bf="contextWindow" value="' + esc(b.contextWindow) + '"></label>' +
          '<label class="field" style="width:88px">输出<input type="number" data-bf="maxTokens" value="' + esc(b.maxTokens) + '"></label></div></div>';
      });
      html += '<div class="row"><button class="btn primary" data-act="saveSettings">💾 保存全部</button><button class="btn ghost" data-act="addBackend">＋ 自定义空接口</button></div>';

      $('main').innerHTML = html;
      const defSel = $('setDefaultBackend');
      if (defSel) defSel.addEventListener('change', () => saveSettingsView());
      return;
    }

    // ---- 生图引擎子页 ----
    const chip = chipInfo();
    let backendKind = (st.engine && st.engine.backend) || 'local_dream';
    if (backendKind === 'kengine' && !chip.isSnapdragon) {
      // 非骁龙没有 Hexagon NPU，Kengine 用不了：自动切回内置生图
      backendKind = 'local_dream';
      st.engine = st.engine || {};
      st.engine.backend = 'local_dream';
      try { NS.store.saveSettings(st); } catch (e) {}
    }

    html += '<div class="seg" style="margin:0 0 12px">' +
      '<button class="tab' + (backendKind === 'anima' ? ' active' : '') + '" data-act="switchImgBackend" data-kind="anima">🌸 Anima-cpu</button>' +
      '<button class="tab' + (backendKind === 'local_dream' ? ' active' : '') + '" data-act="switchImgBackend" data-kind="local_dream">⚡ SD1.5 轻量</button>' +
      (chip.isSnapdragon ? '<button class="tab' + (backendKind === 'kengine' ? ' active' : '') + '" data-act="switchImgBackend" data-kind="kengine">🚀 Kengine</button>' : '') +
      '<button class="tab' + (backendKind === 'remote' ? ' active' : '') + '" data-act="switchImgBackend" data-kind="remote">☁️ 云端 API</button>' +
    '</div>';
    html += '<div class="hub-img-quick">' +
      '<button class="hub-img-quick-btn" data-act="hubJumpImage">🎨 下载生图底模</button>' +
      '<button class="hub-img-quick-btn" data-act="hubJumpLora">🧩 获取适配 LoRA</button>' +
    '</div>';
    html += renderImageTierRecCard();

    if (backendKind === 'remote') {
      const rc = (st.engine && st.engine.remote) || {};
      const ready = !!(rc.baseUrl && String(rc.baseUrl).trim());
      html += '<div class="card" style="display:flex;align-items:center;gap:10px">' +
        '<span class="status-dot ' + (ready ? 'green' : 'yellow') + '"></span>' +
        '<div style="flex:1"><div style="font-weight:600">' + (ready ? '云端生图 API 已就绪' : '尚未配置云端生图接口') + '</div>' +
        '<div class="sub">采用 OpenAI 兼容 <code>/images/generations</code> 协议 · 无需本地模型与 NPU 内存</div></div></div>';

      html += '<div class="card">' +
        '<div style="font-weight:600;margin-bottom:8px">快速填入预设</div>' +
        '<div class="row" style="gap:6px;margin-bottom:12px">' +
          REMOTE_IMG_PRESETS.map((p) =>
            '<button class="btn ghost sm" data-act="fillRemoteImgPreset" data-preset="' + p.key + '">' + esc(p.label) + '</button>'
          ).join('') +
        '</div>' +
        '<label class="field">Base URL<input type="text" id="remImgUrl" value="' + esc(rc.baseUrl || '') + '" placeholder="https://api.siliconflow.cn/v1"></label>' +
        '<label class="field">API Key<input type="password" id="remImgKey" value="' + esc(rc.apiKey || '') + '" placeholder="sk-..."></label>' +
        '<label class="field">生图模型名<input type="text" id="remImgModel" value="' + esc(rc.model || '') + '" placeholder="例如 black-forest-labs/FLUX.1-schnell"></label>' +
        '<div class="actions row">' +
          '<button class="btn primary" data-act="saveRemoteImg">💾 保存云端生图配置</button>' +
          '<button class="btn ghost" data-act="fetchRemoteImgModels">🔄 拉取模型</button>' +
        '</div>' +
      '</div>';

      $('main').innerHTML = html;
      return;
    }

    if (backendKind === 'kengine') {
      const ks = NS.kengine ? NS.kengine.status() : { running: false, libAvailable: false, hexagonArch: 'v75' };
      const kcfg = st.kengine || {};
      const localModels = autoMountDownloadedImageModels(st);
      const curModelVal = kcfg.modelType || (localModels[0] ? localModels[0].value : 'anima_turbo');
      const curLocal = localModels.find((x) => x.value === curModelVal);
      const curMeta = findKengineModelMeta(curModelVal);
      const curModelTitle = curLocal ? curLocal.label : (curMeta ? curMeta.title : (curModelVal ? NS.fs.baseName(curModelVal) : '点击选择生图模型'));
      const curModelSub = curLocal
        ? ('已下载 · ' + curLocal.sub)
        : (curMeta ? (curMeta.group + ' · ' + curMeta.sub) : '点击从本地已下载或预设列表中挑选');
      const curQuantVal = kcfg.quant || (curLocal && curLocal.quant) || 'int8';
      const curQuantObj = KENGINE_QUANTS.find((q) => q[0] === curQuantVal) || KENGINE_QUANTS[0];

      html += '<div class="card" style="display:flex;align-items:center;gap:10px">' +
        '<span class="status-dot ' + (ks.running ? 'green' : (ks.libAvailable ? 'yellow' : 'red')) + '"></span>' +
        '<div style="flex:1"><div style="font-weight:600">' + (ks.running ? 'Kengine 运行中' : (ks.libAvailable ? 'Kengine 已就绪（待加载模型）' : '尚未部署 libkengine.so')) + '</div>' +
        '<div class="sub">Hexagon NPU 架构：' + esc(ks.hexagonArch || 'v75') + ' · 零 QNN 依赖 · 支持最多 3 张参考图锁脸</div></div></div>';

      if (!ks.libAvailable) {
        html += '<div class="card muted" style="border-color:var(--warn)">' +
          '<b style="color:var(--fg)">首次部署提示（小米 14 骁龙 8 Gen 3）：</b><br>' +
          '1. 从 <span style="color:var(--acc)" data-act="openKengine">github.com/Pixfanthav/Kengine</span> 获取 <code>libkengine.so</code> 与 <code>libkengine_skel_' + esc(ks.hexagonArch || 'v75') + '.so</code> 放入 <code>lib/arm64-v8a/</code> 后重新打包。<br>' +
          '2. 推荐用 Metheus 原 App 断点续传下载模型，然后在下方直接选中它的模型文件夹即可共享使用。</div>';
      }

      html += '<div class="h2">模型目录（可直连 Metheus 下载目录）</div>' +
        '<div class="card">' +
          '<div class="muted" style="word-break:break-all;margin-bottom:8px">' + (kcfg.modelDir ? esc(kcfg.modelDir) + (kcfg.modelDir === AUTO_IMAGE_MODEL_DIR ? '（已自动识别下载目录）' : '') : (localModels.length ? esc(AUTO_IMAGE_MODEL_DIR) + '（已自动识别）' : '尚未选择模型目录')) + '</div>' +
          (ks.detectedParts && ks.detectedParts.length ? '<div style="margin-bottom:8px">' + ks.detectedParts.map((p) => '<span class="pill">' + esc(p) + '</span>').join('') + '</div>' : '') +
          '<div class="row"><button class="btn ghost sm" data-act="pickKengineDir">📁 选择模型文件夹</button></div>' +
        '</div>';

      html += '<div class="h2">推理参数</div><div class="card">' +
        '<div class="row" style="justify-content:space-between;align-items:center;margin-bottom:6px">' +
          '<span style="font-size:12.5px;font-weight:600">当前生图模型</span>' +
          '<span class="muted" style="font-size:11px">本机已就绪 ' + localModels.length + ' 套</span>' +
        '</div>' +
        '<button class="keng-picker-btn" data-act="kengOpenModelSheet">' +
          '<div style="flex:1;min-width:0">' +
            '<div style="font-size:13px;font-weight:650;word-break:break-all">' + esc(curModelTitle) + '</div>' +
            '<div class="muted" style="font-size:11px;margin-top:2px">' + esc(curModelSub) + '</div>' +
          '</div>' +
          '<div class="row" style="gap:5px;flex-shrink:0">' +
            (curLocal ? '<span class="keng-badge-ok">已下载</span>' : '') +
            '<span class="muted" style="font-size:15px">›</span>' +
          '</div>' +
        '</button>' +
        '<div style="font-size:12.5px;font-weight:600;margin:8px 0 6px">权重精度</div>' +
        '<button class="keng-picker-btn" data-act="kengOpenQuantSheet">' +
          '<div style="flex:1;min-width:0">' +
            '<div style="font-size:13px;font-weight:650">' + esc(curQuantObj[1]) + '</div>' +
            '<div class="muted" style="font-size:11px;margin-top:2px">' + esc(curQuantObj[2]) + '</div>' +
          '</div>' +
          '<span class="muted" style="font-size:15px;flex-shrink:0">›</span>' +
        '</button>' +
        '<label class="switch" style="margin:6px 0 12px"><input type="checkbox" id="kengUpscale"' + (kcfg.upscale2x ? ' checked' : '') + '> 启用 ×2 超分放大</label>' +
        '<div class="actions row">' +
          '<button class="btn primary" data-act="kengineStart">▶ 加载 Kengine</button>' +
          '<button class="btn" data-act="kengineStop"' + (ks.running ? '' : ' disabled') + '>卸载</button>' +
          '<button class="btn ghost" data-act="engineRefresh">刷新</button>' +
        '</div></div>';

      const storOpen = !!S.kengStorageOpen;
      const storData = storOpen ? S.kengStorageData : null;
      html += '<div class="row" style="justify-content:space-between;align-items:center;margin:10px 0 4px">' +
          '<div class="h2" style="margin:0">空间管理（底座与冗余清理）</div>' +
          '<button class="btn ghost sm" data-act="kengToggleStorage" style="padding:3px 10px;font-size:11px">' + (storOpen ? '收起' : '📦 扫描占用') + '</button>' +
        '</div>';
      if (storOpen && storData) {
        const totalStr = fmtBytes(storData.totalBytes || 0);
        html += '<div class="card" style="padding:10px 12px">' +
          '<div class="row" style="justify-content:space-between;align-items:center;margin-bottom:8px">' +
            '<span class="muted" style="font-size:11.5px">已统计模型总占用：<strong style="color:var(--ink)">' + esc(totalStr) + '</strong></span>' +
            '<button class="btn ghost sm" data-act="kengRefreshStorage" style="padding:2px 8px;font-size:11px">重新统计</button>' +
          '</div>';
        if (!storData.items.length) {
          html += '<div class="muted" style="font-size:11.5px">未检测到可清理的模型目录或文件。</div>';
        } else {
          storData.items.forEach((it, idx) => {
            html += '<div class="row" style="justify-content:space-between;align-items:center;gap:8px;padding:7px 0;border-top:1px solid var(--line)">' +
              '<div style="flex:1;min-width:0">' +
                '<div style="font-size:12px;font-weight:600;word-break:break-all">' + esc(it.title) + '</div>' +
                '<div class="muted" style="font-size:10.5px;margin-top:2px">' + esc(fmtBytes(it.size || 0)) + ' · ' + esc(it.sub) + '</div>' +
              '</div>' +
              (it.protected
                ? '<span class="pill" style="font-size:10px;flex-shrink:0">保留</span>'
                : '<button class="btn danger sm" data-act="kengStorageDelAsk" data-idx="' + idx + '" style="padding:3px 10px;font-size:11px;flex-shrink:0">删除</button>') +
            '</div>';
          });
        }
        html += '</div>';
      }

      html += '<div class="h2">日志</div><div class="log-box" id="engLog">' + esc(ks.log || '') + '</div>';
      $('main').innerHTML = html;

      return;
    }

    const status = NS.engine.status();
    const scan = autoScan || scanAutoModels();
    if (scan.runnable.length || scan.zips.length) {
      html += '<div class="h2">本机生图模型（自动识别）</div><div class="card">' +
        '<div class="muted" style="margin-bottom:8px">已就绪 ' + scan.runnable.length + ' 套' + (scan.zips.length ? ' · ' + scan.zips.length + ' 个压缩包自动解压中' : '') + '，已自动选中，无需手动选择文件夹。</div>' +
        scan.runnable.map((m) =>
          '<div class="row" style="justify-content:space-between;align-items:center;padding:6px 0;border-top:1px solid var(--line)">' +
            '<div style="flex:1;min-width:0"><div style="font-size:12.5px;font-weight:600;word-break:break-all">' + esc(m.name) + '</div>' +
            '<div class="muted" style="font-size:11px">' + esc(m.format) + (st.engine.model === m.path ? ' · 当前自动选中' : '') + '</div></div>' +
            '<span class="pill">已就绪</span>' + '<button class="btn danger sm" data-act="uninstallLocalModel" data-path="' + esc(m.path) + '" data-name="' + esc(m.name) + '" data-size="' + (Number(m.size) || 0) + '" style="flex-shrink:0">卸载模型</button>' + '</div>'
        ).join('') +
        scan.zips.map((m) =>
          '<div class="row" style="justify-content:space-between;align-items:center;padding:6px 0;border-top:1px solid var(--line)">' +
            '<div style="flex:1;min-width:0"><div style="font-size:12.5px;font-weight:600;word-break:break-all">' + esc(m.name) + '</div>' +
            '<div class="muted" style="font-size:11px">自动解压中，解压完自动选中</div></div>' +
            '<span class="pill">解压中</span></div>'
        ).join('') + '</div>';
    }
    if (scan.mismatch.length) {
      html += '<div class="card" style="border-color:var(--warn)">' +
        '<div style="font-weight:700">⚠️ ' + scan.mismatch.length + ' 个已下载模型格式不匹配</div>' +
        '<div class="muted" style="font-size:11.5px;margin-top:6px;line-height:1.6">' +
        scan.mismatch.map((m) =>
          '<div class="row" style="justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-top:1px solid var(--line)">' +
            '<div style="flex:1;min-width:0;word-break:break-all">' + esc(m.name) + (m.size > 0 ? ' <span class="muted">(' + esc(fmtBytes(m.size)) + ')</span>' : '') + '</div>' +
            '<button class="btn danger sm" data-act="uninstallLocalModel" data-path="' + esc(m.path) + '" data-name="' + esc(m.name) + '" data-size="' + (Number(m.size) || 0) + '" style="flex-shrink:0">卸载模型</button>' +
          '</div>'
        ).join('') +
        '<br>这些是 safetensors 格式，内置引擎跑不了（需要骁龙 Kengine 或云端 API）。本机请用下方 Anima-cpu 整套或 SD1.5 MNN，一键下载后自动识别，APP 内直接生图。</div></div>';
    }
    html += renderAnimaCard(scan);
    html += renderMnnDownloadCard(scan);
    const models = NS.fs.list(NS.paths.modelsDir).filter((f) => f.isDir);
    const cur = st.engine.model || '';
    const typeOpts = ['sdxl', 'sd15npu', 'sd15cpu', 'sdxlmnn'].map((t) =>
      '<option value="' + t + '"' + (t === st.engine.type ? ' selected' : '') + '>' + t + '</option>').join('');

    html += '<div class="card" style="display:flex;align-items:center;gap:10px">' +
      '<span class="status-dot ' + (status.running ? 'green' : 'red') + '"></span>' +
      '<div style="flex:1"><div style="font-weight:600">' + (status.running ? '内置生图引擎就绪' : '内置生图引擎') + '</div>' +
      '<div class="sub">' + (status.running ? 'APP 内直接生图 · ' + esc(status.type || 'sd15') + ' · 不用装外部软件' : 'APP 内直接生图，不用装外部软件 · SD1.5 MNN') + '</div></div></div>';

    html += '<div class="h2">本地模型文件夹（自动识别）</div><div class="muted" style="margin:-4px 0 10px">下载的 MNN 模型会自动解压、自动识别、自动选中，不用手动放文件夹。</div>';
    if (!models.length && !scan.runnable.length) html += '<div class="card muted">还没找到可跑的 MNN 模型，点上方「一键下载」即可，下载完自动就绪。</div>';
    for (const m of models) {
      const p = NS.fs.join(NS.paths.modelsDir, m.name);
      html += '<div class="model-item' + (p === cur ? ' active' : '') + '" data-act="pickModel" data-path="' + esc(p) + '">' +
        '<span>' + esc(m.name) + '</span>' + (p === cur ? '<span class="pill">当前</span>' : '') +
        '<button class="btn danger sm" data-act="uninstallLocalModel" data-path="' + esc(p) + '" data-name="' + esc(m.name) + '" style="flex-shrink:0">卸载模型</button></div>';
    }

    html += '<div class="h2">启动参数</div><div class="card">' +
      '<div class="row"><label class="field" style="flex:1;margin:0">模型类型<select id="engType">' + typeOpts + '</select></label>' +
      '<label class="switch" style="margin-top:22px"><input type="checkbox" id="engLowram"' + (st.engine.lowram ? ' checked' : '') + '> lowram</label></div>' +
      '<div class="actions row" style="margin-top:14px">' +
      '<button class="btn primary" data-act="engineStart">▶ 加载引擎</button>' +
      '<button class="btn" data-act="engineStop"' + (status.running ? '' : ' disabled') + '>卸载</button>' +
      '<button class="btn ghost" data-act="engineRefresh">刷新</button></div></div>';

    html += '<div class="h2">日志</div><div class="log-box" id="engLog">' + esc(status.log || '') + '</div>';
    $('main').innerHTML = html;

    const wTog = $('winkyUpscaleToggle');
    if (wTog) wTog.addEventListener('change', () => {
      const st2 = settings(); st2.engine = st2.engine || {};
      st2.engine.winkyUpscale = !!wTog.checked;
      NS.store.saveSettings(st2);
      NS.toast(wTog.checked ? '已开启生图后 ×4 放大' : '已关闭 ×4 放大');
    });
    const wSel = $('winkyModelSel');
    if (wSel) wSel.addEventListener('change', () => {
      const st2 = settings(); st2.engine = st2.engine || {};
      st2.engine.winkyModel = wSel.value;
      NS.store.saveSettings(st2);
      autoDetectAll(settings(), false);
      renderEngine();
    });
    if (S.engineTimer) clearInterval(S.engineTimer);
    S.engineTimer = setInterval(function () {
      if (S.view !== 'engine' || (S.modelTab || 'text') !== 'image') return;
      const stt = NS.engine.status();
      const log = $('engLog');
      if (log) log.textContent = stt.log || '';
    }, 2000);
  }

  // ============================================================ 设置页


  const WHISPER_MODELS = [
    { name: 'Base', desc: '默认，速度快', size: '约 148 MB', file: 'ggml-base.bin' },
    { name: 'Small', desc: '更准确，速度较慢。更适合其他语言', size: '约 488 MB', file: 'ggml-small.bin' },
    { name: 'Large Turbo', desc: '在大多数手机上非常慢', size: '约 574 MB（q5_0 量化）', file: 'ggml-large-v3-turbo-q5_0.bin' },
  ];
  function whisperPath(x) {
    const base = (NS.paths && NS.paths.modelsDir) || '/sdcard/Download/NovelStudio/模型';
    return base + '/whisper/' + x.file;
  }
  function pocketPrefs() {
    const st = settings();
    st.pocket = st.pocket || {};
    return st.pocket;
  }
  function ldToggle(key, title, desc) {
    const on = !!pocketPrefs()[key];
    return '<div class="ld-set-row"><div class="ld-set-main"><div class="ld-set-t">' + title + '</div>' +
      (desc ? '<div class="ld-set-s">' + desc + '</div>' : '') + '</div>' +
      '<button class="ld-switch' + (on ? ' on' : '') + '" data-act="ldToggle" data-key="' + key + '"><span></span></button></div>';
  }
  function ldSlider(key, title, min, max, step, val, suffix) {
    return '<div class="ld-set-row col"><div class="ld-set-t">' + title + '</div>' +
      '<div class="ld-slider-row"><input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + val + '" data-ldslider="' + key + '">' +
      '<input type="number" class="ld-num" value="' + val + '" data-ldnum="' + key + '"></div>' +
      '<div class="ld-set-s">' + title + '：<span data-ldval="' + key + '">' + val + '</span>' + (suffix || '') + '</div></div>';
  }
  function renderPocketSettings() {
    const st = settings(); const pp = pocketPrefs();
    st.llama = st.llama || {};
    let h = '<div class="ld-set-card"><div class="ld-set-h">模型初始化设置</div>' +
      '<div class="ld-set-row col"><div class="ld-set-t">设备选择</div><div class="ld-set-s">仅CPU - 未检测到硬件加速器</div></div>' +
      '<div class="ld-set-row col"><div class="ld-set-t">上下文长度</div>' +
      '<input type="number" class="ld-input" id="ldCtx" value="' + esc(String(st.llama.ctxSize || 2048)) + '">' +
      '<div class="ld-set-s">需要重新加载模型以使更改生效。</div></div>' +
      '<div class="ld-set-row" data-act="ldAdvanced"><div class="ld-set-main" style="color:var(--acc)">高级设置</div><div>' + (S.ldAdv ? '⌃' : '⌄') + '</div></div>';
    if (S.ldAdv) {
      h += ldSlider('batchSize', '批处理大小', 64, 2048, 64, st.llama.batchSize || 512) +
        ldSlider('ubatchSize', '物理批处理大小', 64, 2048, 64, pp.ubatchSize || 512) +
        ldSlider('threads', 'CPU线程', 1, 8, 1, st.llama.threads || 4);
    }
    h += '</div>';
    h += '<div class="ld-set-card"><div class="ld-set-h">内存设置</div>' +
      ldToggle('useMlock', '使用内存锁定', '强制系统将模型保留在RAM中，而不是交换或压缩') +
      ldToggle('useMmap', '内存映射', '使用内存映射文件加快模型加载速度') +
      ldToggle('useRepack', '启用权重重新打包', '禁用内存映射时，提示词处理更快，且额外内存占用更低') +
      '<div class="ld-set-s" style="padding:4px 2px">内存与批处理设置在下次加载模型时生效（llama.cpp load_mode / use_extra_bufts / n_ubatch）。</div></div>';
    h += '<div class="ld-set-card"><div class="ld-set-h">模型加载设置</div>' +
      ldToggle('autoRelease', '自动卸载/加载', '当App在后台时自动卸载模型释放内存（回前台需手动重新加载）') +
      ldToggle('autoNavChat', '自动导航到聊天', '开始加载时自动跳转至聊天页面。') + '</div>';
    h += '<div class="ld-set-card"><div class="ld-set-h">App设置</div>' +
      '<div class="ld-set-row"><div class="ld-set-main ld-set-t">🌐 语言</div>' +
      '<select class="ld-select" id="ldLang"><option value="zh"' + ((pp.language || 'zh') === 'zh' ? ' selected' : '') + '>中文 (ZH)</option><option value="en"' + (pp.language === 'en' ? ' selected' : '') + '>English (EN)</option></select></div>' +
      ldToggle('tts', '文本转语音', '朗读助手回复。') +
      ldToggle('voiceInput', '语音输入', '在聊天中点击麦克风即可语音输入，使用手机系统语音识别转写（可能需要网络，取决于系统引擎）。') +
      '<div class="ld-set-row col"><div class="ld-set-t">说话语言</div><div class="ld-set-s">自动检测</div></div>' +
      ldToggle('handsFree', '免提语音', '聊天页点麦克风开始：识别后自动发送、朗读回复、再继续聆听；再点麦克风停止。') +
      '<div class="ld-set-row col"><div class="ld-set-t">语音识别</div><div class="ld-set-s">当前转写使用手机系统语音识别。下方 Whisper 模型可真实下载到手机保存（断点续传），但本地 Whisper 推理尚未接入，下载后暂不参与转写。</div></div>' +
      WHISPER_MODELS.map((x) => {
        const stW = (pp.whisperState || {})[x.name] || {};
        const exists = NS.fs.exists(whisperPath(x));
        const label = stW.status === 'downloading' ? ('下载中 ' + (stW.pct || 0) + '%')
          : exists ? '已下载' : '下载';
        return '<div class="ld-set-row"><div class="ld-set-main"><div class="ld-set-t">' + x.name + '</div><div class="ld-set-s">' + x.desc + '<br>' + x.size + (exists ? ' · 已保存到模型目录' : '') + (stW.error ? '<br>' + esc(stW.error) : '') + '</div></div>' +
          '<button class="ld-pill-btn" data-act="ldWhisperDl" data-name="' + x.name + '"' + (stW.status === 'downloading' ? ' disabled' : '') + '>' + label + '</button></div>';
      }).join('') +
      '</div>';
    h += '<div class="ld-set-card"><div class="ld-set-h">联网搜索</div>' +
      '<div class="ld-set-row col"><div class="ld-set-s">让Pal用自己的工具搜索网络。需自备API密钥，LocalDeploy绝不保存您的密钥，也不会转发您的查询。</div>' +
      '<div class="ld-set-t" style="margin-top:10px">搜索会离开您的设备</div>' +
      '<div class="ld-set-s">当Pal搜索网络时，您的查询会通过互联网发送给所选服务商。密钥和查询绝不会发送给LocalDeploy。</div>' +
      (pp.searchConsent ? '' : '<div style="text-align:right;margin-top:10px"><button class="ld-pill-btn" data-act="ldSearchConsent">我已了解</button></div>') + '</div>' +
      '<div class="ld-set-row"><div class="ld-set-main ld-set-t">搜索服务供应商</div>' +
      '<select class="ld-select" id="ldSearchProvider"><option' + ((pp.searchProvider || 'Brave') === 'Brave' ? ' selected' : '') + '>Brave</option><option' + (pp.searchProvider === 'Tavily' ? ' selected' : '') + '>Tavily</option></select></div>' +
      '<div class="ld-set-row"><div class="ld-set-main"><div class="ld-set-t">API密钥</div><div class="ld-set-s">' + (pp.searchKey ? ('已设置密钥，聊天发送时将先用 ' + esc(pp.searchProvider || 'Brave') + ' 搜索再回答。') : '尚未设置密钥，聊天不会联网搜索。同意以上声明后，可设置密钥并启用搜索。') + '</div></div>' +
      '<button class="ld-pill-btn" data-act="ldSearchKey"' + (pp.searchConsent ? '' : ' disabled') + '>设置密钥</button></div>' +
      ldSlider('searchResults', '每次搜索的结果数', 1, 10, 1, pp.searchResults || 5) +
      '<div class="ld-set-s">结果越少，模型的上下文就能保留更多空间。</div></div>';
    h += '<div class="ld-set-card"><div class="ld-set-h">API设置</div>' +
      '<div class="ld-set-row"><div class="ld-set-main"><div class="ld-set-t">Hugging Face令牌</div><div class="ld-set-s">设置令牌以从Hugging Face访问受限模型。</div></div>' +
      '<button class="ld-pill-btn" data-act="ldHfToken">设置令牌</button></div>' +
      ldToggle('useHfToken', '使用HF令牌', '启用后使用令牌进行API请求。若令牌导致身份验证问题，请将其禁用。') + '</div>';
    h += '<div class="ld-set-card"><div class="ld-set-h">本地 API 服务器</div>' +
      ldToggle('apiServer', '开放已加载的模型', '让其他应用通过OpenAI兼容的API使用已加载的模型。请求会和您的聊天一起排队，依次处理。') +
      '<div class="ld-set-row col"><div class="ld-set-s">端口</div><input type="number" class="ld-input" id="ldApiPort" value="' + esc(String(pp.apiPort || 8080)) + '"></div>' +
      ldToggle('apiLan', '允许网络上的其他设备访问', '') +
      '<div class="ld-set-row"><div class="ld-set-main"><div class="ld-set-t">API密钥</div><div class="ld-set-s">' + (pp.apiKey ? '已设置密钥。' : '未设置密钥：除浏览器页面外，任何能访问此服务器的应用都能使用它。') + '</div></div>' +
      '<button class="ld-pill-btn" data-act="ldApiKey">设置密钥</button></div>' +
      (function () {
        const apiSt = NS.apiServer.status();
        const txt = apiSt.running
          ? ('运行中：' + apiSt.address + '（' + (apiSt.lan ? '局域网可访问' : '仅本机') + '，模型' + (apiSt.modelLoaded ? '已加载：' + esc(apiSt.modelName || '') : '尚未加载，请求会返回 503') + '）')
          : ('未运行' + (apiSt.lastError ? '：' + esc(apiSt.lastError) : ''));
        return '<div class="ld-set-row col"><div class="ld-set-s">' + txt + '</div></div>';
      })() + '</div>';
    h += '<div class="ld-set-card"><div class="ld-set-h">导出选项</div>' +
      '<div class="ld-set-row"><div class="ld-set-main"><div class="ld-set-t">⬆ 导出聊天会话</div><div class="ld-set-s">导出全部角色的聊天记录为文件。</div></div>' +
      '<button class="ld-pill-btn" data-act="ldExportChats">导出</button></div></div>';
    return h;
  }
  function renderSettingsView() {
    setTopTitle('设置', false);
    const st = settings();
    const ui = st.uiPrefs || {};
    const wp = st.writingPrefs || {};
    const scaleOpts = [['sm', '标准 (100%)'], ['md', '偏大 (108%)'], ['lg', '大号 (118%)'], ['xl', '特大 (128%)']].map(([v, l]) =>
      '<option value="' + v + '"' + ((ui.uiScale || 'sm') === v ? ' selected' : '') + '>' + l + '</option>').join('');

    let html = renderPocketSettings() + '<div class="h2">小说与生图设置</div>' +
      '<div class="card">' +
        '<div class="row">' +
          '<label class="field" style="flex:1">全局界面字号<select id="setUiScale">' + scaleOpts + '</select></label>' +
          '<label class="field" style="flex:1">每日码字目标<input type="number" id="setDailyTarget" value="' + esc(st.dailyTarget || 4000) + '"></label>' +
        '</div>' +
        '<div class="row">' +
          '<label class="field" style="flex:1">正文字号 (px)<input type="number" min="12" max="28" id="setEdFs" value="' + esc(ui.editorFontSize || 17) + '"></label>' +
          '<label class="field" style="flex:1">正文行距<input type="number" step="0.1" min="1.3" max="2.6" id="setEdLh" value="' + esc(ui.editorLineHeight || 1.9) + '"></label>' +
        '</div>' +
        '<label class="switch" style="margin:6px 0"><input type="checkbox" id="setKeepScreen"' + (ui.keepScreenOn ? ' checked' : '') + '> 写作与 AI 生成时保持屏幕常亮</label>' +
        '<label class="switch" style="margin:6px 0"><input type="checkbox" id="setAutoIndent"' + (ui.autoIndent !== false ? ' checked' : '') + '> 一键排版时自动首行缩进两格</label>' +
        (st.customCss ? '<div style="margin-top:10px"><button class="btn danger sm" data-act="clearCustomCss">↺ 恢复默认界面（清除 AI 自定义样式）</button></div>' : '') +
      '</div>';

    html += '<div class="h2">模型与引擎管理</div>' +
      '<div class="card"><div class="row">' +
        '<div style="flex:1"><div style="font-weight:600">文本模型与生图引擎</div>' +
        '<div class="sub">当前文本：' + esc(st.defaultTextBackend || '未配置') + ' · 生图：' + esc(activeImageEngineInfo(st).label) + '</div></div>' +
        '<button class="btn ghost sm" data-act="goModelHub">⚡ 前往管理</button>' +
      '</div></div>';

    html += '<div class="h2">画幅与生图默认参数</div><div class="card">' +
      '<div class="row"><label class="field" style="flex:1;margin:0">默认画幅<select id="setDefaultRatio">' + ['3:4', '4:3', '1:1', '9:16', '16:9'].map((r) =>
        '<option' + (r === st.defaultRatio ? ' selected' : '') + '>' + r + '</option>').join('') + '</select></label>' +
      '<label class="field" style="flex:1;margin:0">参考图重绘强度<input type="number" step="0.05" id="setDenoise" value="' + esc(st.sd.denoise) + '"></label></div></div>';

    html += '<div class="h2">AI 续写默认参数</div><div class="card">' +
      '<div class="row">' +
        '<label class="field" style="flex:1">单次续写上限 (tokens)<input type="number" min="200" max="8000" id="setWpTokens" value="' + esc(wp.maxTokens || 2000) + '"></label>' +
        '<label class="field" style="flex:1">创意温度 (0.1~1.5)<input type="number" step="0.05" min="0.1" max="1.5" id="setWpTemp" value="' + esc(wp.temperature != null ? wp.temperature : 0.8) + '"></label>' +
      '</div>' +
      '<label class="field" style="margin:0">全局系统提示词（可选，每次续写自动注入）<textarea id="setWpPrompt" style="min-height:70px" placeholder="例如：注重心理描写与环境渲染，禁止说教和套话……">' + esc(wp.globalPrompt || '') + '</textarea></label>' +
    '</div>';

    html += '<div class="row" style="margin-top:4px"><button class="btn primary" data-act="saveSettings">💾 保存设置</button></div>';

    html += '<div class="h2">关于</div><div class="card muted">LocalDeploy v0.6.0 · 书库：' + esc(NS.paths.root) + '<br>生图引擎为内置 Anima-cpu（stable-diffusion.cpp，MIT；Anima 模型 CircleStone 非商用许可）+ SdMnn（MNN，Apache-2.0）+ WinkyUpscaler2（Apache-2.0），模型均下载式安装。</div>';
    $('main').innerHTML = html;
    document.querySelectorAll('[data-ldslider]').forEach((el) => {
      el.addEventListener('input', () => {
        const k = el.getAttribute('data-ldslider'); const v = parseInt(el.value, 10);
        const num = document.querySelector('[data-ldnum="' + k + '"]'); if (num) num.value = v;
        const lab = document.querySelector('[data-ldval="' + k + '"]'); if (lab) lab.textContent = v;
        const st2 = settings(); st2.llama = st2.llama || {}; const pp2 = pocketPrefs();
        if (k === 'batchSize' || k === 'threads') st2.llama[k] = v; else pp2[k] = v;
        NS.store.saveSettings(st2);
      });
    });
    const ldCtx = $('ldCtx');
    if (ldCtx) ldCtx.addEventListener('change', () => { const st2 = settings(); st2.llama = st2.llama || {}; st2.llama.ctxSize = parseInt(ldCtx.value, 10) || 2048; NS.store.saveSettings(st2); NS.toast('上下文长度已保存，重新加载模型生效'); });
    const ldLang = $('ldLang');
    if (ldLang) ldLang.addEventListener('change', () => { pocketPrefs().language = ldLang.value; NS.store.saveSettings(settings()); });
    const ldSp = $('ldSearchProvider');
    if (ldSp) ldSp.addEventListener('change', () => { pocketPrefs().searchProvider = ldSp.value; NS.store.saveSettings(settings()); renderSettingsView(); });
    const ldPort = $('ldApiPort');
    if (ldPort) ldPort.addEventListener('change', () => { pocketPrefs().apiPort = parseInt(ldPort.value, 10) || 8080; NS.store.saveSettings(settings()); syncNativePrefs(); renderSettingsView(); });
    ['setUiScale', 'setEdFs', 'setEdLh', 'setKeepScreen', 'setAutoIndent'].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener('change', () => saveSettingsView());
    });
  }

  function saveSettingsView() {
    const st = settings();
    st.theme = 'localdeploy_dark';
    if (st.uiPrefs) {
      delete st.uiPrefs.followSystemDark;
      delete st.uiPrefs.lightTheme;
      delete st.uiPrefs.darkTheme;
    }
    document.querySelectorAll('#main .card[data-bi]').forEach((card) => {
      const i = parseInt(card.getAttribute('data-bi'), 10);
      const b = st.textBackends[i];
      if (!b) return;
      card.querySelectorAll('[data-bf]').forEach((inp) => {
        const f = inp.getAttribute('data-bf');
        b[f] = (f === 'contextWindow' || f === 'maxTokens') ? (parseInt(inp.value, 10) || 0) : inp.value.trim();
      });
    });
    if ($('setDefaultBackend')) st.defaultTextBackend = $('setDefaultBackend').value;
    if ($('setDefaultRatio')) st.defaultRatio = $('setDefaultRatio').value;
    if ($('setDenoise')) st.sd.denoise = parseFloat($('setDenoise').value) || 0.55;
    if ($('setDailyTarget')) st.dailyTarget = Math.max(100, parseInt($('setDailyTarget').value, 10) || 4000);
    if ($('setUiScale') || $('setEdFs') || $('setKeepScreen')) {
      const prevUi = st.uiPrefs || {};
      st.uiPrefs = Object.assign({}, prevUi, {
        uiScale: $('setUiScale') ? $('setUiScale').value : (prevUi.uiScale || 'sm'),
        editorFontSize: $('setEdFs') ? (parseInt($('setEdFs').value, 10) || 17) : (prevUi.editorFontSize || 17),
        editorLineHeight: $('setEdLh') ? (parseFloat($('setEdLh').value) || 1.9) : (prevUi.editorLineHeight || 1.9),
        keepScreenOn: $('setKeepScreen') ? $('setKeepScreen').checked : !!prevUi.keepScreenOn,
        autoIndent: $('setAutoIndent') ? $('setAutoIndent').checked : (prevUi.autoIndent !== false),
      });
    }
    if ($('setWpTokens') || $('setWpTemp') || $('setWpPrompt')) {
      const prevWp = st.writingPrefs || {};
      st.writingPrefs = {
        maxTokens: $('setWpTokens') ? (parseInt($('setWpTokens').value, 10) || 2000) : (prevWp.maxTokens || 2000),
        temperature: $('setWpTemp') ? (parseFloat($('setWpTemp').value) || 0.8) : (prevWp.temperature != null ? prevWp.temperature : 0.8),
        globalPrompt: $('setWpPrompt') ? $('setWpPrompt').value.trim() : (prevWp.globalPrompt || ''),
      };
    }
    S.settings = st;
    NS.store.saveSettings(st);
    applyTheme();
    applyUiPrefs();
    NS.toast('设置已保存并立即生效');
  }

  // ============================================================ 渲染分发

  function render() {
    S.settings = NS.store.readSettings();
    applyTheme(activeThemeId());
    $('topbar').classList.toggle('has-back', S.view === 'writing');
    $('topbar').style.display = S.view === 'chat' ? 'none' : '';
    document.body.classList.toggle('ld-chat-view', S.view === 'chat');
    const tabbar = $('tabbar');
    if (tabbar) tabbar.classList.toggle('hidden', S.view === 'writing');
    document.querySelectorAll('#tabbar .tab').forEach((t) => t.classList.toggle('active', t.getAttribute('data-view') === S.view));
    renderStatusPill();
    if (S.view === 'home') renderHome();
    else if (S.view === 'chat') renderChat();
    else if (S.view === 'pals') renderPalsPage();
    else if (S.view === 'bench') renderBench();
    else if (S.view === 'about') renderAbout();
    else if (S.view === 'shelf') renderShelf();
    else if (S.view === 'workbench') renderWorkbench();
    else if (S.view === 'writing') renderWriting();
    else if (S.view === 'engine') renderEngine();
    else if (S.view === 'settings') renderSettingsView();
  }

  // ============================================================ 动作表

  const ACTIONS = {
    back: () => window.__onBack(),
    closeOverlay: () => closeOverlay(),
    topRightAct: () => {
      if (S.view === 'writing') openStatusControlSheet();
      else setView('settings');
    },
    openStatusControl: () => openStatusControlSheet(),
    quickPickBackend: (el) => {
      const name = el.getAttribute('data-name');
      S.settings.defaultTextBackend = name;
      NS.store.saveSettings(S.settings);
      NS.toast('已切换模型：' + name);
      openStatusControlSheet();
      renderStatusPill();
    },
    saveDailyTarget: () => {
      const val = Math.max(100, parseInt(($('quickDailyTarget') && $('quickDailyTarget').value) || '4000', 10) || 4000);
      S.settings.dailyTarget = val;
      NS.store.saveSettings(S.settings);
      NS.toast('每日目标已更新为 ' + val + ' 字');
      openStatusControlSheet();
      renderStatusPill();
    },
    quickEngineStart: () => {
      const st = settings();
      if ((st.engine && st.engine.backend) === 'kengine' && !chipInfo().isSnapdragon) {
        st.engine.backend = 'local_dream';
        try { NS.store.saveSettings(st); } catch (e) {}
        closeOverlay(); setView('engine');
        NS.toast('本机芯片无骁龙 Hexagon NPU，Kengine 用不了，已切内置生图');
        return;
      }
      if ((st.engine && st.engine.backend) === 'kengine') {
        const k = st.kengine || {};
        autoMountDownloadedImageModels(st);
        if (!k.modelDir) { closeOverlay(); setView('engine'); NS.toast('请先下载生图模型'); return; }
        NS.toast('正在加载 Kengine…');
        const ok = NS.kengine.start(k.modelDir, k.modelType || 'anima_turbo', k.quant || 'int8');
        if (!ok) NS.toast('启动失败，请到引擎页查看部署说明与日志');
        setTimeout(() => { closeOverlay(); renderStatusPill(); }, 600);
        return;
      }
      const scan = autoDetectAll(st, true);
      if (!st.engine.model) {
        closeOverlay(); S.modelTab = 'image'; setView('engine');
        NS.toast(scan.mismatch.length ? '已下载的是 safetensors 本机跑不了，请一键下载 SD1.5 MNN' : '还没可跑的生图模型，请一键下载 SD1.5 MNN');
        return;
      }
      NS.toast('正在加载内置生图…');
      const ok = NS.engine.start(st.engine.model, st.engine.type || 'sdxl', st.engine.port || 0, !!st.engine.lowram);
      if (!ok) NS.toast('启动失败，请到引擎页看日志');
      setTimeout(() => { closeOverlay(); renderStatusPill(); }, 800);
    },
    quickEngineStop: () => {
      const st = settings();
      if ((st.engine && st.engine.backend) === 'kengine') NS.kengine.stop();
      else NS.engine.stop();
      NS.toast('引擎已卸载');
      setTimeout(() => { openStatusControlSheet(); renderStatusPill(); }, 300);
    },
    switchModelTab: (el) => {
      const dt = el.getAttribute('data-tab'); S.modelTab = (dt === 'image' || dt === 'hub') ? dt : 'text';
      render();
    },

    hubSetMode: (el) => {
      const m = el.getAttribute('data-mode') || 'text';
      S.hubMode = m;
      S.hubDetailItem = null;
      S.hubQuery = '';
      S.hubError = '';
      if (m === 'text' && S.hubMirror === 'civitai') S.hubMirror = 'hf-mirror';
      if (m === 'lora') {
        S.hubBaseModel = detectCurrentImageBase();
        S.hubResults = null;
        ACTIONS.hubSearch(null, true);
        return;
      }
      S.hubResults = null;
      renderEngine();
    },
    hubJumpImage: () => {
      S.modelTab = 'hub';
      S.hubMode = 'image';
      S.hubDetailItem = null;
      S.hubBaseModel = detectCurrentImageBase();
      S.hubResults = null;
      setView('engine');
    },
    hubJumpLora: () => {
      S.modelTab = 'hub';
      S.hubMode = 'lora';
      S.hubDetailItem = null;
      S.hubBaseModel = detectCurrentImageBase();
      S.hubQuery = '';
      S.hubResults = null;
      setView('engine');
      ACTIONS.hubSearch(null, true);
    },
    hubSetMirror: (el) => {
      const mr = el.getAttribute('data-mirror') === 'civitai' ? 'civitai' : 'hf-mirror';
      S.hubMirror = mr;
      S.hubDetailCache = {};
      NS.toast('已切换源站：' + (mr === 'civitai' ? 'CivitAI' : 'hf-mirror 国内镜像'));
      if (S.hubResults !== null || S.hubMode === 'lora') {
        ACTIONS.hubSearch(null, true);
      } else {
        renderEngine();
      }
    },
    hubQuickTag: (el) => {
      const q = el.getAttribute('data-q') || '';
      S.hubQuery = q;
      S.hubCategory = 'all';
      if (!q) {
        S.hubResults = null;
        S.hubError = '';
        renderEngine();
        return;
      }
      ACTIONS.hubSearch(null, true);
    },
    hubSetCategory: (el) => {
      const cat = el.getAttribute('data-cat') || 'all';
      S.hubCategory = cat;
      const meta = HUB_CATEGORIES.find((c) => c.key === cat) || HUB_CATEGORIES[0];
      S.hubQuery = meta.query || '';
      if (cat === 'all' && !S.hubQuery) {
        S.hubResults = null;
        S.hubError = '';
        renderEngine();
        return;
      }
      ACTIONS.hubSearch(null, true);
    },
    hubSetBaseModel: (el) => {
      S.hubBaseModel = el.getAttribute('data-base') || 'all';
      ACTIONS.hubSearch(null, true);
    },
    hubSearch: async (_el, keepStateQuery) => {
      if (!keepStateQuery) {
        const inp = $('hubSearchInput');
        if (inp) S.hubQuery = inp.value.trim();
      }
      const qRaw = (S.hubQuery || '').trim();
      // 直接在搜索框粘贴公开直链 → 一键直下！
      if (/^https?:\/\//i.test(qRaw)) {
        const fname = extractFilenameFromUrl(qRaw);
        startHubDownloadUrl(qRaw, fname);
        return;
      }
      const mode = S.hubMode || 'text';
      const mirror = S.hubMirror === 'civitai' ? 'civitai' : 'hf-mirror';
      const sort = S.hubSort || 'downloads';
      const baseMeta = HUB_BASE_MODELS.find((b) => b.key === S.hubBaseModel) || HUB_BASE_MODELS[0];

      if (mode === 'text' && !qRaw && S.hubCategory === 'all') {
        S.hubResults = null;
        S.hubError = '';
        renderEngine();
        return;
      }

      S.hubLoading = true;
      S.hubError = '';
      renderEngine();
      try {
        if (mirror === 'civitai' && mode !== 'text') {
          const cSort = sort === 'likes' ? 'Highest Rated' : (sort === 'lastModified' ? 'Newest' : 'Most Downloaded');
          const params = [
            'types=' + (mode === 'lora' ? 'LORA' : 'Checkpoint'),
            'sort=' + encodeURIComponent(cSort),
            'limit=20',
            'nsfw=true',
          ];
          if (qRaw) params.push('query=' + encodeURIComponent(qRaw));
          if (baseMeta.civit) params.push('baseModels=' + encodeURIComponent(baseMeta.civit));
          const url = 'https://civitai.com/api/v1/models?' + params.join('&');
          const res = await NS.http.request('GET', url, { Accept: 'application/json' });
          if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
          const data = JSON.parse(res.body || '{}');
          const items = Array.isArray(data.items) ? data.items : [];
          S.hubResults = items.map((x) => normalizeHubItem(x, 'civitai'));
        } else {
          const params = [];
          if (mode === 'text') {
            const catMeta = HUB_CATEGORIES.find((c) => c.key === S.hubCategory) || HUB_CATEGORIES[0];
            if (qRaw) params.push('search=' + encodeURIComponent(qRaw));
            params.push('filter=gguf');
            if (catMeta.filter) params.push('pipeline_tag=' + encodeURIComponent(catMeta.filter));
          } else {
            const terms = [];
            if (qRaw) terms.push(qRaw);
            if (baseMeta.hf) terms.push(baseMeta.hf);
            if (mode === 'lora' && !/lora/i.test(terms.join(' '))) terms.push('lora');
            params.push('search=' + encodeURIComponent(terms.join(' ').trim() || (mode === 'lora' ? 'lora' : 'diffusion')));
            params.push('filter=safetensors');
          }
          params.push('sort=' + encodeURIComponent(sort));
          params.push('direction=-1');
          params.push('limit=20');
          const url = hubApiHost() + '/api/models?' + params.join('&');
          const res = await NS.http.request('GET', url, { Accept: 'application/json' });
          if (res.status < 200 || res.status >= 300) throw new Error('HTTP ' + res.status);
          const arr = JSON.parse(res.body || '[]');
          S.hubResults = (Array.isArray(arr) ? arr : []).map((x) => normalizeHubItem(x, 'huggingface'));
        }
      } catch (e) {
        S.hubError = (e && e.message) ? e.message : String(e);
        S.hubResults = [];
      } finally {
        S.hubLoading = false;
        renderEngine();
      }
    },
    hubOpenDetail: (el) => {
      const idx = parseInt(el.getAttribute('data-idx') || '-1', 10);
      const list = S._hubDisplayed || [];
      if (idx < 0 || idx >= list.length) return;
      loadHubDetail(list[idx]);
    },
    hubCloseDetail: () => {
      S.hubDetailItem = null;
      renderEngine();
    },
    hubRetryDetail: () => {
      if (!S.hubDetailItem) return;
      const key = S.hubDetailItem.source + ':' + S.hubDetailItem.id;
      delete S.hubDetailCache[key];
      loadHubDetail(S.hubDetailItem);
    },
    hubOpenDetailPage: () => {
      if (S.hubDetailItem && S.hubDetailItem.pageUrl) NS.openUrl(S.hubDetailItem.pageUrl);
    },
    hubTranslateNotes: () => {
      triggerHubNotesTranslate(false);
    },
    hubToggleAutoTranslate: () => {
      S.settings.hubAutoTranslate = !(S.settings && S.settings.hubAutoTranslate);
      NS.store.saveSettings(S.settings);
      NS.toast(S.settings.hubAutoTranslate ? '已开启：打开详情页自动翻译中文' : '已关闭自动翻译');
      renderEngine();
      if (S.settings.hubAutoTranslate && S.hubDetailNotes && !S.hubDetailShowTrans) {
        triggerHubNotesTranslate(true);
      }
    },
    hubCopyTrigger: (el) => {
      const w = el.getAttribute('data-word') || '';
      if (!w) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(w).then(() => NS.toast('已复制触发词：' + w)).catch(() => NS.toast('触发词：' + w));
      } else {
        NS.toast('触发词：' + w);
      }
    },
    hubDownloadDetailFile: (el) => {
      const idx = parseInt(el.getAttribute('data-idx') || '-1', 10);
      const files = S.hubDetailFiles || [];
      if (idx < 0 || idx >= files.length) return;
      const f = files[idx];
      startHubDownloadUrl(f.url, f.name);
    },
    hubCancelDl: () => {
      if (S.hubDl && S.hubDl.id) NS.downloader.cancel(S.hubDl.id);
      NS.setKeepScreenOn(false);
    },
    hubDismissDl: () => {
      S.hubDl = null;
      renderEngine();
    },
    hubDeleteLocal: (el) => {
      uninstallLocalModelAsk(
        el.getAttribute('data-path') || '',
        el.getAttribute('data-name') || '',
        Number(el.getAttribute('data-size')) || 0
      );
    },
    uninstallLocalModel: (el) => {
      uninstallLocalModelAsk(
        el.getAttribute('data-path') || '',
        el.getAttribute('data-name') || '',
        Number(el.getAttribute('data-size')) || 0
      );
    },
    uninstallLocalModelConfirm: (el) => {
      const p = el.getAttribute('data-path') || '';
      const name = el.getAttribute('data-name') || '';
      closeOverlay();
      if (!p) return;
      // 复用现有 deleteLocalFile 通道（bridge NS.downloader.deleteFile ->
      // shim 过滤本地模型缓存 -> RN 物理删除后回调 __nsLocalFileDeleted
      // 刷新识别）；这里先本地刷新一次，RN 回调再刷新一次对齐真实文件。
      if (NS.downloader && NS.downloader.deleteFile(p)) {
        NS.toast('已卸载模型' + (name ? '：' + name : ''));
        refreshAfterModelUninstall(p);
      } else {
        NS.toast('卸载失败');
      }
    },
    applyImgRecipe: (el) => {
      const id = el.getAttribute('data-rid') || '';
      const r = allImgRecipes().find((x) => x.id === id);
      if (!r) return;
      if (!S._illSnapshot) S._illSnapshot = snapshotIllParams();
      applyRecipeValuesToPanel(r);
      S.settings.lastImgRecipeId = r.id;
      NS.store.saveSettings(S.settings);
      NS.toast('已套用配方：' + r.name);
    },
    saveImgRecipe: () => {
      const name = prompt('给当前配方起个名字（会保存步数、CFG、画幅、正面后缀与负面词）：', '我的配方');
      if (!name || !name.trim()) return;
      const cur = snapshotIllParams();
      const id = 'custom_' + Date.now();
      const rec = {
        id,
        name: name.trim(),
        tag: name.trim().slice(0, 8),
        builtin: false,
        steps: cur.steps,
        cfg: cur.cfg,
        ratio: cur.ratio,
        framing: cur.framing,
        suffix: cur.suffix,
        neg: cur.neg,
      };
      S.settings.imgRecipes = Array.isArray(S.settings.imgRecipes) ? S.settings.imgRecipes : [];
      S.settings.imgRecipes.push(rec);
      S.settings.lastImgRecipeId = id;
      NS.store.saveSettings(S.settings);
      const sel = $('illRecipeSel');
      if (sel) {
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = rec.name + '（自定义）';
        sel.appendChild(opt);
        sel.value = id;
      }
      if (S.ill) S.ill.recipeId = id;
      NS.toast('已保存配方：' + rec.name);
    },
    restoreImgRecipe: () => {
      if (!S._illSnapshot) {
        NS.toast('还没有切换过配方，无需复原');
        return;
      }
      applyRecipeValuesToPanel(S._illSnapshot);
      S._illSnapshot = null;
      NS.toast('已复原到切换前的参数');
    },
    toggleIllParams: () => {
      const d = $('illParamsDrawer');
      if (!d) return;
      const hidden = d.classList.toggle('hidden');
      if (S.ill) S.ill.showParams = !hidden;
    },
    delImgRecipe: (el) => {
      const id = el.getAttribute('data-rid') || '';
      if (!id) return;
      S.settings.imgRecipes = (S.settings.imgRecipes || []).filter((r) => r.id !== id);
      if (S.settings.lastImgRecipeId === id) S.settings.lastImgRecipeId = '';
      NS.store.saveSettings(S.settings);
      const sel = $('illRecipeSel');
      if (sel) {
        const opt = sel.querySelector('option[value="' + id + '"]');
        if (opt) opt.remove();
        sel.value = '';
      }
      if (S.ill) S.ill.recipeId = '';
      NS.toast('已删除自定义配方');
    },
    switchAssetCat: (el) => {
      const cat = el.getAttribute('data-cat') || 'char';
      if (S.ill) S.ill.assetCat = cat;
      refreshAssetBarDom();
    },
    insertAssetSnippet: (el) => {
      const txt = (el.getAttribute('data-txt') || '').trim();
      const charName = (el.getAttribute('data-char') || '').trim();
      if (charName) {
        document.querySelectorAll('#charChecks input').forEach((cb) => {
          if (cb.getAttribute('data-char') === charName) cb.checked = true;
        });
      }
      const p = $('illPrompt');
      if (p && txt) {
        const cur = p.value.trim();
        if (!cur) {
          p.value = txt;
        } else if (!cur.includes(txt)) {
          p.value = cur.replace(/[,，\s]+$/, '') + ', ' + txt;
        }
        updateTokenCount();
        NS.toast(charName ? ('已选中角色并插入：' + charName) : '已插入提示词片段');
      } else if (charName) {
        updateTokenCount();
        NS.toast('已勾选角色锁脸：' + charName);
      }
    },
    addAssetSnippet: (el) => {
      const cat = el.getAttribute('data-cat') || 'fx';
      const label = prompt('给这个资产片段起个短名字（如：银发双马尾 / 月下竹林）：', '');
      if (!label || !label.trim()) return;
      const text = prompt('输入要插入的英文提示词片段：', '');
      if (!text || !text.trim()) return;
      S.settings.assetSnippets = S.settings.assetSnippets || {};
      if (!Array.isArray(S.settings.assetSnippets[cat])) S.settings.assetSnippets[cat] = [];
      S.settings.assetSnippets[cat].push({ label: label.trim(), text: text.trim() });
      NS.store.saveSettings(S.settings);
      refreshAssetBarDom();
      NS.toast('已保存到资产库：' + label.trim());
    },
    cycleIllRatio: () => {
      const sel = $('illRatio');
      const cur = (sel && sel.value) || (S.ill && S.ill.ratio) || '3:4';
      const idx = ILL_RATIOS.indexOf(cur);
      const next = ILL_RATIOS[(idx + 1) % ILL_RATIOS.length];
      if (sel) sel.value = next;
      if (S.ill) S.ill.ratio = next;
      syncParamPillsDom();
    },
    cycleIllFraming: () => {
      const sel = $('illFraming');
      const cur = (sel && sel.value) || (S.ill && S.ill.framing) || '';
      const idx = Math.max(0, ILL_FRAMINGS.findIndex((x) => x[0] === cur));
      const next = ILL_FRAMINGS[(idx + 1) % ILL_FRAMINGS.length][0];
      if (sel) sel.value = next;
      if (S.ill) S.ill.framing = next;
      syncParamPillsDom();
      updateTokenCount();
    },
    enqueueCurrentIll: () => {
      const promptEl = $('illPrompt');
      const pTxt = (promptEl && promptEl.value || '').trim();
      if (!pTxt) { NS.toast('请先填写或提取场景提示词'); return; }
      const curP = snapshotIllParams();
      const chars = selectedCharList();
      const selScene = (S.ill && S.ill.scenes && S.ill.selected != null) ? S.ill.scenes[S.ill.selected] : null;
      S.illQueue.push({
        id: 'q_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
        book: S.book,
        title: (selScene && selScene.descZh) ? selScene.descZh.slice(0, 18) : pTxt.slice(0, 20),
        prompt: pTxt,
        chars,
        framing: curP.framing,
        ratio: curP.ratio,
        steps: curP.steps,
        cfg: curP.cfg,
        suffix: curP.suffix,
        neg: curP.neg,
        status: 'queued',
        sub: curP.ratio + ' · ' + curP.steps + '步 · CFG ' + curP.cfg,
      });
      updateQueueBadge();
      NS.toast('已加入后台生图队列（当前 ' + S.illQueue.length + ' 项）');
      runIllQueueWorker();
    },
    enqueueAllScenes: () => {
      const scenes = (S.ill && S.ill.scenes) || [];
      if (!scenes.length) { NS.toast('请先点「从本章提取场景」'); return; }
      const curP = snapshotIllParams();
      const allChars = NS.store.listCharacters(S.book) || [];
      scenes.forEach((sc, idx) => {
        const chars = (sc.characters || []).map((n) => allChars.find((c) => c.name === n)).filter(Boolean);
        S.illQueue.push({
          id: 'q_' + Date.now() + '_' + idx,
          book: S.book,
          title: (sc.descZh || ('场景 ' + (idx + 1))).slice(0, 18),
          prompt: sc.promptEn || '',
          chars,
          framing: curP.framing,
          ratio: curP.ratio,
          steps: curP.steps,
          cfg: curP.cfg,
          suffix: curP.suffix,
          neg: curP.neg,
          status: 'queued',
          sub: curP.ratio + ' · ' + curP.steps + '步 · CFG ' + curP.cfg,
        });
      });
      updateQueueBadge();
      NS.toast('已将 ' + scenes.length + ' 个分镜全部入队，开始后台顺序生成');
      closeOverlay();
      runIllQueueWorker();
    },
    openIllQueueModal: () => {
      S.illQueueOpen = true;
      openOverlay(buildQueueModalHtml());
      S.illQueueOpen = true;
    },
    startIllQueue: () => {
      runIllQueueWorker();
    },
    stopIllQueue: () => {
      S.illQueueStop = true;
      NS.toast('将在当前这张完成后停止后续排队任务');
    },
    clearDoneIllQueue: () => {
      S.illQueue = (S.illQueue || []).filter((x) => x.status === 'queued' || x.status === 'running');
      refreshQueueModalIfOpen();
    },
    llamaPickModel: async () => {
      NS.toast('请选择手机上现有的 .gguf 模型文件');
      const picked = await NS.pickFile('gguf');
      if (!picked || !picked.path) {
        if (picked && picked.error) NS.toast(picked.error);
        return;
      }
      S.settings.llama = S.settings.llama || {};
      S.settings.llama.modelPath = picked.path;
      S.settings.llama.modelName = picked.name || picked.path.split('/').pop();
      NS.store.saveSettings(S.settings);
      NS.toast('已选择模型：' + S.settings.llama.modelName);
      renderEngine();
    },
    llamaScanLocal: () => {
      if (!NS.fs || !NS.fs.list || !NS.fs.exists) { NS.toast('当前环境不支持目录扫描'); return; }
      const roots = [
        '/sdcard/NovelStudio/models',
        '/sdcard/Download',
        '/sdcard/Documents',
        '/sdcard/Models',
        '/sdcard/models',
        '/sdcard/LLM',
        '/sdcard/Ollama',
        '/sdcard/PocketPal',
        '/sdcard/ChatterUI',
        '/sdcard/SillyTavern',
      ];
      // 顺带扫描一级 /sdcard 子目录（跳过系统与游戏目录）
      const skip = new Set([
        'android', 'miui', 'pictures', 'music', 'movies', 'dcim', 'notifications', 'ringtones', 'alarms', 'podcasts', 'audiobooks',
        'tencent', 'baidunetdisk', 'quarkdownloads', 'dsh-go', 'dev.kroma.open',
        '游戏', 'game', 'games', 'gamehub', 'winlator', 'eggns', 'emulator', 'roms', 'rom', 'steam', 'pc', 'switch', 'psp', 'yuzu', 'suyu', 'citron', 'rpg',
      ]);
      const isSkip = (name) => skip.has(String(name || '').toLowerCase());
      const seenDir = new Set();
      const seenFile = new Set();
      const found = [];
      const queue = [];
      roots.forEach((r) => {
        if (!seenDir.has(r) && NS.fs.exists(r)) { seenDir.add(r); queue.push({ dir: r, depth: 0 }); }
      });
      try {
        (NS.fs.list('/sdcard') || []).forEach((f) => {
          if (f && f.isDir && f.name && !f.name.startsWith('.') && !isSkip(f.name)) {
            const p = '/sdcard/' + f.name;
            if (!seenDir.has(p)) { seenDir.add(p); queue.push({ dir: p, depth: 1 }); }
          }
        });
      } catch (_) {}
      let visited = 0;
      while (queue.length && visited < 280) {
        const cur = queue.shift();
        visited++;
        let items = [];
        try { items = NS.fs.list(cur.dir) || []; } catch (_) { continue; }
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          if (!it || !it.name || it.name.startsWith('.')) continue;
          const full = NS.fs.join ? NS.fs.join(cur.dir, it.name) : (cur.dir + '/' + it.name);
          if (it.isDir) {
            if (cur.depth < 3 && !isSkip(it.name) && !seenDir.has(full)) {
              seenDir.add(full);
              queue.push({ dir: full, depth: cur.depth + 1 });
            }
          } else if (/\.gguf$/i.test(it.name) && !seenFile.has(full)) {
            seenFile.add(full);
            found.push({ name: it.name, path: full, size: Number(it.size) || 0 });
          }
        }
      }
      // 主模型优先、体积从大到小排序（mmproj 放后面）
      found.sort((a, b) => {
        const am = /mmproj/i.test(a.name) ? 1 : 0;
        const bm = /mmproj/i.test(b.name) ? 1 : 0;
        if (am !== bm) return am - bm;
        return (b.size || 0) - (a.size || 0);
      });
      S.llamaScanResults = found;
      S.llamaScanEmpty = found.length === 0;
      renderEngine();
      NS.toast(found.length ? ('扫描到 ' + found.length + ' 个 GGUF 模型') : '未扫描到 .gguf 文件');
    },
    llamaUseScanned: (el) => {
      const path = el.getAttribute('data-path') || '';
      const name = el.getAttribute('data-name') || path.split('/').pop();
      if (!path) return;
      S.settings.llama = S.settings.llama || {};
      S.settings.llama.modelPath = path;
      S.settings.llama.modelName = name;
      NS.store.saveSettings(S.settings);
      NS.toast('已选用模型：' + name);
      renderEngine();
    },
    llamaClearScan: () => {
      S.llamaScanResults = [];
      S.llamaScanEmpty = false;
      renderEngine();
    },
    llamaSaveParams: () => {
      const st = S.settings;
      st.llama = st.llama || {};
      if ($('llamaThreads')) st.llama.threads = Math.max(1, parseInt($('llamaThreads').value, 10) || 6);
      if ($('llamaCtx')) st.llama.ctxSize = Math.max(512, parseInt($('llamaCtx').value, 10) || 4096);
      if ($('llamaBatch')) st.llama.batchSize = Math.max(64, parseInt($('llamaBatch').value, 10) || 512);
      if ($('llamaGpu')) st.llama.gpuLayers = Math.max(0, parseInt($('llamaGpu').value, 10) || 0);
      if ($('llamaTemp')) st.llama.temperature = Math.max(0, Math.min(2, parseFloat($('llamaTemp').value) || 0.7));
      if ($('llamaMaxTok')) st.llama.maxTokens = Math.max(64, parseInt($('llamaMaxTok').value, 10) || 1024);
      NS.store.saveSettings(st);
      NS.toast('已保存内置 llama.cpp 参数');
    },
    llamaResetDefaults: () => {
      const lStatus = (NS.llama && NS.llama.status) ? NS.llama.status() : {};
      const rec = lStatus.recommended || { threads: 6, ctxSize: 4096, batchSize: 512, gpuLayers: 0, temperature: 0.7, maxTokens: 1024 };
      S.settings.llama = S.settings.llama || {};
      S.settings.llama.threads = rec.threads;
      S.settings.llama.ctxSize = rec.ctxSize;
      S.settings.llama.batchSize = rec.batchSize;
      S.settings.llama.gpuLayers = rec.gpuLayers;
      S.settings.llama.temperature = rec.temperature;
      S.settings.llama.maxTokens = rec.maxTokens;
      NS.store.saveSettings(S.settings);
      renderEngine();
      NS.toast('已恢复当前手机推荐参数');
    },
    llamaStart: () => {
      ACTIONS.llamaSaveParams();
      const lcfg = (S.settings && S.settings.llama) || {};
      if (!lcfg.modelPath) {
        NS.toast('请先点击「选择本地 GGUF 模型文件」');
        return;
      }
      const pp = pocketPrefs();
      // 加载前按本机配置自动调到最适合的参数
      try {
        const rec = (NS.llama.status().recommended) || {};
        const gb = rec.totalMB ? rec.totalMB / 1024 : 8;
        lcfg.threads = rec.threads || 6;
        lcfg.ctxSize = gb >= 11 ? 4096 : gb >= 7 ? 4096 : 2048;
        lcfg.batchSize = gb >= 7 ? 512 : 256;
        pp.ubatchSize = gb >= 7 ? 512 : 256;
        pp.useMmap = true;
        pp.useMlock = false;
        const st2 = settings(); st2.llama = lcfg; st2.pocket = pp; NS.store.saveSettings(st2);
      } catch (e) {}
      const doLoad = () => {
        const ok = NS.llama && NS.llama.start(lcfg.modelPath, {
          threads: lcfg.threads,
          ctxSize: lcfg.ctxSize,
          batchSize: lcfg.batchSize,
          ubatchSize: pp.ubatchSize || 512,
          useMmap: pp.useMmap !== false,
          useMlock: !!pp.useMlock,
          useRepack: !!pp.useRepack,
          gpuLayers: lcfg.gpuLayers,
          temperature: lcfg.temperature,
          maxTokens: lcfg.maxTokens,
        });
        const st = (NS.llama && NS.llama.status) ? NS.llama.status() : {};
        NS.toast(ok ? '模型加载成功' : (st.lastError || '加载失败，请查看日志'));
        if (S.view === 'engine') renderEngine();
      };
      if (pp.autoNavChat) {
        S.chatMsgs = null;
        setView('chat');
        NS.toast('正在加载模型…');
        setTimeout(doLoad, 80);
      } else doLoad();
    },
    llamaStop: () => {
      if (NS.llama) NS.llama.stop();
      NS.toast('已卸载内置 llama.cpp 模型');
      renderEngine();
    },
    llamaRefresh: () => {
      renderEngine();
    },
    goModelHub: () => { S.modelTab = 'text'; setView('engine'); },
    goModelImageFromSheet: () => { closeOverlay(); S.modelTab = 'image'; setView('engine'); },
    addPresetBackend: (el) => {
      const key = el.getAttribute('data-preset');
      const p = TEXT_ENGINE_PRESETS.find((x) => x.key === key);
      if (!p) return;
      const st = settings();
      st.textBackends = st.textBackends || [];
      let name = p.name;
      if (st.textBackends.some((b) => b.name === name)) name = p.name + ' #' + (st.textBackends.length + 1);
      st.textBackends.push({
        name,
        baseUrl: p.baseUrl,
        apiKey: '',
        model: p.model,
        contextWindow: p.contextWindow,
        temperature: 0.8,
        maxTokens: p.maxTokens,
      });
      if (!st.defaultTextBackend) st.defaultTextBackend = name;
      S.settings = st;
      NS.store.saveSettings(st);
      render();
      NS.toast('已添加预设：' + name + '（请填写 Key 或点获取模型）');
    },
    fillRemoteImgPreset: (el) => {
      const key = el.getAttribute('data-preset');
      const p = REMOTE_IMG_PRESETS.find((x) => x.key === key);
      if (!p) return;
      if ($('remImgUrl')) $('remImgUrl').value = p.baseUrl;
      if ($('remImgModel')) $('remImgModel').value = p.model;
      NS.toast('已填入 ' + p.label + ' 预设，填好 Key 后点击保存');
    },
    saveRemoteImg: () => {
      const st = settings();
      st.engine = st.engine || {};
      st.engine.backend = 'remote';
      st.engine.remote = {
        baseUrl: $('remImgUrl') ? $('remImgUrl').value.trim() : '',
        apiKey: $('remImgKey') ? $('remImgKey').value.trim() : '',
        model: $('remImgModel') ? $('remImgModel').value.trim() : '',
      };
      S.settings = st;
      NS.store.saveSettings(st);
      render();
      NS.toast('云端生图配置已保存');
    },
    fetchRemoteImgModels: async () => {
      const baseUrl = $('remImgUrl') ? $('remImgUrl').value.trim() : '';
      const apiKey = $('remImgKey') ? $('remImgKey').value.trim() : '';
      const curModel = $('remImgModel') ? $('remImgModel').value.trim() : '';
      if (!baseUrl) { NS.toast('请先填写云端生图 Base URL'); return; }
      NS.toast('正在获取可用模型列表…');
      try {
        const models = await NS.textBackend.listModels({ baseUrl, apiKey });
        openOverlay(
          '<div class="grab"></div><h3>选择云端生图模型（共 ' + models.length + ' 个）</h3>' +
          '<input type="text" id="remImgFilter" placeholder="输入关键词筛选（如 flux / kolors / image）…" style="margin-bottom:6px">' +
          '<div class="model-pick-list" id="remImgPickList">' +
            models.map((m) => '<button class="model-pick-item' + (m === curModel ? ' active' : '') + '" data-act="pickRemoteImgModel" data-model="' + esc(m) + '">' + esc(m) + '</button>').join('') +
          '</div>'
        );
        setTimeout(() => {
          const inp = $('remImgFilter');
          if (inp) inp.addEventListener('input', () => {
            const q = inp.value.trim().toLowerCase();
            const list = $('remImgPickList');
            if (!list) return;
            const filtered = models.filter((m) => m.toLowerCase().includes(q));
            list.innerHTML = filtered.map((m) => '<button class="model-pick-item' + (m === curModel ? ' active' : '') + '" data-act="pickRemoteImgModel" data-model="' + esc(m) + '">' + esc(m) + '</button>').join('') || '<div class="muted">没有匹配的模型</div>';
          });
        });
      } catch (e) {
        NS.toast(e.message || '获取模型失败');
      }
    },
    pickRemoteImgModel: (el) => {
      const model = el.getAttribute('data-model');
      if ($('remImgModel')) $('remImgModel').value = model;
      closeOverlay();
      NS.toast('已选择生图模型：' + model + '（记得点保存）');
    },
    switchImgBackend: (el) => {
      const raw = el.getAttribute('data-kind');
      if (raw === 'kengine' && !chipInfo().isSnapdragon) {
        NS.toast('本机芯片无骁龙 Hexagon NPU，Kengine 用不了，已推荐内置生图');
        return;
      }
      const kind = (raw === 'kengine' || raw === 'remote' || raw === 'anima') ? raw : 'local_dream';
      S.settings.engine.backend = kind;
      NS.store.saveSettings(S.settings);
      render();
      const label = kind === 'kengine' ? 'Kengine (Metheus)' : (kind === 'remote' ? '云端生图 API' : (kind === 'anima' ? 'Anima-cpu' : 'SD1.5 内置生图'));
      NS.toast('当前生图引擎：' + label);
    },
    pickKengineDir: async () => {
      const dir = await NS.pickDirectory('kengine_model');
      if (!dir) return;
      S.settings.kengine = S.settings.kengine || {};
      S.settings.kengine.modelDir = dir;
      const scan = scanKengineAutoMount(dir);
      S.settings.kengine.detectedQuantsByPath = scan.quantsByPath;
      S.settings.kengine.detectedQuantsByKey = scan.quantsByKey;
      if (scan.firstModelPath && !S.kengShowAllModels) {
        S.settings.kengine.modelType = scan.firstModelPath;
      } else if (scan.firstKey && S.kengShowAllModels) {
        S.settings.kengine.modelType = scan.firstKey;
      }
      if (scan.firstQuant) {
        S.settings.kengine.quant = scan.firstQuant;
      }
      NS.store.saveSettings(S.settings);
      render();
      if (scan.count > 0) {
        NS.toast('已自动挂载 ' + scan.count + ' 个模型' + (scan.firstQuant ? (' · 自动精度 ' + scan.firstQuant.toUpperCase()) : ''));
      } else {
        NS.toast('已选择模型目录（暂未识别到模型子目录）');
      }
    },
    kengineStart: () => {
      const st = settings();
      st.kengine = st.kengine || {};
      if ($('kengModelType')) st.kengine.modelType = $('kengModelType').value;
      if ($('kengQuant')) st.kengine.quant = $('kengQuant').value;
      if ($('kengUpscale')) st.kengine.upscale2x = $('kengUpscale').checked;
      NS.store.saveSettings(st);
      if (!st.kengine.modelDir) { NS.toast('请先选择模型文件夹'); return; }
      NS.toast('正在加载 Kengine…');
      const ok = NS.kengine.start(st.kengine.modelDir, st.kengine.modelType, st.kengine.quant);
      if (!ok) NS.toast('加载失败，请看下方日志');
      setTimeout(() => render(), 400);
    },
    kengineStop: () => { NS.kengine.stop(); NS.toast('Kengine 已卸载'); setTimeout(() => render(), 200); },
    kengOpenModelSheet: () => {
      const st = settings();
      const kcfg = st.kengine || {};
      const local = scanDownloadedImageModels(kcfg);
      const localByVal = {};
      local.forEach((it) => { localByVal[it.value] = it; });
      const curVal = kcfg.modelType || (local[0] ? local[0].value : 'anima_turbo');
      const showAll = !!S.kengShowAllModels;

      let body = '<div class="grab"></div>' +
        '<div class="row" style="justify-content:space-between;align-items:center;margin-bottom:8px">' +
          '<h3 style="margin:0">选择生图模型</h3>' +
          '<button class="btn ghost sm" data-act="kengToggleSheetAll" style="padding:3px 10px;font-size:11px">' + (showAll ? '只看已下载 (' + local.length + ')' : '查看全部预设') + '</button>' +
        '</div>' +
        '<div class="keng-sheet-list">';

      if (!showAll) {
        if (!local.length) {
          body += '<div class="muted" style="padding:18px 8px;text-align:center;font-size:12px">当前目录暂未扫描到已下载模型。<br>可点右上角「查看全部预设」或先选择模型文件夹。</div>';
        } else {
          const byGroup = {};
          local.forEach((it) => {
            if (!byGroup[it.group]) byGroup[it.group] = [];
            byGroup[it.group].push(it);
          });
          const order = KENGINE_MODEL_GROUPS.map((g) => g.group).concat(['其他本地模型']);
          order.filter((g) => byGroup[g] && byGroup[g].length).forEach((g) => {
            body += '<div class="keng-sheet-group">' + esc(g) + '</div>';
            byGroup[g].forEach((it) => {
              const act = it.value === curVal;
              body += '<button class="keng-sheet-opt' + (act ? ' active' : '') + '" data-act="kengPickModelOpt" data-val="' + esc(it.value) + '" data-q="' + esc(it.quant || '') + '">' +
                '<div style="flex:1;min-width:0">' +
                  '<div style="font-size:13px;font-weight:650">' + esc(it.label) + '</div>' +
                  '<div class="muted" style="font-size:11px;margin-top:2px">' + esc(it.sub) + '</div>' +
                '</div>' +
                '<div class="row" style="gap:5px;flex-shrink:0">' +
                  (it.quant ? '<span class="keng-badge-q">' + esc(it.quant.toUpperCase()) + '</span>' : '') +
                  '<span class="keng-badge-ok">已下载</span>' +
                  (act ? '<span style="color:var(--acc);font-weight:700">✓</span>' : '') +
                '</div>' +
              '</button>';
            });
          });
        }
      } else {
        KENGINE_MODEL_GROUPS.forEach((g) => {
          body += '<div class="keng-sheet-group">' + esc(g.group) + '</div>';
          g.items.forEach(([v, title, sub]) => {
            const loc = localByVal[v];
            const act = v === curVal;
            body += '<button class="keng-sheet-opt' + (act ? ' active' : '') + '" data-act="kengPickModelOpt" data-val="' + esc(v) + '" data-q="' + esc((loc && loc.quant) || '') + '">' +
              '<div style="flex:1;min-width:0">' +
                '<div style="font-size:13px;font-weight:650">' + esc(title) + '</div>' +
                '<div class="muted" style="font-size:11px;margin-top:2px">' + esc(loc ? ('已下载 · ' + loc.sub) : sub) + '</div>' +
              '</div>' +
              '<div class="row" style="gap:5px;flex-shrink:0">' +
                (loc && loc.quant ? '<span class="keng-badge-q">' + esc(loc.quant.toUpperCase()) + '</span>' : '') +
                (loc ? '<span class="keng-badge-ok">已下载</span>' : '') +
                (act ? '<span style="color:var(--acc);font-weight:700">✓</span>' : '') +
              '</div>' +
            '</button>';
          });
        });
      }
      body += '</div><div class="muted" style="text-align:center;margin-top:10px;font-size:11px">点空白处关闭</div>';
      openOverlay(body);
    },
    kengToggleSheetAll: () => {
      S.kengShowAllModels = !S.kengShowAllModels;
      ACTIONS.kengOpenModelSheet();
    },
    kengPickModelOpt: (el) => {
      const val = el.getAttribute('data-val') || '';
      const qAttr = el.getAttribute('data-q') || '';
      if (!val) return;
      S.settings.kengine = S.settings.kengine || {};
      S.settings.kengine.modelType = val;
      const autoQ = qAttr || detectQuantFromNames([val]);
      if (autoQ) S.settings.kengine.quant = autoQ;
      NS.store.saveSettings(S.settings);
      closeOverlay();
      renderEngine();
      const meta = findKengineModelMeta(val);
      const name = meta ? meta.title : NS.fs.baseName(val);
      NS.toast('已选择 ' + name + (autoQ ? (' · 自动精度 ' + autoQ.toUpperCase()) : ''));
    },
    kengOpenQuantSheet: () => {
      const kcfg = (settings().kengine) || {};
      const curQ = kcfg.quant || 'int8';
      let body = '<div class="grab"></div><h3 style="margin-bottom:10px">选择权重精度</h3>';
      KENGINE_QUANTS.forEach(([v, title, desc]) => {
        const act = v === curQ;
        body += '<button class="keng-sheet-opt' + (act ? ' active' : '') + '" data-act="kengPickQuantOpt" data-val="' + esc(v) + '">' +
          '<div style="flex:1;min-width:0">' +
            '<div style="font-size:13px;font-weight:650">' + esc(title) + '</div>' +
            '<div class="muted" style="font-size:11px;margin-top:2px">' + esc(desc) + '</div>' +
          '</div>' +
          (act ? '<span style="color:var(--acc);font-weight:700;flex-shrink:0">✓</span>' : '') +
        '</button>';
      });
      body += '<div class="muted" style="text-align:center;margin-top:10px;font-size:11px">点空白处关闭</div>';
      openOverlay(body);
    },
    kengPickQuantOpt: (el) => {
      const q = el.getAttribute('data-val') || 'int8';
      S.settings.kengine = S.settings.kengine || {};
      S.settings.kengine.quant = q;
      NS.store.saveSettings(S.settings);
      closeOverlay();
      renderEngine();
      NS.toast('权重精度已切换为 ' + q.toUpperCase());
    },
    kengToggleStorage: () => {
      if (S.kengStorageOpen) {
        S.kengStorageOpen = false;
        renderEngine();
        return;
      }
      S.kengStorageOpen = true;
      S.kengStorageData = scanModelStorageSummary((S.settings && S.settings.kengine) || {});
      renderEngine();
    },
    kengRefreshStorage: () => {
      S.kengStorageOpen = true;
      S.kengStorageData = scanModelStorageSummary((S.settings && S.settings.kengine) || {});
      renderEngine();
      NS.toast('已重新统计模型空间占用');
    },
    kengStorageDelAsk: (el) => {
      const idx = parseInt(el.getAttribute('data-idx'), 10);
      const it = S.kengStorageData && S.kengStorageData.items && S.kengStorageData.items[idx];
      if (!it || it.protected) return;
      openOverlay(
        '<div class="grab"></div><h3>确认永久删除？</h3>' +
        '<div style="font-size:13px;font-weight:650;margin-bottom:4px">' + esc(it.title) + '</div>' +
        '<div class="muted" style="font-size:12px;margin-bottom:8px">预计释放空间：<b>' + esc(fmtBytes(it.size || 0)) + '</b></div>' +
        '<div class="muted" style="font-size:11px;word-break:break-all;background:var(--bg2);padding:8px 10px;border-radius:10px;margin-bottom:12px">' +
          it.paths.map((pp) => esc(pp)).join('<br>') +
        '</div>' +
        '<div class="actions"><button class="btn danger" data-act="kengStorageDelConfirm" data-idx="' + idx + '">确认永久删除</button></div>' +
        '<div class="muted" style="text-align:center;margin-top:10px">点空白处取消</div>'
      );
    },
    kengStorageDelConfirm: (el) => {
      const idx = parseInt(el.getAttribute('data-idx'), 10);
      const it = S.kengStorageData && S.kengStorageData.items && S.kengStorageData.items[idx];
      closeOverlay();
      if (!it || it.protected) return;
      let okAll = true;
      (it.paths || []).forEach((pp) => {
        if (!NS.fs.del(pp)) okAll = false;
      });
      const kcfg = (S.settings && S.settings.kengine) || {};
      if (kcfg.modelDir) {
        const scan = scanKengineAutoMount(kcfg.modelDir);
        kcfg.detectedQuantsByPath = scan.quantsByPath;
        kcfg.detectedQuantsByKey = scan.quantsByKey;
        S.settings.kengine = kcfg;
        NS.store.saveSettings(S.settings);
      }
      S.kengStorageData = scanModelStorageSummary(kcfg);
      renderEngine();
      NS.toast(okAll ? ('已删除并释放 ' + fmtBytes(it.size || 0)) : '部分文件未能删除，请检查权限');
    },
    openKengine: () => NS.openUrl('https://github.com/Pixfanthav/Kengine'),
    goEngineFromSheet: () => { flushEditor(); closeOverlay(); setView('engine'); },
    goSettingsFromSheet: () => { flushEditor(); closeOverlay(); setView('settings'); },

    openDrawer: () => { flushEditor(); openChapterDrawer(); },
    deleteChapter: (el, ev) => {
      if (ev) ev.stopPropagation();
      const name = el.getAttribute('data-name');
      openOverlay('<div class="grab"></div><h3>删除章节</h3><div class="muted">「' + esc(name.replace(/\.md$/, '')) + '」会移入本书回收站，随时可恢复。</div>' +
        '<div class="actions"><button class="btn danger" data-act="deleteChapterConfirm" data-name="' + esc(name) + '">删除</button></div><div class="muted" style="text-align:center;margin-top:10px">点空白处取消</div>');
    },
    deleteChapterConfirm: (el) => {
      const name = el.getAttribute('data-name');
      NS.store.trashChapter(S.book, name);
      S.chapters = NS.store.listChapters(S.book);
      if (S.chapter === name) { S.chapter = S.chapters[S.chapters.length - 1] || null; S.editorText = S.chapter ? NS.store.readChapter(S.book, S.chapter) : ''; }
      closeOverlay(); closeDrawer(); render(); NS.toast('已移入回收站，可随时恢复');
    },
    scanDismissAll: () => {
      S.scanFound = [];
      renderShelf();
    },
    scanIgnore: (el) => {
      const p = el.getAttribute('data-path') || '';
      if (!p) return;
      S.settings.ignoredScanPaths = Array.isArray(S.settings.ignoredScanPaths) ? S.settings.ignoredScanPaths : [];
      if (!S.settings.ignoredScanPaths.includes(p)) S.settings.ignoredScanPaths.push(p);
      NS.store.saveSettings(S.settings);
      S.scanFound = (S.scanFound || []).filter((f) => f.path !== p);
      renderShelf();
      NS.toast('已忽略该目录（后续扫描不再显示）');
    },
    scanClearIgnored: () => {
      S.settings.ignoredScanPaths = [];
      NS.store.saveSettings(S.settings);
      renderShelf();
      NS.toast('已恢复全部被忽略的目录');
    },
    rescan: () => {
      if (S.scanBusy) return;
      S.scanBusy = true; S.scanVisited = 0; S.scanFound = [];
      renderShelf();
      scanPhoneForBooks(function (found) {
        S.scanBusy = false; S.scanFound = found;
        if (S.view === 'shelf') renderShelf();
        NS.toast(found.length ? '找到 ' + found.length + ' 个文件夹' : '没找到，试试「选择文件夹导入」');
      }, function (visited) { S.scanVisited = visited; const el = $('scanProg'); if (el) el.textContent = '扫描中… 已检查 ' + visited + ' 个目录'; });
    },
    pickTxtFile: async () => {
      NS.toast('请选择 TXT 或 MD 小说文件');
      const picked = await NS.pickFile('novel_txt');
      if (!picked || !picked.path) {
        if (picked && picked.error) NS.toast(picked.error);
        return;
      }
      try {
        const res = NS.store.importSingleTextFile(picked.path, picked.name);
        openBook(res.slug);
        NS.toast('已导入《' + res.title + '》，共自动切分 ' + res.chapterCount + ' 章');
      } catch (e) {
        NS.toast(e.message || '导入失败');
      }
    },
    importTxtDirect: (el) => {
      const p = el.getAttribute('data-path');
      const name = el.getAttribute('data-name') || NS.fs.baseName(p);
      closeOverlay();
      try {
        const res = NS.store.importSingleTextFile(p, name);
        openBook(res.slug);
        NS.toast('已导入《' + res.title + '》，共自动切分 ' + res.chapterCount + ' 章');
      } catch (e) {
        NS.toast(e.message || '导入失败');
      }
    },
    pickImport: async () => {
      NS.toast('请选择小说所在的文件夹');
      const dir = await NS.pickDirectory('import');
      if (!dir) return;
      const entries = NS.fs.list(dir);
      const txtFiles = entries.filter((f) => !f.isDir && /\.(md|txt)$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, 'zh'));
      const subs = entries.filter((e) => e.isDir);
      if (NS.fs.exists(NS.fs.join(dir, 'cards.json'))) {
        scanImportFolder(dir);
        return;
      }
      if (txtFiles.length === 1 && subs.length === 0) {
        const f = txtFiles[0];
        try {
          const res = NS.store.importSingleTextFile(NS.fs.join(dir, f.name), f.name);
          openBook(res.slug);
          NS.toast('已导入《' + res.title + '》，共自动切分 ' + res.chapterCount + ' 章');
        } catch (e) { NS.toast(e.message || '导入失败'); }
        return;
      }
      if (!txtFiles.length && !subs.length) {
        NS.toast('该文件夹里没有找到 TXT / MD 小说文件或子目录');
        return;
      }
      let html = '<div class="grab"></div><h3>要导入哪一本？</h3><div class="muted" style="margin-bottom:8px">' + esc(dir) + '</div>';
      if (txtFiles.length >= 2) {
        html += '<div class="scan-card" data-act="scanImport" data-path="' + esc(dir) + '"><span class="ic">📚</span><div class="t"><b>把当前文件夹合并为一本（' + txtFiles.length + ' 章）</b>所有 txt/md 按文件名顺序作为章节</div><span>›</span></div>';
      }
      for (const f of txtFiles.slice(0, 30)) {
        html += '<div class="scan-card" data-act="importTxtDirect" data-path="' + esc(NS.fs.join(dir, f.name)) + '" data-name="' + esc(f.name) + '"><span class="ic">📄</span><div class="t"><b>' + esc(f.name) + '</b>作为单独一本小说导入（自动智能分章）</div><span>›</span></div>';
      }
      for (const e of subs.slice(0, 20)) {
        html += '<div class="scan-card" data-act="scanImport" data-path="' + esc(NS.fs.join(dir, e.name)) + '"><span class="ic">📂</span><div class="t"><b>' + esc(e.name) + '</b>子文件夹</div><span>›</span></div>';
      }
      openOverlay(html);
    },
    bookMenu: (el) => {
      const slug = el.getAttribute('data-lslug');
      const b = NS.store.readBookMeta(slug);
      openOverlay('<div class="grab"></div><h3>' + esc(b.title || slug) + '</h3>' +
        '<div class="muted" style="margin-bottom:6px">' + esc(NS.store.bookDir(slug)) + '</div>' +
        '<div class="actions"><button class="btn" data-act="openBookDirect" data-slug="' + esc(slug) + '">打开</button>' +
        '<button class="btn danger" data-act="deleteBook" data-slug="' + esc(slug) + '">删除这本书</button></div>' +
        '<div class="muted" style="margin-top:10px">删除会移除书库里的整个文件夹（不影响手机里原来的文件）。</div>');
    },
    openBookDirect: (el) => { closeOverlay(); openBook(el.getAttribute('data-slug')); },
    deleteBook: (el) => {
      const slug = el.getAttribute('data-slug');
      NS.fs.del(NS.store.bookDir(slug));
      if (S.book === slug) S.book = null;
      closeOverlay(); NS.toast('已删除'); render();
    },
    scanImport: (el) => { closeOverlay(); scanImportFolder(el.getAttribute('data-path')); },
    nav: (el) => setView(el.getAttribute('data-view')),
    navChat: () => { S.chatMsgs = null; setView('chat'); },
    chatPal: (el) => { S.chatPalId = el.getAttribute('data-id'); S.chatMsgs = null; renderChat(); },
    chatClear: () => { closeOverlay(); S.chatMsgs = []; saveChatMsgs(); renderChat(); },
    chatSend: () => sendChat(),
    chatMic: () => {
      const pp = pocketPrefs();
      if (S.handsFreeActive || S.voiceListening) {
        S.handsFreeActive = false;
        S.voiceListening = false;
        NS.speech.stopVoice();
        NS.speech.stopSpeak();
        NS.toast('语音已停止');
        renderChat();
        return;
      }
      if (pp.handsFree) S.handsFreeActive = true;
      S.voiceListening = true;
      renderChat();
      NS.speech.startVoice();
    },
    chatSpeak: (el) => {
      const idx = parseInt(el.getAttribute('data-idx'), 10);
      if (S.speakingIdx === idx) {
        NS.speech.stopSpeak();
        S.speakingIdx = -1;
        renderChat();
        return;
      }
      const m = (S.chatMsgs || [])[idx];
      if (!m || !m.content) return;
      S.speakingIdx = idx;
      renderChat();
      NS.speech.speak(m.content);
    },
    ldMenu: () => {
      let sessions = [];
      try { sessions = JSON.parse(localStorage.getItem('ld_sessions_' + currentPal().id) || '[]'); } catch (e) {}
      const curTitle = (S.chatMsgs || []).find((m) => m.role === 'user');
      const items = [];
      if (curTitle) items.push({ t: Date.now(), msgs: S.chatMsgs, cur: true });
      sessions.forEach((x) => items.push(x));
      openOverlay('<div class="ld-drawer">' +
        [['chat','💬 聊天'],['pals','✨ Pals'],['engine','▦ 模型'],['bench','◎ 基准测试'],['settings','⚙ 设置'],['about','ⓘ 关于']]
        .map((x) => '<div class="ld-drawer-item" data-act="ldGo" data-view="' + x[0] + '">' + x[1] + '</div>').join('') +
        '<div class="ld-drawer-sep"></div><div class="ld-drawer-day">今天</div>' +
        (items.length ? items.map((x, i) => {
          const first = (x.msgs || []).find((m) => m.role === 'user');
          const title = first ? first.content.slice(0, 24) : '新会话';
          return '<div class="ld-drawer-sess' + (x.cur ? ' cur' : '') + '" data-act="ldOpenSession" data-idx="' + i + '"><span style="flex:1;overflow:hidden;text-overflow:ellipsis">' + esc(title) + '</span>' +
            '<button class="ld-sess-del" data-act="ldDelSession" data-idx="' + i + '" aria-label="删除会话">🗑</button></div>';
        }).join('') : '<div class="ld-drawer-day">暂无会话</div>') +
        '</div>');
      S._drawerSessions = items;
    },
    ldDelSession: (el) => {
      const x = (S._drawerSessions || [])[Number(el.getAttribute('data-idx'))];
      if (x && x.cur) { S.chatMsgs = []; saveChatMsgs(); }
      else if (x) {
        try {
          const key = 'ld_sessions_' + currentPal().id;
          const arr = JSON.parse(localStorage.getItem(key) || '[]').filter((y) => y.t !== x.t);
          localStorage.setItem(key, JSON.stringify(arr));
        } catch (e) {}
      }
      NS.toast('会话已删除');
      ACTIONS.ldMenu();
    },
    ldOpenSession: (el) => {
      const x = (S._drawerSessions || [])[Number(el.getAttribute('data-idx'))];
      closeOverlay();
      if (x && !x.cur) {
        try {
          const key = 'ld_sessions_' + currentPal().id;
          let arr = JSON.parse(localStorage.getItem(key) || '[]').filter((y) => y.t !== x.t);
          if (S.chatMsgs && S.chatMsgs.length) arr.unshift({ t: Date.now(), msgs: S.chatMsgs.slice(-100) });
          localStorage.setItem(key, JSON.stringify(arr.slice(0, 20)));
        } catch (e) {}
        S.chatMsgs = x.msgs || []; saveChatMsgs();
      }
      setView('chat');
    },
    ldGo: (el) => { closeOverlay(); S.chatMsgs = null; setView(el.getAttribute('data-view')); },
    chatPalGo: (el) => { S.chatPalId = el.getAttribute('data-id'); S.chatMsgs = null; setView('chat'); },
    benchRun: () => runBench(),
    chatMsgMenu: (el) => {
      const idx = Number(el.getAttribute('data-idx'));
      openOverlay('<div class="grab"></div><h3>这条回复</h3>' +
        '<button class="btn ghost" data-act="chatRegen" data-idx="' + idx + '" style="width:100%;margin-bottom:8px">↻ 重新生成</button>' +
        '<button class="btn ghost" data-act="chatCopy" data-idx="' + idx + '" style="width:100%;margin-bottom:8px">⧉ 复制</button>' +
        '<button class="btn ghost" data-act="chatDelMsg" data-idx="' + idx + '" style="width:100%;color:#e5484d">🗑 删除这条</button>');
    },
    chatDelMsg: (el) => { S.chatMsgs.splice(Number(el.getAttribute('data-idx')), 1); saveChatMsgs(); closeOverlay(); renderChat(); },
    chatRegen: (el) => {
      const idx = Number(el.getAttribute('data-idx'));
      closeOverlay();
      // remove this reply and resend the user message before it
      let userText = '';
      for (let i = idx - 1; i >= 0; i--) { if (S.chatMsgs[i].role === 'user') { userText = S.chatMsgs[i].content; S.chatMsgs.splice(i); break; } }
      if (!userText) { renderChat(); return; }
      renderChat();
      const input = $('chatInput'); if (input) { input.value = userText; sendChat(); }
    },
    chatNewSession: () => {
      if (S.chatMsgs.length) {
        try {
          const key = 'ld_sessions_' + currentPal().id;
          const arr = JSON.parse(localStorage.getItem(key) || '[]');
          arr.unshift({ t: Date.now(), msgs: S.chatMsgs.slice(-100) });
          localStorage.setItem(key, JSON.stringify(arr.slice(0, 20)));
        } catch (e) {}
      }
      S.chatMsgs = []; saveChatMsgs(); renderChat(); NS.toast('已新开会话');
    },
    chatStop: () => { if (NS.llama && NS.llama.stopGen) NS.llama.stopGen(); NS.toast('已停止生成'); },
    chatCopy: (el) => { const m = S.chatMsgs[Number(el.getAttribute('data-idx'))]; if (m) { try { navigator.clipboard.writeText(m.content.replace(/<think>[\s\S]*?<\/think>/g, '').trim()); } catch (e) {} NS.toast('已复制'); } },
    ldThinkToggle: () => { S.thinkMode = !S.thinkMode; NS.toast(S.thinkMode ? '思考已开' : '思考已关'); renderChat(); },
    ldPickModel: () => {
      let installed = [];
      try { installed = (NS.fs.list('/sdcard/NovelStudio/models') || []).filter((e) => !e.isDir && /\.gguf$/i.test(e.name) && !/mmproj/i.test(e.name)); } catch (_) {}
      const ls = (NS.llama && NS.llama.status) ? NS.llama.status() : {};
      openOverlay('<div class="grab"></div><h3>选择模型</h3>' +
        (installed.length ? installed.map((f) => {
          const path = '/sdcard/NovelStudio/models/' + f.name;
          const sz = f.size > 0 ? (f.size / 1073741824).toFixed(2) + ' GB' : '';
          return '<div class="ld-set-row"><div class="ld-set-main"><div class="ld-set-t" style="font-size:14px;word-break:break-all">' + esc(f.name) + '</div><div class="ld-set-s">' + esc(sz) + (ls.modelName === f.name && ls.running ? ' · 运行中' : '') + '</div></div>' +
            '<button class="ld-pill-btn" data-act="ldLoadModel" data-path="' + esc(path) + '" data-name="' + esc(f.name) + '">加载</button></div>';
        }).join('') : '<p class="muted">还没有已安装的模型，去模型页下载或添加。</p>'));
    },
    ldLoadModel: (el) => {
      const st = settings(); st.llama = st.llama || {};
      st.llama.modelPath = el.getAttribute('data-path');
      st.llama.modelName = el.getAttribute('data-name');
      NS.store.saveSettings(st);
      closeOverlay();
      NS.toast('正在加载模型…');
      setTimeout(() => { ACTIONS.llamaStart(); renderChat(); }, 50);
    },
    ldRecDownload: (el) => startHubDownloadUrl(el.getAttribute('data-url'), el.getAttribute('data-file')),
    mnnDownload: (el) => {
      const file = el.getAttribute('data-file') || 'AnythingV5.zip';
      const scan = scanAutoModels();
      if (scan.runnable.some((x) => x.name.toLowerCase() === file.replace(/\.zip$/i, '').toLowerCase())) {
        autoDetectAll(settings(), true);
        NS.toast('该模型已就绪，已自动选中，正在加载内置生图…');
        const st = settings();
        NS.engine.start(st.engine.model, st.engine.type || 'sd15cpu', st.engine.port || 0, !!st.engine.lowram);
        setTimeout(() => render(), 800);
        return;
      }
      NS.toast('开始镜像下载 ' + file + '，下载完自动解压识别');
      startHubDownloadUrl(mnnModelUrl(file), file, AUTO_IMAGE_MODEL_DIR);
    },
    animaDownload: () => {
      const aw = scanAnimaWinky();
      if (aw.animaReady) {
        autoDetectAll(settings(), true);
        NS.toast('Anima-cpu 整套已就绪，已自动选中');
        if (S.view === 'workbench') renderWorkbench(); else renderEngine();
        return;
      }
      if (S.animaDl && S.animaDl.status === 'downloading') { NS.toast('Anima 正在下载中'); return; }
      NS.toast('开始镜像下载 Anima-cpu 整套（' + aw.animaMissing.length + ' 个文件），下完自动识别');
      downloadFileChain(aw.animaMissing, ANIMA_DIR, 'animaDl', () => {
        NS.toast('Anima-cpu 整套下载完成，已自动识别选中，可直接生图');
      });
    },
    winkyDownload: (el) => {
      const m = WINKY_MODELS.find((x) => x.key === el.getAttribute('data-key')) || WINKY_MODELS[0];
      if (S.winkyDl && S.winkyDl.status === 'downloading') { NS.toast('Winky 正在下载中'); return; }
      NS.toast('开始下载 ' + m.name);
      downloadFileChain([m], WINKY_DIR, 'winkyDl', () => {
        NS.toast(m.name + ' 下载完成，在上方打开「生图后自动 ×4 放大」即可');
      });
    },
    animaCancelGen: () => {
      S._directGenCancelled = true;
      try { const b = NS.imageGen.create(S.settings); if (b.cancel) b.cancel(); } catch (e) {}
      NS.toast('正在取消生图…');
    },
    ldAdvanced: () => { S.ldAdv = !S.ldAdv; renderSettingsView(); },
    ldToggle: (el) => {
      const k = el.getAttribute('data-key'); const pp = pocketPrefs();
      pp[k] = !pp[k]; NS.store.saveSettings(settings());
      if (k === 'darkMode') { const st2 = settings(); st2.theme = 'localdeploy_dark'; NS.store.saveSettings(st2); applyTheme(); }
      if (k === 'apiServer' || k === 'apiLan' || k === 'autoRelease') syncNativePrefs();
      if (k === 'tts' && !pp[k]) NS.speech.stopSpeak();
      if (k === 'handsFree' && !pp[k]) { S.handsFreeActive = false; NS.speech.stopVoice(); NS.speech.stopSpeak(); }
      if (k === 'voiceInput' && !pp[k]) NS.speech.stopVoice();
      renderSettingsView();
    },
    ldSearchConsent: () => { pocketPrefs().searchConsent = true; NS.store.saveSettings(settings()); renderSettingsView(); },
    ldSearchKey: () => openOverlay('<div class="grab"></div><h3>设置搜索 API 密钥</h3><label class="field">API 密钥<input type="password" id="ldKeyInput"></label><div class="actions"><button class="btn primary" data-act="ldSaveSearchKey">保存</button></div>'),
    ldSaveSearchKey: () => { pocketPrefs().searchKey = (($('ldKeyInput') || {}).value || '').trim(); NS.store.saveSettings(settings()); closeOverlay(); renderSettingsView(); },
    ldHfToken: () => openOverlay('<div class="grab"></div><h3>设置 Hugging Face 令牌</h3><label class="field">令牌<input type="password" id="ldHfInput" placeholder="hf_..."></label><div class="actions"><button class="btn primary" data-act="ldSaveHfToken">保存</button></div>'),
    ldSaveHfToken: () => { pocketPrefs().hfToken = (($('ldHfInput') || {}).value || '').trim(); NS.store.saveSettings(settings()); closeOverlay(); NS.toast('令牌已保存'); renderSettingsView(); },
    ldApiKey: () => openOverlay('<div class="grab"></div><h3>设置本地 API 密钥</h3><label class="field">API 密钥<input type="password" id="ldApiKeyInput"></label><div class="actions"><button class="btn primary" data-act="ldSaveApiKey">保存</button></div>'),
    ldSaveApiKey: () => { pocketPrefs().apiKey = (($('ldApiKeyInput') || {}).value || '').trim(); NS.store.saveSettings(settings()); closeOverlay(); syncNativePrefs(); renderSettingsView(); },
    ldWhisperDl: (el) => {
      const name = el.getAttribute('data-name');
      const x = WHISPER_MODELS.find((m) => m.name === name);
      if (!x) return;
      const pp = pocketPrefs();
      pp.whisperState = pp.whisperState || {};
      const dest = whisperPath(x);
      if (NS.fs.exists(dest)) { NS.toast(name + ' 已下载：' + dest); return; }
      pp.whisperState[name] = { status: 'downloading', pct: 0, error: '' };
      NS.store.saveSettings(settings());
      renderSettingsView();
      const url = 'https://hf-mirror.com/ggerganov/whisper.cpp/resolve/main/' + x.file;
      NS.downloader.start(url, dest, (prog) => {
        const pp2 = pocketPrefs();
        pp2.whisperState = pp2.whisperState || {};
        if (prog.status === 'downloading') {
          const pct = prog.total > 0 ? Math.floor(prog.done * 100 / prog.total) : 0;
          const prev = (pp2.whisperState[name] || {}).pct || 0;
          pp2.whisperState[name] = { status: 'downloading', pct, error: '' };
          if (pct !== prev && S.view === 'settings') renderSettingsView();
        } else if (prog.status === 'done') {
          pp2.whisperState[name] = { status: 'done', pct: 100, error: '' };
          NS.store.saveSettings(settings());
          NS.toast(name + ' Whisper 模型下载完成（本地推理尚未接入，当前仍用系统识别）');
          if (S.view === 'settings') renderSettingsView();
        } else {
          pp2.whisperState[name] = { status: 'error', pct: 0, error: '下载失败：' + (prog.error || prog.status) + '，再点下载可断点续传' };
          NS.store.saveSettings(settings());
          if (S.view === 'settings') renderSettingsView();
        }
      });
    },
    ldExportChats: () => {
      const data = {};
      loadPals().forEach((x) => { data[x.name] = loadChatMsgs(x.id); });
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'LocalDeploy-chats.json'; a.click();
      NS.toast('聊天会话已导出');
    },
    ldAddHF: () => { S.hubMirror = 'hf-mirror'; S.hubMode = 'text'; S.modelTab = 'hub'; renderEngine(); },
    ldAddRemote: () => openOverlay('<div class="grab"></div><h3>添加远端模型</h3>' +
      '<label class="field">名称<input type="text" id="rmName" placeholder="例如：我的 API"></label>' +
      '<label class="field">接口地址<input type="text" id="rmUrl" placeholder="https://example.com/v1"></label>' +
      '<label class="field">API Key<input type="password" id="rmKey" placeholder="sk-..."></label>' +
      '<label class="field">模型名<input type="text" id="rmModel" placeholder="例如：gpt-4o-mini"></label>' +
      '<div class="actions"><button class="btn primary" data-act="ldSaveRemote">保存并设为默认</button></div>'),
    ldSaveRemote: () => {
      const name = (($('rmName') || {}).value || '').trim();
      const baseUrl = (($('rmUrl') || {}).value || '').trim();
      const apiKey = (($('rmKey') || {}).value || '').trim();
      const model = (($('rmModel') || {}).value || '').trim();
      if (!name || !baseUrl || !model) { NS.toast('名称、接口地址、模型名都要填'); return; }
      const st = settings();
      st.textBackends = st.textBackends || [];
      const exist = st.textBackends.find((b) => b.name === name);
      if (exist) { exist.baseUrl = baseUrl; exist.apiKey = apiKey; exist.model = model; }
      else st.textBackends.push({ name, baseUrl, apiKey, model });
      st.defaultTextBackend = name;
      NS.store.saveSettings(st);
      closeOverlay(); NS.toast('远端模型已添加'); renderEngine();
    },
    chatNewPal: () => openOverlay(
      '<div class="grab"></div><h3>新建角色</h3>' +
      '<label class="field">名字<input type="text" id="palName" placeholder="例如：小雪"></label>' +
      '<label class="field">人设提示词<textarea id="palPrompt" rows="4" placeholder="例如：你是一个温柔的图书管理员，说话轻声细语…"></textarea></label>' +
      '<div class="actions"><button class="btn primary" data-act="chatSavePal">保存</button></div>'),
    chatSavePal: () => {
      const name = ($('palName') || {}).value || '';
      const prompt = ($('palPrompt') || {}).value || '';
      if (!name.trim() || !prompt.trim()) { NS.toast('名字和人设都要填'); return; }
      let extra = [];
      try { extra = JSON.parse(localStorage.getItem('ld_pals_v1') || '[]'); } catch (e) {}
      const pal = { id: 'pal_' + Date.now(), name: name.trim(), prompt: prompt.trim() };
      extra.push(pal);
      try { localStorage.setItem('ld_pals_v1', JSON.stringify(extra)); } catch (e) {}
      S.chatPalId = pal.id; S.chatMsgs = null;
      closeOverlay(); renderChat();
    },
    navNovel: () => setView('shelf'),
    navImage: () => setView('workbench'),
    navModels: () => { S.modelTab = 'text'; setView('engine'); },
    navSettings: () => setView('settings'),
    newBook: () => {
      openOverlay('<div class="grab"></div><h3>新建书</h3>' +
        '<label class="field">书名<input type="text" id="nbTitle" placeholder="例如：规则怪谈之从精神病院开始的求生之路"></label>' +
        '<label class="field">文风要求（可随时改）<textarea id="nbStyle" rows="3">用具体的动作、神态和五感细节推进剧情；直接输出小说正文，不写解释或段末总结；保留中文弯引号“”。</textarea></label>' +
        '<div class="actions"><button class="btn primary" data-act="newBookConfirm">创建</button></div><div class="muted" style="text-align:center;margin-top:10px">点空白处取消</div>');
      setTimeout(() => { const i = $('nbTitle'); if (i) i.focus(); }, 100);
    },
    newBookConfirm: () => {
      const title = ($('nbTitle') && $('nbTitle').value.trim()) || '';
      if (!title) { NS.toast('请输入书名'); return; }
      try {
        const slug = NS.store.createBook(title);
        const style = $('nbStyle') && $('nbStyle').value.trim();
        if (style) NS.store.writeStyle(slug, style);
        closeOverlay(); openBook(slug);
      } catch (e) { NS.toast(e.message || '创建失败'); }
    },
    importLegacy: () => {
      openOverlay('<div class="grab"></div><h3>导入旧数据</h3>' +
        '<div class="muted" style="margin-bottom:10px">选择 DSH 写作插件里那本书的目录（里面有 cards.json、worldbook.json、outline.md、chapters）。</div>' +
        '<label class="field">旧目录路径<input type="text" id="ilDir" value="/root/.dsh/dsh-go/plugins/local-write-mode/books/"></label>' +
        '<div class="actions"><button class="btn primary" data-act="importLegacyConfirm">导入</button></div><div class="muted" style="text-align:center;margin-top:10px">点空白处取消</div>');
    },
    importLegacyConfirm: () => {
      let dir = ($('ilDir') && $('ilDir').value.trim()) || '';
      if (!dir) return;
      if (!dir.includes('cards.json') && !NS.fs.exists(NS.fs.join(dir, 'cards.json'))) {
        const subs = NS.fs.list(dir).filter((e) => e.isDir);
        if (subs.length === 1) dir = NS.fs.join(dir, subs[0].name);
      }
      try { const slug = NS.store.importLegacy(dir); closeOverlay(); S.settings = NS.store.readSettings(); openBook(slug); NS.toast('导入完成'); }
      catch (e) { NS.toast(e.message || '导入失败'); }
    },
    openBook: (el) => openBook(el.getAttribute('data-slug')),
    newChapter: () => {
      openOverlay('<div class="grab"></div><h3>新建章节</h3>' +
        '<label class="field">章节标题（留空自动编号）<input type="text" id="ncTitle" placeholder="例如：归来与新居"></label>' +
        '<div class="actions"><button class="btn primary" data-act="newChapterConfirm">创建</button></div><div class="muted" style="text-align:center;margin-top:10px">点空白处取消</div>');
    },
    newChapterConfirm: () => {
      const t = ($('ncTitle') && $('ncTitle').value.trim()) || '';
      const auto = NS.store.nextChapterName(S.book).replace(/ 未命名\.md$/, '');
      const created = NS.store.createChapter(S.book, t ? (auto + ' ' + t + '.md') : undefined);
      closeOverlay();
      S.chapters = NS.store.listChapters(S.book);
      S.chapter = created;
      S.tab = 'text';
      S.editorText = NS.store.readChapter(S.book, created);
      render();
    },
    pickChapter: (el) => {
      captureCurrentProgress();
      flushEditor();
      S.chapter = el.getAttribute('data-name');
      S.editorText = NS.store.readChapter(S.book, S.chapter);
      S.tab = 'text';
      S.readerHudVisible = false;
      saveLastChapter(S.book, S.chapter);
      closeDrawer();
      render();
    },
    tabText: () => { S.tab = 'text'; render(); },
    tabBlueprint: () => { flushEditor(); S.tab = 'blueprint'; render(); },
    tabSettings: () => { flushEditor(); S.tab = 'settings'; render(); },
    tabGallery: () => { flushEditor(); S.tab = 'gallery'; render(); },
    fillBlueprintTpl: () => {
      const bp = $('blueprintEditor');
      if (!bp) return;
      bp.value = '## 从哪接\n\n\n## 本章要写\n1. \n2. \n3. \n\n## 哪些别写\n- \n';
    },
    saveBlueprint: () => {
      const bp = $('blueprintEditor');
      NS.store.writeBlueprint(S.book, S.chapter, bp ? bp.value : '');
      NS.toast('本章蓝图已保存');
    },
    jumpCharCard: (el) => {
      flushEditor();
      S.tab = 'settings';
      S.settingTab = 'char';
      S.settingFile = el.getAttribute('data-path');
      render();
    },
    settingTab: (el) => { S.settingTab = el.getAttribute('data-tab'); S.settingFile = null; S.settingEditing = false; render(); },
    editSettingInline: () => { S.settingEditing = true; render(); },
    cancelSettingEdit: () => { S.settingEditing = false; render(); },
    closeSettingEdit: () => { S.settingFile = null; render(); },
    pickSettingFile: (el) => {
      const p = el.getAttribute('data-path');
      if (S.settingFile === p) { S.settingFile = null; } else { S.settingFile = p; S.settingEditing = false; }
      render();
      setTimeout(() => { const e = $('settingEditor'); if (e) e.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 50);
    },
    newSettingFile: () => {
      const isChar = S.settingTab === 'char';
      openOverlay('<div class="grab"></div><h3>' + (isChar ? '新建角色' : '新建世界书条目') + '</h3>' +
        '<label class="field">' + (isChar ? '角色名' : '条目标题') + '<input type="text" id="nsName"></label>' +
        '<div class="actions"><button class="btn primary" data-act="newSettingConfirm">创建</button></div><div class="muted" style="text-align:center;margin-top:10px">点空白处取消</div>');
    },
    newSettingConfirm: () => {
      const name = ($('nsName') && $('nsName').value.trim()) || '';
      if (!name) return;
      closeOverlay();
      const dir = NS.fs.join(NS.store.settingDir(S.book), S.settingTab === 'char' ? '角色' : '世界书');
      const path = NS.fs.join(dir, NS.store.safeName(name) + '.md');
      const tpl = S.settingTab === 'char'
        ? '# ' + name + '\n\n## 基本信息\n角色：\n别名：\n触发词：' + name + '\n\n## 人设\n\n\n## 当前状态\n\n\n## 生图锚点\n\n'
        : '# ' + name + '\n触发词：' + name + '\n常驻：否\n\n';
      NS.fs.write(path, tpl);
      S.settingFile = path;
      render();
    },
    saveSettingFile: () => {
      const v = $('settingEditor') ? $('settingEditor').value : '';
      if (S.settingTab === 'outline') NS.store.writeOutline(S.book, v);
      else if (S.settingTab === 'style') NS.store.writeStyle(S.book, v);
      else if (S.settingFile) NS.fs.write(S.settingFile, v);
      S.settingEditing = false;
      NS.toast('已保存');
      render();
    },
    deleteSettingFile: () => {
      if (!S.settingFile) return;
      openOverlay('<div class="grab"></div><h3>删除条目</h3><div class="muted">删除后无法恢复，确定吗？</div>' +
        '<div class="actions"><button class="btn danger" data-act="deleteSettingConfirm">删除</button></div><div class="muted" style="text-align:center;margin-top:10px">点空白处取消</div>');
    },
    deleteSettingConfirm: () => {
      if (!S.settingFile) return;
      NS.fs.del(S.settingFile);
      S.settingFile = null;
      closeOverlay();
      NS.toast('已删除');
      render();
    },
    newForeshadow: () => openForeshadowModal(-1),
    viewForeshadow: (el) => openForeshadowModal(parseInt(el.getAttribute('data-idx'), 10)),
    saveForeshadow: (el) => {
      const idx = parseInt(el.getAttribute('data-idx'), 10);
      const title = ($('fsTitle') && $('fsTitle').value.trim()) || '';
      if (!title) { NS.toast('请输入伏笔标题'); return; }
      const keysRaw = ($('fsKeys') && $('fsKeys').value.trim()) || title;
      const keys = keysRaw.split(/[，,、/]/).map((s) => s.trim()).filter(Boolean);
      const targetChapter = ($('fsTarget') && $('fsTarget').value.trim()) || '';
      const note = ($('fsNote') && $('fsNote').value.trim()) || '';
      const items = NS.store.listForeshadowing(S.book);
      if (idx >= 0 && items[idx]) {
        items[idx] = Object.assign({}, items[idx], { title, keys, targetChapter, note });
      } else {
        items.push({ title, keys, targetChapter, note, resolved: false });
      }
      NS.store.saveForeshadowingList(S.book, items);
      closeOverlay();
      NS.toast('伏笔已保存');
      render();
    },
    toggleForeshadow: (el) => {
      const idx = parseInt(el.getAttribute('data-idx'), 10);
      const items = NS.store.listForeshadowing(S.book);
      if (!items[idx]) return;
      items[idx].resolved = !items[idx].resolved;
      NS.store.saveForeshadowingList(S.book, items);
      closeOverlay();
      NS.toast(items[idx].resolved ? '已标为回收' : '已重新打开伏笔');
      render();
    },
    deleteForeshadow: (el) => {
      const idx = parseInt(el.getAttribute('data-idx'), 10);
      const items = NS.store.listForeshadowing(S.book);
      if (!items[idx]) return;
      items.splice(idx, 1);
      NS.store.saveForeshadowingList(S.book, items);
      closeOverlay();
      NS.toast('已删除伏笔');
      render();
    },

    continue: () => openContinuePanel(),
    startContinue: () => startContinue(),
    retryContinue: () => startContinue(),
    stopGen: () => {
      if (S.activeBackend && typeof S.activeBackend.cancel === 'function') {
        S.activeBackend.cancel();
      }
    },
    adoptContinue: () => adoptContinue(),

    review: () => openReviewPanel(),
    setReviewMode: (el) => {
      S.reviewMode = el.getAttribute('data-mode') === 'naturalize' ? 'naturalize' : 'consistency';
      openReviewPanel();
    },
    startReview: () => startReview(),
    adoptReviewItem: (el) => {
      const idx = parseInt(el.getAttribute('data-idx'), 10);
      const it = S.reviewItems[idx];
      if (!it || it.adopted) return;
      if (!S.editorText.includes(it.original)) {
        NS.toast('未在当前正文找到完全匹配的原句，可能已手动修改');
        return;
      }
      S.editorText = S.editorText.replace(it.original, it.revised);
      NS.store.writeChapter(S.book, S.chapter, S.editorText);
      S.settings = NS.store.readSettings();
      if (it.refTime) NS.writingService.logAdopt(S.book, 'review_' + S.reviewMode, it.refTime);
      it.adopted = true;
      const ed = $('editor'); if (ed) ed.value = S.editorText;
      const w = $('wcNow'); if (w) w.textContent = S.editorText.replace(/\s/g, '').length;
      renderReviewCards();
      renderStatusPill();
      NS.toast('已替换该段');
    },
    skipReviewItem: (el) => {
      const idx = parseInt(el.getAttribute('data-idx'), 10);
      if (S.reviewItems[idx]) S.reviewItems[idx].skipped = true;
      renderReviewCards();
    },

    expand: () => {
      const ed = $('editor');
      if (!ed) return;
      const start = ed.selectionStart, end = ed.selectionEnd;
      const sel = S.editorText.slice(start, end).trim();
      if (!sel) { NS.toast('先在正文里选中一段'); return; }
      S.lastExpandSel = sel;
      S.lastExpandRange = { start, end };
      openOverlay(
        '<div class="grab"></div><h3>扩写选中段落</h3><div class="muted" style="max-height:120px;overflow:auto;white-space:pre-wrap">' + esc(sel) + '</div>' +
        '<div class="stream-box" id="streamBox" style="margin-top:8px"></div>' +
        '<div class="actions"><button class="btn primary" id="btnStartExp" data-act="startExpand">开始扩写</button>' +
        '<button class="btn danger hidden" id="btnStopExp" data-act="stopGen">停止</button>' +
        '<button class="btn" data-act="adoptExpand" id="btnAdoptExp" disabled>替换选中</button>' +
        '</div>'
      );
      S.lastExpand = null;
    },
    startExpand: async () => {
      const box = $('streamBox');
      const btnStart = $('btnStartExp');
      const btnStop = $('btnStopExp');
      box.textContent = '';
      $('btnAdoptExp').disabled = true;
      if (btnStart) btnStart.disabled = true;
      if (btnStop) btnStop.classList.remove('hidden');
      setBusy('✦ 扩写生成中…');
      try {
        const res = await NS.writingService.expand({
          slug: S.book, chapterName: S.chapter, selectedText: S.lastExpandSel,
          onBackend: (b) => { S.activeBackend = b; },
          onDelta: (d) => { if (box) { box.textContent += d; box.scrollTop = box.scrollHeight; } },
        });
        S.activeBackend = null;
        S.lastExpand = res;
        if (box) box.textContent = res.cleaned;
        if ($('btnAdoptExp')) $('btnAdoptExp').disabled = !res.cleaned;
      } catch (e) {
        S.activeBackend = null;
        if (box) box.textContent = (e && e.aborted) ? '已停止生成' : ('出错了：' + (e.message || e));
      } finally {
        setBusy('');
        if (btnStart) btnStart.disabled = false;
        if (btnStop) btnStop.classList.add('hidden');
      }
    },
    adoptExpand: () => {
      if (!S.lastExpand || !S.lastExpandRange) return;
      const start = S.lastExpandRange.start, end = S.lastExpandRange.end;
      const before = S.editorText.slice(0, start), after = S.editorText.slice(end);
      S.editorText = before + S.lastExpand.cleaned + after;
      NS.store.writeChapter(S.book, S.chapter, S.editorText);
      S.settings = NS.store.readSettings();
      if (S.lastExpand.entry) NS.writingService.logAdopt(S.book, 'expand', S.lastExpand.entry.time);
      S.lastExpandRange = null;
      closeOverlay(); render();
      NS.toast('已替换');
    },
    illustrate: () => openIllustratePanel(),
    extractScenes: () => extractScenes(),
    pickScene: (el) => pickScene(el),
    generateIll: () => generateIll(),
    wbGenerate: () => generateWorkbench(),
    wbTplAdd: (el) => { const wb = wbState(); if ($('wbPrompt')) wb.prompt = $('wbPrompt').value; const t = el.getAttribute('data-tags') || ''; wb.prompt = wb.prompt.trim() ? wb.prompt.replace(/[,，\s]+$/, '') + ', ' + t : t; renderWorkbench(); },
    wbTplNeg: (el) => { const wb = wbState(); wb.neg = el.getAttribute('data-tags') || ''; renderWorkbench(); },
    wbTplClear: () => { wbState().prompt = ''; renderWorkbench(); },
    wbTplNsfw: () => { const wb = wbState(); wb.showNsfw = !wb.showNsfw; renderWorkbench(); },
    wbTplSaveMine: () => { const wb = wbState(); if ($('wbPrompt')) wb.prompt = $('wbPrompt').value; if (!wb.prompt.trim()) { NS.toast('先填提示词再保存'); return; } const name = (window.prompt && window.prompt('模板名', wb.prompt.slice(0, 12))) || wb.prompt.slice(0, 12); const list = wbMyTemplates(); list.push({ name, tags: wb.prompt.trim() }); try { localStorage.setItem('ld_wb_my_templates', JSON.stringify(list)); } catch (e) {} NS.toast('已存为我的模板：' + name); renderWorkbench(); },
    wbSave: () => saveWorkbenchImage(),
    wbRatio: (el) => { wbState().ratio = el.getAttribute('data-ratio') || '3:4'; renderWorkbench(); },
    wbGoModels: () => { S.modelTab = 'image'; setView('engine'); },
    wbViewImg: (el) => {
      const path = el.getAttribute('data-path');
      openOverlay('<div class="grab"></div><h3>' + esc(NS.fs.baseName(path)) + '</h3>' +
        '<img class="preview-img" src="' + window.__nsImgSrc(path) + '">' +
        '<div class="muted" style="font-size:11px;word-break:break-all">' + esc(path) + '</div>');
    },
    saveIll: () => { const p = saveIllToGallery(); if (p) { NS.toast('已存到图集'); $('btnSaveIll').disabled = true; } },
    insertIll: () => insertIll(),
    setRefIll: () => setRefIll(),
    storyboard: () => openStoryboardPanel(),
    sbPlan: () => sbPlan(),
    sbGenerate: () => sbGenerate(),
    viewImg: (el) => {
      const path = el.getAttribute('data-path');
      openOverlay(
        '<div class="grab"></div><h3>' + esc(NS.fs.baseName(path)) + '</h3>' +
        '<img class="preview-img" src="' + window.__nsImgSrc(path) + '">' +
        '<div class="row" style="gap:8px;margin-top:10px">' +
          '<button class="btn primary sm" style="flex:1" data-act="insertGalleryImg" data-path="' + esc(path) + '">📖 插入本章</button>' +
          '<button class="btn danger sm" style="flex:1" data-act="deleteGalleryImg" data-path="' + esc(path) + '">🗑️ 删除图片</button>' +
        '</div>'
      );
    },
    insertGalleryImg: (el) => {
      const path = el.getAttribute('data-path');
      if (!path || !S.book || !S.chapter) { NS.toast('请先打开章节'); return; }
      const bookDir = NS.store.bookDir(S.book);
      let rel = path;
      if (bookDir && path.startsWith(bookDir + '/')) rel = path.slice(bookDir.length + 1);
      NS.store.appendChapter(S.book, S.chapter, '\n\n![插图](' + rel + ')\n');
      S.editorText = NS.store.readChapter(S.book, S.chapter);
      NS.toast('已插入本章末尾');
      closeOverlay();
      S.tab = 'text';
      render();
    },
    deleteGalleryImg: (el) => {
      const path = el.getAttribute('data-path');
      if (!path) return;
      openOverlay(
        '<div class="grab"></div><h3>确认删除这张图片？</h3>' +
        '<div class="muted" style="font-size:12px;margin-bottom:10px">' + esc(NS.fs.baseName(path)) + '</div>' +
        '<img class="preview-img" style="max-height:36vh;object-fit:contain" src="' + window.__nsImgSrc(path) + '">' +
        '<div class="row" style="gap:8px;margin-top:12px">' +
          '<button class="btn ghost" style="flex:1" data-act="closeOverlay">取消</button>' +
          '<button class="btn danger" style="flex:1" data-act="confirmDeleteGalleryImg" data-path="' + esc(path) + '">确认删除</button>' +
        '</div>'
      );
    },
    confirmDeleteGalleryImg: (el) => {
      const path = el.getAttribute('data-path');
      if (!path) return;
      try {
        NS.fs.del(path);
        NS.toast('已删除图片');
      } catch (e) {
        NS.toast('删除失败：' + (e.message || e));
      }
      closeOverlay();
      render();
    },
    pickModel: (el) => {
      S.settings.engine.model = el.getAttribute('data-path');
      NS.store.saveSettings(S.settings);
      render();
    },
    engineStart: () => {
      const st = settings();
      const scan = autoDetectAll(st, true);
      const model = st.engine.model;
      const type = ($('engType') && $('engType').value) || st.engine.type || 'sd15cpu';
      const lowram = !!($('engLowram') && $('engLowram').checked);
      st.engine.type = type; st.engine.lowram = lowram;
      NS.store.saveSettings(st);
      if (!model) {
        NS.toast(scan.mismatch.length ? '已下载的是 safetensors 本机跑不了，请一键下载 SD1.5 MNN' : '还没可跑的生图模型，请一键下载 SD1.5 MNN');
        render();
        return;
      }
      NS.toast('正在加载内置生图…');
      const ok = NS.engine.start(model, type, st.engine.port || 0, lowram);
      if (!ok) NS.toast('启动失败，看日志');
      setTimeout(() => render(), 800);
    },
    engineStop: () => { NS.engine.stop(); NS.toast('已卸载'); setTimeout(() => render(), 300); },
    engineRefresh: () => render(),
    delBackend: (el) => {
      const i = parseInt(el.getAttribute('data-idx'), 10);
      S.settings.textBackends.splice(i, 1);
      NS.store.saveSettings(S.settings);
      render();
    },
    addBackend: () => {
      S.settings.textBackends.push({ name: '新接口', baseUrl: '', apiKey: '', model: '', contextWindow: 32000, temperature: 0.8, maxTokens: 2000 });
      NS.store.saveSettings(S.settings);
      render();
    },
    saveSettings: () => saveSettingsView(),
    openLd: () => NS.openUrl('https://github.com/alibaba/MNN'),

    closeOverlayBtn: () => closeOverlay(),
    resetDailyWords: () => {
      NS.store.resetDailyWords();
      S.settings = NS.store.readSettings();
      closeOverlay(); render(); NS.toast('今日码字已归零');
    },
    toggleStatusCapsule: () => {
      S.statusExpanded = !S.statusExpanded;
      renderStatusPill();
    },
    toggleImmersive: () => {
      captureCurrentProgress();
      flushEditor();
      S.immersive = !S.immersive;
      S.readerHudVisible = false;
      if (S.immersive) S.tab = 'text';
      closeOverlay();
      applyUiPrefs();
      render();
      if (S.immersive) NS.toast('沉浸阅读：点左右翻页，点中间呼出菜单');
    },
    toggleReaderMode: () => {
      captureCurrentProgress();
      const next = getReaderMode() === 'paged' ? 'scroll' : 'paged';
      setReaderMode(next);
      S.readerHudVisible = false;
      render();
      NS.toast(next === 'paged' ? '已切换为左右翻页模式' : '已切换为上下滑动模式');
    },
    togglePageAnim: () => {
      const p = readProgStore();
      p.pageAnim = (p.pageAnim === 'none') ? 'slide' : 'none';
      writeProgStore(p);
      render();
      NS.toast(p.pageAnim === 'none' ? '翻页动画：无动画瞬切（零延迟）' : '翻页动画：丝滑跟手平移');
    },
    readerPrevChapter: () => {
      const idx = S.chapters.indexOf(S.chapter);
      if (idx <= 0) { NS.toast('已经是第一章'); return; }
      captureCurrentProgress();
      S.chapter = S.chapters[idx - 1];
      S.editorText = NS.store.readChapter(S.book, S.chapter);
      S.readerHudVisible = false;
      saveLastChapter(S.book, S.chapter);
      render();
    },
    readerNextChapter: () => {
      const idx = S.chapters.indexOf(S.chapter);
      if (idx < 0 || idx >= S.chapters.length - 1) { NS.toast('已经是最后一章'); return; }
      captureCurrentProgress();
      S.chapter = S.chapters[idx + 1];
      S.editorText = NS.store.readChapter(S.book, S.chapter);
      S.readerHudVisible = false;
      saveLastChapter(S.book, S.chapter);
      render();
    },
    readerFontDelta: (el) => {
      captureCurrentProgress();
      const d = parseInt(el.getAttribute('data-delta'), 10) || 0;
      const st = settings();
      st.uiPrefs = st.uiPrefs || {};
      const cur = Number(st.uiPrefs.editorFontSize) || 17;
      st.uiPrefs.editorFontSize = Math.max(13, Math.min(26, cur + d));
      S.settings = st;
      NS.store.saveSettings(st);
      applyUiPrefs();
      render();
      NS.toast('正文字号：' + st.uiPrefs.editorFontSize + 'px');
    },
    clearCustomCss: () => {
      const st = settings();
      st.customCss = '';
      NS.store.saveSettings(st);
      S.settings = st;
      applyUiPrefs();
      render();
      NS.toast('已恢复默认界面样式');
    },
    fetchModels: async (el) => {
      const i = parseInt(el.getAttribute('data-idx'), 10);
      const card = document.querySelector('#main .card[data-bi="' + i + '"]');
      if (!card) return;
      const baseUrl = (card.querySelector('[data-bf="baseUrl"]') || {}).value || '';
      const apiKey = (card.querySelector('[data-bf="apiKey"]') || {}).value || '';
      const curModel = (card.querySelector('[data-bf="model"]') || {}).value || '';
      if (!baseUrl.trim()) { NS.toast('请先填写 Base URL'); return; }
      NS.toast('正在获取可用模型列表…');
      try {
        const models = await NS.textBackend.listModels({ baseUrl: baseUrl.trim(), apiKey: apiKey.trim() });
        S._fetchedModels = { idx: i, models };
        openOverlay(
          '<div class="grab"></div><h3>选择可用模型（共 ' + models.length + ' 个）</h3>' +
          '<input type="text" id="modelFilterInput" placeholder="输入关键词筛选模型…" style="margin-bottom:6px">' +
          '<div class="model-pick-list" id="modelPickList">' +
            models.map((m) => '<button class="model-pick-item' + (m === curModel ? ' active' : '') + '" data-act="pickFetchedModel" data-idx="' + i + '" data-model="' + esc(m) + '">' + esc(m) + '</button>').join('') +
          '</div>'
        );
        setTimeout(() => {
          const inp = $('modelFilterInput');
          if (inp) inp.addEventListener('input', () => {
            const q = inp.value.trim().toLowerCase();
            const list = $('modelPickList');
            if (!list) return;
            const filtered = models.filter((m) => m.toLowerCase().includes(q));
            list.innerHTML = filtered.map((m) => '<button class="model-pick-item' + (m === curModel ? ' active' : '') + '" data-act="pickFetchedModel" data-idx="' + i + '" data-model="' + esc(m) + '">' + esc(m) + '</button>').join('') || '<div class="muted">没有匹配的模型</div>';
          });
        });
      } catch (e) {
        NS.toast(e.message || '获取模型失败');
      }
    },
    pickFetchedModel: (el) => {
      const i = parseInt(el.getAttribute('data-idx'), 10);
      const model = el.getAttribute('data-model');
      const card = document.querySelector('#main .card[data-bi="' + i + '"]');
      if (card) {
        const inp = card.querySelector('[data-bf="model"]');
        if (inp) inp.value = model;
      }
      saveSettingsView();
      closeOverlay();
      NS.toast('已选择模型：' + model);
    },
    resortBookChapters: () => {
      if (!S.book) return;
      S.chapters = NS.store.resortChapters(S.book);
      openChapterDrawer();
      NS.toast('目录已按卷/章自然顺序重排');
    },
    autoFormatChapter: () => {
      if (!S.book || !S.chapter) return;
      const st = settings();
      const indent = !(st.uiPrefs && st.uiPrefs.autoIndent === false);
      NS.store.saveChapterSnapshot(S.book, S.chapter, S.editorText);
      S.editorText = NS.store.autoFormatText(S.editorText, indent);
      const ed = $('editor'); if (ed) ed.value = S.editorText;
      NS.store.writeChapter(S.book, S.chapter, S.editorText);
      NS.toast('一键排版完成（已自动备份排版前版本）');
    },
    openChapterHistory: () => {
      if (!S.book || !S.chapter) return;
      const snaps = NS.store.listChapterSnapshots(S.book, S.chapter);
      const listHtml = snaps.length
        ? snaps.map((s) =>
            '<div class="scan-card" data-act="restoreChapterSnap" data-path="' + esc(s.path) + '">' +
              '<span class="ic">🕰</span><div class="t"><b>' + esc(s.label) + '（' + s.words + ' 字）</b>' + esc(s.preview) + '</div><span>恢复</span></div>'
          ).join('')
        : '<div class="muted" style="padding:16px 0;text-align:center">本章暂无历史版本快照（编辑或排版时会自动记录）。</div>';
      openOverlay('<div class="grab"></div><h3>本章历史版本</h3>' + listHtml);
    },
    restoreChapterSnap: (el) => {
      const p = el.getAttribute('data-path');
      if (!p || !S.book || !S.chapter) return;
      const content = NS.fs.read(p);
      if (!content) return;
      NS.store.saveChapterSnapshot(S.book, S.chapter, S.editorText);
      S.editorText = content;
      NS.store.writeChapter(S.book, S.chapter, content);
      closeOverlay(); render(); NS.toast('已恢复该历史版本');
    },
    openTrashModal: () => {
      if (!S.book) return;
      const items = NS.store.listTrashedChapters(S.book);
      const listHtml = items.length
        ? items.map((it) =>
            '<div class="scan-card" data-act="restoreTrashItem" data-tname="' + esc(it.trashName) + '">' +
              '<span class="ic">📄</span><div class="t"><b>' + esc(it.name.replace(/\.md$/, '')) + '</b>' + it.words + ' 字</div><span>恢复</span></div>'
          ).join('') + '<div class="actions" style="margin-top:10px"><button class="btn danger sm" data-act="purgeTrashConfirm">清空回收站</button></div>'
        : '<div class="muted" style="padding:16px 0;text-align:center">回收站是空的。</div>';
      openOverlay('<div class="grab"></div><h3>章节回收站</h3>' + listHtml);
    },
    restoreTrashItem: (el) => {
      const tn = el.getAttribute('data-tname');
      const restored = NS.store.restoreTrashedChapter(S.book, tn);
      if (restored) {
        S.chapters = NS.store.listChapters(S.book);
        closeOverlay(); openChapterDrawer(); NS.toast('已恢复《' + restored.replace(/\.md$/, '') + '》');
      }
    },
    purgeTrashConfirm: () => {
      const n = NS.store.purgeTrash(S.book);
      closeOverlay(); NS.toast('已清空回收站（' + n + ' 章）');
    },
    openExportModal: () => {
      if (!S.book) return;
      openOverlay(
        '<div class="grab"></div><h3>导出与本地备份</h3>' +
        '<div class="scan-card" data-act="exportBookFmt" data-fmt="txt"><span class="ic">📄</span><div class="t"><b>导出整本 TXT 小说</b>保存到 /sdcard/NovelStudio/导出/</div><span>›</span></div>' +
        '<div class="scan-card" data-act="exportBookFmt" data-fmt="md"><span class="ic">📝</span><div class="t"><b>导出整本 Markdown</b>保留章节标题与排版</div><span>›</span></div>' +
        '<div class="scan-card" data-act="backupBookNow"><span class="ic">💾</span><div class="t"><b>创建完整 JSON 快照备份</b>含全部章节、角色卡、世界书、大纲与伏笔</div><span>›</span></div>'
      );
    },
    exportBookFmt: (el) => {
      const fmt = el.getAttribute('data-fmt');
      try {
        const res = NS.store.exportBook(S.book, fmt);
        closeOverlay(); NS.toast('已导出 ' + res.chapters + ' 章到：' + res.path);
      } catch (e) { NS.toast('导出失败：' + (e.message || e)); }
    },
    backupBookNow: () => {
      if (!S.book) return;
      try {
        const p = NS.store.backupBookSnapshot(S.book);
        closeOverlay(); NS.toast('已备份到：' + p);
      } catch (e) { NS.toast('备份失败：' + (e.message || e)); }
    },
    importSetting: async (el) => {
      const kind = el.getAttribute('data-kind');
      NS.toast('请选择 TXT / MD / JSON 设定文件');
      const picked = await NS.pickFile('setting_' + kind);
      if (!picked || !picked.path) { if (picked && picked.error) NS.toast(picked.error); return; }
      try {
        const res = NS.store.importSettingFile(S.book, kind, picked.path, picked.name);
        render();
        NS.toast('已导入 ' + res.count + ' 项' + res.label);
      } catch (e) { NS.toast(e.message || '导入失败'); }
    },
    aiGenSetting: (el) => {
      const kind = el.getAttribute('data-kind');
      const labels = { char: '角色卡', lore: '世界书条目', foreshadow: '伏笔线索', outline: '全书大纲', style: '文风规则' };
      openOverlay(
        '<div class="grab"></div><h3>✨ AI 生成' + esc(labels[kind] || '设定') + '</h3>' +
        '<label class="field">生成方式<select id="aiGenMode">' +
          '<option value="extract">从当前章节正文自动提取</option>' +
          '<option value="prompt">按下面一句话需求直接创作</option>' +
        '</select></label>' +
        '<label class="field">补充说明 / 创作要求<textarea id="aiGenHint" style="min-height:80px" placeholder="例如：提取主角李玄的完整人设与生图外貌锚点；或直接写一个新角色/规则设定……"></textarea></label>' +
        '<div class="actions"><button class="btn primary" id="aiGenGoBtn" data-act="aiGenSettingRun" data-kind="' + esc(kind) + '">开始生成并写入</button></div>'
      );
    },
    aiGenSettingRun: async (el) => {
      const kind = el.getAttribute('data-kind');
      const mode = $('aiGenMode') ? $('aiGenMode').value : 'extract';
      const hint = $('aiGenHint') ? $('aiGenHint').value.trim() : '';
      let backend;
      try { backend = getActiveTextBackend(); } catch (e) { NS.toast(e.message); return; }
      el.disabled = true; el.textContent = 'AI 生成中…';
      try {
        const text = await NS.assistant.generateSetting(backend, { kind, mode, hint, slug: S.book, chapter: S.chapter });
        if (kind === 'outline') {
          const cur = NS.store.readOutline(S.book) || '';
          NS.store.writeOutline(S.book, cur ? cur.trim() + '\n\n' + text : text);
        } else if (kind === 'style') {
          const cur = NS.store.readStyle(S.book) || '';
          NS.store.writeStyle(S.book, cur ? cur.trim() + '\n\n' + text : text);
        } else if (kind === 'foreshadow') {
          const cleaned = text.replace(/^```[a-zA-Z]*\s*\n?/, '').replace(/\n?```\s*$/, '');
          const arr = JSON.parse(cleaned.slice(cleaned.indexOf('['), cleaned.lastIndexOf(']') + 1));
          const list = NS.store.listForeshadowing(S.book);
          arr.forEach((it) => { if (it && it.title) list.push({ title: it.title, keys: it.keys || [it.title], targetChapter: it.targetChapter || '', note: it.note || '', resolved: false }); });
          NS.store.saveForeshadowing(S.book, list);
        } else {
          const folder = kind === 'char' ? '角色' : '世界书';
          const dir = NS.fs.join(NS.store.settingDir(S.book), folder);
          NS.fs.mkdir(dir);
          const m = /^#\s+(.+)$/m.exec(text);
          const nm = m ? m[1].trim() : ('AI生成_' + Date.now());
          NS.fs.write(NS.fs.join(dir, NS.store.safeName(nm) + '.md'), text);
        }
        closeOverlay(); render(); NS.toast('AI 已生成并写入设定');
      } catch (e) {
        NS.toast('生成失败：' + (e.message || e));
        el.disabled = false; el.textContent = '开始生成并写入';
      }
    },
    openAssistant: () => openAssistantModal(),
    clearAssistantChat: () => {
      S.chatMsgs = NS.assistant.clearHistory(S.chatBook);
      const logEl = $('aiChatLog'); if (logEl) logEl.innerHTML = renderAssistantMessagesHtml();
      NS.toast('对话已清空');
    },
    toggleAgentPerm: (el) => {
      const k = el.getAttribute('data-perm');
      const p = NS.assistant.getPerms();
      p[k] = !p[k];
      NS.assistant.savePerms(p);
      el.classList.toggle('on', !!p[k]);
    },
    quickAssistantPrompt: (el) => { sendAssistantMessage(el.getAttribute('data-text')); },
    sendAssistantMsg: () => { sendAssistantMessage(); },
    execAssistantAction: (el) => {
      const mi = parseInt(el.getAttribute('data-mi'), 10);
      const ai = parseInt(el.getAttribute('data-ai'), 10);
      const m = S.chatMsgs && S.chatMsgs[mi];
      if (!m) return;
      const acts = NS.assistant.parseActions(m.content);
      const act = acts[ai];
      if (!act) return;
      try {
        const msg = NS.assistant.executeAction(act, {
          book: S.chatBook,
          chapter: S.chapter,
          onChapterChanged: () => { if (S.book && S.chapter) S.editorText = NS.store.readChapter(S.book, S.chapter); },
        });
        m._executed = m._executed || {};
        m._executed[ai] = true;
        NS.assistant.saveHistory(S.chatBook, S.chatMsgs);
        const logEl = $('aiChatLog'); if (logEl) logEl.innerHTML = renderAssistantMessagesHtml();
        if (S.view === 'writing') renderWriting();
        NS.toast(msg);
      } catch (e) {
        NS.toast(e.message || '执行失败');
      }
    },

  };


  // ============================================================ AI 创作助手（对话 + 权限执行）

  function getActiveTextBackend() {
    const st = settings() || NS.store.readSettings();
    const cfg = (st.textBackends || []).find((b) => b.name === st.defaultTextBackend) || (st.textBackends || [])[0];
    if (!cfg || !cfg.baseUrl) return NS.textBackend.createLocal();
    return NS.textBackend.create(cfg);
  }

  function renderAssistantMessagesHtml() {
    const msgs = S.chatMsgs || [];
    if (!msgs.length) {
      return '<div class="muted" style="text-align:center;padding:24px 10px;line-height:1.8">' +
        '你好！我是「LocalDeploy」AI 创作助手。<br>开启上方权限后，可以直接让我：<br>' +
        '• 提炼/创建角色卡与世界书<br>• 构思大纲、伏笔与本章蓝图<br>• 调整编辑器字号、行距或自定义外观样式' +
      '</div>';
    }
    return msgs.map((m, mi) => {
      if (m.role === 'user') {
        return '<div class="ai-msg user">' + esc(m.content) + '</div>';
      }
      const clean = NS.assistant.stripActionBlocks(m.content);
      const acts = NS.assistant.parseActions(m.content);
      const actHtml = acts.map((a, ai) => {
        const sum = NS.assistant.actionSummary(a);
        const done = m._executed && m._executed[ai];
        return '<div class="ai-action-card">' +
          '<div class="ac-title">⚡ ' + esc(sum.label) + '</div>' +
          (sum.detail ? '<div class="ac-desc">' + esc(sum.detail) + '</div>' : '') +
          '<div class="ac-foot">' +
            (done
              ? '<span class="pill" style="margin:0;color:var(--ok)">✓ 已执行</span>'
              : '<button class="btn primary sm" data-act="execAssistantAction" data-mi="' + mi + '" data-ai="' + ai + '">▶ 授权执行</button>') +
          '</div>' +
        '</div>';
      }).join('');
      return '<div class="ai-msg assistant">' + (clean ? esc(clean) : '<span class="muted">（已生成操作指令）</span>') + actHtml + '</div>';
    }).join('');
  }

  function openAssistantModal() {
    flushEditor();
    const bookSlug = S.view === 'writing' ? S.book : null;
    S.chatBook = bookSlug;
    S.chatMsgs = NS.assistant.loadHistory(bookSlug);
    const perms = NS.assistant.getPerms();

    const quickPrompts = bookSlug
      ? ['帮我从当前章提取角色卡', '为本书生成一个世界书条目', '帮我梳理接下来的剧情大纲', '把编辑器字号调大到19px', '把编辑器行距调到2.0']
      : ['帮我构思一本新书大纲', '把界面字体调大一点', '帮我列一个三幕式大纲'];

    openOverlay(
      '<div class="ai-chat-sheet">' +
        '<div class="grab"></div>' +
        '<div class="ai-chat-head">' +
          '<h3>💬 AI 创作助手</h3>' +
          '<button class="btn sm ghost" data-act="clearAssistantChat">清空</button>' +
          '<button class="btn sm" data-act="closeOverlayBtn">关闭</button>' +
        '</div>' +
        '<div class="ai-perm-bar">' +
          '<button class="perm-chip' + (perms.settings ? ' on' : '') + '" data-act="toggleAgentPerm" data-perm="settings">📝 设定权限</button>' +
          '<button class="perm-chip' + (perms.writing ? ' on' : '') + '" data-act="toggleAgentPerm" data-perm="writing">📖 正文权限</button>' +
          '<button class="perm-chip' + (perms.ui ? ' on' : '') + '" data-act="toggleAgentPerm" data-perm="ui">🎨 界面权限</button>' +
          '<button class="perm-chip' + (perms.autoExec ? ' on' : '') + '" data-act="toggleAgentPerm" data-perm="autoExec">⚡ 自动执行</button>' +
        '</div>' +
        '<div class="ai-quick-bar">' + quickPrompts.map((p) => '<button class="ai-quick-chip" data-act="quickAssistantPrompt" data-text="' + esc(p) + '">' + esc(p) + '</button>').join('') + '</div>' +
        '<div class="ai-chat-log" id="aiChatLog">' + renderAssistantMessagesHtml() + '</div>' +
        '<div class="ai-chat-input-bar">' +
          '<textarea id="aiChatInput" placeholder="跟 AI 聊剧情、做角色卡、设世界书，或让它调整界面……"></textarea>' +
          '<button class="btn primary sm" id="aiChatSendBtn" data-act="sendAssistantMsg">发送</button>' +
        '</div>' +
      '</div>'
    );
    setTimeout(() => { const log = $('aiChatLog'); if (log) log.scrollTop = log.scrollHeight; });
  }

  async function sendAssistantMessage(customText) {
    const inp = $('aiChatInput');
    const text = (customText != null ? String(customText) : (inp ? inp.value : '')).trim();
    if (!text) return;
    if (inp) inp.value = '';
    let backend;
    try { backend = getActiveTextBackend(); } catch (e) { NS.toast(e.message); return; }

    S.chatMsgs = S.chatMsgs || [];
    S.chatMsgs.push({ role: 'user', content: text });
    const replyObj = { role: 'assistant', content: '思考中…', _executed: {} };
    S.chatMsgs.push(replyObj);

    const logEl = $('aiChatLog');
    const sendBtn = $('aiChatSendBtn');
    if (sendBtn) sendBtn.disabled = true;
    if (logEl) { logEl.innerHTML = renderAssistantMessagesHtml(); logEl.scrollTop = logEl.scrollHeight; }

    const perms = NS.assistant.getPerms();
    const sysPrompt = NS.assistant.buildSystemPrompt({
      book: S.chatBook,
      chapter: S.chatBook ? S.chapter : null,
      chapterExcerpt: S.chatBook ? S.editorText : '',
      perms,
    });
    const payload = [{ role: 'system', content: sysPrompt }].concat(
      S.chatMsgs.slice(0, -1).slice(-14).map((m) => ({ role: m.role, content: m.content }))
    );

    let full = '';
    try {
      full = await backend.chat(payload, {
        maxTokens: 2000,
        temperature: 0.75,
        onDelta(piece) {
          full += piece;
          replyObj.content = full;
          if (logEl) { logEl.innerHTML = renderAssistantMessagesHtml(); logEl.scrollTop = logEl.scrollHeight; }
        },
      });
      replyObj.content = full;
      // 若开启了自动执行，自动执行所有已授权的操作卡片
      if (perms.autoExec) {
        const acts = NS.assistant.parseActions(full);
        acts.forEach((a, ai) => {
          try {
            const msg = NS.assistant.executeAction(a, {
              book: S.chatBook,
              chapter: S.chapter,
              onChapterChanged: () => { if (S.book && S.chapter) S.editorText = NS.store.readChapter(S.book, S.chapter); },
            });
            replyObj._executed[ai] = true;
            NS.toast(msg);
          } catch (err) {}
        });
      }
      NS.assistant.saveHistory(S.chatBook, S.chatMsgs);
      if (logEl) { logEl.innerHTML = renderAssistantMessagesHtml(); logEl.scrollTop = logEl.scrollHeight; }
      if (S.view === 'writing') renderWriting();
    } catch (e) {
      replyObj.content = '请求失败：' + (e.message || e);
      if (logEl) { logEl.innerHTML = renderAssistantMessagesHtml(); logEl.scrollTop = logEl.scrollHeight; }
    } finally {
      if (sendBtn) sendBtn.disabled = false;
    }
  }

  // ============================================================ 启动

  window.addEventListener('DOMContentLoaded', function () {
    S.settings = NS.store.readSettings();
    try { syncNativePrefs(); } catch (e) {}
    render();
    // 打开软件自动加载上次的本地模型
    setTimeout(() => {
      try {
        const st = settings(); const lcfg = (st && st.llama) || {};
        const ls = (NS.llama && NS.llama.status) ? NS.llama.status() : null;
        if (lcfg.modelPath && ls && !ls.running && NS.fs.exists(lcfg.modelPath)) {
          NS.toast('正在自动加载模型…');
          ACTIONS.llamaStart();
          if (S.view === 'chat') renderChat();
        }
      } catch (e) {}
    }, 600);
  });


  NS.app = { S, THEMES, applyTheme, applyUiPrefs, render, setView, openBook };
})();
