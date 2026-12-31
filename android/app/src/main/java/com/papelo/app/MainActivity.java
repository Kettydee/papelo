package com.papelo.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.content.UriPermission;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Color;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/** A thin shell: the app itself lives in assets/www, this class gives it access to the files you pick. */
public class MainActivity extends Activity {
    private static final String HOST = "app.local";
    private static final int PICK = 1, SAVE = 2, CAMERA = 3;
    private static final Set<String> DOCS = new HashSet<>(Arrays.asList("pdf", "doc", "docx", "docm", "dot", "dotx", "xls", "xlsx", "xlsm", "xlsb", "ods", "csv", "tsv", "ppt", "pptx", "pptm", "pps", "ppsx", "odt", "odp", "rtf", "txt", "md", "html", "htm", "json", "xml", "epub", "zip", "rar", "7z", "tar", "gz"));

    private WebView web;
    private final Map<String, Uri> files = new ConcurrentHashMap<>();
    private String waiting;                 // callback id of the picker that is open
    private File toSave;                    // finished temp file waiting for a "save as" location
    private File photo;                     // where the camera app puts the picture
    private Uri fromOutside;                // file another app asked Papelo to open
    private boolean ready;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        clearTemp();
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        web.setWebViewClient(new Client());
        web.addJavascriptInterface(new Host(), "PapeloHost");
        setContentView(web);
        if (state == null) take(getIntent());
        web.loadUrl("https://" + HOST + "/");
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        take(intent);
        if (ready) deliver();
    }

    @SuppressWarnings("deprecation")
    private void take(Intent i) {
        if (i == null) return;
        Uri u = null;
        if (Intent.ACTION_VIEW.equals(i.getAction())) u = i.getData();
        else if (Intent.ACTION_SEND.equals(i.getAction())) u = i.getParcelableExtra(Intent.EXTRA_STREAM);
        if (u != null && "content".equals(u.getScheme())) fromOutside = u;
    }

    private void deliver() {
        if (fromOutside == null) return;
        Uri u = fromOutside;
        fromOutside = null;
        JSONObject o = info(u);
        if (o != null) js("__papelo.opened(" + o + ")");
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (ready) js("__papelo.back()"); else super.onBackPressed();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (ready) js("__papelo.access()");
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    @Override
    public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        if (ready) js("__papelo.night(" + isNight(c) + ")");
    }

    private static boolean isNight(Configuration c) {
        return (c.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    private void js(String code) {
        runOnUiThread(() -> web.evaluateJavascript(code, null));
    }

    private void answer(String id, Object value) {
        js("__papelo.done(" + JSONObject.quote(id) + "," + value + ")");
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        String id = waiting;
        waiting = null;
        if (id == null) return;
        if (code == PICK) {
            JSONArray out = new JSONArray();
            if (result == RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                int n = clip == null ? 1 : clip.getItemCount();
                for (int i = 0; i < n; i++) {
                    Uri u = clip == null ? data.getData() : clip.getItemAt(i).getUri();
                    if (u == null) continue;
                    keep(u);
                    JSONObject o = info(u);
                    if (o != null) out.put(o);
                }
            }
            answer(id, out);
        } else if (code == CAMERA) {
            File p = photo;
            photo = null;
            answer(id, result == RESULT_OK && p != null && p.length() > 0 ? info(SharedFiles.uri(p)) : null);
        } else if (code == SAVE) {
            File f = toSave;
            toSave = null;
            Uri u = result == RESULT_OK && data != null ? data.getData() : null;
            if (u == null || f == null) {
                if (f != null) f.delete();
                answer(id, null);
                return;
            }
            new Thread(() -> {
                boolean ok = copy(f, u);
                keep(u);
                answer(id, ok ? info(u) : null);
                if (!ok) runOnUiThread(() -> android.widget.Toast.makeText(this, R.string.save_failed, android.widget.Toast.LENGTH_LONG).show());
            }).start();
        }
    }

    /** Remembers access so the file can be reopened from the Recent list. */
    private void keep(Uri u) {
        int rw = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
        try {
            List<UriPermission> held = getContentResolver().getPersistedUriPermissions();
            if (held.size() > 100) {            // Android caps this list, so let the oldest go
                UriPermission old = held.get(0);
                for (UriPermission p : held) if (p.getPersistedTime() < old.getPersistedTime()) old = p;
                getContentResolver().releasePersistableUriPermission(old.getUri(), rw);
            }
        } catch (SecurityException ignored) { }
        try {
            getContentResolver().takePersistableUriPermission(u, rw);
        } catch (SecurityException e) {
            try {
                getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (SecurityException ignored) { }
        }
    }

    /** Name, size and a one-off token for a file, or null when it is gone. */
    private JSONObject info(Uri u) {
        String name = null;
        long size = -1;
        try (Cursor c = getContentResolver().query(u, null, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int n = c.getColumnIndex(OpenableColumns.DISPLAY_NAME), z = c.getColumnIndex(OpenableColumns.SIZE);
                if (n >= 0) name = c.getString(n);
                if (z >= 0 && !c.isNull(z)) size = c.getLong(z);
            } else if (c != null) return null;
        } catch (RuntimeException e) {
            return null;
        }
        if (name == null) name = u.getLastPathSegment();
        String token = UUID.randomUUID().toString();
        files.put(token, u);
        try {
            return new JSONObject().put("name", name == null ? "File" : name).put("uri", u.toString()).put("size", size).put("token", token);
        } catch (JSONException e) {
            return null;
        }
    }

    private boolean copy(File from, Uri to) {
        try (InputStream in = new FileInputStream(from); OutputStream out = getContentResolver().openOutputStream(to, "wt")) {
            if (out == null) return false;
            byte[] b = new byte[65536];
            for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
            out.flush();
            return true;
        } catch (IOException | RuntimeException e) {
            return false;
        } finally {
            from.delete();
        }
    }

    private File temp(String id) {
        return new File(getCacheDir(), "save-" + id);
    }

    private void clearTemp() {
        File[] old = getCacheDir().listFiles((d, n) -> n.startsWith("save-"));
        if (old != null) for (File f : old) f.delete();
        File[] shared = SharedFiles.dir(this).listFiles();
        if (shared != null) for (File f : shared) if (f.lastModified() < System.currentTimeMillis() - 86400000L) f.delete();
    }

    /** Moves a finished temp file to the folder other apps may read from. */
    private File publish(String id, String name) {
        File to = SharedFiles.create(this, name);
        return ensure(id).renameTo(to) ? to : null;
    }

    private boolean canList() {
        if (Build.VERSION.SDK_INT >= 30) return Environment.isExternalStorageManager();
        return checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
    }

    @SuppressWarnings("deprecation")
    private JSONArray documents() {
        JSONArray out = new JSONArray();
        Uri base = MediaStore.Files.getContentUri("external");
        String[] cols = {MediaStore.Files.FileColumns._ID, MediaStore.Files.FileColumns.DATA, MediaStore.Files.FileColumns.SIZE, MediaStore.Files.FileColumns.DATE_MODIFIED};
        try (Cursor c = getContentResolver().query(base, cols, null, null, MediaStore.Files.FileColumns.DATE_MODIFIED + " DESC")) {
            while (c != null && c.moveToNext() && out.length() < 20000) {
                String path = c.getString(1);
                if (path == null) continue;
                String name = path.substring(path.lastIndexOf('/') + 1);
                if (name.startsWith(".") || !DOCS.contains(name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT)) || c.getLong(2) <= 0) continue;
                String dir = new File(path).getParent();
                out.put(new JSONObject().put("name", name).put("uri", ContentUris.withAppendedId(base, c.getLong(0)).toString()).put("size", c.getLong(2)).put("at", c.getLong(3) * 1000)
                        .put("dir", dir == null ? "" : dir.replaceFirst("^/storage/emulated/\\d+/?", "Phone/").replaceFirst("/$", "")));
            }
        } catch (JSONException | RuntimeException ignored) { }
        return out;
    }

    @SuppressWarnings("deprecation")
    private File pathOf(Uri u) {
        if (!canList() || !MediaStore.AUTHORITY.equals(u.getAuthority())) return null;
        try (Cursor c = getContentResolver().query(u, new String[]{MediaStore.Files.FileColumns.DATA}, null, null, null)) {
            return c != null && c.moveToFirst() && c.getString(0) != null ? new File(c.getString(0)) : null;
        } catch (RuntimeException e) {
            return null;
        }
    }

    private void print(String name, PrintDocumentAdapter adapter) {
        PrintManager m = (PrintManager) getSystemService(Context.PRINT_SERVICE);
        if (m != null) m.print(name, adapter, new PrintAttributes.Builder().build());
    }

    /** Hands a finished PDF to the print screen as it is. */
    private static class PdfPrinter extends PrintDocumentAdapter {
        private final File file;
        private final String name;

        PdfPrinter(File file, String name) {
            this.file = file;
            this.name = name;
        }

        @Override
        public void onLayout(PrintAttributes was, PrintAttributes now, CancellationSignal stop, LayoutResultCallback done, Bundle extras) {
            done.onLayoutFinished(new PrintDocumentInfo.Builder(name).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build(), !now.equals(was));
        }

        @Override
        public void onWrite(PageRange[] pages, ParcelFileDescriptor to, CancellationSignal stop, WriteResultCallback done) {
            try (InputStream in = new FileInputStream(file); OutputStream out = new FileOutputStream(to.getFileDescriptor())) {
                byte[] b = new byte[65536];
                for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
                done.onWriteFinished(new PageRange[]{PageRange.ALL_PAGES});
            } catch (IOException e) {
                done.onWriteFailed(null);
            }
        }
    }

    /** Methods the page can call. Only bundled code runs in the page: see its Content-Security-Policy. */
    private class Host {
        @JavascriptInterface
        public void pick(String id, boolean many) {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, many)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                launch(i, PICK, id);
            });
        }

        @JavascriptInterface
        public String describe(String uri) {
            Uri u = Uri.parse(uri);
            JSONObject o = "content".equals(u.getScheme()) ? info(u) : null;
            return o == null ? "null" : o.toString();
        }

        @JavascriptInterface
        public String begin() {
            return UUID.randomUUID().toString();
        }

        @JavascriptInterface
        public boolean chunk(String id, String data) {
            try (FileOutputStream out = new FileOutputStream(temp(UUID.fromString(id).toString()), true)) {
                out.write(Base64.decode(data, Base64.NO_WRAP));
                return true;
            } catch (IOException | IllegalArgumentException e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean commit(String id, String uri) {
            Uri u = Uri.parse(uri);
            return "content".equals(u.getScheme()) && copy(ensure(id), u);
        }

        @JavascriptInterface
        public void saveAs(String wait, String id, String name, String mime) {
            runOnUiThread(() -> {
                toSave = ensure(id);
                launch(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE, name), SAVE, wait);
            });
        }

        @JavascriptInterface
        public void camera(String id) {
            runOnUiThread(() -> {
                photo = SharedFiles.create(MainActivity.this, "photo.jpg");
                Uri u = SharedFiles.uri(photo);
                Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                i.setClipData(ClipData.newRawUri("photo", u));
                launch(i, CAMERA, id);
            });
        }

        @JavascriptInterface
        public void share(String id, String name, String mime) {
            File f = publish(id, name);
            if (f == null) return;
            Uri u = SharedFiles.uri(f);
            Intent i = new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            i.setClipData(ClipData.newRawUri(name, u));
            runOnUiThread(() -> startActivity(Intent.createChooser(i, name)));
        }

        @JavascriptInterface
        public void printPdf(String id, String name) {
            File f = publish(id, name);
            if (f != null) runOnUiThread(() -> print(name, new PdfPrinter(f, name)));
        }

        @JavascriptInterface
        public void printPage(String name) {
            runOnUiThread(() -> print(name, web.createPrintDocumentAdapter(name)));
        }

        @JavascriptInterface
        public void open(String url) {
            Uri u = Uri.parse(url);
            if (!"https".equalsIgnoreCase(u.getScheme()) && !"http".equalsIgnoreCase(u.getScheme())) return;
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, u));
                } catch (ActivityNotFoundException ignored) { }
            });
        }

        @JavascriptInterface
        public boolean access() {
            return canList();
        }

        @JavascriptInterface
        public void askAccess() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT < 30) {
                    requestPermissions(new String[]{Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE}, 1);
                    return;
                }
                try {
                    startActivity(new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + getPackageName())));
                } catch (ActivityNotFoundException e) {
                    startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION));
                }
            });
        }

        @JavascriptInterface
        public void list(String id) {
            new Thread(() -> answer(id, canList() ? documents() : new JSONArray())).start();
        }

        @JavascriptInterface
        public void rename(String id, String uri, String name) {
            new Thread(() -> {
                File f = pathOf(Uri.parse(uri));
                if (f == null || name.contains("/") || name.startsWith(".")) {
                    answer(id, "'no'");
                    return;
                }
                File to = new File(f.getParentFile(), name);
                if (to.exists() && !to.getName().equalsIgnoreCase(f.getName())) {
                    answer(id, "'exists'");
                    return;
                }
                if (!f.renameTo(to)) {
                    answer(id, "'no'");
                    return;
                }
                int[] left = {2};               // wait until Android has noticed both names
                MediaScannerConnection.scanFile(MainActivity.this, new String[]{f.getPath(), to.getPath()}, null, (p, u) -> {
                    synchronized (left) {
                        if (--left[0] == 0) answer(id, "'ok'");
                    }
                });
            }).start();
        }

        @JavascriptInterface
        public void remove(String id, String uri) {
            new Thread(() -> {
                Uri u = Uri.parse(uri);
                File f = pathOf(u);
                boolean gone = false;
                if (f != null) try {
                    gone = getContentResolver().delete(u, null, null) > 0 && !f.exists();
                } catch (RuntimeException ignored) { }
                answer(id, gone);
            }).start();
        }

        @JavascriptInterface
        public boolean night() {
            return isNight(getResources().getConfiguration());
        }

        @JavascriptInterface
        public void ready() {
            runOnUiThread(() -> {
                ready = true;
                deliver();
            });
        }

        @JavascriptInterface
        public void bars(String top, String bottom, boolean darkTop, boolean darkBottom) {
            runOnUiThread(() -> paintBars(Color.parseColor(top), Color.parseColor(bottom), darkTop, darkBottom));
        }

        @JavascriptInterface
        public void exit() {
            runOnUiThread(MainActivity.this::finish);
        }
    }

    /** An empty note never sends a chunk, so make sure its temp file exists. */
    private File ensure(String id) {
        File f = temp(UUID.fromString(id).toString());
        try {
            f.createNewFile();
        } catch (IOException ignored) { }
        return f;
    }

    private void launch(Intent i, int code, String id) {
        if (waiting != null) answer(waiting, null);
        waiting = id;
        try {
            startActivityForResult(i, code);
        } catch (ActivityNotFoundException e) {
            waiting = null;
            answer(id, null);
        }
    }

    @SuppressWarnings("deprecation")
    private void paintBars(int top, int bottom, boolean darkTop, boolean darkBottom) {
        Window w = getWindow();
        w.setStatusBarColor(top);
        w.setNavigationBarColor(bottom);
        w.getDecorView().setBackgroundColor(bottom);
        int now = w.getDecorView().getSystemUiVisibility() & ~(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        if (!darkTop) now |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (!darkBottom) now |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        w.getDecorView().setSystemUiVisibility(now);
    }

    /** Serves the bundled page and the picked files. Everything else is refused, so nothing leaves the phone. */
    private class Client extends WebViewClient {
        /** A file that is too heavy can stop the page. Start the page again instead of closing the app. */
        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            ready = false;
            android.widget.Toast.makeText(MainActivity.this, R.string.too_heavy, android.widget.Toast.LENGTH_LONG).show();
            recreate();
            return true;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            return !HOST.equals(r.getUrl().getHost());
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if ("blob".equals(u.getScheme()) || "data".equals(u.getScheme())) return null;
            String path = u.getPath();
            if (!HOST.equals(u.getHost()) || path == null) return reply(404, "text/plain", new ByteArrayInputStream(new byte[0]));
            try {
                if (path.startsWith("/__file/")) {
                    Uri f = files.get(path.substring(8));
                    InputStream in = f == null ? null : getContentResolver().openInputStream(f);
                    if (in != null) return reply(200, "application/octet-stream", in);
                } else if (!path.contains("..")) {
                    String p = path.equals("/") ? "/index.html" : path;
                    return reply(200, type(p), getAssets().open("www" + p));
                }
            } catch (IOException | RuntimeException ignored) { }
            return reply(404, "text/plain", new ByteArrayInputStream(new byte[0]));
        }

        private WebResourceResponse reply(int code, String mime, InputStream body) {
            Map<String, String> h = new HashMap<>();
            h.put("Cache-Control", "no-store");
            boolean text = mime.startsWith("text/");
            return new WebResourceResponse(mime, text ? "utf-8" : null, code, code == 200 ? "OK" : "Not Found", h, body);
        }

        private String type(String p) {
            if (p.endsWith(".html")) return "text/html";
            if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript";
            if (p.endsWith(".css")) return "text/css";
            if (p.endsWith(".woff2")) return "font/woff2";
            if (p.endsWith(".wasm")) return "application/wasm";
            return "application/octet-stream";
        }
    }
}
