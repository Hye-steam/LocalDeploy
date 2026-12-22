// AI 创作助手服务（对话 + 权限控制 + 结构化操作卡片 + 设定一键生成）
// 严格遵守解耦规范：不依赖任何具体模型名或本地生图端口。
(function () {
  const NS = window.NS;

  const DEFAULT_PERMS = {
    settings: true,   // 读写角色卡、世界书、伏笔、大纲、文风
    writing: false,   // 读写本章蓝图、向当前章追加正文
    ui: false,        // 切换主题、调整字号行距、应用自定义界面样式
    autoExec: false,  // 是否免确认自动执行 AI 建议的操作
  };

  function getPerms() {
    const st = NS.store.readSettings();
    return Object.assign({}, DEFAULT_PERMS, st.agentPerms || {});
  }

  function savePerms(perms) {
    const st = NS.store.readSettings();
    st.agentPerms = Object.assign({}, DEFAULT_PERMS, perms || {});
    NS.store.saveSettings(st);
    return st.agentPerms;
  }

  function chatHistoryPath(bookSlug) {
    if (bookSlug) {
      return NS.fs.join(NS.store.root(), '书库', bookSlug, '会话记录', 'assistant_chat.json');
    }
    return NS.fs.join(NS.store.root(), 'assistant_global_chat.json');
  }

  function loadHistory(bookSlug) {
    const arr = NS.fs.readJson(chatHistoryPath(bookSlug), []);
    return Array.isArray(arr) ? arr.slice(-40) : [];
  }

  function saveHistory(bookSlug, messages) {
    const trimmed = (Array.isArray(messages) ? messages : []).slice(-40);
    const p = chatHistoryPath(bookSlug);
    NS.fs.mkdir(NS.fs.dirName(p));
    NS.fs.writeJson(p, trimmed);
    return trimmed;
  }

  function clearHistory(bookSlug) {
    return saveHistory(bookSlug, []);
  }

  function buildSystemPrompt(ctx) {
    const perms = ctx.perms || getPerms();
    const lines = [
      '你是「LocalDeploy」内置的小说创作与世界观助手。回答请自然、简洁、有针对性，使用简体中文。',
      '',
    ];

    if (ctx.book) {
      const meta = NS.store.readBookMeta(ctx.book);
      const chars = NS.store.listCharacters(ctx.book);
      const lore = NS.store.listWorldbook(ctx.book);
      const outline = (NS.store.readOutline(ctx.book) || '').slice(0, 1200);
      lines.push('【当前书籍上下文】');
      lines.push('书名：《' + (meta.title || ctx.book) + '》');
      if (ctx.chapter) lines.push('当前章节：' + ctx.chapter.replace(/\.md$/, ''));
      if (chars.length) lines.push('已有角色卡：' + chars.map((c) => c.name).join('、'));
      if (lore.length) lines.push('已有世界书：' + lore.map((w) => w.title).join('、'));
      if (outline) lines.push('大纲节选：\n' + outline);
      if (ctx.chapterExcerpt) {
        lines.push('当前章节正文节选（末尾）：\n' + ctx.chapterExcerpt.slice(-2200));
      }
      lines.push('');
    } else {
      lines.push('【当前位置】书架/全局模式（未打开具体书籍）。');
      lines.push('');
    }

    const allowedTools = [];
    if (perms.settings && ctx.book) {
      allowedTools.push(
        '- create_character：创建或更新角色卡。字段：{ "action": "create_character", "name": "角色名", "role": "定位", "aliases": ["别名"], "persona": "性格与背景", "state": "当前状态", "visualTags": "英文生图外貌锚点（可选）" }',
        '- create_worldbook：创建或更新世界书条目。字段：{ "action": "create_worldbook", "title": "词条名", "keys": ["触发词1","触发词2"], "constant": false, "content": "设定正文" }',
        '- add_foreshadowing：新增一条伏笔。字段：{ "action": "add_foreshadowing", "title": "伏笔标题", "keys": ["触发词"], "targetChapter": "预计回收章（可选）", "note": "线索说明" }',
        '- update_outline：更新全书大纲。字段：{ "action": "update_outline", "mode": "append 或 replace", "content": "大纲内容" }',
        '- update_style：更新文风规则。字段：{ "action": "update_style", "mode": "append 或 replace", "content": "文风规则内容" }'
      );
    }
    if (perms.writing && ctx.book && ctx.chapter) {
      allowedTools.push(
        '- update_blueprint：写入或更新当前章的章纲蓝图。字段：{ "action": "update_blueprint", "content": "本章蓝图内容" }',
        '- append_chapter：向当前章节末尾追加一段正文。字段：{ "action": "append_chapter", "content": "要追加的正文段落" }'
      );
    }
    if (perms.ui) {
      allowedTools.push(
        '- set_theme：切换界面主题。字段：{ "action": "set_theme", "theme": "editorial_sage|obsidian_dark|xianxia_ink|cyberpunk_neon|rules_horror|gothic_horror|romance_rose|history_imperial|fantasy_arcane|urban_coffee", "scope": "book 或 global" }',
        '- set_ui_prefs：调整编辑器字号和行距。字段：{ "action": "set_ui_prefs", "editorFontSize": 17, "editorLineHeight": 1.9 }',
        '- set_custom_css：应用自定义 CSS 微调界面外观（传空字符串可清除）。字段：{ "action": "set_custom_css", "css": "CSS 规则" }'
      );
    }

    if (allowedTools.length) {
      lines.push('【已授权可执行操作】');
      lines.push('当用户明确要求你创建/修改设定、写章纲、或调整界面时，除正常回复外，请在回复末尾附上一个或多个如下格式的 JSON 代码块（严格使用 ```ns-action 标记，JSON 内不要写注释）：');
      lines.push('```ns-action');
      lines.push('{ "action": "...", ... }');
      lines.push('```');
      lines.push('当前已授权的操作类型：');
      lines.push.apply(lines, allowedTools);
      lines.push('如果用户请求的操作不在上述已授权列表内，请礼貌提示用户在对话栏顶部打开对应权限开关。');
    } else {
      lines.push('【权限状态】当前仅开启纯对话模式，未开启自动写入/界面修改权限。你可以直接给建议或文本草稿；若用户想让你直接写入角色卡/世界书/改界面，提示他们点开顶部对应的权限开关即可。');
    }

    return lines.join('\n');
  }

  function parseActions(text) {
    const out = [];
    const re = /```ns-action\s*([\s\S]*?)```/gi;
    let m;
    while ((m = re.exec(String(text || ''))) !== null) {
      const raw = m[1].trim();
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((item) => { if (item && item.action) out.push(item); });
        } else if (parsed && parsed.action) {
          out.push(parsed);
        }
      } catch (e) {
        // 忽略格式不完整的块
      }
    }
    return out;
  }

  function stripActionBlocks(text) {
    return String(text || '').replace(/```ns-action[\s\S]*?```/gi, '').trim();
  }

  function actionSummary(act) {
    if (!act || !act.action) return { label: '未知操作', detail: '' };
    switch (act.action) {
      case 'create_character':
        return { label: '写入角色卡：' + (act.name || '未命名'), detail: (act.role ? act.role + ' · ' : '') + String(act.persona || '').slice(0, 70) };
      case 'create_worldbook':
        return { label: '写入世界书：' + (act.title || '未命名'), detail: String(act.content || '').slice(0, 80) };
      case 'add_foreshadowing':
        return { label: '新增伏笔：' + (act.title || '未命名'), detail: String(act.note || '').slice(0, 80) };
      case 'update_outline':
        return { label: (act.mode === 'replace' ? '替换' : '追加') + '全书大纲', detail: String(act.content || '').slice(0, 80) };
      case 'update_style':
        return { label: (act.mode === 'replace' ? '替换' : '追加') + '文风规则', detail: String(act.content || '').slice(0, 80) };
      case 'update_blueprint':
        return { label: '更新本章蓝图', detail: String(act.content || '').slice(0, 80) };
      case 'append_chapter':
        return { label: '向当前章追加正文', detail: String(act.content || '').slice(0, 80) };
      case 'set_theme':
        return { label: '切换主题：' + (act.theme || ''), detail: act.scope === 'book' ? '仅对当前书生效' : '设为全局默认风格' };
      case 'set_ui_prefs':
        return { label: '调整排版参数', detail: '字号 ' + (act.editorFontSize || '默认') + 'px · 行距 ' + (act.editorLineHeight || '默认') };
      case 'set_custom_css':
        return { label: act.css ? '应用自定义界面样式' : '清除自定义界面样式', detail: String(act.css || '').slice(0, 80) };
      default:
        return { label: '操作：' + act.action, detail: '' };
    }
  }

  function executeAction(act, ctx) {
    if (!act || !act.action) throw new Error('无效操作');
    const perms = getPerms();
    const slug = ctx && ctx.book;
    const chapter = ctx && ctx.chapter;

    if (['create_character', 'create_worldbook', 'add_foreshadowing', 'update_outline', 'update_style'].includes(act.action)) {
      if (!perms.settings) throw new Error('未开启「设定权限」，请在顶部勾选后再执行');
      if (!slug) throw new Error('请先打开一本书再写入设定');
    }
    if (['update_blueprint', 'append_chapter'].includes(act.action)) {
      if (!perms.writing) throw new Error('未开启「正文权限」，请在顶部勾选后再执行');
      if (!slug || !chapter) throw new Error('请先打开具体章节');
    }
    if (['set_theme', 'set_ui_prefs', 'set_custom_css'].includes(act.action)) {
      if (!perms.ui) throw new Error('未开启「界面权限」，请在顶部勾选后再执行');
    }

    switch (act.action) {
      case 'create_character': {
        const name = String(act.name || '未命名角色').trim();
        const aliases = Array.isArray(act.aliases) ? act.aliases : [];
        const triggers = [name].concat(aliases).filter(Boolean);
        const md = [
          '# ' + name,
          '',
          '## 基本信息',
          '角色：' + (act.role || '角色'),
          aliases.length ? '别名：' + aliases.join('、') : '',
          '触发词：' + triggers.join('、'),
          '',
          '## 人设',
          String(act.persona || '').trim(),
          '',
          '## 当前状态',
          String(act.state || '').trim(),
          '',
          '## 生图锚点',
          String(act.visualTags || '').trim(),
          '',
        ].filter((x) => x !== undefined).join('\n').replace(/\n{3,}/g, '\n\n');
        const p = NS.fs.join(NS.store.settingDir(slug), '角色', NS.store.safeName(name) + '.md');
        NS.fs.write(p, md);
        return '已写入角色卡《' + name + '》';
      }
      case 'create_worldbook': {
        const title = String(act.title || '未命名词条').trim();
        const keys = Array.isArray(act.keys) && act.keys.length ? act.keys : [title];
        const md = [
          '# ' + title,
          '触发词：' + keys.join('、'),
          '常驻：' + (act.constant ? '是' : '否'),
          '',
          String(act.content || '').trim(),
          '',
        ].join('\n');
        const p = NS.fs.join(NS.store.settingDir(slug), '世界书', NS.store.safeName(title) + '.md');
        NS.fs.write(p, md);
        return '已写入世界书《' + title + '》';
      }
      case 'add_foreshadowing': {
        const list = NS.store.listForeshadowing(slug);
        const title = String(act.title || '未命名伏笔').trim();
        const keys = Array.isArray(act.keys) && act.keys.length ? act.keys : [title];
        list.push({
          title,
          keys,
          targetChapter: String(act.targetChapter || '').trim(),
          note: String(act.note || '').trim(),
          resolved: false,
        });
        NS.store.saveForeshadowing(slug, list);
        return '已新增伏笔《' + title + '》';
      }
      case 'update_outline': {
        const cur = NS.store.readOutline(slug) || '';
        const next = act.mode === 'replace' ? String(act.content || '') : (cur ? cur.trim() + '\n\n' : '') + String(act.content || '');
        NS.store.writeOutline(slug, next);
        return '已更新全书大纲';
      }
      case 'update_style': {
        const cur = NS.store.readStyle(slug) || '';
        const next = act.mode === 'replace' ? String(act.content || '') : (cur ? cur.trim() + '\n\n' : '') + String(act.content || '');
        NS.store.writeStyle(slug, next);
        return '已更新文风规则';
      }
      case 'update_blueprint': {
        NS.store.writeBlueprint(slug, chapter, String(act.content || ''));
        return '已更新本章蓝图';
      }
      case 'append_chapter': {
        const chunk = '\n\n' + String(act.content || '').trim();
        NS.store.appendChapter(slug, chapter, chunk);
        if (ctx && typeof ctx.onChapterChanged === 'function') ctx.onChapterChanged();
        return '已向当前章追加正文';
      }
      case 'set_theme': {
        const thId = String(act.theme || '').trim();
        if (act.scope === 'book' && slug) {
          const meta = NS.store.readBookMeta(slug);
          meta.theme = thId;
          NS.store.writeBookMeta(slug, meta);
        } else {
          const st = NS.store.readSettings();
          st.theme = thId;
          NS.store.saveSettings(st);
        }
        if (NS.app && NS.app.applyTheme) NS.app.applyTheme(thId);
        return '已切换界面主题为 ' + thId;
      }
      case 'set_ui_prefs': {
        const st = NS.store.readSettings();
        st.uiPrefs = Object.assign({}, st.uiPrefs || {});
        if (act.editorFontSize) st.uiPrefs.editorFontSize = Math.max(12, Math.min(28, Number(act.editorFontSize) || 17));
        if (act.editorLineHeight) st.uiPrefs.editorLineHeight = Math.max(1.3, Math.min(2.6, Number(act.editorLineHeight) || 1.9));
        NS.store.saveSettings(st);
        if (NS.app && NS.app.applyUiPrefs) NS.app.applyUiPrefs();
        return '已调整编辑器排版参数';
      }
      case 'set_custom_css': {
        const st = NS.store.readSettings();
        st.customCss = String(act.css || '').slice(0, 6000);
        NS.store.saveSettings(st);
        if (NS.app && NS.app.applyUiPrefs) NS.app.applyUiPrefs();
        return st.customCss ? '已应用自定义界面样式' : '已恢复默认界面样式';
      }
      default:
        throw new Error('不支持的操作类型：' + act.action);
    }
  }

  /**
   * 设定页一键 AI 生成 / 从正文提取。
   * kind: 'char' | 'lore' | 'foreshadow' | 'outline' | 'style'
   * mode: 'extract' | 'prompt'
   */
  async function generateSetting(backend, opts) {
    const { kind, mode, hint, slug, chapter } = opts;
    const chapterText = (slug && chapter) ? (NS.store.readChapter(slug, chapter) || '').slice(-4500) : '';
    const outline = slug ? (NS.store.readOutline(slug) || '').slice(0, 1200) : '';
    const meta = slug ? NS.store.readBookMeta(slug) : {};

    let formatGuide = '';
    if (kind === 'char') {
      formatGuide = '请严格输出标准 Markdown 角色卡：\n# 角色名\n\n## 基本信息\n角色：主角/配角/反派\n别名：...\n触发词：角色名、别名\n\n## 人设\n性格、背景、说话口吻...\n\n## 当前状态\n...\n\n## 生图锚点\n简洁英文外貌标签（发色、瞳色、服饰、气质）';
    } else if (kind === 'lore') {
      formatGuide = '请严格输出标准 Markdown 世界书条目：\n# 词条标题\n触发词：关键词1、关键词2\n常驻：否\n\n详细的规则/地点/势力/物品设定正文...';
    } else if (kind === 'foreshadow') {
      formatGuide = '请严格输出 JSON 数组（不要输出多余说明），每项包含 {"title":"伏笔名","keys":["触发词"],"targetChapter":"预计回收章","note":"线索说明"}，最多 4 条。';
    } else if (kind === 'outline') {
      formatGuide = '请输出结构清晰的分卷/分阶段全书大纲（Markdown 列表），突出主线冲突与关键转折。';
    } else {
      formatGuide = '请输出清晰可执行的文风规则清单（视角、句式节奏、对话风格、禁用词与氛围要点）。';
    }

    const userMsg = mode === 'extract'
      ? ('书名：《' + (meta.title || slug) + '》\n' + (outline ? '现有大纲：\n' + outline + '\n\n' : '') + '请根据以下小说正文内容，提炼生成对应的设定：\n\n' + (chapterText || '（当前章节暂无正文，请结合书名自由构思）') + (hint ? '\n\n补充要求：' + hint : ''))
      : ('书名：《' + (meta.title || slug) + '》\n请根据以下需求直接创作设定：\n' + (hint || '请结合书名构思一个核心设定'));

    const reply = await backend.chat([
      { role: 'system', content: '你是专业网文世界观策划与设定编辑。只输出最终可用内容，不要寒暄。\n' + formatGuide },
      { role: 'user', content: userMsg },
    ], { maxTokens: 1600, temperature: 0.7 });

    return String(reply || '').trim();
  }

  NS.assistant = {
    DEFAULT_PERMS,
    getPerms,
    savePerms,
    loadHistory,
    saveHistory,
    clearHistory,
    buildSystemPrompt,
    parseActions,
    stripActionBlocks,
    actionSummary,
    executeAction,
    generateSetting,
  };
})();
