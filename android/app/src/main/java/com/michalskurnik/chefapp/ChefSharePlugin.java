package com.michalskurnik.chefapp;

import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;

/**
 * GC-73: Android WebView has no navigator.share, so the certificate share button called nothing.
 * JS: Capacitor.Plugins.ChefShare.shareImage({ dataUrl, text, title }) writes the PNG to the app cache
 * and opens the system share sheet (ACTION_SEND through the FileProvider declared in the manifest).
 */
@CapacitorPlugin(name = "ChefShare")
public class ChefSharePlugin extends Plugin {

    /**
     * GC-80: the PDF viewer (mode 'underWebView') draws the PDF BEHIND the WebView, so the WebView must be
     * see-through. The plugin only sets the drawable background; the WebView's own base colour stays opaque
     * and covers the PDF. JS: ChefShare.setWebViewTransparent({ on: true|false }); off restores white.
     */
    @PluginMethod
    public void setWebViewTransparent(final PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            try {
                getBridge().getWebView().setBackgroundColor(on ? Color.TRANSPARENT : Color.WHITE);
                call.resolve(new JSObject());
            } catch (Exception e) {
                call.reject(String.valueOf(e.getMessage()));
            }
        });
    }

    /**
     * Booklet viewer "save / print / share" button (assets/pdf-viewer.js): the Android WebView has no
     * navigator.share and ignores <a download>, so the file goes to the system share sheet from here.
     * JS: ChefShare.shareFile({ base64, fileName, mimeType, title }).
     */
    @PluginMethod
    public void shareFile(PluginCall call) {
        try {
            String base64 = call.getString("base64", "");
            String mime = call.getString("mimeType", "application/pdf");
            String title = call.getString("title", "");
            String name = call.getString("fileName", "");
            // Keep only the last path part; nothing may escape the cache folder.
            name = name.replaceAll(".*[/\\\\]", "").replaceAll("[\\x00-\\x1f]", "").trim();
            if (name.isEmpty() || name.startsWith(".")) name = "chef-green.pdf";
            if (base64.isEmpty()) {
                call.reject("no data");
                return;
            }
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            File dir = new File(getContext().getCacheDir(), "shared");
            if (!dir.exists() && !dir.mkdirs()) {
                call.reject("cache dir");
                return;
            }
            File file = new File(dir, name);
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(bytes);
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);

            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(mime);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            if (!title.isEmpty()) send.putExtra(Intent.EXTRA_SUBJECT, title);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, title.isEmpty() ? null : title);
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);
            call.resolve(new JSObject());
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void shareImage(PluginCall call) {
        try {
            String dataUrl = call.getString("dataUrl", "");
            String text = call.getString("text", "");
            String title = call.getString("title", "");
            int comma = dataUrl.indexOf(',');
            if (comma < 0) {
                call.reject("bad data url");
                return;
            }
            byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
            File dir = new File(getContext().getCacheDir(), "shared");
            if (!dir.exists() && !dir.mkdirs()) {
                call.reject("cache dir");
                return;
            }
            File file = new File(dir, "chef-certificate.png");
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(bytes);
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);

            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType("image/png");
            send.putExtra(Intent.EXTRA_STREAM, uri);
            if (!text.isEmpty()) send.putExtra(Intent.EXTRA_TEXT, text);
            if (!title.isEmpty()) send.putExtra(Intent.EXTRA_SUBJECT, title);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, title.isEmpty() ? null : title);
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);
            call.resolve(new JSObject());
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }
}
