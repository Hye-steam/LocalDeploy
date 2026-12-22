package app.novelstudio;

import com.google.mlkit.common.model.DownloadConditions;
import com.google.mlkit.common.model.RemoteModelManager;
import com.google.mlkit.nl.translate.TranslateLanguage;
import com.google.mlkit.nl.translate.TranslateRemoteModel;
import com.google.mlkit.nl.translate.Translation;
import com.google.mlkit.nl.translate.Translator;
import com.google.mlkit.nl.translate.TranslatorOptions;

import org.json.JSONObject;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Google ML Kit 端侧离线英->中翻译宿主（~30MB 按需下载，毫秒级秒翻、永不 429）。
 * 通过 Gradle 依赖 com.google.mlkit:translate:17.0.3 自动引入，无需手动塞 .so。
 * v0.3.2：逐行保留换行与缩进，保护 Markdown 表格分隔符与纯数字单元格。
 */
public class TranslatorHost {
    public interface Callback {
        void onResult(String json);
    }

    private static final Pattern LIST_PREFIX = Pattern.compile("^(\\s*(?:[-*•]|\\d+[.)])\\s+)(.*)$");
    private static final Pattern TABLE_SEP = Pattern.compile("^[\\s|:-]+$");
    private static final Pattern HAS_ALPHA = Pattern.compile("[A-Za-z]{2,}");

    private static volatile Translator translator = null;
    private static volatile boolean modelReady = false;
    private static volatile boolean downloading = false;
    private static volatile String lastError = "";

    private static synchronized Translator getTranslator() {
        if (translator == null) {
            TranslatorOptions options = new TranslatorOptions.Builder()
                .setSourceLanguage(TranslateLanguage.ENGLISH)
                .setTargetLanguage(TranslateLanguage.CHINESE)
                .build();
            translator = Translation.getClient(options);
        }
        return translator;
    }

    public static void refreshModelStatus(final Callback cb) {
        try {
            TranslateRemoteModel zhModel = new TranslateRemoteModel.Builder(TranslateLanguage.CHINESE).build();
            RemoteModelManager.getInstance().isModelDownloaded(zhModel)
                .addOnSuccessListener(downloaded -> {
                    modelReady = Boolean.TRUE.equals(downloaded);
                    if (cb != null) cb.onResult(statusJson());
                })
                .addOnFailureListener(e -> {
                    lastError = e.getMessage() == null ? "检查离线包状态失败" : e.getMessage();
                    if (cb != null) cb.onResult(statusJson());
                });
        } catch (Throwable t) {
            lastError = t.getMessage() == null ? "ML Kit 初始化失败" : t.getMessage();
            if (cb != null) cb.onResult(statusJson());
        }
    }

    public static String statusJson() {
        JSONObject j = new JSONObject();
        try {
            j.put("available", true);
            j.put("ready", modelReady);
            j.put("downloading", downloading);
            j.put("sizeHint", "~30MB");
            j.put("lastError", lastError);
        } catch (Exception ignored) {}
        return j.toString();
    }

    public static void downloadModel(final Callback cb) {
        if (downloading) {
            if (cb != null) cb.onResult(statusJson());
            return;
        }
        downloading = true;
        lastError = "";
        try {
            DownloadConditions conditions = new DownloadConditions.Builder().build();
            getTranslator().downloadModelIfNeeded(conditions)
                .addOnSuccessListener(unused -> {
                    downloading = false;
                    modelReady = true;
                    lastError = "";
                    if (cb != null) cb.onResult(statusJson());
                })
                .addOnFailureListener(e -> {
                    downloading = false;
                    lastError = e.getMessage() == null ? "离线翻译包下载失败" : e.getMessage();
                    if (cb != null) cb.onResult(statusJson());
                });
        } catch (Throwable t) {
            downloading = false;
            lastError = t.getMessage() == null ? "离线翻译包下载异常" : t.getMessage();
            if (cb != null) cb.onResult(statusJson());
        }
    }

    public static void translate(final String text, final Callback cb) {
        if (text == null || text.trim().isEmpty()) {
            cb.onResult(jsonResult("", "输入为空"));
            return;
        }
        try {
            DownloadConditions conditions = new DownloadConditions.Builder().build();
            Translator tr = getTranslator();
            tr.downloadModelIfNeeded(conditions)
                .addOnSuccessListener(unused -> {
                    modelReady = true;
                    String[] lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n", -1);
                    String[] outLines = new String[lines.length];
                    translateLineAt(tr, lines, outLines, 0, cb);
                })
                .addOnFailureListener(e -> {
                    String msg = e.getMessage() == null ? "离线翻译包未就绪" : e.getMessage();
                    lastError = msg;
                    cb.onResult(jsonResult("", msg));
                });
        } catch (Throwable t) {
            String msg = t.getMessage() == null ? "ML Kit 翻译异常" : t.getMessage();
            lastError = msg;
            cb.onResult(jsonResult("", msg));
        }
    }

    private static void translateLineAt(final Translator tr, final String[] lines, final String[] outLines,
                                        final int idx, final Callback cb) {
        if (idx >= lines.length) {
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < outLines.length; i++) {
                if (i > 0) sb.append('\n');
                sb.append(outLines[i] == null ? "" : outLines[i]);
            }
            lastError = "";
            cb.onResult(jsonResult(sb.toString(), null));
            return;
        }
        final String line = lines[idx];
        final String trimmed = line.trim();
        // 空行、纯表格分隔线或不含英文词的行原样保留
        if (trimmed.isEmpty() || (trimmed.contains("|") && TABLE_SEP.matcher(trimmed).matches()) || !HAS_ALPHA.matcher(trimmed).find()) {
            outLines[idx] = line;
            translateLineAt(tr, lines, outLines, idx + 1, cb);
            return;
        }
        // Markdown 表格行：保留管道符，仅翻译含英文的单元格
        if (trimmed.contains("|") && countChar(trimmed, '|') >= 2) {
            String[] cells = line.split("\\|", -1);
            translateCellsAt(tr, cells, 0, () -> {
                StringBuilder row = new StringBuilder();
                for (int c = 0; c < cells.length; c++) {
                    if (c > 0) row.append(" | ");
                    row.append(cells[c].trim());
                }
                outLines[idx] = row.toString();
                translateLineAt(tr, lines, outLines, idx + 1, cb);
            });
            return;
        }
        // 普通行 / 列表行：保留缩进与列表符号
        Matcher m = LIST_PREFIX.matcher(line);
        final String prefix;
        final String body;
        if (m.matches()) {
            prefix = m.group(1);
            body = m.group(2);
        } else {
            int lead = 0;
            while (lead < line.length() && (line.charAt(lead) == ' ' || line.charAt(lead) == '\t')) lead++;
            prefix = line.substring(0, lead);
            body = line.substring(lead);
        }
        if (body.trim().isEmpty() || !HAS_ALPHA.matcher(body).find()) {
            outLines[idx] = line;
            translateLineAt(tr, lines, outLines, idx + 1, cb);
            return;
        }
        tr.translate(body)
            .addOnSuccessListener(zh -> {
                outLines[idx] = prefix + (zh == null ? body : zh.trim());
                translateLineAt(tr, lines, outLines, idx + 1, cb);
            })
            .addOnFailureListener(e -> {
                outLines[idx] = line;
                translateLineAt(tr, lines, outLines, idx + 1, cb);
            });
    }

    private static void translateCellsAt(final Translator tr, final String[] cells, final int cIdx, final Runnable done) {
        if (cIdx >= cells.length) {
            done.run();
            return;
        }
        String raw = cells[cIdx].trim();
        if (raw.isEmpty() || !HAS_ALPHA.matcher(raw).find() || TABLE_SEP.matcher(raw).matches()) {
            cells[cIdx] = raw;
            translateCellsAt(tr, cells, cIdx + 1, done);
            return;
        }
        tr.translate(raw)
            .addOnSuccessListener(zh -> {
                cells[cIdx] = (zh == null || zh.trim().isEmpty()) ? raw : zh.trim();
                translateCellsAt(tr, cells, cIdx + 1, done);
            })
            .addOnFailureListener(e -> {
                cells[cIdx] = raw;
                translateCellsAt(tr, cells, cIdx + 1, done);
            });
    }

    private static int countChar(String s, char ch) {
        int n = 0;
        for (int i = 0; i < s.length(); i++) {
            if (s.charAt(i) == ch) n++;
        }
        return n;
    }

    private static String jsonResult(String text, String err) {
        JSONObject j = new JSONObject();
        try {
            if (err != null && !err.isEmpty()) {
                j.put("error", err);
            } else {
                j.put("text", text == null ? "" : text);
                j.put("engine", "mlkit");
            }
        } catch (Exception ignored) {}
        return j.toString();
    }
}
