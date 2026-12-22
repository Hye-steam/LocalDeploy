package app.novelstudio;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.DialogInterface;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.text.InputType;
import android.graphics.Color;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

public class MainActivity extends Activity {
    public static WebView webView;
    public static ValueCallback<Uri> pendingPick;
    public static final int REQ_PICK = 7301;
    public static final int REQ_PICK_FILE = 7302;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsPrompt(WebView view, String url, String message, String defaultValue, final JsPromptResult result) {
                final EditText input = new EditText(MainActivity.this);
                input.setInputType(InputType.TYPE_CLASS_TEXT);
                input.setSingleLine(true);
                if (defaultValue != null) input.setText(defaultValue);
                input.setSelection(input.getText().length());
                FrameLayout wrap = new FrameLayout(MainActivity.this);
                int pad = (int) (16 * getResources().getDisplayMetrics().density);
                wrap.setPadding(pad, pad / 2, pad, 0);
                wrap.addView(input);
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle(message)
                        .setView(wrap)
                        .setPositiveButton("确定", new DialogInterface.OnClickListener() {
                            @Override public void onClick(DialogInterface d, int which) {
                                result.confirm(input.getText().toString());
                            }
                        })
                        .setNegativeButton("取消", new DialogInterface.OnClickListener() {
                            @Override public void onClick(DialogInterface d, int which) {
                                result.cancel();
                            }
                        })
                        .setOnCancelListener(new DialogInterface.OnCancelListener() {
                            @Override public void onCancel(DialogInterface d) { result.cancel(); }
                        })
                        .show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle(message)
                        .setPositiveButton("确定", new DialogInterface.OnClickListener() {
                            @Override public void onClick(DialogInterface d, int which) { result.confirm(); }
                        })
                        .setNegativeButton("取消", new DialogInterface.OnClickListener() {
                            @Override public void onClick(DialogInterface d, int which) { result.cancel(); }
                        })
                        .setOnCancelListener(new DialogInterface.OnCancelListener() {
                            @Override public void onCancel(DialogInterface d) { result.cancel(); }
                        })
                        .show();
                return true;
            }
        });
        webView.setWebViewClient(new WebViewClient());
        webView.addJavascriptInterface(new NativeBridge(this), "Native");
        setContentView(webView);
        webView.loadUrl("file:///android_asset/web/index.html");

        // Android 11+ 需要「所有文件访问权限」才能读写 /sdcard/Download/NovelStudio
        if (Build.VERSION.SDK_INT >= 30 && !Environment.isExternalStorageManager()) {
            try {
                Intent i = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION);
                i.setData(Uri.parse("package:" + getPackageName()));
                startActivity(i);
            } catch (Exception ignored) {}
        }
    }

    @Override
    protected void onDestroy() {
        EngineHost.stop();
        KengineHost.stop();
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript("window.__onBack ? window.__onBack() : false", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                if (!"true".equals(value)) {
                    finish();
                }
            }
        });
    }

    /** 随当前题材主题同步更新系统状态栏与导航栏颜色及图标深浅 */
    public void setStatusBarStyle(final String hexColor, final boolean lightBg) {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                try {
                    Window w = getWindow();
                    w.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
                    int c = Color.parseColor(hexColor);
                    w.setStatusBarColor(c);
                    w.setNavigationBarColor(c);
                    View decor = w.getDecorView();
                    int flags = decor.getSystemUiVisibility();
                    if (Build.VERSION.SDK_INT >= 23) {
                        if (lightBg) flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                        else flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                    }
                    if (Build.VERSION.SDK_INT >= 26) {
                        if (lightBg) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                        else flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    }
                    decor.setSystemUiVisibility(flags);
                } catch (Exception ignored) {}
            }
        });
    }

    /** 生图期间保持亮屏，防止锁屏后 Android 将进程切到小核导致 NPU/推理变慢 */
    public void setKeepScreenOn(final boolean on) {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                if (on) {
                    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            }
        });
    }

    /** 让 JS 用系统文件选择器选一个目录；结果通过 __nsPicked 回传 */
    public void pickDirectory(final String kind) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        pendingPick = new ValueCallback<Uri>() {
            @Override public void onReceiveValue(Uri uri) {
                pendingPick = null;
                String path = "";
                if (uri != null) {
                    try {
                        getContentResolver().takePersistableUriPermission(uri,
                                Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                    } catch (Exception ignored) {}
                    path = uri.getLastPathSegment();
                    if (path != null && path.contains(":")) {
                        try {
                            String[] parts = path.split(":");
                            String vol = parts[0];
                            String rel = parts.length > 1 ? java.net.URLDecoder.decode(parts[1], "UTF-8") : "";
                            String base = "primary".equals(vol)
                                    ? Environment.getExternalStorageDirectory().getAbsolutePath()
                                    : "/storage/" + vol;
                            path = rel.isEmpty() ? base : (base + "/" + rel);
                        } catch (Exception e) {
                            path = "";
                        }
                    }
                }
                final String p = path;
                if (webView != null) {
                    webView.evaluateJavascript("window.__nsPicked && window.__nsPicked(" +
                            JSONObject.quote(kind) + "," + JSONObject.quote(p) + ")", null);
                }
            }
        };
        try { startActivityForResult(i, REQ_PICK); }
        catch (ActivityNotFoundException e) {
            if (pendingPick != null) pendingPick.onReceiveValue(null);
        }
    }

    /** 让 JS 选择单个 TXT / MD 小说文件，复制到缓存并返回 {"name","path"}，兼容所有 Android 11+ 文件管理器 */
    public void pickFile(final String kind) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        if (!"gguf".equals(kind)) {
            i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"text/plain", "text/markdown", "application/octet-stream"});
        }
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        pendingPick = new ValueCallback<Uri>() {
            @Override public void onReceiveValue(Uri uri) {
                pendingPick = null;
                JSONObject res = new JSONObject();
                if (uri != null) {
                    try {
                        String displayName = queryDisplayName(uri);
                        if ("gguf".equals(kind)) {
                            if (displayName == null || displayName.trim().isEmpty()) {
                                displayName = "model.gguf";
                            }
                            String realPath = resolveDocumentPath(uri);
                            if (realPath != null && new File(realPath).exists()) {
                                File mf = new File(realPath);
                                res.put("name", displayName);
                                res.put("path", mf.getAbsolutePath());
                                res.put("size", mf.length());
                            } else {
                                res.put("name", displayName);
                                res.put("error", "无法解析该文件的真实磁盘路径，请从内部存储（如 Download / NovelStudio）直接选择 .gguf 文件");
                            }
                        } else {
                            if (displayName == null || displayName.trim().isEmpty()) {
                                displayName = "导入小说.txt";
                            }
                        File cacheDir = new File(getCacheDir(), "imports");
                        if (!cacheDir.exists()) cacheDir.mkdirs();
                        String safe = displayName.replaceAll("[\\\\/:*?\"<>|]", "_");
                        File out = new File(cacheDir, System.currentTimeMillis() + "_" + safe);
                        try (InputStream in = getContentResolver().openInputStream(uri);
                             OutputStream os = new FileOutputStream(out)) {
                            if (in != null) {
                                byte[] buf = new byte[65536];
                                int r;
                                while ((r = in.read(buf)) > 0) os.write(buf, 0, r);
                            }
                        }
                            res.put("name", displayName);
                            res.put("path", out.getAbsolutePath());
                        }
                    } catch (Exception e) {
                        try { res.put("error", e.getMessage()); } catch (Exception ignored) {}
                    }
                }
                final String json = res.toString();
                if (webView != null) {
                    webView.evaluateJavascript("window.__nsPickedFile && window.__nsPickedFile(" +
                            JSONObject.quote(kind) + "," + JSONObject.quote(json) + ")", null);
                }
            }
        };
        try { startActivityForResult(i, REQ_PICK_FILE); }
        catch (ActivityNotFoundException e) {
            if (pendingPick != null) pendingPick.onReceiveValue(null);
        }
    }

    private String queryDisplayName(Uri uri) {
        Cursor c = null;
        try {
            c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null);
            if (c != null && c.moveToFirst()) {
                int idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) return c.getString(idx);
            }
        } catch (Exception ignored) {
        } finally {
            if (c != null) c.close();
        }
        String last = uri.getLastPathSegment();
        if (last != null) {
            int slash = last.lastIndexOf('/');
            return slash >= 0 ? last.substring(slash + 1) : last;
        }
        return null;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if ((requestCode == REQ_PICK || requestCode == REQ_PICK_FILE) && pendingPick != null) {
            pendingPick.onReceiveValue(resultCode == RESULT_OK && data != null ? data.getData() : null);
        }
    }

    private String resolveDocumentPath(Uri uri) {
        if (uri == null) return null;
        try {
            if ("file".equalsIgnoreCase(uri.getScheme())) {
                return uri.getPath();
            }
            if (android.provider.DocumentsContract.isDocumentUri(this, uri)) {
                String docId = android.provider.DocumentsContract.getDocumentId(uri);
                String auth = uri.getAuthority();
                if ("com.android.externalstorage.documents".equals(auth) && docId != null) {
                    String[] parts = docId.split(":", 2);
                    if (parts.length == 2 && "primary".equalsIgnoreCase(parts[0])) {
                        return android.os.Environment.getExternalStorageDirectory().getAbsolutePath() + "/" + parts[1];
                    }
                } else if ("com.android.providers.downloads.documents".equals(auth) && docId != null) {
                    if (docId.startsWith("raw:")) return docId.substring(4);
                    if (docId.startsWith("msf:")) return null;
                }
            }
        } catch (Throwable ignored) {}
        return null;
    }
}
