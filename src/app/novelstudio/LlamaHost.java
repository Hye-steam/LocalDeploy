package app.novelstudio;

import android.app.ActivityManager;
import android.content.Context;
import android.os.Build;

import org.json.JSONObject;

import java.io.File;

/**
 * 内置 llama.cpp 原生推理宿主（零外部 HTTP 服务依赖）。
 * - 不打包任何模型文件，也不猜测固定路径，由用户在设置页通过系统文件选择器指定手机上现有的 .gguf 文件。
 * - 将编译好的 libllama_jni.so（可选依赖 libllama.so / libggml.so）放入 lib/arm64-v8a/ 后即可进程内加载推理。
 * - 若尚未放入 .so，本类安全降级并给出清晰的部署提示，不影响 App 启动与其他引擎运行。
 */
public class LlamaHost {
    private static volatile boolean libAvailable = false;
    private static volatile boolean loaded = false;
    private static volatile String activeModelPath = "";
    private static volatile String activeModelName = "";
    private static volatile long activeModelSize = 0L;
    private static volatile int activeThreads = 6;
    private static volatile int activeCtx = 4096;
    private static volatile int activeBatch = 512;
    private static volatile int activeGpuLayers = 0;
    private static volatile int activeUbatch = 512;
    private static volatile boolean activeUseMmap = false;
    private static volatile boolean activeUseMlock = false;
    private static volatile boolean activeUseRepack = false;
    /** 设置页「自动卸载/加载」：App 进后台时由 MainActivity.onStop 卸载模型 */
    public static volatile boolean autoRelease = false;
    private static volatile double activeTemp = 0.7;
    private static volatile int activeMaxTokens = 1024;
    private static volatile String lastError = "";
    private static final StringBuilder logBuf = new StringBuilder();
    public static volatile java.util.function.Consumer<String> tokenListener = null;
    public static void onNativeToken(String piece) {
        java.util.function.Consumer<String> l = tokenListener;
        if (l != null && piece != null && !piece.isEmpty()) { try { l.accept(piece); } catch (Throwable ignored) {} }
    }

    static {
        try {
            // Optional split shared libs if built with BUILD_SHARED_LIBS=ON
            try { System.loadLibrary("ggml-base"); } catch (Throwable ignored) {}
            try { System.loadLibrary("ggml-cpu"); } catch (Throwable ignored) {}
            try { System.loadLibrary("ggml"); } catch (Throwable ignored) {}
            try { System.loadLibrary("llama"); } catch (Throwable ignored) {}
            System.loadLibrary("llama_jni");
            libAvailable = true;
            appendLog("[llama.cpp] libllama_jni.so 加载成功");
        } catch (Throwable t) {
            libAvailable = false;
            lastError = "未检测到 libllama_jni.so（请将编译产物放入 lib/arm64-v8a/ 后重新打包）";
            appendLog("[llama.cpp] " + lastError);
        }
    }

    private static native int nativeLoadModel(String modelPath, int nCtx, int nThreads, int nBatch, int nGpuLayers,
            int nUbatch, boolean useMmap, boolean useMlock, boolean useRepack);
    private static native void nativeUnloadModel();
    private static native String nativeCompleteJson(String requestJson);

    private static synchronized void appendLog(String line) {
        if (logBuf.length() > 16000) logBuf.delete(0, 6000);
        logBuf.append(line).append('\n');
    }

    public static synchronized String getLog() {
        return logBuf.toString();
    }

    /** 根据当前手机 CPU 核数与内存自动计算推荐默认参数 */
    public static JSONObject recommendedDefaults(Context ctx) {
        JSONObject rec = new JSONObject();
        int cores = Math.max(2, Runtime.getRuntime().availableProcessors());
        int threads = cores >= 8 ? 6 : Math.max(2, cores - 2);
        int ctxSize = 4096;
        int batchSize = 512;
        long totalMB = 0L;
        try {
            if (ctx != null) {
                ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
                if (am != null) {
                    ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
                    am.getMemoryInfo(mi);
                    totalMB = mi.totalMem / (1024L * 1024L);
                }
            }
        } catch (Throwable ignored) {}
        if (totalMB > 0 && totalMB < 7000) {
            ctxSize = 2048;
            batchSize = 256;
        } else if (totalMB >= 14000) {
            ctxSize = 4096;
            batchSize = 512;
        }
        try {
            rec.put("threads", threads);
            rec.put("ctxSize", ctxSize);
            rec.put("batchSize", batchSize);
            rec.put("gpuLayers", 0);
            rec.put("temperature", 0.7);
            rec.put("maxTokens", 1024);
            String soc = (Build.VERSION.SDK_INT >= 31 ? Build.SOC_MODEL : Build.HARDWARE);
            rec.put("totalMB", totalMB);
            rec.put("cores", cores);
            rec.put("deviceHint", cores + " 核" + (totalMB > 0 ? (" · " + Math.round(totalMB / 1024.0) + "GB 内存") : "") + (soc != null && !soc.isEmpty() ? (" · " + soc) : ""));
        } catch (Exception ignored) {}
        return rec;
    }

    public static synchronized boolean start(Context ctx, String modelPath, String optsJson) {
        String p = modelPath == null ? "" : modelPath.trim();
        if (p.isEmpty()) {
            lastError = "请先选择手机上现有的 .gguf 模型文件";
            appendLog("[llama.cpp] " + lastError);
            return false;
        }
        File f = new File(p);
        if (!f.exists() || !f.isFile()) {
            lastError = "找不到模型文件：" + p;
            appendLog("[llama.cpp] " + lastError);
            return false;
        }
        activeModelPath = f.getAbsolutePath();
        activeModelName = f.getName();
        activeModelSize = f.length();

        JSONObject rec = recommendedDefaults(ctx);
        activeThreads = rec.optInt("threads", 6);
        activeCtx = rec.optInt("ctxSize", 4096);
        activeBatch = rec.optInt("batchSize", 512);
        activeGpuLayers = rec.optInt("gpuLayers", 0);
        activeTemp = rec.optDouble("temperature", 0.7);
        activeMaxTokens = rec.optInt("maxTokens", 1024);

        try {
            if (optsJson != null && !optsJson.trim().isEmpty()) {
                JSONObject opts = new JSONObject(optsJson);
                if (opts.has("threads")) activeThreads = Math.max(1, opts.optInt("threads", activeThreads));
                if (opts.has("ctxSize")) activeCtx = Math.max(512, opts.optInt("ctxSize", activeCtx));
                if (opts.has("batchSize")) activeBatch = Math.max(64, opts.optInt("batchSize", activeBatch));
                if (opts.has("gpuLayers")) activeGpuLayers = Math.max(0, opts.optInt("gpuLayers", activeGpuLayers));
                if (opts.has("temperature")) activeTemp = Math.max(0.0, Math.min(2.0, opts.optDouble("temperature", activeTemp)));
                if (opts.has("maxTokens")) activeMaxTokens = Math.max(64, opts.optInt("maxTokens", activeMaxTokens));
                if (opts.has("ubatchSize")) activeUbatch = Math.max(64, opts.optInt("ubatchSize", activeUbatch));
                if (opts.has("useMmap")) activeUseMmap = opts.optBoolean("useMmap", activeUseMmap);
                if (opts.has("useMlock")) activeUseMlock = opts.optBoolean("useMlock", activeUseMlock);
                if (opts.has("useRepack")) activeUseRepack = opts.optBoolean("useRepack", activeUseRepack);
            }
        } catch (Exception ignored) {}

        if (!libAvailable) {
            lastError = "未检测到 libllama_jni.so（请将 native/ 目录编出的 .so 放入 lib/arm64-v8a/ 后重新打包）";
            appendLog("[llama.cpp] " + lastError);
            return false;
        }
        try {
            appendLog("[llama.cpp] 加载模型：" + activeModelName + " | ctx=" + activeCtx + " threads=" + activeThreads + " batch=" + activeBatch + " ubatch=" + activeUbatch + " ngl=" + activeGpuLayers + " mmap=" + activeUseMmap + " mlock=" + activeUseMlock + " repack=" + activeUseRepack);
            int rc = nativeLoadModel(activeModelPath, activeCtx, activeThreads, activeBatch, activeGpuLayers,
                    activeUbatch, activeUseMmap, activeUseMlock, activeUseRepack);
            if (rc == 0) {
                loaded = true;
                lastError = "";
                appendLog("[llama.cpp] 模型加载完成，可直接本地推理");
                return true;
            }
            loaded = false;
            lastError = "nativeLoadModel 返回错误码 " + rc;
            appendLog("[llama.cpp] 加载失败：" + lastError);
            return false;
        } catch (UnsatisfiedLinkError e) {
            loaded = false;
            lastError = "JNI 符号未导出：" + e.getMessage();
            appendLog("[llama.cpp] " + lastError);
            return false;
        } catch (Throwable t) {
            loaded = false;
            lastError = "加载异常：" + t.getMessage();
            appendLog("[llama.cpp] " + lastError);
            return false;
        }
    }

    public static synchronized void stop() {
        if (loaded && libAvailable) {
            try { nativeUnloadModel(); } catch (Throwable ignored) {}
        }
        loaded = false;
        appendLog("[llama.cpp] 已卸载模型并释放内存");
    }

    public static synchronized String complete(String reqJson) {
        try {
            if (!libAvailable) {
                return errorJson("未检测到 libllama_jni.so，请先部署 llama.cpp 原生库");
            }
            if (!loaded) {
                return errorJson("内置 llama.cpp 尚未加载模型，请先在「模型与引擎 → 文本模型」选择 .gguf 并点击加载");
            }
            String out = nativeCompleteJson(reqJson == null ? "{}" : reqJson);
            return (out == null || out.isEmpty()) ? errorJson("推理返回空结果") : out;
        } catch (Throwable t) {
            return errorJson("推理异常：" + t.getMessage());
        }
    }

    public static String statusJson(Context ctx) {
        JSONObject j = new JSONObject();
        try {
            j.put("libAvailable", libAvailable);
            j.put("running", loaded);
            j.put("modelPath", activeModelPath);
            j.put("modelName", activeModelName);
            j.put("modelSize", activeModelSize);
            j.put("threads", activeThreads);
            j.put("ctxSize", activeCtx);
            j.put("batchSize", activeBatch);
            j.put("gpuLayers", activeGpuLayers);
            j.put("ubatchSize", activeUbatch);
            j.put("useMmap", activeUseMmap);
            j.put("useMlock", activeUseMlock);
            j.put("useRepack", activeUseRepack);
            j.put("temperature", activeTemp);
            j.put("maxTokens", activeMaxTokens);
            j.put("lastError", lastError);
            j.put("log", getLog());
            j.put("recommended", recommendedDefaults(ctx));
        } catch (Exception ignored) {}
        return j.toString();
    }

    public static void stopGeneration() { try { if (libAvailable) nativeStop(); } catch (Throwable ignored) {} }
    private static native void nativeStop();
    public static boolean isLoaded() { return loaded; }
    public static String modelName() { return activeModelName; }

    private static String errorJson(String msg) {
        JSONObject j = new JSONObject();
        try { j.put("error", msg); } catch (Exception ignored) {}
        return j.toString();
    }
}
