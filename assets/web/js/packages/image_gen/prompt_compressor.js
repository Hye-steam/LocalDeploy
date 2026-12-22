// 提示词 77 token 压缩器（图纸 §6.4）。纯函数，不依赖任何后端。
(function () {
  const NS = window.NS;

  const QUALITY = 'masterpiece, best quality';
  const FRAMING = {
    full_body: 'full body, wide shot, showing legs and footwear',
    upper_body: 'upper body, cowboy shot, depth of field',
  };
  const ADVERB_RE = /\b(very|extremely|highly|really|quite|super|ultra|incredibly)\s+/gi;

  function approxTokens(text) {
    const words = String(text || '').split(/[\s,，]+/).filter(Boolean);
    return Math.ceil(words.length * 1.3);
  }

  function stripAdverbs(s) {
    return String(s || '').replace(ADVERB_RE, '').replace(/\s+/g, ' ').trim();
  }

  function stripWeights(s) {
    // 去掉 (word:1.2) / ((word)) 这类括号权重符号
    return String(s || '')
      .replace(/\(([^():]+):[0-9.]+\)/g, '$1')
      .replace(/[()\[\]]+/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * @param {Object} o
   *   scenePrompt: 场景英文提示词
   *   characters: [{name, tags}]  已选角色（tags 来自角色卡「生图锚点」）
   *   framing: 'full_body' | 'upper_body' | ''
   *   maxTokens: 默认 77
   *   countTokens: 可选 async (text) => number（用后端 /tokenize 校验）
   * 返回 { prompt, parts:{chars,framing,quality,scene}, totalTokens, maxTokens, fit }
   */
  async function build(o) {
    o = o || {};
    const max = o.maxTokens || 77;
    const chars = (o.characters || []).filter((c) => c && c.tags).map((c) => c.tags.trim()).filter(Boolean);
    const charText = chars.join(', ');
    const frameText = FRAMING[o.framing] || '';
    const sceneRaw = String(o.scenePrompt || '').replace(/\s+/g, ' ').trim();

    let scene = sceneRaw;
    const compose = () => [QUALITY, frameText, charText, scene].filter(Boolean).join(', ');
    const remoteCount = async (text) => {
      if (o.countTokens) {
        try { return await o.countTokens(text); } catch (e) {}
      }
      return approxTokens(text);
    };

    // 第一阶段：本地快速粗裁（先去副词 → 再去括号权重 → 再末尾删词），避免多次 HTTP 往返
    if (approxTokens(compose()) > max) {
      scene = stripAdverbs(scene);
    }
    if (approxTokens(compose()) > max) {
      scene = stripWeights(scene);
    }
    let words = scene ? scene.split(/,\s*/).filter(Boolean) : [];
    while (approxTokens(compose()) > max && words.length > 1) {
      words.pop();
      scene = words.join(', ');
    }
    if (approxTokens(compose()) > max && words.length === 1) {
      scene = '';
      words = [];
    }

    // 第二阶段：用后端 /tokenize 精确校验；若仍超限，最多微调 3 轮
    let total = await remoteCount(compose());
    let guard = 0;
    while (total > max && words.length > 0 && guard < 4) {
      guard++;
      const over = total - max;
      const drop = Math.max(1, Math.min(words.length, Math.ceil(over / 3)));
      words.splice(words.length - drop, drop);
      scene = words.join(', ');
      total = await remoteCount(compose());
    }

    const prompt = compose();
    return {
      prompt,
      parts: {
        chars: charText ? approxTokens(charText) : 0,
        framing: frameText ? approxTokens(frameText) : 0,
        quality: approxTokens(QUALITY),
        scene: scene ? approxTokens(scene) : 0,
      },
      totalTokens: total,
      maxTokens: max,
      fit: total <= max,
    };
  }

  NS.promptCompressor = { build, approxTokens, stripAdverbs, stripWeights, QUALITY, FRAMING };
})();
