package app.novelstudio;

import android.content.Context;
import android.content.res.AssetManager;
import android.os.Handler;
import android.os.Looper;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/**
 * Local Dream 引擎宿主：把 assets/qnnlibs 释放到私有目录，
 * 用与 BackendService.kt 相同的方式把 libstable_diffusion_core.so 作为可执行文件拉起。
 * 支持强杀兜底与闲置 10 分钟自动卸载。
 */
public class EngineHost {
    public static final String EXECUTABLE = "libstable_diffusion_core.so";
    public static final String RUNTIME_DIR = "runtime_libs";
    private static final String RUNTIME_STAMP = ".ns_runtime_stamp_v1";
    private static final long IDLE_TIMEOUT_MS = 10L * 60L * 1000L; // 10 分钟闲置自动卸载

    private static Process process;
    private static String currentType = "";
    private static String currentModelDir = "";
    private static int currentPort = 8081;
    private static boolean autoUnloadEnabled = true;
    private static final StringBuilder logBuffer = new StringBuilder();
    private static Thread drainThread;

    private static final Handler idleHandler = new Handler(Looper.getMainLooper());
    private static final Runnable idleUnloadTask = new Runnable() {
        @Override public void run() {
            if (autoUnloadEnabled && isRunning()) {
                appendLog("引擎闲置超过 10 分钟，自动卸载释放内存");
                stop();
            }
        }
    };

    public static synchronized void touchActivity() {
        idleHandler.removeCallbacks(idleUnloadTask);
        if (autoUnloadEnabled && isRunning()) {
            idleHandler.postDelayed(idleUnloadTask, IDLE_TIMEOUT_MS);
        }
    }

    public static synchronized void setAutoUnload(boolean enabled) {
        autoUnloadEnabled = enabled;
        idleHandler.removeCallbacks(idleUnloadTask);
        if (enabled && isRunning()) {
            idleHandler.postDelayed(idleUnloadTask, IDLE_TIMEOUT_MS);
        }
    }

    public static File runtimeDir(Context ctx) {
        return new File(ctx.getFilesDir(), RUNTIME_DIR);
    }

    /** 首次启动时把 QNN 运行库从 assets 释放到 filesDir/runtime_libs */
    public static synchronized boolean ensureRuntime(Context ctx) {
        File dir = runtimeDir(ctx);
        File stamp = new File(dir, RUNTIME_STAMP);
        if (stamp.exists() && stamp.length() > 0) return true;
        if (dir.exists()) deleteTree(dir);
        if (!dir.mkdirs()) return false;
        try {
            AssetManager am = ctx.getAssets();
            String[] names = am.list("qnnlibs");
            if (names == null || names.length == 0) return false;
            byte[] buf = new byte[1024 * 1024];
            for (String n : names) {
                try (InputStream in = am.open("qnnlibs/" + n);
                     OutputStream os = new FileOutputStream(new File(dir, n))) {
                    int r;
                    while ((r = in.read(buf)) > 0) os.write(buf, 0, r);
                }
            }
            try (FileOutputStream fs = new FileOutputStream(stamp)) {
                fs.write("qnn_runtime".getBytes(StandardCharsets.UTF_8));
            }
            return true;
        } catch (Exception e) {
            appendLog("释放 QNN 运行库失败: " + e.getMessage());
            return false;
        }
    }

    private static synchronized void appendLog(String s) {
        logBuffer.append(s).append('\n');
        if (logBuffer.length() > 12000) {
            logBuffer.delete(0, logBuffer.length() - 8000);
        }
    }

    private static void deleteTree(File f) {
        if (!f.exists()) return;
        if (f.isDirectory()) {
            File[] list = f.listFiles();
            if (list != null) for (File c : list) deleteTree(c);
        }
        f.delete();
    }

    public static synchronized String getLog() {
        return logBuffer.toString();
    }

    public static synchronized boolean isRunning() {
        if (process == null) return false;
        try {
            return process.isAlive();
        } catch (Throwable t) {
            return false;
        }
    }

    public static synchronized String statusJson() {
        StringBuilder sb = new StringBuilder();
        sb.append("{\"running\":").append(isRunning());
        sb.append(",\"port\":").append(currentPort);
        sb.append(",\"type\":\"").append(esc(currentType)).append("\"");
        sb.append(",\"modelDir\":\"").append(esc(currentModelDir)).append("\"");
        sb.append(",\"autoUnload\":").append(autoUnloadEnabled);
        sb.append(",\"log\":\"").append(esc(getLog())).append("\"");
        sb.append("}");
        return sb.toString();
    }

    private static String esc(String s) {
        if (s == null) return "";
        return s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n").replace("\r", "");
    }

    public static synchronized boolean start(Context ctx, String modelDir, String type, int port, boolean lowram) {
        if (isRunning()) stop();
        File nativeDir = new File(ctx.getApplicationInfo().nativeLibraryDir);
        File bin = new File(nativeDir, EXECUTABLE);
        if (!bin.exists()) {
            appendLog("找不到引擎可执行文件: " + bin.getAbsolutePath());
            return false;
        }
        if (modelDir == null || modelDir.isEmpty() || !new File(modelDir).isDirectory()) {
            appendLog("模型目录不存在: " + modelDir);
            return false;
        }
        boolean needsQnn = !"sd15cpu".equals(type) && !"sdxlmnn".equals(type);
        File rdir = runtimeDir(ctx);
        if (needsQnn) {
            if (!ensureRuntime(ctx)) {
                appendLog("QNN 运行库未就绪");
                return false;
            }
        }
        List<String> cmd = new ArrayList<>();
        cmd.add(bin.getAbsolutePath());
        cmd.add("--type"); cmd.add(type);
        cmd.add("--model_dir"); cmd.add(modelDir);
        cmd.add("--port"); cmd.add(String.valueOf(port));
        if (needsQnn) {
            cmd.add("--lib_dir"); cmd.add(rdir.getAbsolutePath());
        }
        if (lowram && "sdxl".equals(type)) {
            cmd.add("--lowram");
        }
        try {
            ProcessBuilder pb = new ProcessBuilder(cmd);
            pb.directory(nativeDir);
            pb.redirectErrorStream(true);
            Map<String, String> env = pb.environment();
            String libPath = rdir.getAbsolutePath() + ":/system/lib64:/vendor/lib64:/vendor/lib64/egl";
            env.put("LD_LIBRARY_PATH", libPath);
            env.put("DSP_LIBRARY_PATH", rdir.getAbsolutePath());
            appendLog("启动: " + String.join(" ", cmd));
            final Process p = pb.start();
            process = p;
            currentType = type;
            currentModelDir = modelDir;
            currentPort = port;
            touchActivity();
            drainThread = new Thread(new Runnable() {
                @Override public void run() {
                    try (BufferedReader br = new BufferedReader(
                            new InputStreamReader(p.getInputStream(), StandardCharsets.UTF_8))) {
                        String line;
                        while ((line = br.readLine()) != null) appendLog(line);
                    } catch (Exception ignored) {}
                }
            }, "engine-drain");
            drainThread.setDaemon(true);
            drainThread.start();
            return true;
        } catch (Exception e) {
            appendLog("启动失败: " + e.getMessage());
            return false;
        }
    }

    public static synchronized void stop() {
        idleHandler.removeCallbacks(idleUnloadTask);
        if (process != null) {
            Process p = process;
            process = null;
            try {
                p.destroy();
                if (!p.waitFor(1500, TimeUnit.MILLISECONDS)) {
                    p.destroyForcibly();
                }
            } catch (Exception ignored) {
                try { p.destroyForcibly(); } catch (Exception ignored2) {}
            }
        }
        currentType = "";
        currentModelDir = "";
    }
}
