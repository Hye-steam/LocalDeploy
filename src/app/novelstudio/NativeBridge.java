package app.novelstudio;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.charset.Charset;
import java.nio.charset.CharsetDecoder;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/** WebView 与原生层之间的桥：文件读写（含 UTF-8/GB18030 自动识别）、双生图引擎控制、可取消的 HTTP 请求。 */
public class NativeBridge {
    private final Activity activity;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ConcurrentHashMap<String, HttpURLConnection> activeConns = new ConcurrentHashMap<>();
    private final Set<String> abortedIds = ConcurrentHashMap.newKeySet();
    private SpeechHost speech;

    public SpeechHost speechHost() {
        if (speech == null) {
            speech = new SpeechHost(activity, new SpeechHost.JsCallback() {
                @Override public void callJs(String fn, String... args) {
                    NativeBridge.this.callJs(fn, args);
                }
            });
        }
        return speech;
    }

    public NativeBridge(Activity activity) {
        this.activity = activity;
    }

    private void callJs(final String fn, final String... args) {
        final String js = fn + "(" + joinArgs(args) + ")";
        ui.post(new Runnable() {
            @Override public void run() {
                WebView wv = MainActivity.webView;
                if (wv != null) wv.evaluateJavascript(js, null);
            }
        });
    }

    private static String joinArgs(String[] args) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < args.length; i++) {
            if (i > 0) sb.append(",");
            sb.append(args[i] == null ? "null" : JSONObject.quote(args[i]));
        }
        return sb.toString();
    }

    /** 自动解码 UTF-8，若遇非法 UTF-8 字节（常见于老版中文 TXT 小说），自动降级使用 GB18030/GBK 解码 */
    private static String decodeTextSmart(byte[] data, int len) {
        if (len <= 0) return "";
        try {
            CharsetDecoder dec = StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT);
            return dec.decode(ByteBuffer.wrap(data, 0, len)).toString();
        } catch (Exception ignored) {
            try {
                return new String(data, 0, len, Charset.forName("GB18030"));
            } catch (Exception e) {
                return new String(data, 0, len, StandardCharsets.UTF_8);
            }
        }
    }

    // ---------------- 路径 ----------------

    @JavascriptInterface
    public String getPaths() {
        try {
            JSONObject o = new JSONObject();
            File ext = activity.getExternalFilesDir(null);
            File base = ext != null ? ext : activity.getFilesDir();
            boolean allFiles = Build.VERSION.SDK_INT < 30 || Environment.isExternalStorageManager();
            File root = allFiles
                    ? new File(Environment.getExternalStorageDirectory(), "Download/NovelStudio")
                    : new File(base, "NovelStudio");
            if (!root.exists()) root.mkdirs();
            o.put("root", root.getAbsolutePath());
            o.put("allFiles", allFiles);
            o.put("filesDir", activity.getFilesDir().getAbsolutePath());
            o.put("modelsDir", new File(root, "模型").getAbsolutePath());
            o.put("nativeLibDir", activity.getApplicationInfo().nativeLibraryDir);
            o.put("sdkInt", Build.VERSION.SDK_INT);
            return o.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    // ---------------- 文件系统 ----------------

    private File resolve(String path) {
        return new File(path);
    }

    @JavascriptInterface
    public String fsList(String path) {
        try {
            File dir = resolve(path);
            JSONArray arr = new JSONArray();
            File[] list = dir.listFiles();
            if (list != null) {
                for (File f : list) {
                    JSONObject o = new JSONObject();
                    o.put("name", f.getName());
                    o.put("isDir", f.isDirectory());
                    o.put("size", f.length());
                    o.put("mtime", f.lastModified());
                    arr.put(o);
                }
            }
            return arr.toString();
        } catch (Exception e) {
            return "[]";
        }
    }

    @JavascriptInterface
    public boolean fsExists(String path) {
        return resolve(path).exists();
    }

    @JavascriptInterface
    public boolean fsMkdir(String path) {
        File f = resolve(path);
        return f.exists() || f.mkdirs();
    }

    @JavascriptInterface
    public String fsRead(String path) {
        try {
            File f = resolve(path);
            if (!f.exists() || !f.isFile()) return "";
            long fileLen = f.length();
            if (fileLen <= 0) return "";
            // 单文件上限 32MB，防止超大非文本文件 OOM
            int maxLen = (int) Math.min(fileLen, 32L * 1024L * 1024L);
            byte[] data = new byte[maxLen];
            int off = 0, r;
            try (FileInputStream in = new FileInputStream(f)) {
                while (off < data.length && (r = in.read(data, off, data.length - off)) > 0) off += r;
            }
            String s = decodeTextSmart(data, off);
            if (s.length() > 0 && s.charAt(0) == '\uFEFF') {
                s = s.substring(1);
            }
            if (s.indexOf('\r') >= 0) {
                s = s.replace("\r\n", "\n").replace("\r", "\n");
            }
            return s;
        } catch (Exception e) {
            return "";
        }
    }

    @JavascriptInterface
    public boolean fsWrite(String path, String content) {
        try {
            File f = resolve(path);
            File parent = f.getParentFile();
            if (parent != null && !parent.exists()) parent.mkdirs();
            File tmp = new File(f.getAbsolutePath() + ".tmp");
            try (OutputStream os = new FileOutputStream(tmp)) {
                os.write(content.getBytes(StandardCharsets.UTF_8));
            }
            if (f.exists()) f.delete();
            return tmp.renameTo(f);
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean fsAppend(String path, String content) {
        try {
            File f = resolve(path);
            File parent = f.getParentFile();
            if (parent != null && !parent.exists()) parent.mkdirs();
            try (OutputStream os = new FileOutputStream(f, true)) {
                os.write(content.getBytes(StandardCharsets.UTF_8));
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public long fsDirSize(String path) {
        if (path == null || path.isEmpty()) return 0L;
        return calcSizeRec(new File(path), 0);
    }

    private static long calcSizeRec(File f, int depth) {
        if (f == null || !f.exists() || depth > 8) return 0L;
        if (f.isFile()) return f.length();
        File[] list = f.listFiles();
        if (list == null) return 0L;
        long total = 0L;
        for (File c : list) total += calcSizeRec(c, depth + 1);
        return total;
    }

    @JavascriptInterface
    public boolean fsDelete(String path) {
        return deleteRec(new File(path));
    }

    private static boolean deleteRec(File f) {
        if (!f.exists()) return true;
        if (f.isDirectory()) {
            File[] list = f.listFiles();
            if (list != null) for (File c : list) deleteRec(c);
        }
        return f.delete();
    }

    @JavascriptInterface
    public boolean fsCopy(String from, String to) {
        try {
            File src = new File(from), dst = new File(to);
            if (src.isDirectory()) {
                if (!dst.exists()) dst.mkdirs();
                File[] list = src.listFiles();
                if (list != null) for (File c : list) {
                    if (!fsCopy(c.getAbsolutePath(), new File(dst, c.getName()).getAbsolutePath())) return false;
                }
                return true;
            }
            File parent = dst.getParentFile();
            if (parent != null && !parent.exists()) parent.mkdirs();
            try (InputStream in = new FileInputStream(src); OutputStream out = new FileOutputStream(dst)) {
                byte[] buf = new byte[65536];
                int r;
                while ((r = in.read(buf)) > 0) out.write(buf, 0, r);
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean fsRename(String from, String to) {
        return new File(from).renameTo(new File(to));
    }

    @JavascriptInterface
    public String fsStat(String path) {
        try {
            File f = new File(path);
            JSONObject o = new JSONObject();
            o.put("exists", f.exists());
            o.put("isDir", f.isDirectory());
            o.put("size", f.length());
            return o.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    // ---------------- Local Dream 引擎 ----------------

    @JavascriptInterface
    public boolean engineStart(String modelDir, String type, int port, boolean lowram) {
        return EngineHost.start(activity, modelDir, type, port, lowram);
    }

    @JavascriptInterface
    public void engineStop() {
        EngineHost.stop();
    }

    @JavascriptInterface
    public String engineStatus() {
        return EngineHost.statusJson();
    }

    @JavascriptInterface
    public String engineLog() {
        return EngineHost.getLog();
    }

    @JavascriptInterface
    public void engineTouch() {
        EngineHost.touchActivity();
    }

    // ---------------- Kengine（Metheus NPU）引擎 ----------------

    @JavascriptInterface
    public boolean kengineStart(String modelDir, String modelType, String quant) {
        return KengineHost.start(activity, modelDir, modelType, quant);
    }

    @JavascriptInterface
    public void kengineStop() {
        KengineHost.stop();
    }

    @JavascriptInterface
    public String kengineStatus() {
        return KengineHost.statusJson(activity);
    }

    @JavascriptInterface
    public String kengineLog() {
        return KengineHost.getLog();
    }

    @JavascriptInterface
    public void kengineGenerate(final String id, final String reqJson) {
        new Thread(new Runnable() {
            @Override public void run() {
                String res = KengineHost.generate(reqJson);
                callJs("window.__nsKengineResult", id, res);
            }
        }, "kengine-gen").start();
    }

    // ---------------- 内置 llama.cpp 文本引擎 ----------------

    @JavascriptInterface
    public boolean llamaStart(String modelPath, String optsJson) {
        return LlamaHost.start(activity, modelPath, optsJson);
    }

    @JavascriptInterface
    public void llamaStop() {
        LlamaHost.stop();
    }

    @JavascriptInterface
    public String llamaStatus() {
        return LlamaHost.statusJson(activity);
    }

    @JavascriptInterface
    @JavascriptInterface
    public void llamaStopGen() { LlamaHost.stopGeneration(); }

    @JavascriptInterface
    public String llamaLog() {
        return LlamaHost.getLog();
    }

    @JavascriptInterface
    public void llamaComplete(final String id, final String reqJson) {
        new Thread(new Runnable() {
            @Override public void run() {
                LlamaHost.tokenListener = (piece) -> callJs("window.__nsLlamaToken", id, piece);
                String res;
                try { res = LlamaHost.complete(reqJson); }
                finally { LlamaHost.tokenListener = null; }
                callJs("window.__nsLlamaResult", id, res);
            }
        }, "llama-gen").start();
    }

    // ---------------- 语音：TTS 朗读 + 系统语音输入 ----------------

    @JavascriptInterface
    public void speak(String text) { speechHost().speak(text); }

    @JavascriptInterface
    public void stopSpeak() { speechHost().stopSpeak(); }

    @JavascriptInterface
    public void startVoiceInput() { speechHost().startVoiceInput(); }

    @JavascriptInterface
    public void stopVoiceInput() { speechHost().stopVoiceInput(); }

    // ---------------- 本地 API 服务器（OpenAI 兼容） ----------------

    @JavascriptInterface
    public String apiServerStart(int port, boolean lan, String apiKey) {
        return ApiServerHost.start(port, lan, apiKey);
    }

    @JavascriptInterface
    public String apiServerStop() { return ApiServerHost.stop(); }

    @JavascriptInterface
    public String apiServerStatus() { return ApiServerHost.statusJson(); }

    @JavascriptInterface
    public void setAutoRelease(boolean on) { LlamaHost.autoRelease = on; }

    // ---------------- Google ML Kit 端侧离线英->中翻译 ----------------

    @JavascriptInterface
    public String mlkitStatus() {
        return TranslatorHost.statusJson();
    }

    @JavascriptInterface
    public void mlkitRefreshStatus(final String id) {
        TranslatorHost.refreshModelStatus(new TranslatorHost.Callback() {
            @Override public void onResult(String json) {
                callJs("window.__nsMlkitResult", id, json);
            }
        });
    }

    @JavascriptInterface
    public void mlkitDownload(final String id) {
        TranslatorHost.downloadModel(new TranslatorHost.Callback() {
            @Override public void onResult(String json) {
                callJs("window.__nsMlkitResult", id, json);
            }
        });
    }

    @JavascriptInterface
    public void mlkitTranslate(final String id, final String text) {
        TranslatorHost.translate(text, new TranslatorHost.Callback() {
            @Override public void onResult(String json) {
                callJs("window.__nsMlkitResult", id, json);
            }
        });
    }

    // ---------------- HTTP ----------------

    @JavascriptInterface
    public void httpCancel(final String id) {
        if (id == null) return;
        abortedIds.add(id);
        final HttpURLConnection conn = activeConns.remove(id);
        if (conn != null) {
            new Thread(new Runnable() {
                @Override public void run() {
                    try { conn.disconnect(); } catch (Exception ignored) {}
                }
            }, "http-cancel").start();
        }
    }

    @JavascriptInterface
    public void httpRequest(final String id, final String method, final String url,
                            final String headersJson, final String body) {
        if (url != null && url.contains("127.0.0.1")) EngineHost.touchActivity();
        new Thread(new Runnable() {
            @Override public void run() {
                HttpURLConnection conn = null;
                try {
                    conn = (HttpURLConnection) new URL(url).openConnection();
                    activeConns.put(id, conn);
                    conn.setRequestMethod(method == null ? "GET" : method);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(180000);
                    if (headersJson != null && !headersJson.isEmpty()) {
                        JSONObject h = new JSONObject(headersJson);
                        Iterator<String> it = h.keys();
                        while (it.hasNext()) {
                            String k = it.next();
                            conn.setRequestProperty(k, h.getString(k));
                        }
                    }
                    if (body != null && !body.isEmpty()) {
                        conn.setDoOutput(true);
                        try (OutputStream os = conn.getOutputStream()) {
                            os.write(body.getBytes(StandardCharsets.UTF_8));
                        }
                    }
                    int code = conn.getResponseCode();
                    InputStream in = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
                    String text = readAll(in);
                    callJs("window.__nsHttpResult", id, String.valueOf(code), text, "");
                } catch (Exception e) {
                    boolean aborted = abortedIds.remove(id);
                    callJs("window.__nsHttpResult", id, "0", "", aborted ? "__ABORTED__" : String.valueOf(e.getMessage()));
                } finally {
                    activeConns.remove(id);
                    abortedIds.remove(id);
                    if (conn != null) conn.disconnect();
                }
            }
        }, "http-req").start();
    }

    @JavascriptInterface
    public void httpStream(final String id, final String method, final String url,
                           final String headersJson, final String body) {
        if (url != null && url.contains("127.0.0.1")) EngineHost.touchActivity();
        new Thread(new Runnable() {
            @Override public void run() {
                HttpURLConnection conn = null;
                try {
                    conn = (HttpURLConnection) new URL(url).openConnection();
                    activeConns.put(id, conn);
                    conn.setRequestMethod(method == null ? "POST" : method);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(600000);
                    conn.setRequestProperty("Accept", "text/event-stream");
                    if (headersJson != null && !headersJson.isEmpty()) {
                        JSONObject h = new JSONObject(headersJson);
                        Iterator<String> it = h.keys();
                        while (it.hasNext()) {
                            String k = it.next();
                            conn.setRequestProperty(k, h.getString(k));
                        }
                    }
                    if (body != null && !body.isEmpty()) {
                        conn.setDoOutput(true);
                        try (OutputStream os = conn.getOutputStream()) {
                            os.write(body.getBytes(StandardCharsets.UTF_8));
                        }
                    }
                    int code = conn.getResponseCode();
                    InputStream in = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
                    if (in != null) {
                        try (BufferedReader br = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
                            String line;
                            while (!abortedIds.contains(id) && (line = br.readLine()) != null) {
                                callJs("window.__nsStream", id, line);
                            }
                        }
                    }
                    if (abortedIds.remove(id)) {
                        callJs("window.__nsStreamEnd", id, String.valueOf(code), "__ABORTED__");
                    } else {
                        callJs("window.__nsStreamEnd", id, String.valueOf(code), "");
                    }
                } catch (Exception e) {
                    boolean aborted = abortedIds.remove(id);
                    callJs("window.__nsStreamEnd", id, "0", aborted ? "__ABORTED__" : String.valueOf(e.getMessage()));
                } finally {
                    activeConns.remove(id);
                    abortedIds.remove(id);
                    if (conn != null) conn.disconnect();
                }
            }
        }, "http-stream").start();
    }

    private static String readAll(InputStream in) throws Exception {
        if (in == null) return "";
        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            String line;
            while ((line = br.readLine()) != null) sb.append(line).append('\n');
        }
        return sb.toString();
    }


    // ---------------- 模型文件直下（支持跨域名重定向 + 断点续传） ----------------

    @JavascriptInterface
    public void downloadCancel(final String id) {
        if (id == null) return;
        abortedIds.add(id);
        final HttpURLConnection conn = activeConns.remove(id);
        if (conn != null) {
            new Thread(new Runnable() {
                @Override public void run() {
                    try { conn.disconnect(); } catch (Exception ignored) {}
                }
            }, "dl-cancel").start();
        }
    }

    @JavascriptInterface
    public void downloadFile(final String id, final String urlStr, final String destPath) {
        new Thread(new Runnable() {
            @Override public void run() {
                HttpURLConnection conn = null;
                try {
                    File dest = new File(destPath);
                    File parent = dest.getParentFile();
                    if (parent != null && !parent.exists()) parent.mkdirs();
                    File part = new File(destPath + ".part");
                    long existing = part.exists() ? part.length() : 0L;

                    String currentUrl = urlStr;
                    int redirects = 0;
                    int code = 0;
                    while (redirects < 8) {
                        conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                        activeConns.put(id, conn);
                        conn.setInstanceFollowRedirects(false);
                        conn.setRequestMethod("GET");
                        conn.setConnectTimeout(20000);
                        conn.setReadTimeout(60000);
                        conn.setRequestProperty("User-Agent", "LocalDeploy/0.2.18 Android");
                        if (existing > 0) {
                            conn.setRequestProperty("Range", "bytes=" + existing + "-");
                        }
                        code = conn.getResponseCode();
                        if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                            String loc = conn.getHeaderField("Location");
                            conn.disconnect();
                            if (loc == null || loc.isEmpty()) break;
                            currentUrl = new URL(new URL(currentUrl), loc).toString();
                            redirects++;
                            continue;
                        }
                        break;
                    }

                    if (code == 416 && existing > 0) {
                        // Already complete
                        if (dest.exists()) dest.delete();
                        part.renameTo(dest);
                        emitDlProgress(id, "done", existing, existing, 0.0, destPath, "");
                        return;
                    }
                    if (code < 200 || code >= 300) {
                        emitDlProgress(id, "error", existing, -1, 0.0, destPath, "HTTP " + code);
                        return;
                    }

                    boolean append = (code == 206 && existing > 0);
                    if (!append) existing = 0L;
                    long contentLen = conn.getContentLengthLong();
                    long total = contentLen > 0 ? (existing + contentLen) : -1L;

                    emitDlProgress(id, "downloading", existing, total, 0.0, destPath, "");
                    long downloaded = existing;
                    long lastEmit = System.currentTimeMillis();
                    long lastBytes = downloaded;

                    try (InputStream in = conn.getInputStream();
                         FileOutputStream fos = new FileOutputStream(part, append)) {
                        byte[] buf = new byte[65536];
                        int n;
                        while (!abortedIds.contains(id) && (n = in.read(buf)) != -1) {
                            fos.write(buf, 0, n);
                            downloaded += n;
                            long now = System.currentTimeMillis();
                            if (now - lastEmit >= 350) {
                                double dt = Math.max(0.05, (now - lastEmit) / 1000.0);
                                double speedMB = ((downloaded - lastBytes) / 1048576.0) / dt;
                                emitDlProgress(id, "downloading", downloaded, total, speedMB, destPath, "");
                                lastEmit = now;
                                lastBytes = downloaded;
                            }
                        }
                    }

                    if (abortedIds.remove(id)) {
                        emitDlProgress(id, "aborted", downloaded, total, 0.0, destPath, "已暂停（保留断点）");
                        return;
                    }

                    if (dest.exists()) dest.delete();
                    if (!part.renameTo(dest)) {
                        emitDlProgress(id, "error", downloaded, total, 0.0, destPath, "重命名文件失败");
                        return;
                    }
                    emitDlProgress(id, "done", downloaded, total > 0 ? total : downloaded, 0.0, destPath, "");
                } catch (Exception e) {
                    boolean aborted = abortedIds.remove(id);
                    emitDlProgress(id, aborted ? "aborted" : "error", 0, -1, 0.0, destPath,
                            aborted ? "已暂停（保留断点）" : String.valueOf(e.getMessage()));
                } finally {
                    activeConns.remove(id);
                    abortedIds.remove(id);
                    if (conn != null) conn.disconnect();
                }
            }
        }, "model-dl").start();
    }

    private void emitDlProgress(String id, String status, long done, long total, double speedMB, String path, String err) {
        try {
            JSONObject o = new JSONObject();
            o.put("id", id);
            o.put("status", status);
            o.put("done", done);
            o.put("total", total);
            o.put("speedMB", Math.round(speedMB * 100.0) / 100.0);
            o.put("path", path == null ? "" : path);
            o.put("error", err == null ? "" : err);
            callJs("window.__nsDownloadProgress", id, o.toString());
        } catch (Exception ignored) {}
    }

    @JavascriptInterface
    public String listLocalModels(String dirPath) {
        try {
            JSONArray arr = new JSONArray();
            File dir = new File(dirPath == null || dirPath.isEmpty() ? "/sdcard/NovelStudio/models" : dirPath);
            if (!dir.exists() || !dir.isDirectory()) return "[]";
            File[] list = dir.listFiles();
            if (list != null) {
                java.util.Arrays.sort(list, new java.util.Comparator<File>() {
                    @Override public int compare(File a, File b) {
                        return Long.compare(b.lastModified(), a.lastModified());
                    }
                });
                for (File f : list) {
                    if (!f.isFile()) continue;
                    String nm = f.getName();
                    if (!(nm.endsWith(".gguf") || nm.endsWith(".gguf.part") || nm.endsWith(".safetensors"))) continue;
                    JSONObject o = new JSONObject();
                    o.put("name", nm);
                    o.put("path", f.getAbsolutePath());
                    o.put("size", f.length());
                    o.put("isPart", nm.endsWith(".part"));
                    arr.put(o);
                }
            }
            return arr.toString();
        } catch (Exception e) {
            return "[]";
        }
    }

    @JavascriptInterface
    public boolean deleteLocalFile(String path) {
        try {
            if (path == null || !path.contains("NovelStudio")) return false;
            File f = new File(path);
            return f.exists() && f.isFile() && f.delete();
        } catch (Exception e) {
            return false;
        }
    }

    // ---------------- 杂项 ----------------

    @JavascriptInterface
    public void pickDirectory(final String kind) {
        ui.post(new Runnable() {
            @Override public void run() {
                if (activity instanceof MainActivity) ((MainActivity) activity).pickDirectory(kind);
            }
        });
    }

    @JavascriptInterface
    public void pickFile(final String kind) {
        ui.post(new Runnable() {
            @Override public void run() {
                if (activity instanceof MainActivity) ((MainActivity) activity).pickFile(kind);
            }
        });
    }

    @JavascriptInterface
    public void setStatusBar(final String hexColor, final boolean lightBg) {
        if (activity instanceof MainActivity) ((MainActivity) activity).setStatusBarStyle(hexColor, lightBg);
    }

    @JavascriptInterface
    public void setKeepScreenOn(final boolean on) {
        if (activity instanceof MainActivity) ((MainActivity) activity).setKeepScreenOn(on);
    }

    @JavascriptInterface
    public void toast(final String msg) {
        ui.post(new Runnable() {
            @Override public void run() {
                Toast.makeText(activity, msg, Toast.LENGTH_SHORT).show();
            }
        });
    }

    @JavascriptInterface
    public void openUrl(final String url) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            activity.startActivity(i);
        } catch (Exception ignored) {}
    }

    @JavascriptInterface
    public String base64EncodeFile(String path) {
        try {
            File f = new File(path);
            byte[] data = new byte[(int) f.length()];
            try (InputStream in = new FileInputStream(f)) {
                int off = 0, r;
                while (off < data.length && (r = in.read(data, off, data.length - off)) > 0) off += r;
            }
            return android.util.Base64.encodeToString(data, android.util.Base64.NO_WRAP);
        } catch (Exception e) {
            return "";
        }
    }

    @JavascriptInterface
    public boolean base64DecodeToFile(String b64, String path) {
        try {
            byte[] data = android.util.Base64.decode(b64, android.util.Base64.DEFAULT);
            File f = new File(path);
            File parent = f.getParentFile();
            if (parent != null && !parent.exists()) parent.mkdirs();
            try (OutputStream os = new FileOutputStream(f)) {
                os.write(data);
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }
}
