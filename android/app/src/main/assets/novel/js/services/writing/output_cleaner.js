// 输出清洗与接缝处理（图纸 §5.4）。
(function () {
  const NS = window.NS;

  const OPEN_PATTERNS = [
    /^好的[，,。\s]*/,
    /^以下是(?:续写|扩写|正文)[^：:]*[：:]\s*/,
    /^续写如下[：:]\s*/,
    /^（?续写[：:]?\s*）?/,
    /^Here is the continuation[^:]*:\s*/i,
  ];
  const CLOSE_PATTERNS = [
    /希望(?:这段|以上)(?:续写|内容)?[^。]*。?$/,
    /以上是(?:续写|本章)[^。]*。?$/,
    /（完）$/,
  ];

  function stripCodeFence(text) {
    let s = String(text || '').trim();
    if (s.startsWith('```')) {
      const m = /^```[a-zA-Z]*\s*\n([\s\S]*?)\n```/.exec(s);
      if (m) s = m[1];
      else {
        s = s.replace(/^```[a-zA-Z]*\s*\n?/, '');
        s = s.replace(/\n```\s*$/, '');
      }
    }
    s = s.replace(/\n```+\s*$/g, '');
    return s;
  }

  function clean(raw) {
    let s = stripCodeFence(raw);
    s = s.replace(/\r\n/g, '\n').replace(/[ \t]+\n/g, '\n').trim();
    for (const re of OPEN_PATTERNS) s = s.replace(re, '');
    for (const re of CLOSE_PATTERNS) s = s.replace(re, '');
    return s.trim();
  }

  /** 与已有正文接缝：去掉模型输出开头与正文末尾重叠的部分 */
  function seam(existing, addition) {
    const base = String(existing || '');
    let add = String(addition || '');
    const max = Math.min(80, base.length, add.length);
    for (let len = max; len >= 2; len--) {
      const tail = base.slice(-len);
      if (add.startsWith(tail)) { add = add.slice(len); break; }
      if (add.slice(0, len) === tail) { add = add.slice(len); break; }
    }
    // 保持段落分隔
    const trimmed = add.replace(/^\n+/, '');
    const needBreak = base && !base.endsWith('\n\n') && trimmed;
    return (needBreak ? '\n\n' : '') + trimmed;
  }

  NS.outputCleaner = { clean, seam };
})();
