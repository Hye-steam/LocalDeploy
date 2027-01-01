// 生图模块对外入口（图纸 §6）。写作模块只依赖这里的接口，不依赖任何具体后端。
(function () {
  const NS = window.NS;

  /**
   * 生图后端接口约定（所有实现都必须提供这些方法）：
   *   name                         后端名称
   *   status() -> Promise<{state:'ready'|'idle'|'error', message?}>
   *   countTokens(prompt) -> Promise<{count, max}>
   *   generate(req) -> Promise<GenResult>
   *
   * GenRequest: { prompt, negativePrompt, aspectRatio, steps, cfg, scheduler, seed,
   *               referenceImageB64?, referenceImagesB64?, denoiseStrength? }
   * GenResult:  { dataUrl, width, height, seed, seconds, usedReference }
   */

  function create(config) {
    const st = config || NS.store.readSettings();
    const kind = (st.engine && st.engine.backend) || 'local_dream';
    if (kind === 'kengine' && NS.KengineBackend) {
      return new NS.KengineBackend(st);
    }
    if (kind === 'anima' && NS.AnimaBackend) {
      return new NS.AnimaBackend(st);
    }
    if (kind === 'remote' && NS.RemoteImageBackend) {
      return new NS.RemoteImageBackend(st);
    }
    if (!NS.LocalDreamBackend) throw new Error('生图后端未加载');
    return new NS.LocalDreamBackend({}); // 内置 SdMnn，无外部端口
  }

  /** 把引擎返回的原始 RGB 字节转成 JPEG dataUrl（WebView 里用 canvas） */
  function rawRgbToDataUrl(rgbBytes, width, height, quality) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const imgData = ctx.createImageData(width, height);
    const d = imgData.data;
    for (let i = 0, j = 0; i < width * height; i++) {
      d[j++] = rgbBytes[i * 3];
      d[j++] = rgbBytes[i * 3 + 1];
      d[j++] = rgbBytes[i * 3 + 2];
      d[j++] = 255;
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/jpeg', quality || 0.92);
  }

  function base64ToBytes(b64) {
    const clean = String(b64 || '').replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '').trim();
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  NS.imageGen = { create, rawRgbToDataUrl, base64ToBytes };
})();
