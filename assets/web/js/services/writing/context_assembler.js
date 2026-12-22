// 设定集注入与上下文组装（图纸 §4 / §5.3 + 本章蓝图与伏笔提醒）。
// 原则：每轮从文件重新组装，装满即停；装不下的整段跳过并如实标记，不裁剪设定文件。
(function () {
  const NS = window.NS;

  const BASE_SYSTEM =
    '你是一位中文小说作者，负责续写长篇小说正文。' +
    '严格遵循下面的文风规则、本章蓝图、设定与角色口吻；只输出小说正文，不写解释、前言、后记或总结；' +
    '中文对话务必保留中文弯引号“”，不要替换为英文直引号。';

  // 图纸 §5.2：中文按 1 字 ≈ 1.5 token，英文/其他按约 1 词 ≈ 1.3 token
  function estimateTokens(text) {
    const s = String(text || '');
    if (!s) return 0;
    let cjk = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if ((c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3000 && c <= 0x303f) || (c >= 0xff00 && c <= 0xffef)) {
        cjk++;
      }
    }
    const other = s.length - cjk;
    return Math.ceil(cjk * 1.5 + other / 3.0);
  }

  function countHits(haystackLower, words) {
    let total = 0;
    for (const w of words) {
      const k = String(w || '').trim().toLowerCase();
      if (!k) continue;
      let from = 0, n = 0;
      while (n < 30) {
        const at = haystackLower.indexOf(k, from);
        if (at < 0) break;
        n++; from = at + k.length;
      }
      total += n;
    }
    return total;
  }

  // 角色注入永不包含「## 生图锚点」（图纸 §4.4）
  function buildCharacterBlock(c, personaOnly) {
    const lines = ['- ' + c.name + (c.role ? '（' + c.role + '）' : '') + (c.aliases.length ? '，别名：' + c.aliases.join('/') : '')];
    if (c.persona) lines.push('  人设：' + c.persona);
    if (!personaOnly && c.state) lines.push('  当前状态：' + c.state);
    return lines.join('\n');
  }

  /** 快速扫描本章命中的角色与未回收伏笔（供正文顶部轻标签条实时展示） */
  function scanTriggers(slug, chapterName, chapterText) {
    const text = chapterText != null ? chapterText : (chapterName ? NS.store.readChapter(slug, chapterName) : '');
    const blueprint = chapterName ? NS.store.readBlueprint(slug, chapterName) : '';
    const chapters = NS.store.listChapters(slug);
    const idx = chapters.indexOf(chapterName);
    const prevName = idx > 0 ? chapters[idx - 1] : '';
    const prevText = prevName ? NS.store.readChapter(slug, prevName) : '';

    const scanChapter = text.length > 12000 ? text.slice(-12000) : text;
    const prevWindow = prevText.length > 2000 ? prevText.slice(-2000) : prevText;
    const scan = (scanChapter + '\n' + blueprint + '\n' + prevWindow).toLowerCase();

    const characters = NS.store.listCharacters(slug);
    const matchedChars = characters
      .map((c) => ({ c, hits: countHits(scan, [c.name].concat(c.aliases, c.triggers)) }))
      .filter((x) => x.hits > 0 || x.c.alwaysActive)
      .sort((a, b) => (b.hits - a.hits) || String(a.c.file || '').localeCompare(String(b.c.file || '')))
      .map((x) => x.c);

    const chTitleLower = String(chapterName || '').toLowerCase();
    const foreshadows = NS.store.listForeshadowing(slug).filter((f) => !f.resolved);
    const matchedForeshadows = foreshadows.filter((f) => {
      if (f.targetChapter && chTitleLower.includes(f.targetChapter.toLowerCase())) return true;
      return countHits(scan, f.keys) > 0;
    });

    return { matchedChars, matchedForeshadows, scan, prevWindow, blueprint: blueprint.trim() };
  }

  /**
   * 组装本轮上下文。
   * 返回 { messages, segments, matchedCharacters, matchedLore, matchedForeshadows, totalChars, budget, usedTokens }
   */
  function assemble(opts) {
    const slug = opts.slug;
    const chapterName = opts.chapterName || '';
    const instruction = String(opts.instruction || '').trim();
    const contextWindow = Number(opts.contextWindow) || 32000;
    const maxTokens = Number(opts.maxTokens) || 2000;
    const budget = Math.max(1000, Math.floor(contextWindow * 0.85) - maxTokens);

    const chapterText = chapterName ? NS.store.readChapter(slug, chapterName) : '';
    const scanned = scanTriggers(slug, chapterName, chapterText);
    const { matchedChars, matchedForeshadows, scan, prevWindow, blueprint } = scanned;

    const style = NS.store.readStyle(slug).trim();
    const outline = NS.store.readOutline(slug).trim();
    const worldbook = NS.store.listWorldbook(slug);

    // 世界书筛选：常驻 + 触发词（含 1 层递归：角色卡正文不含生图锚点参与匹配）
    const charCorpus = matchedChars.map((c) => buildCharacterBlock(c, false)).join('\n').toLowerCase();
    const loreScan = scan + '\n' + charCorpus;
    const matchedLore = worldbook
      .filter((e) => e.constant || countHits(loreScan, e.keys) > 0)
      .sort((a, b) => String(a.file || '').localeCompare(String(b.file || '')));

    const segments = [];
    let used = 0;
    const add = (name, text, required) => {
      const t = estimateTokens(text);
      if (!text) { segments.push({ name, chars: 0, tokens: 0, included: false }); return false; }
      if (used + t > budget && !required) {
        segments.push({ name, chars: text.length, tokens: t, included: false });
        return false;
      }
      segments.push({ name, chars: text.length, tokens: t, included: true });
      used += t;
      return true;
    };

    // 1. 系统指令 + 2. 文风规则 + 3. 本轮指令（必装）
    add('系统指令', BASE_SYSTEM, true);
    add('文风规则', style, true);
    add('本轮指令', instruction, true);

    // 3.5 本章蓝图（高优先级可省段，引导剧情走向）
    const blueprintOk = blueprint ? add('本章蓝图', blueprint, false) : false;

    // 4. 本章正文（尾部）：动态按预算从末尾往前装
    const reserveForSettings = Math.floor(budget * 0.45);
    const maxTailTokens = Math.max(400, budget - used - reserveForSettings);
    let tail = chapterText;
    if (estimateTokens(tail) > maxTailTokens) {
      let approxChars = Math.max(200, Math.floor(maxTailTokens / 1.5));
      tail = chapterText.slice(-approxChars);
      while (tail.length > 200 && estimateTokens(tail) > maxTailTokens) {
        tail = tail.slice(Math.max(100, Math.floor(tail.length * 0.1)));
      }
    }
    const tailIncluded = add('本章正文（尾部）', tail, false);

    // 5. 上一章结尾（仅本章 <500 字时才装）
    let prevIncluded = false;
    if (prevWindow && chapterText.length < 500) {
      prevIncluded = add('上一章结尾', prevWindow, false);
    } else if (prevWindow) {
      segments.push({ name: '上一章结尾', chars: prevWindow.length, tokens: estimateTokens(prevWindow), included: false });
    }

    // 6. 大纲：全文优先，装不下装路线骨架（前 600 字）
    let outlineText = outline;
    let outlineOk = add('大纲', outlineText, false);
    if (!outlineOk && outline) {
      outlineText = outline.slice(0, 600);
      outlineOk = add('大纲（路线骨架）', outlineText, false);
    }

    // 7. 出场角色卡（预算不足时低频角色降级为仅人设）
    const includedCharBlocks = [];
    const includedCharNames = [];
    for (const c of matchedChars) {
      const fullBlock = buildCharacterBlock(c, false);
      const fullTok = estimateTokens(fullBlock);
      if (used + fullTok <= budget) {
        includedCharBlocks.push(fullBlock);
        includedCharNames.push(c.name);
        segments.push({ name: '角色卡·' + c.name, chars: fullBlock.length, tokens: fullTok, included: true });
        used += fullTok;
      } else {
        const lightBlock = buildCharacterBlock(c, true);
        const lightTok = estimateTokens(lightBlock);
        if (lightBlock !== fullBlock && used + lightTok <= budget) {
          includedCharBlocks.push(lightBlock);
          includedCharNames.push(c.name);
          segments.push({ name: '角色卡·' + c.name + '（仅人设）', chars: lightBlock.length, tokens: lightTok, included: true });
          used += lightTok;
        } else {
          segments.push({ name: '角色卡·' + c.name, chars: fullBlock.length, tokens: fullTok, included: false });
        }
      }
    }

    // 7.5 命中未回收伏笔
    let foreshadowText = '';
    let foreshadowOk = false;
    if (matchedForeshadows.length) {
      foreshadowText = matchedForeshadows.map((f) =>
        '- ' + f.title + (f.targetChapter ? '（计划回收：' + f.targetChapter + '）' : '') + (f.note ? '：' + f.note : '')
      ).join('\n');
      foreshadowOk = add('伏笔提醒(' + matchedForeshadows.length + ')', foreshadowText, false);
    }

    // 8. 世界书
    const loreIncluded = [];
    for (const e of matchedLore) {
      const t = '### ' + e.title + '\n' + e.content;
      const tok = estimateTokens(t);
      if (used + tok > budget) {
        segments.push({ name: '世界书·' + e.title, chars: t.length, tokens: tok, included: false });
        continue;
      }
      segments.push({ name: '世界书·' + e.title, chars: t.length, tokens: tok, included: true });
      used += tok;
      loreIncluded.push(e);
    }

    // 9. 历史摘要（默认不装）
    segments.push({ name: '历史摘要', chars: 0, tokens: 0, included: false });

    // ---- 组装消息 ----
    const systemParts = [BASE_SYSTEM];
    if (segments[1].included) systemParts.push('【文风规则】\n' + style);
    if (blueprintOk) systemParts.push('【本章蓝图（务必遵守）】\n' + blueprint);
    if (outlineOk) systemParts.push('【全书大纲】\n' + outlineText);
    if (includedCharBlocks.length) systemParts.push('【出场角色】\n' + includedCharBlocks.join('\n'));
    if (foreshadowOk) systemParts.push('【本章相关未回收伏笔】\n' + foreshadowText);
    if (loreIncluded.length) {
      systemParts.push('【世界书设定】\n' + loreIncluded.map((e) => '### ' + e.title + '\n' + e.content).join('\n\n'));
    }

    const userParts = [];
    if (prevIncluded) userParts.push('【上一章结尾】\n' + prevWindow);
    if (tailIncluded) userParts.push('【本章已写正文（结尾部分）】\n' + tail);
    userParts.push('【本轮任务】\n' + instruction);

    const totalChars = segments.reduce((sum, s) => sum + (s.included ? s.chars : 0), 0);

    return {
      messages: [
        { role: 'system', content: systemParts.join('\n\n') },
        { role: 'user', content: userParts.join('\n\n') },
      ],
      segments,
      matchedCharacters: includedCharNames,
      matchedLore: loreIncluded.map((e) => e.title),
      matchedForeshadows: matchedForeshadows.map((f) => f.title),
      totalChars,
      budget,
      usedTokens: used,
    };
  }

  NS.contextAssembler = { assemble, scanTriggers, estimateTokens, BASE_SYSTEM };
})();
