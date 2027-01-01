// 数据层：书库、设置、角色卡、世界书、章纲蓝图、伏笔、章节、图集、会话记录、今日码字统计。
// 所有内容都是普通文件（见图纸 §3）。
(function () {
  const NS = window.NS;

  const DEFAULT_SETTINGS = {
    textBackends: [
    ],
    defaultTextBackend: '',
    defaultRatio: '3:4',
    theme: 'localdeploy_dark',
    dailyTarget: 4000,
    dailyStats: { date: '', words: 0 },
    engine: { backend: 'local_dream', type: 'sdxl', port: 8081, lowram: true, model: '' },
    kengine: { modelDir: '', modelType: 'anima_turbo', quant: 'int8', upscale2x: false },
    sd: { steps: 8, cfg: 1.0, scheduler: 'lcm', denoise: 0.55 },
  };

  function todayStr() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function root() { return NS.paths.root || '/sdcard/NovelStudio'; }
  function settingsPath() { return NS.fs.join(root(), 'settings.json'); }

  function readSettings() {
    const s = NS.fs.readJson(settingsPath(), null);
    if (!s) return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    const merged = Object.assign(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), s);
    // 统一黑紫风：旧题材主题设置一律忽略并清理
    merged.theme = 'localdeploy_dark';
    if (merged.uiPrefs) {
      delete merged.uiPrefs.followSystemDark;
      delete merged.uiPrefs.lightTheme;
      delete merged.uiPrefs.darkTheme;
    }
    merged.engine = Object.assign({}, DEFAULT_SETTINGS.engine, s.engine || {});
    merged.kengine = Object.assign({}, DEFAULT_SETTINGS.kengine, s.kengine || {});
    merged.sd = Object.assign({}, DEFAULT_SETTINGS.sd, s.sd || {});
    merged.dailyStats = Object.assign({ date: todayStr(), words: 0 }, s.dailyStats || {});
    if (merged.dailyStats.date !== todayStr()) {
      merged.dailyStats = { date: todayStr(), words: 0 };
    }
    // 旧版默认 DeepSeek 预置：没填 Key 就移除，默认切到本地
    if (Array.isArray(merged.textBackends)) {
      merged.textBackends = merged.textBackends.filter((b) => !(b && ((b.name === 'DeepSeek' && !b.apiKey) || (b.name === '本地 llama.cpp' && /127\.0\.0\.1:8080/.test(b.baseUrl || '')))));
      if (!merged.textBackends.some((b) => b.name === merged.defaultTextBackend)) {
        merged.defaultTextBackend = '';
      }
    }
    return merged;
  }
  function saveSettings(s) {
    if (s) {
      s.theme = 'localdeploy_dark';
      if (s.uiPrefs) {
        delete s.uiPrefs.followSystemDark;
        delete s.uiPrefs.lightTheme;
        delete s.uiPrefs.darkTheme;
      }
    }
    return NS.fs.writeJson(settingsPath(), s);
  }

  function addDailyWords(delta) {
    if (!delta || delta <= 0) return;
    const st = readSettings();
    const today = todayStr();
    if (!st.dailyStats || st.dailyStats.date !== today) {
      st.dailyStats = { date: today, words: 0 };
    }
    st.dailyStats.words += delta;
    saveSettings(st);
  }

  function safeName(title) {
    return String(title || '未命名')
      .replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 50) || '未命名';
  }

  function countWords(text) {
    return String(text || '').replace(/\s/g, '').length;
  }

  function bookDir(slug) { return NS.fs.join(root(), slug); }
  function settingDir(slug) { return NS.fs.join(bookDir(slug), '设定集'); }
  function blueprintsDir(slug) { return NS.fs.join(settingDir(slug), '章纲'); }
  function foreshadowPath(slug) { return NS.fs.join(settingDir(slug), '伏笔.md'); }
  function chaptersDir(slug) { return NS.fs.join(bookDir(slug), '正文'); }
  function galleryDir(slug) { return NS.fs.join(bookDir(slug), '图集'); }
  function sessionsDir(slug) { return NS.fs.join(bookDir(slug), '会话记录'); }

  // ---------------- 书 ----------------

  function listBooks() {
    const skip = new Set(['模型', 'models', '生图工作台']);
    return NS.fs.list(root())
      .filter((e) => e.isDir && !skip.has(e.name))
      .map((e) => {
        const dir = bookDir(e.name);
        const meta = NS.fs.readJson(NS.fs.join(dir, 'book.json'), {});
        const chs = listChapters(e.name);
        return {
          slug: e.name,
          dir,
          title: meta.title || e.name,
          meta,
          chapterCount: chs.length,
          mtime: e.mtime,
        };
      })
      .sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
  }

  function createBook(title) {
    const slug = safeName(title);
    const dir = bookDir(slug);
    if (NS.fs.exists(dir)) throw new Error('书已存在：' + slug);
    deleteFolder(NS.fs.join(dir, '设定集/角色'));
    NS.fs.mkdir(NS.fs.join(dir, '设定集/角色'));
    NS.fs.mkdir(NS.fs.join(dir, '设定集/世界书'));
    NS.fs.mkdir(blueprintsDir(slug));
    NS.fs.mkdir(chaptersDir(slug));
    NS.fs.mkdir(NS.fs.join(galleryDir(slug), '插图'));
    NS.fs.mkdir(NS.fs.join(galleryDir(slug), '分镜'));
    NS.fs.mkdir(sessionsDir(slug));
    const meta = {
      title,
      created: new Date().toISOString(),
      defaultStyleFile: '设定集/文风规则.md',
      defaultTextBackend: readSettings().defaultTextBackend || '',
      defaultRatio: readSettings().defaultRatio || '3:4',
      chapters: [],
      wordCounts: {},
    };
    NS.fs.writeJson(NS.fs.join(dir, 'book.json'), meta);
    if (!NS.fs.exists(NS.fs.join(settingDir(slug), '大纲.md'))) NS.fs.write(NS.fs.join(settingDir(slug), '大纲.md'), '');
    if (!NS.fs.exists(foreshadowPath(slug))) NS.fs.write(foreshadowPath(slug), '');
    if (!NS.fs.exists(NS.fs.join(settingDir(slug), '文风规则.md'))) {
      NS.fs.write(NS.fs.join(settingDir(slug), '文风规则.md'), '用具体的动作、神态和五感细节推进剧情；直接输出小说正文，不写解释或段末总结；保留中文弯引号“”。');
    }
    return slug;
  }

  function deleteFolder(path) { if (NS.fs.exists(path)) NS.fs.del(path); }

  function readBookMeta(slug) {
    return NS.fs.readJson(NS.fs.join(bookDir(slug), 'book.json'), { title: slug, chapters: [], wordCounts: {} });
  }
  function writeBookMeta(slug, meta) { NS.fs.writeJson(NS.fs.join(bookDir(slug), 'book.json'), meta); }

  function getChapterWordCounts(slug, chapters) {
    const chs = chapters || listChapters(slug);
    const meta = readBookMeta(slug);
    const wc = (meta.wordCounts && typeof meta.wordCounts === 'object') ? Object.assign({}, meta.wordCounts) : {};
    let dirty = false;
    const chSet = new Set(chs);
    for (const k of Object.keys(wc)) {
      if (!chSet.has(k)) { delete wc[k]; dirty = true; }
    }
    for (const n of chs) {
      if (typeof wc[n] !== 'number') {
        wc[n] = countWords(readChapter(slug, n));
        dirty = true;
      }
    }
    if (dirty) {
      meta.wordCounts = wc;
      writeBookMeta(slug, meta);
    }
    return wc;
  }

  function updateChapterWordCount(slug, name, text, trackDaily) {
    const meta = readBookMeta(slug);
    meta.wordCounts = (meta.wordCounts && typeof meta.wordCounts === 'object') ? meta.wordCounts : {};
    const prev = typeof meta.wordCounts[name] === 'number' ? meta.wordCounts[name] : 0;
    const next = countWords(text);
    meta.wordCounts[name] = next;
    writeBookMeta(slug, meta);
    if (trackDaily && next > prev) addDailyWords(next - prev);
  }

  function getBookTotalWords(slug, chapters) {
    const wc = getChapterWordCounts(slug, chapters);
    let total = 0;
    for (const k of Object.keys(wc)) total += Number(wc[k]) || 0;
    return total;
  }

  // ---------------- 章节 ----------------


  function parseCnNum(raw) {
    const s = String(raw || '').trim();
    if (!s) return NaN;
    if (/^\d+$/.test(s)) return parseInt(s, 10);
    const map = { '零': 0, '〇': 0, '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
    const unit = { '十': 10, '百': 100, '千': 1000, '万': 10000 };
    let total = 0, section = 0, num = 0, seen = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (map[ch] !== undefined) { num = map[ch]; seen = true; }
      else if (unit[ch] !== undefined) {
        seen = true;
        const u = unit[ch];
        if (u === 10000) { section = (section + num) * u; total += section; section = 0; num = 0; }
        else { section += (num === 0 && u === 10 ? 1 : num) * u; num = 0; }
      }
    }
    return seen ? (total + section + num) : NaN;
  }

  function chapterSortKey(name) {
    const base = String(name || '').replace(/\.md$|\.txt$/i, '').trim();
    const vm = /第([0-9零〇一二两三四五六七八九十百千万]+)[卷部篇集]|卷([0-9零〇一二两三四五六七八九十百千万]+)/.exec(base);
    const vol = vm ? parseCnNum(vm[1] || vm[2]) : -1;
    const isPrologue = /^(?:序章|楔子|引子|前言)/.test(base) ? 0 : 1;
    const isEpilogue = /(?:番外|后记|尾声)/.test(base) ? 1 : 0;
    const cm = /第([0-9零〇一二两三四五六七八九十百千万]+)(?:\s*[-~～至到_]\s*([0-9零〇一二两三四五六七八九十百千万]+))?[章节回]|Chapter\s*(\d+)(?:\s*[-~]\s*(\d+))?/i.exec(base);
    let chStart = Number.POSITIVE_INFINITY, chEnd = Number.POSITIVE_INFINITY, isRange = 0;
    if (cm) {
      const a = parseCnNum(cm[1] || cm[3]);
      if (!isNaN(a)) {
        chStart = a;
        const b = parseCnNum(cm[2] || cm[4]);
        if (!isNaN(b)) { chEnd = b; isRange = 1; }
        else { chEnd = a; isRange = /合集|汇总/.test(base) ? 1 : 0; }
      }
    } else {
      const lead = /^(\d+)/.exec(base);
      if (lead) { chStart = parseInt(lead[1], 10); chEnd = chStart; }
    }
    return { vol, isPrologue, isEpilogue, chStart, isRange, chEnd, base };
  }

  function compareChapterNames(a, b) {
    const ka = chapterSortKey(a), kb = chapterSortKey(b);
    if (ka.vol !== kb.vol) {
      if (ka.vol === -1) return -1;
      if (kb.vol === -1) return 1;
      return ka.vol - kb.vol;
    }
    if (ka.isPrologue !== kb.isPrologue) return ka.isPrologue - kb.isPrologue;
    if (ka.isEpilogue !== kb.isEpilogue) return ka.isEpilogue - kb.isEpilogue;
    if (ka.chStart !== kb.chStart) return ka.chStart - kb.chStart;
    if (ka.isRange !== kb.isRange) return ka.isRange - kb.isRange;
    if (ka.chEnd !== kb.chEnd) return ka.chEnd - kb.chEnd;
    return ka.base.localeCompare(kb.base, 'zh-CN', { numeric: true });
  }

  function resortChapters(slug) {
    const files = NS.fs.list(chaptersDir(slug))
      .filter((f) => !f.isDir && f.name.endsWith('.md')).map((f) => f.name);
    files.sort(compareChapterNames);
    const meta = readBookMeta(slug);
    meta.chapters = files;
    writeBookMeta(slug, meta);
    return files;
  }

  function resetDailyWords() {
    const st = readSettings();
    st.dailyStats = { date: todayKey(), words: 0 };
    saveSettings(st);
    return st.dailyStats;
  }

  // ---------------- 章节回收站与历史版本 ----------------

  function trashDir(slug) { return NS.fs.join(bookDir(slug), '回收站'); }
  function historyDir(slug) { return NS.fs.join(bookDir(slug), '版本历史'); }

  function saveChapterSnapshot(slug, name, text) {
    if (!text || text.trim().length < 20) return;
    const hdir = NS.fs.join(historyDir(slug), safeName(name.replace(/\.md$/, '')));
    NS.fs.mkdir(hdir);
    const existing = NS.fs.list(hdir).filter((f) => !f.isDir && f.name.endsWith('.md')).sort((a, b) => a.name.localeCompare(b.name));
    if (existing.length) {
      const last = NS.fs.read(NS.fs.join(hdir, existing[existing.length - 1].name));
      if (last === text) return; // 内容未变不重复快照
    }
    const d = new Date();
    const ts = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '_' +
      String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0') + String(d.getSeconds()).padStart(2, '0');
    NS.fs.write(NS.fs.join(hdir, ts + '.md'), text);
    // 保留最近 8 个版本
    const after = NS.fs.list(hdir).filter((f) => !f.isDir && f.name.endsWith('.md')).sort((a, b) => a.name.localeCompare(b.name));
    while (after.length > 8) {
      const old = after.shift();
      NS.fs.del(NS.fs.join(hdir, old.name));
    }
  }

  function listChapterSnapshots(slug, name) {
    const hdir = NS.fs.join(historyDir(slug), safeName(name.replace(/\.md$/, '')));
    return NS.fs.list(hdir).filter((f) => !f.isDir && f.name.endsWith('.md'))
      .sort((a, b) => b.name.localeCompare(a.name))
      .map((f) => {
        const p = NS.fs.join(hdir, f.name);
        const content = NS.fs.read(p);
        return { name: f.name, label: f.name.replace(/\.md$/, ''), path: p, words: countWords(content), preview: content.slice(0, 80) };
      });
  }

  function trashChapter(slug, name) {
    const src = chapterPath(slug, name);
    if (!NS.fs.exists(src)) return false;
    const tdir = trashDir(slug);
    NS.fs.mkdir(tdir);
    const content = NS.fs.read(src);
    const stamp = Date.now();
    const trashName = stamp + '__' + name;
    NS.fs.write(NS.fs.join(tdir, trashName), content);
    NS.fs.del(src);
    const meta = readBookMeta(slug);
    meta.chapters = (meta.chapters || []).filter((x) => x !== name);
    if (meta.wordCounts) delete meta.wordCounts[name];
    writeBookMeta(slug, meta);
    return true;
  }

  function listTrashedChapters(slug) {
    const tdir = trashDir(slug);
    return NS.fs.list(tdir).filter((f) => !f.isDir && f.name.endsWith('.md'))
      .sort((a, b) => b.name.localeCompare(a.name))
      .map((f) => {
        const idx = f.name.indexOf('__');
        const orig = idx > 0 ? f.name.slice(idx + 2) : f.name;
        const p = NS.fs.join(tdir, f.name);
        return { trashName: f.name, name: orig, path: p, words: countWords(NS.fs.read(p)) };
      });
  }

  function restoreTrashedChapter(slug, trashName) {
    const p = NS.fs.join(trashDir(slug), trashName);
    if (!NS.fs.exists(p)) return '';
    const idx = trashName.indexOf('__');
    let orig = idx > 0 ? trashName.slice(idx + 2) : trashName;
    if (NS.fs.exists(chapterPath(slug, orig))) {
      orig = orig.replace(/\.md$/, '') + '_恢复.md';
    }
    const content = NS.fs.read(p);
    NS.fs.write(chapterPath(slug, orig), content);
    NS.fs.del(p);
    const meta = readBookMeta(slug);
    meta.chapters = Array.isArray(meta.chapters) ? meta.chapters : [];
    if (!meta.chapters.includes(orig)) meta.chapters.push(orig);
    meta.chapters.sort(compareChapterNames);
    meta.wordCounts = meta.wordCounts || {};
    meta.wordCounts[orig] = countWords(content);
    writeBookMeta(slug, meta);
    return orig;
  }

  function purgeTrash(slug) {
    const items = listTrashedChapters(slug);
    items.forEach((it) => NS.fs.del(it.path));
    return items.length;
  }

  // ---------------- 整本导出 & 本地快照备份 ----------------

  function exportBook(slug, format) {
    const fmt = (format === 'md') ? 'md' : 'txt';
    const meta = readBookMeta(slug);
    const title = meta.title || slug;
    const chs = listChapters(slug);
    const parts = [];
    if (fmt === 'md') parts.push('# ' + title + '\n');
    else parts.push('《' + title + '》\n');
    for (const c of chs) {
      const body = readChapter(slug, c).trim();
      const ct = c.replace(/\.md$/, '');
      if (!body.startsWith('#') && !body.startsWith(ct)) {
        parts.push((fmt === 'md' ? '## ' : '') + ct + '\n\n' + body);
      } else {
        parts.push(fmt === 'txt' ? body.replace(/^#+\s*/gm, '') : body);
      }
    }
    const outDir = NS.fs.join(root(), '导出');
    NS.fs.mkdir(outDir);
    const d = new Date();
    const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '_' +
      String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0');
    const outPath = NS.fs.join(outDir, safeName(title) + '_' + stamp + '.' + fmt);
    NS.fs.write(outPath, parts.join('\n\n' + (fmt === 'md' ? '---\n\n' : '\n')));
    return { path: outPath, chapters: chs.length };
  }

  function backupBookSnapshot(slug) {
    const meta = readBookMeta(slug);
    const title = meta.title || slug;
    const outDir = NS.fs.join(root(), '备份', safeName(title));
    NS.fs.mkdir(outDir);
    const d = new Date();
    const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '_' +
      String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0');
    const chs = listChapters(slug);
    const payload = {
      exportedAt: d.toISOString(),
      title,
      meta,
      outline: readOutline(slug),
      style: readStyle(slug),
      foreshadowing: listForeshadowing(slug),
      characters: listCharacters(slug).map((c) => ({ name: c.name, content: NS.fs.read(c.path) })),
      worldbook: listWorldbook(slug).map((w) => ({ title: w.title, content: NS.fs.read(w.path) })),
      chapters: chs.map((c) => ({ name: c, content: readChapter(slug, c) })),
    };
    const outPath = NS.fs.join(outDir, 'backup_' + stamp + '.json');
    NS.fs.writeJson(outPath, payload);
    return outPath;
  }

  // ---------------- 一键自动排版（弯引号 + 段首缩进 + 去多余空行） ----------------

  function autoFormatText(text, indentTwoEm) {
    let s = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    // 1. 英文直双引号配对转为中文弯引号 “”
    let open = true;
    s = s.replace(/"/g, () => { const q = open ? '“' : '”'; open = !open; return q; });
    // 2. 清理行尾空格与多余空行
    const lines = s.split('\n').map((l) => l.replace(/[ \t]+$/g, ''));
    const out = [];
    for (const raw of lines) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      if (/^#{1,6}\s/.test(trimmed)) {
        out.push(trimmed);
      } else {
        const cleanLine = trimmed.replace(/^[\u3000\s]+/, '');
        out.push((indentTwoEm !== false ? '　　' : '') + cleanLine);
      }
    }
    return out.join('\n\n');
  }

  /**
   * 直接从本地文件导入设定（支持 TXT/MD 以及 SillyTavern 角色卡/世界书 JSON）。
   */
  function importSettingFile(slug, kind, filePath, originalName) {
    const raw = NS.fs.read(filePath);
    if (!raw || !raw.trim()) throw new Error('文件内容为空');
    const base = String(originalName || NS.fs.baseName(filePath) || '导入设定').replace(/\.(txt|md|json)$/i, '').trim() || '导入设定';

    if (kind === 'outline') {
      const cur = readOutline(slug) || '';
      writeOutline(slug, cur ? (cur.trim() + '\n\n' + raw.trim()) : raw.trim());
      return { count: 1, label: '全书大纲' };
    }
    if (kind === 'style') {
      const cur = readStyle(slug) || '';
      writeStyle(slug, cur ? (cur.trim() + '\n\n' + raw.trim()) : raw.trim());
      return { count: 1, label: '文风规则' };
    }
    if (kind === 'foreshadow') {
      const list = listForeshadowing(slug);
      let added = 0;
      try {
        const j = JSON.parse(raw);
        const arr = Array.isArray(j) ? j : (Array.isArray(j.items) ? j.items : []);
        for (const it of arr) {
          if (!it || !it.title) continue;
          list.push({
            title: String(it.title).trim(),
            keys: Array.isArray(it.keys) && it.keys.length ? it.keys : [String(it.title).trim()],
            targetChapter: String(it.targetChapter || ''),
            note: String(it.note || ''),
            resolved: !!it.resolved,
          });
          added++;
        }
      } catch (e) {}
      if (!added) {
        const blocks = raw.split(/\n\s*\n+/).map((x) => x.trim()).filter(Boolean);
        for (const b of blocks) {
          const firstLine = b.split('\n')[0].replace(/^#+\s*|^[-*•]\s*/, '').trim().slice(0, 32);
          list.push({ title: firstLine || base, keys: [firstLine || base], targetChapter: '', note: b, resolved: false });
          added++;
        }
      }
      saveForeshadowing(slug, list);
      return { count: added, label: '伏笔' };
    }

    if (kind === 'char') {
      const dir = NS.fs.join(settingDir(slug), '角色');
      NS.fs.mkdir(dir);
      if (/\.json$/i.test(originalName || filePath) || raw.trim().startsWith('{') || raw.trim().startsWith('[')) {
        try {
          const j = JSON.parse(raw);
          const list = Array.isArray(j) ? j : [j.data || j];
          let n = 0;
          for (const c of list) {
            if (!c || typeof c !== 'object') continue;
            const nm = String(c.name || c.char_name || base).trim();
            const persona = [c.description, c.personality, c.scenario, c.persona, c.char_persona].filter(Boolean).join('\n\n');
            const aliases = Array.isArray(c.aliases) ? c.aliases : [];
            const md = [
              '# ' + nm, '', '## 基本信息',
              '角色：' + (c.role || '角色'),
              aliases.length ? ('别名：' + aliases.join('、')) : '',
              '触发词：' + [nm].concat(aliases).join('、'), '',
              '## 人设', persona || '', '',
              '## 当前状态', c.state || '', '',
              '## 生图锚点', c.visualTags || '',
            ].filter((x) => x !== undefined).join('\n').replace(/\n{3,}/g, '\n\n');
            NS.fs.write(NS.fs.join(dir, safeName(nm) + '.md'), md);
            n++;
          }
          if (n > 0) return { count: n, label: '角色卡' };
        } catch (e) {}
      }
      const titleMatch = /^#\s+(.+)$/m.exec(raw);
      const nm = titleMatch ? titleMatch[1].trim() : base;
      const content = titleMatch ? raw : ('# ' + nm + '\n\n## 基本信息\n角色：角色\n触发词：' + nm + '\n\n## 人设\n' + raw.trim() + '\n\n## 生图锚点\n\n');
      NS.fs.write(NS.fs.join(dir, safeName(nm) + '.md'), content);
      return { count: 1, label: '角色卡《' + nm + '》' };
    }

    if (kind === 'lore') {
      const dir = NS.fs.join(settingDir(slug), '世界书');
      NS.fs.mkdir(dir);
      if (/\.json$/i.test(originalName || filePath) || raw.trim().startsWith('{') || raw.trim().startsWith('[')) {
        try {
          const j = JSON.parse(raw);
          let entries = [];
          if (Array.isArray(j)) entries = j;
          else if (j && j.entries && typeof j.entries === 'object') entries = Array.isArray(j.entries) ? j.entries : Object.values(j.entries);
          else if (j && typeof j === 'object') entries = [j];
          let n = 0;
          for (const e of entries) {
            if (!e || typeof e !== 'object') continue;
            const title = String(e.title || e.comment || (Array.isArray(e.key) && e.key[0]) || (Array.isArray(e.keys) && e.keys[0]) || (base + '_' + (n + 1))).trim();
            const keys = Array.isArray(e.keys) ? e.keys : (Array.isArray(e.key) ? e.key : [title]);
            const content = String(e.content || e.entry || '').trim();
            if (!content) continue;
            const md = '# ' + title + '\n触发词：' + keys.join('、') + '\n常驻：' + (e.constant ? '是' : '否') + '\n\n' + content + '\n';
            NS.fs.write(NS.fs.join(dir, safeName(title) + '.md'), md);
            n++;
          }
          if (n > 0) return { count: n, label: '世界书条目' };
        } catch (e) {}
      }
      const titleMatch = /^#\s+(.+)$/m.exec(raw);
      const title = titleMatch ? titleMatch[1].trim() : base;
      const content = titleMatch ? raw : ('# ' + title + '\n触发词：' + title + '\n常驻：否\n\n' + raw.trim() + '\n');
      NS.fs.write(NS.fs.join(dir, safeName(title) + '.md'), content);
      return { count: 1, label: '世界书《' + title + '》' };
    }
    throw new Error('不支持的设定类型');
  }

  function listChapters(slug) {
    const files = NS.fs.list(chaptersDir(slug))
      .filter((f) => !f.isDir && f.name.endsWith('.md')).map((f) => f.name);
    const meta = NS.fs.readJson(NS.fs.join(bookDir(slug), 'book.json'), { chapters: [] });
    const order = Array.isArray(meta.chapters) ? meta.chapters : [];
    const known = order.filter((n) => files.includes(n));
    const extra = files.filter((n) => !known.includes(n)).sort(compareChapterNames);
    return known.concat(extra);
  }

  function nextChapterName(slug) {
    const chs = listChapters(slug);
    const m = chs.map((n) => /^第(\d+)章/.exec(n)).filter(Boolean).map((x) => parseInt(x[1], 10));
    const n = (m.length ? Math.max.apply(null, m) : 0) + 1;
    return '第' + String(n).padStart(3, '0') + '章 未命名.md';
  }

  function chapterPath(slug, name) { return NS.fs.join(chaptersDir(slug), name); }
  function readChapter(slug, name) { return NS.fs.read(chapterPath(slug, name)); }
  function writeChapter(slug, name, text, skipDaily) {
    const ok = NS.fs.write(chapterPath(slug, name), text);
    if (ok) updateChapterWordCount(slug, name, text, !skipDaily);
    return ok;
  }
  function appendChapter(slug, name, text) {
    const ok = NS.fs.append(chapterPath(slug, name), text);
    if (ok) updateChapterWordCount(slug, name, readChapter(slug, name), true);
    return ok;
  }

  function createChapter(slug, name) {
    if (!name) name = nextChapterName(slug);
    if (!name.endsWith('.md')) name += '.md';
    const p = chapterPath(slug, name);
    const initText = '# ' + name.replace(/\.md$/, '') + '\n\n';
    if (!NS.fs.exists(p)) NS.fs.write(p, initText);
    const meta = readBookMeta(slug);
    meta.chapters = Array.isArray(meta.chapters) ? meta.chapters : [];
    if (!meta.chapters.includes(name)) meta.chapters.push(name);
    meta.wordCounts = (meta.wordCounts && typeof meta.wordCounts === 'object') ? meta.wordCounts : {};
    meta.wordCounts[name] = countWords(readChapter(slug, name));
    writeBookMeta(slug, meta);
    return name;
  }

  // ---------------- 本章蓝图（设定集/章纲/<章名>.md） ----------------

  function blueprintPath(slug, chapterName) {
    return NS.fs.join(blueprintsDir(slug), chapterName || '未命名.md');
  }

  function readBlueprint(slug, chapterName) {
    if (!chapterName) return '';
    return NS.fs.read(blueprintPath(slug, chapterName));
  }

  function writeBlueprint(slug, chapterName, content) {
    if (!chapterName) return false;
    NS.fs.mkdir(blueprintsDir(slug));
    return NS.fs.write(blueprintPath(slug, chapterName), content || '');
  }

  // ---------------- 伏笔追踪（设定集/伏笔.md） ----------------

  function readForeshadowingRaw(slug) {
    return NS.fs.read(foreshadowPath(slug));
  }

  function writeForeshadowingRaw(slug, text) {
    return NS.fs.write(foreshadowPath(slug), text || '');
  }

  /** 解析 设定集/伏笔.md：每个 `## 标题` 为一条伏笔 */
  function listForeshadowing(slug) {
    const raw = readForeshadowingRaw(slug).trim();
    if (!raw) return [];
    const blocks = raw.split(/^##\s+/m).filter((b) => b.trim());
    return blocks.map((b, idx) => {
      const lines = b.split('\n');
      const title = (lines[0] || '').trim();
      const body = lines.slice(1).join('\n');
      const triggersRaw = parseMetaLine(body, '触发词');
      const statusRaw = parseMetaLine(body, '状态') || '未回收';
      const targetCh = parseMetaLine(body, '计划回收');
      const note = body
        .replace(/^触发词[：:].+$/gm, '')
        .replace(/^状态[：:].+$/gm, '')
        .replace(/^计划回收[：:].+$/gm, '')
        .trim();
      const keys = triggersRaw
        ? triggersRaw.split(/[，,、/]/).map((s) => s.trim()).filter(Boolean)
        : [title].filter(Boolean);
      return {
        idx,
        title,
        keys,
        resolved: /已回收|完成/.test(statusRaw),
        status: statusRaw,
        targetChapter: targetCh,
        note,
      };
    });
  }

  function saveForeshadowingList(slug, items) {
    const text = (items || []).map((it) => {
      const lines = [
        '## ' + (it.title || '未命名伏笔'),
        '触发词：' + ((it.keys && it.keys.length ? it.keys : [it.title]).filter(Boolean).join('、')),
        '状态：' + (it.resolved ? '已回收' : '未回收'),
      ];
      if (it.targetChapter) lines.push('计划回收：' + it.targetChapter);
      if (it.note) lines.push('', it.note);
      return lines.join('\n');
    }).join('\n\n');
    return writeForeshadowingRaw(slug, text ? text + '\n' : '');
  }

  // ---------------- 设定集 ----------------

  function readStyle(slug) { return NS.fs.read(NS.fs.join(settingDir(slug), '文风规则.md')); }
  function writeStyle(slug, t) { NS.fs.write(NS.fs.join(settingDir(slug), '文风规则.md'), t); }
  function readOutline(slug) { return NS.fs.read(NS.fs.join(settingDir(slug), '大纲.md')); }
  function writeOutline(slug, t) { NS.fs.write(NS.fs.join(settingDir(slug), '大纲.md'), t); }

  function mdTitle(text, fallback) {
    const m = /^#\s+(.+)$/m.exec(text || '');
    return m ? m[1].trim() : fallback;
  }

  function parseMetaLine(text, key) {
    const re = new RegExp('^' + key + '[：:]\\s*(.+)$', 'm');
    const m = re.exec(text || '');
    return m ? m[1].trim() : '';
  }

  function sectionText(text, heading) {
    const re = new RegExp('^##\\s*' + heading + '\\s*$', 'm');
    const m = re.exec(text || '');
    if (!m) return '';
    const rest = text.slice(m.index + m[0].length);
    const next = /^##\s+/m.exec(rest);
    return (next ? rest.slice(0, next.index) : rest).trim();
  }

  function listCharacters(slug) {
    const dir = NS.fs.join(settingDir(slug), '角色');
    return NS.fs.list(dir).filter((f) => !f.isDir && f.name.endsWith('.md')).map((f) => {
      const path = NS.fs.join(dir, f.name);
      const text = NS.fs.read(path);
      const name = mdTitle(text, f.name.replace(/\.md$/, ''));
      const aliasesRaw = parseMetaLine(text, '别名');
      const aliases = aliasesRaw ? aliasesRaw.split(/[，,、/]/).map((s) => s.trim()).filter(Boolean) : [];
      const triggersRaw = parseMetaLine(text, '触发词');
      const triggers = triggersRaw ? triggersRaw.split(/[，,、/]/).map((s) => s.trim()).filter(Boolean) : [];
      const anchors = sectionText(text, '生图锚点');
      const seedMatch = /seed\s*[:：]\s*(\d+)/i.exec(anchors);
      const refMatch = /参考图\s*[:：]\s*(.+)$/m.exec(anchors);
      const tags = anchors.split('\n').find((l) => l.trim() && !/^\s*(seed|参考图)\s*[:：]/i.test(l)) || '';
      return {
        name, file: f.name, path, text,
        role: parseMetaLine(text, '角色'),
        aliases, triggers,
        persona: sectionText(text, '人设'),
        state: sectionText(text, '当前状态'),
        intro: sectionText(text, '基本信息'),
        anchors,
        tags: tags.trim(),
        seed: seedMatch ? parseInt(seedMatch[1], 10) : null,
        refImage: refMatch ? refMatch[1].trim() : '',
        alwaysActive: parseMetaLine(text, '常驻') === '是',
      };
    });
  }

  function listWorldbook(slug) {
    const dir = NS.fs.join(settingDir(slug), '世界书');
    return NS.fs.list(dir).filter((f) => !f.isDir && f.name.endsWith('.md')).map((f) => {
      const path = NS.fs.join(dir, f.name);
      const text = NS.fs.read(path);
      const triggersRaw = parseMetaLine(text, '触发词');
      const body = text.replace(/^#\s+.+$/m, '').replace(/^触发词[：:].+$/m, '').replace(/^常驻[：:].+$/m, '').trim();
      return {
        title: mdTitle(text, f.name.replace(/\.md$/, '')),
        file: f.name, path, text,
        keys: triggersRaw ? triggersRaw.split(/[，,、/]/).map((s) => s.trim()).filter(Boolean) : [],
        constant: parseMetaLine(text, '常驻') === '是',
        content: body,
      };
    });
  }

  // ---------------- 图集 ----------------

  function readGallery(slug) {
    return NS.fs.readJson(NS.fs.join(galleryDir(slug), 'gallery.json'), []);
  }
  function writeGallery(slug, list) { NS.fs.writeJson(NS.fs.join(galleryDir(slug), 'gallery.json'), list); }

  function galleryFiles(slug) {
    const out = [];
    for (const sub of ['插图', '分镜']) {
      const dir = NS.fs.join(galleryDir(slug), sub);
      for (const f of NS.fs.list(dir)) {
        if (f.isDir || !/\.(jpg|jpeg|png|webp)$/i.test(f.name)) continue;
        out.push({ name: f.name, path: NS.fs.join(dir, f.name), kind: sub, mtime: f.mtime, size: f.size });
      }
    }
    return out.sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
  }

  // ---------------- 会话记录（按天追加 .jsonl，只追加不修改） ----------------

  function dailySessionFile(slug) {
    const name = todayStr() + '.jsonl';
    return NS.fs.join(sessionsDir(slug), name);
  }

  function appendSession(slug, entry) {
    const path = dailySessionFile(slug);
    NS.fs.append(path, JSON.stringify(entry) + '\n');
    return path;
  }

  // ---------------- 旧数据导入（§3.6） ----------------

  function importLegacy(oldDir, bookTitle) {
    const cards = NS.fs.readJson(NS.fs.join(oldDir, 'cards.json'), null);
    if (!cards) throw new Error('没找到 cards.json：' + oldDir);
    const wb = NS.fs.readJson(NS.fs.join(oldDir, 'worldbook.json'), []);
    const outline = NS.fs.read(NS.fs.join(oldDir, 'outline.md'));
    const promptMd = NS.fs.read(NS.fs.join(oldDir, 'prompt.md'));
    const slug = safeName(bookTitle || ('导入_' + NS.fs.baseName(oldDir)));
    if (!NS.fs.exists(bookDir(slug))) createBook(bookTitle || slug);
    const sdir = settingDir(slug);
    if (outline) NS.fs.write(NS.fs.join(sdir, '大纲.md'), outline);
    if (promptMd) NS.fs.write(NS.fs.join(sdir, '文风规则.md'), promptMd);
    for (const c of cards) {
      const aliases = Array.isArray(c.aliases) ? c.aliases.join('、') : '';
      const lines = [
        '# ' + c.name,
        '',
        '## 基本信息',
        '角色：' + (c.role || '角色'),
        aliases ? '别名：' + aliases : '',
        '触发词：' + [c.name].concat(c.aliases || []).join('、'),
        '',
        '## 人设',
        c.persona || '',
        '',
        '## 当前状态',
        c.state || '',
        '',
        '## 生图锚点',
        c.visualTags || '',
        (Number.isInteger(c.seed) && c.seed >= 0) ? ('seed: ' + c.seed) : '',
      ].filter((x) => x !== undefined);
      NS.fs.write(NS.fs.join(sdir, '角色', safeName(c.name) + '.md'), lines.join('\n').replace(/\n{3,}/g, '\n\n'));
    }
    for (const e of wb) {
      const lines = [
        '# ' + e.title,
        '触发词：' + ((e.keys || []).join('、')),
        '常驻：' + (e.constant ? '是' : '否'),
        '',
        e.content || '',
      ];
      NS.fs.write(NS.fs.join(sdir, '世界书', safeName(e.title) + '.md'), lines.join('\n'));
    }
    const chDir = NS.fs.join(oldDir, 'chapters');
    const meta = readBookMeta(slug);
    meta.chapters = Array.isArray(meta.chapters) ? meta.chapters : [];
    meta.wordCounts = (meta.wordCounts && typeof meta.wordCounts === 'object') ? meta.wordCounts : {};
    for (const f of NS.fs.list(chDir)) {
      if (f.isDir || !f.name.endsWith('.md')) continue;
      const content = NS.fs.read(NS.fs.join(chDir, f.name));
      const dst = NS.fs.join(chaptersDir(slug), f.name);
      NS.fs.write(dst, content);
      if (!meta.chapters.includes(f.name)) meta.chapters.push(f.name);
      meta.wordCounts[f.name] = countWords(content);
    }
    writeBookMeta(slug, meta);
    return slug;
  }


  // ---------------- 单文件 TXT / MD 智能分章导入 ----------------

  function splitNovelChapters(rawText) {
    const text = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
    if (!text) return [];
    const headingRe = /^\s*(?:第[0-9零一二三四五六七八九十百千万两〇]+[章节回卷集部篇][^\n]{0,40}|(?:序章|楔子|引子|前言|尾声|番外|后记)[^\n]{0,30}|Chapter\s+\d+[^\n]{0,40})\s*$/gim;
    const matches = [];
    let m;
    while ((m = headingRe.exec(text)) !== null) {
      matches.push({ index: m.index, title: m[0].trim() });
    }
    if (matches.length >= 2) {
      const chapters = [];
      const prefix = text.slice(0, matches[0].index).trim();
      if (prefix.length >= 30) {
        chapters.push({ title: '序章', body: prefix });
      }
      for (let i = 0; i < matches.length; i++) {
        const start = matches[i].index;
        const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
        const title = matches[i].title.slice(0, 40);
        const body = text.slice(start, end).trim();
        if (body) chapters.push({ title, body });
      }
      return chapters;
    }
    // 未检测到标准章节标题：短篇整本 1 章，超长纯文本按自然段每 ~5000 字切分
    if (text.length <= 15000) {
      return [{ title: '第001章 正文', body: text }];
    }
    const paras = text.split(/\n+/);
    const chapters = [];
    let buf = [];
    let len = 0;
    let idx = 1;
    for (const p of paras) {
      buf.push(p);
      len += p.length;
      if (len >= 5000) {
        chapters.push({ title: '第' + String(idx++).padStart(3, '0') + '章', body: buf.join('\n\n') });
        buf = [];
        len = 0;
      }
    }
    if (buf.length) {
      chapters.push({ title: '第' + String(idx++).padStart(3, '0') + '章', body: buf.join('\n\n') });
    }
    return chapters;
  }

  function importSingleTextFile(filePath, displayName) {
    const content = NS.fs.read(filePath);
    if (!content || !content.trim()) throw new Error('文件内容为空或无法读取');
    const base = String(displayName || NS.fs.baseName(filePath) || '导入小说').replace(/\.(txt|md)$/i, '').trim() || '导入小说';
    let title = base;
    let suffix = 2;
    while (NS.fs.exists(bookDir(safeName(title)))) {
      title = base + '_' + (suffix++);
    }
    const slug = createBook(title);
    const parts = splitNovelChapters(content);
    const meta = readBookMeta(slug);
    meta.chapters = [];
    meta.wordCounts = {};
    parts.forEach((part, i) => {
      const cleanTitle = safeName(part.title).slice(0, 36);
      const prefix = '第' + String(i + 1).padStart(3, '0') + '章 ';
      const fname = (/^第\d+章/.test(cleanTitle) ? cleanTitle : (prefix + cleanTitle)) + '.md';
      const p = chapterPath(slug, fname);
      NS.fs.write(p, part.body);
      meta.chapters.push(fname);
      meta.wordCounts[fname] = countWords(part.body);
    });
    writeBookMeta(slug, meta);
    return { slug, title, chapterCount: parts.length };
  }

  NS.store = {
    root, readSettings, saveSettings, addDailyWords, countWords, todayStr,
    bookDir, settingDir, blueprintsDir, chaptersDir, galleryDir, sessionsDir,
    listBooks, createBook, readBookMeta, writeBookMeta,
    getChapterWordCounts, updateChapterWordCount, getBookTotalWords,
    listChapters, createChapter, readChapter, writeChapter, appendChapter, nextChapterName,
    compareChapterNames, resortChapters, resetDailyWords, importSettingFile, root, settingDir, safeName,
    saveChapterSnapshot, listChapterSnapshots, trashChapter, listTrashedChapters, restoreTrashedChapter, purgeTrash,
    exportBook, backupBookSnapshot, autoFormatText,
    readBlueprint, writeBlueprint,
    readForeshadowingRaw, writeForeshadowingRaw, listForeshadowing, saveForeshadowingList,
    readStyle, writeStyle, readOutline, writeOutline,
    listCharacters, listWorldbook,
    readGallery, writeGallery, galleryFiles,
    appendSession,
    importLegacy, splitNovelChapters, importSingleTextFile,
    safeName,
  };
})();
