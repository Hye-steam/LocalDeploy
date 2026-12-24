// 漫画分镜合成（图纸 §7）：用 canvas 把多格图 + 中文台词排成一页。
(function () {
  const NS = window.NS;

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('图片加载失败'));
      img.src = src;
    });
  }

  function wrapText(ctx, text, maxWidth) {
    const lines = [];
    let cur = '';
    for (const ch of String(text || '')) {
      if (ctx.measureText(cur + ch).width > maxWidth && cur) { lines.push(cur); cur = ch; }
      else cur += ch;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /**
   * panels: [{dataUrl, narration, speaker, dialogue, sfx}]
   * 返回 { dataUrl, width, height }
   */
  async function compose(panels, opts) {
    opts = opts || {};
    const list = (panels || []).filter((p) => p && p.dataUrl);
    if (!list.length) throw new Error('没有可合成的分镜图');
    const cols = list.length <= 2 ? 2 : 2;
    const rows = Math.ceil(list.length / cols);
    const cellW = 900;
    const cellH = 1000;
    const gap = 20;
    const pad = 24;
    const width = pad * 2 + cols * cellW + (cols - 1) * gap;
    const height = pad * 2 + rows * cellH + (rows - 1) * gap + 60;

    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f5f2ea';
    ctx.fillRect(0, 0, width, height);
    ctx.textBaseline = 'top';

    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const cx = pad + (i % cols) * (cellW + gap);
      const cy = pad + Math.floor(i / cols) * (cellH + gap);
      try {
        const img = await loadImage(p.dataUrl);
        // cover 裁切
        const scale = Math.max(cellW / img.width, cellH / img.height);
        const sw = cellW / scale, sh = cellH / scale;
        const sx = (img.width - sw) / 2, sy = (img.height - sh) / 2;
        ctx.drawImage(img, sx, sy, sw, sh, cx, cy, cellW, cellH);
      } catch (e) {
        ctx.fillStyle = '#222';
        ctx.fillRect(cx, cy, cellW, cellH);
      }
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 6;
      ctx.strokeRect(cx, cy, cellW, cellH);

      // 旁白框（左上）
      if (p.narration) {
        ctx.font = '30px sans-serif';
        const lines = wrapText(ctx, p.narration, 420);
        const bh = lines.length * 38 + 24;
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.fillRect(cx + 16, cy + 16, 460, bh);
        ctx.strokeStyle = '#111'; ctx.lineWidth = 3;
        ctx.strokeRect(cx + 16, cy + 16, 460, bh);
        ctx.fillStyle = '#111';
        lines.forEach((ln, k) => ctx.fillText(ln, cx + 30, cy + 28 + k * 38));
      }

      // 台词气泡（底部）
      if (p.dialogue) {
        ctx.font = 'bold 34px sans-serif';
        const lines = wrapText(ctx, p.dialogue, 520);
        const bw = 580, bh = lines.length * 44 + 50;
        const bx = cx + cellW - bw - 16, by = cy + cellH - bh - 16;
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        roundRect(ctx, bx, by, bw, bh, 24); ctx.fill();
        ctx.strokeStyle = '#111'; ctx.lineWidth = 3;
        roundRect(ctx, bx, by, bw, bh, 24); ctx.stroke();
        ctx.fillStyle = '#111';
        lines.forEach((ln, k) => ctx.fillText(ln, bx + 26, by + 24 + k * 44));
        if (p.speaker) {
          ctx.font = 'bold 24px sans-serif';
          ctx.fillStyle = '#333';
          ctx.fillText(p.speaker, bx + 26, by - 30);
        }
      }

      // 拟声词
      if (p.sfx) {
        ctx.font = 'bold 64px sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.strokeStyle = '#111'; ctx.lineWidth = 6;
        ctx.strokeText(p.sfx, cx + 30, cy + cellH - 120);
        ctx.fillText(p.sfx, cx + 30, cy + cellH - 120);
      }
    }

    ctx.fillStyle = '#333';
    ctx.font = '28px sans-serif';
    ctx.fillText(opts.title || '', pad, height - 44);

    return { dataUrl: canvas.toDataURL('image/jpeg', 0.9), width, height };
  }

  NS.comic = { compose };
})();
