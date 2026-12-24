// 文本生成接口（图纸 §5.1）。写作模块只认这个接口，不认具体模型。
(function () {
  const NS = window.NS;

  /**
   * OpenAI 兼容后端：云端与本地小模型（llama.cpp / Ollama 等）共用。
   * config: { name, baseUrl, apiKey, model, contextWindow, temperature, maxTokens }
   */
  function OpenAICompatibleBackend(config) {
    this.config = config;
    this.name = config.name || 'OpenAI Compatible';
    this.contextWindow = Number(config.contextWindow) || 32000;
    this._activeStreamId = null;
    this._aborted = false;
  }

  OpenAICompatibleBackend.prototype.url = function (path) {
    const base = String(this.config.baseUrl || '').replace(/\/+$/, '');
    return base + path;
  };

  OpenAICompatibleBackend.prototype.cancel = function () {
    this._aborted = true;
    if (this._activeStreamId && NS.http && NS.http.cancel) {
      NS.http.cancel(this._activeStreamId);
      this._activeStreamId = null;
    }
  };

  /**
   * 流式对话。messages: [{role, content}]
   * opts: { onDelta(text), maxTokens, temperature }
   * 返回完整回复文本；若中途手动停止且已有输出，返回已输出文本并在 opts.onAborted 通知。
   */
  OpenAICompatibleBackend.prototype.chat = async function (messages, opts) {
    opts = opts || {};
    const cfg = this.config;
    const headers = { 'Content-Type': 'application/json' };
    if (cfg.apiKey) headers['Authorization'] = 'Bearer ' + cfg.apiKey;
    const body = JSON.stringify({
      model: cfg.model || 'default',
      messages,
      stream: true,
      temperature: opts.temperature != null ? opts.temperature : (cfg.temperature != null ? cfg.temperature : 0.8),
      max_tokens: opts.maxTokens != null ? opts.maxTokens : (cfg.maxTokens || 2000),
    });

    this._aborted = false;
    let full = '';
    let errorText = '';
    let httpStatus = 0;
    const self = this;

    try {
      await NS.http.stream('POST', this.url('/chat/completions'), headers, body, {
        onStart(id) {
          self._activeStreamId = id;
          if (self._aborted) NS.http.cancel(id);
        },
        onLine(line) {
          if (self._aborted) return;
          const s = String(line || '').trim();
          if (!s || s.startsWith(':')) return;
          if (!s.startsWith('data:')) {
            if ((s.startsWith('{') || errorText) && !full) errorText += s;
            return;
          }
          const payload = s.slice(5).trim();
          if (payload === '[DONE]') return;
          let obj;
          try { obj = JSON.parse(payload); } catch (e) { return; }
          if (obj.error) { errorText = obj.error.message || JSON.stringify(obj.error); return; }
          const choice = obj.choices && obj.choices[0];
          if (!choice) return;
          const delta = choice.delta || {};
          const piece = delta.content || (choice.message && choice.message.content) || '';
          if (piece) {
            full += piece;
            if (opts.onDelta) opts.onDelta(piece);
          }
        },
        onEnd(status) {
          httpStatus = status;
        },
      });
    } catch (e) {
      this._activeStreamId = null;
      if ((e && e.aborted) || this._aborted) {
        if (opts.onAborted) opts.onAborted(full);
        if (full) return full;
        const err = new Error('已停止生成');
        err.aborted = true;
        throw err;
      }
      // 断网时若已有部分输出，把已输出文本挂到错误上，便于前端保留采纳
      if (full) e.partialText = full;
      throw e;
    } finally {
      this._activeStreamId = null;
    }

    if (httpStatus >= 400 && !full) {
      let msg = errorText;
      try {
        const parsed = JSON.parse(errorText);
        if (parsed && parsed.error && parsed.error.message) msg = parsed.error.message;
      } catch (e) {}
      throw new Error('模型接口返回 HTTP ' + httpStatus + (msg ? '：' + msg.slice(0, 240) : ''));
    }
    if (!full && errorText) throw new Error(errorText.slice(0, 300));
    if (!full) throw new Error('模型没有返回内容');
    return full;
  };


  /**
   * 自动获取该 OpenAI 兼容接口可用的模型列表（GET /models）。
   * 兼容 OpenAI { data: [{ id }] }、Ollama { models: [{ name }] } 以及纯数组格式。
   */
  OpenAICompatibleBackend.prototype.listModels = async function () {
    const cfg = this.config || {};
    const base = String(cfg.baseUrl || '').replace(/\/+$/, '');
    if (!base) throw new Error('请先填写 Base URL');
    const headers = { 'Accept': 'application/json' };
    if (cfg.apiKey) headers['Authorization'] = 'Bearer ' + cfg.apiKey;

    const res = await NS.http.request('GET', base + '/models', headers, '');
    if (!res || res.status >= 400) {
      let msg = (res && res.body) ? String(res.body).slice(0, 200) : '';
      try {
        const j = JSON.parse(res.body);
        if (j && j.error && j.error.message) msg = j.error.message;
      } catch (e) {}
      throw new Error('获取模型失败（HTTP ' + (res ? res.status : 0) + '）' + (msg ? '：' + msg : ''));
    }
    let data;
    try { data = JSON.parse(res.body || '{}'); } catch (e) { throw new Error('模型列表返回非 JSON 格式'); }
    let raw = [];
    if (Array.isArray(data)) raw = data;
    else if (Array.isArray(data.data)) raw = data.data;
    else if (Array.isArray(data.models)) raw = data.models;
    const ids = raw
      .map((x) => (typeof x === 'string' ? x : (x && (x.id || x.model || x.name))))
      .filter(Boolean);
    const unique = Array.from(new Set(ids)).sort((a, b) => a.localeCompare(b));
    if (!unique.length) throw new Error('接口连接成功，但未返回任何模型 ID');
    return unique;
  };

  /**
   * PocketPal 本地模型后端：经 NS.llama.complete 调 PocketPal 当前激活模型
   * （本地 GGUF 或远程模型均可），messages 由 RN 侧 engine 套用聊天模板。
   */
  function LlamaBackend(config) {
    this.config = config || {};
    this.name = this.config.name || 'PocketPal 本地模型';
    this.contextWindow = Number(this.config.contextWindow) || 8192;
    this._aborted = false;
  }

  LlamaBackend.prototype.cancel = function () {
    this._aborted = true;
    if (NS.llama && NS.llama.stopGen) NS.llama.stopGen();
  };

  LlamaBackend.prototype.chat = async function (messages, opts) {
    opts = opts || {};
    const cfg = this.config;
    this._aborted = false;
    let full = '';
    try {
      const res = await NS.llama.complete({
        messages,
        maxTokens: opts.maxTokens != null ? opts.maxTokens : (cfg.maxTokens || 2000),
        temperature: opts.temperature != null ? opts.temperature : (cfg.temperature != null ? cfg.temperature : 0.8),
      }, (piece) => {
        if (this._aborted || !piece) return;
        full += piece;
        if (opts.onDelta) opts.onDelta(piece);
      });
      const text = String((res && (res.text || res.content)) || full || '')
        .replace(/<\|im_end\|>[\s\S]*$/, '').trim();
      if (this._aborted) {
        if (opts.onAborted) opts.onAborted(text || full);
        if (text || full) return text || full;
        const err = new Error('已停止生成');
        err.aborted = true;
        throw err;
      }
      if (!text) throw new Error('模型没有返回内容');
      return text;
    } catch (e) {
      if (this._aborted || (e && e.aborted)) {
        if (opts.onAborted) opts.onAborted(full);
        if (full) return full;
        const err = new Error('已停止生成');
        err.aborted = true;
        throw err;
      }
      if (full) e.partialText = full;
      throw e;
    }
  };

  LlamaBackend.prototype.listModels = async function () {
    const st = (NS.llama && NS.llama.status) ? NS.llama.status() : null;
    return st && st.modelName ? [st.modelName] : [];
  };

  NS.textBackend = {
    OpenAICompatibleBackend,
    LlamaBackend,
    create(config) {
      const cfg = config || {};
      if (cfg.kind === 'pocketpal' || cfg.baseUrl === 'pocketpal://local') return new LlamaBackend(cfg);
      return new OpenAICompatibleBackend(cfg);
    },
    createLocal() { return new LlamaBackend({ name: 'PocketPal 本地模型' }); },
    listModels(config) { return NS.textBackend.create(config).listModels(); },
  };
})();
