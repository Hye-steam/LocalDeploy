// 写作服务：对外门面。组合上下文组装、文本接口、清洗、AI 审稿（一致性守卫 + 自然化去AI味）和会话记录。
(function () {
  const NS = window.NS;

  function settings() { return NS.store.readSettings(); }

  function getBackend(settingsObj, name) {
    const st = settingsObj || settings();
    const target = name || st.defaultTextBackend;
    const cfg = (st.textBackends || []).find((b) => b.name === target) || (st.textBackends || [])[0];
    if (!cfg) {
      // PocketPal: 未配置云端接口时用当前激活的本地模型
      return { backend: NS.textBackend.createLocal(), cfg: { name: 'PocketPal 本地模型', model: '' } };
    }
    return { backend: NS.textBackend.create(cfg), cfg };
  }

  function logSession(slug, entry) {
    try { return NS.store.appendSession(slug, entry); } catch (e) { return ''; }
  }

  function logAdopt(slug, kind, refTime) {
    return logSession(slug, {
      time: new Date().toISOString(),
      kind: 'adopt',
      targetKind: kind || 'continue',
      refTime: refTime || '',
      adopted: true,
    });
  }

  function buildSceneExtractMessages(chapterText) {
    const sys =
      '你是插画导演兼提示词专家，适配 MOSS-Image / FLUX.2 Klein / Anima 等新一代自然语言生图模型。请从小说正文中挑出 3~5 个最有画面感的场景。' +
      '要求：1) promptEn 用精准流畅的英文自然语言详写主体外观、服装、动作姿势、构图景别、光影与环境氛围（120~300字符），不要机械堆砌 quality/8k 标签；' +
      '2) 若画面里需要渲染中文招牌、纸条或对白文字，在英文描述中用英文双引号原样保留中文原文；' +
      '3) 只输出 JSON 数组，不要解释。每项格式：' +
      '{"position": 字符偏移, "descZh": "中文场景摘要(<=60字)", "promptEn": "详细英文自然语言画面提示词(120~300字符)", "characters": ["角色名"]}';
    return [
      { role: 'system', content: sys },
      { role: 'user', content: chapterText.slice(-12000) },
    ];
  }

  function buildStoryboardMessages(text, panelCount) {
    const sys =
      '你是漫画分镜师，适配 MOSS-Image / FLUX.2 Klein / Anima 等自然语言生图模型。把小说片段拆成 ' + (panelCount || 4) + ' 格连贯漫画分镜。' +
      '要求：promptEn 用精准英文自然语言描写该格的人物动作、神态、景别、光影与背景（100~260字符）；若该格需要画面内直接渲染中文气泡/拟声词，在英文描述中用双引号原样保留中文。' +
      '只输出 JSON 数组，不要解释。每项格式：' +
      '{"shot": "镜头景别", "promptEn": "详细英文自然语言画面提示词(100~260字符)", "characters": ["角色名"], ' +
      '"narration": "旁白(可选,<=36字)", "speaker": "说话人(可选)", "dialogue": "台词(可选,<=45字)", "sfx": "拟声词(可选)"}';
    return [
      { role: 'system', content: sys },
      { role: 'user', content: String(text || '').slice(-8000) },
    ];
  }

  function parseJsonArray(raw) {
    let s = String(raw || '').trim();
    s = s.replace(/^```[a-zA-Z]*\s*\n?/, '').replace(/\n?```\s*$/, '');
    const start = s.indexOf('[');
    const end = s.lastIndexOf(']');
    if (start >= 0 && end > start) s = s.slice(start, end + 1);
    const arr = JSON.parse(s);
    if (!Array.isArray(arr)) throw new Error('模型没有返回数组');
    return arr;
  }

  async function run(kind, slug, opts, messages, backendName, extra) {
    const st = settings();
    const { backend, cfg } = getBackend(st, backendName);
    if (opts.onBackend) opts.onBackend(backend);
    const t0 = Date.now();
    let aborted = false;
    const wp = (st && st.writingPrefs) || {};
    const finalMessages = Array.isArray(messages) ? messages.map((m) => Object.assign({}, m)) : [];
    if (wp.globalPrompt && String(wp.globalPrompt).trim() && finalMessages.length) {
      if (finalMessages[0].role === 'system') {
        finalMessages[0].content = String(wp.globalPrompt).trim() + '\n\n' + finalMessages[0].content;
      } else {
        finalMessages.unshift({ role: 'system', content: String(wp.globalPrompt).trim() });
      }
    }
    const chatOpts = {
      onDelta: opts.onDelta,
      onAborted: () => { aborted = true; },
    };
    if (kind === 'continue' || kind === 'expand') {
      if (wp.maxTokens && Number(wp.maxTokens) >= 200) chatOpts.maxTokens = Number(wp.maxTokens);
      if (wp.temperature != null && wp.temperature !== '') chatOpts.temperature = Number(wp.temperature);
    }
    const text = await backend.chat(finalMessages, chatOpts);
    const durationMs = Date.now() - t0;
    const segments = (opts.assembled && opts.assembled.segments) || [];
    const totalChars = (opts.assembled && typeof opts.assembled.totalChars === 'number')
      ? opts.assembled.totalChars
      : segments.reduce((sum, s) => sum + (s.included ? (s.chars || 0) : 0), 0);
    const entry = {
      time: new Date().toISOString(),
      kind,
      backend: cfg.name,
      model: cfg.model,
      context: { segments, totalChars },
      request: (opts.instruction || (extra && extra.request) || '').slice(0, 2000),
      response: text,
      durationMs,
      aborted,
      adopted: false,
    };
    logSession(slug, entry);
    return { text, entry, cfg, aborted };
  }

  /** 续写：组装上下文 → 调模型 → 清洗 → 记录 */
  async function continueWrite(opts) {
    const st = settings();
    const chapterText = opts.chapterName ? NS.store.readChapter(opts.slug, opts.chapterName) : '';
    const instruction = opts.instruction || '接着上文继续写下一段正文，推进剧情，保持人物口吻。';
    const { cfg } = getBackend(st, opts.backendName);
    const assembled = NS.contextAssembler.assemble({
      slug: opts.slug,
      chapterName: opts.chapterName,
      instruction,
      contextWindow: cfg.contextWindow,
      maxTokens: cfg.maxTokens,
    });
    if (opts.onAssembled) opts.onAssembled(assembled);
    const r = await run('continue', opts.slug, {
      onDelta: opts.onDelta,
      onBackend: opts.onBackend,
      assembled,
      instruction,
    }, assembled.messages, opts.backendName);
    const cleaned = NS.outputCleaner.clean(r.text);
    const addition = NS.outputCleaner.seam(chapterText, cleaned);
    return { text: r.text, cleaned, addition, assembled, entry: r.entry, cfg: r.cfg, aborted: r.aborted };
  }

  /** 扩写选中段落 */
  async function expand(opts) {
    const st = settings();
    const selected = String(opts.selectedText || '').trim();
    if (!selected) throw new Error('先选中要扩写的正文');
    const instruction =
      '把下面这段正文扩写得更具体、更有画面感，保持情节与人称不变，保留中文弯引号“”，直接输出扩写后的段落：\n\n' + selected;
    const { cfg } = getBackend(st, opts.backendName);
    const assembled = NS.contextAssembler.assemble({
      slug: opts.slug,
      chapterName: opts.chapterName,
      instruction,
      contextWindow: cfg.contextWindow,
      maxTokens: cfg.maxTokens,
    });
    if (opts.onAssembled) opts.onAssembled(assembled);
    const r = await run('expand', opts.slug, {
      onDelta: opts.onDelta,
      onBackend: opts.onBackend,
      assembled,
      instruction,
    }, assembled.messages, opts.backendName);
    const cleaned = NS.outputCleaner.clean(r.text);
    return { text: r.text, cleaned, assembled, entry: r.entry, aborted: r.aborted };
  }

  /**
   * AI 审稿（借鉴书童 Pagekin 逐段对比 + 墨枢 moshu 一致性守卫 / 自然化审查）
   * mode: 'consistency' | 'naturalize'
   * 返回 { items: [{ category, issue, original, revised }], assembled, entry }
   */
  async function reviewChapter(opts) {
    const st = settings();
    const mode = opts.mode === 'naturalize' ? 'naturalize' : 'consistency';
    const chapterText = opts.chapterName ? NS.store.readChapter(opts.slug, opts.chapterName) : '';
    if (!chapterText || !chapterText.trim()) throw new Error('本章还没有正文可审查');

    const instruction = mode === 'consistency'
      ? '请作为资深长篇网文审稿编辑执行【一致性守卫】：对照已注入的角色卡、世界书、大纲、本章蓝图与伏笔，找出本章正文里存在的人设口吻崩坏、时间线/物品矛盾、或偏离蓝图之处（最多挑出 5 处最关键问题）。' +
        '只输出 JSON 数组，不要解释。每项格式：{"category":"人设|时间线|伏笔|逻辑","issue":"一句话指出问题","original":"正文中原封不动的原句或原段(<=120字)","revised":"保留中文弯引号“”的修改建议稿"}。若无明显矛盾输出 []。'
      : '请作为资深中文小说编辑执行【自然化去 AI 味审查】：找出本章正文中翻译腔、AI 套话、过度说教总结或生硬比喻的句子（最多挑出 5 处），改写得更贴合中文网文自然叙事与人物口吻。' +
        '只输出 JSON 数组，不要解释。每项格式：{"category":"去AI味|对话自然化|节奏精炼","issue":"一句话指出不自然之处","original":"正文中原封不动的原句或原段(<=120字)","revised":"保留中文弯引号“”的自然化改写稿"}。若已很自然输出 []。';

    const { cfg } = getBackend(st, opts.backendName);
    const assembled = NS.contextAssembler.assemble({
      slug: opts.slug,
      chapterName: opts.chapterName,
      instruction,
      contextWindow: cfg.contextWindow,
      maxTokens: Math.min(cfg.maxTokens || 2000, 2200),
    });
    if (opts.onAssembled) opts.onAssembled(assembled);
    const r = await run('review_' + mode, opts.slug, {
      onDelta: opts.onDelta,
      onBackend: opts.onBackend,
      assembled,
      instruction,
    }, assembled.messages, opts.backendName);

    let arr;
    try { arr = parseJsonArray(r.text); } catch (e) { throw new Error('审稿返回格式无法解析，请重试'); }
    const items = arr.slice(0, 6).map((x) => ({
      category: String(x.category || (mode === 'consistency' ? '一致性' : '去AI味')),
      issue: String(x.issue || ''),
      original: String(x.original || '').trim(),
      revised: String(x.revised || '').trim(),
    })).filter((x) => x.original && x.revised);
    return { items, assembled, entry: r.entry, mode };
  }

  /** 从本章提取 3~5 个场景候选 */
  async function extractScenes(opts) {
    const st = settings();
    let text = opts.text;
    if (!text) text = NS.store.readChapter(opts.slug, opts.chapterName);
    if (!text || !text.trim()) throw new Error('本章还没有正文');
    const { backend } = getBackend(st, opts.backendName);
    const raw = await backend.chat(buildSceneExtractMessages(text), { maxTokens: 1200 });
    let arr;
    try { arr = parseJsonArray(raw); } catch (e) { throw new Error('场景提取返回格式不对，请重试'); }
    return arr.slice(0, 5).map((x) => ({
      position: Number(x.position) || 0,
      descZh: String(x.descZh || ''),
      promptEn: String(x.promptEn || ''),
      characters: Array.isArray(x.characters) ? x.characters.map(String) : [],
    }));
  }

  /** 漫画分镜拆格 */
  async function storyboardPlan(opts) {
    const st = settings();
    const text = opts.text || NS.store.readChapter(opts.slug, opts.chapterName);
    if (!text || !text.trim()) throw new Error('没有可拆分的正文');
    const { backend } = getBackend(st, opts.backendName);
    const raw = await backend.chat(buildStoryboardMessages(text, opts.panelCount || 4), { maxTokens: 1500 });
    let arr;
    try { arr = parseJsonArray(raw); } catch (e) { throw new Error('分镜拆格返回格式不对，请重试'); }
    return arr.slice(0, 4).map((x) => ({
      shot: String(x.shot || ''),
      promptEn: String(x.promptEn || ''),
      characters: Array.isArray(x.characters) ? x.characters.map(String) : [],
      narration: String(x.narration || ''),
      speaker: String(x.speaker || ''),
      dialogue: String(x.dialogue || ''),
      sfx: String(x.sfx || ''),
    }));
  }

  NS.writingService = {
    settings, getBackend, continueWrite, expand, reviewChapter, extractScenes, storyboardPlan, logSession, logAdopt,
  };
})();
