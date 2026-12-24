// 云端生图后端（OpenAI /images/generations 兼容协议：支持硅基流动 FLUX / Kolors、OpenAI、各类中转代理）
(function () {
  const NS = window.NS;

  const SIZE_MAP = {
    '1:1':  { size: '1024x1024', w: 1024, h: 1024 },
    '3:4':  { size: '768x1024',  w: 768,  h: 1024 },
    '4:3':  { size: '1024x768',  w: 1024, h: 768  },
    '9:16': { size: '720x1280',  w: 720,  h: 1280 },
    '16:9': { size: '1280x720',  w: 1280, h: 720  },
  };

  function RemoteImageBackend(st) {
    this.config = (st && st.engine && st.engine.remote) || {};
    this.name = '云端生图 API';
  }

  RemoteImageBackend.prototype.status = async function () {
    const c = this.config || {};
    if (!c.baseUrl || !String(c.baseUrl).trim()) {
      return { state: 'idle', message: '请先填写云端生图 Base URL 与模型名' };
    }
    return { state: 'ready', message: '云端生图已就绪：' + (c.model || '默认模型') };
  };

  RemoteImageBackend.prototype.countTokens = async function (prompt) {
    // 云端 FLUX/SDXL 模型支持较长英文/中文提示词，按词估算
    const words = String(prompt || '').trim().split(/\s+/).filter(Boolean).length;
    return { count: words, max: 256 };
  };

  RemoteImageBackend.prototype.generate = async function (req) {
    const c = this.config || {};
    const base = String(c.baseUrl || '').replace(/\/+$/, '');
    if (!base) throw new Error('请先在「模型 → 生图引擎 → 云端生图 API」填写 Base URL');
    const t0 = Date.now();
    const dim = SIZE_MAP[req.aspectRatio] || SIZE_MAP['3:4'];
    const headers = { 'Content-Type': 'application/json' };
    if (c.apiKey) headers['Authorization'] = 'Bearer ' + c.apiKey;

    const bodyObj = {
      model: c.model || 'black-forest-labs/FLUX.1-schnell',
      prompt: req.prompt || '',
      n: 1,
      size: dim.size,
      response_format: 'b64_json',
    };
    if (req.negativePrompt) bodyObj.negative_prompt = req.negativePrompt;
    if (req.seed != null && req.seed >= 0) bodyObj.seed = Number(req.seed);

    const url = /\/images\/generations$/i.test(base) ? base : (base + '/images/generations');
    const res = await NS.http.request('POST', url, headers, JSON.stringify(bodyObj));
    if (!res || res.status >= 400) {
      let msg = (res && res.body) ? String(res.body).slice(0, 220) : '';
      try {
        const j = JSON.parse(res.body);
        if (j && j.error && j.error.message) msg = j.error.message;
        else if (j && j.message) msg = j.message;
      } catch (e) {}
      throw new Error('云端生图失败（HTTP ' + (res ? res.status : 0) + '）' + (msg ? '：' + msg : ''));
    }

    const parsed = JSON.parse(res.body || '{}');
    const item = (parsed.data && parsed.data[0]) || (parsed.images && parsed.images[0]) || {};
    let dataUrl = '';
    if (item.b64_json) {
      dataUrl = item.b64_json.startsWith('data:') ? item.b64_json : ('data:image/png;base64,' + item.b64_json);
    } else if (item.url) {
      dataUrl = item.url;
    } else {
      throw new Error('云端接口未返回图片数据（缺少 b64_json 或 url）');
    }

    return {
      dataUrl,
      width: dim.w,
      height: dim.h,
      seed: req.seed != null ? req.seed : -1,
      seconds: ((Date.now() - t0) / 1000).toFixed(1),
      usedReference: false,
    };
  };

  NS.RemoteImageBackend = RemoteImageBackend;
})();
