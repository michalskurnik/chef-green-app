package com.michalskurnik.chefapp;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.coordinatorlayout.widget.CoordinatorLayout;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.BridgeActivity;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;

/**
 * Responsive stage for tablets (the same rules as the iPad stage in AppDelegate.swift).
 *
 * The web pages are laid out for a phone-sized viewport (430 CSS px wide). On a tablet the WebView fills the area inside the SYSTEM BARS / cutout insets
 * (so the status bar and navigation bar are never covered) and the shared script
 * www/assets/responsive-stage.js (injected at document start) forces every page's viewport to
 * that width, so the WebView scales the page to the display; pages taller than the screen
 * scroll. When a page's content is shorter than the screen the empty area under it is cropped
 * and the stage is centred; the strips around the WebView take the page's colour.
 * Phones are unchanged.
 */
public class MainActivity extends BridgeActivity {
    private static final int DEFAULT_BACKGROUND = 0xFF1A3D1F;
    private static final float PORTRAIT_CSS_WIDTH = 430f;
    // Device turned (or a lock that Android ignores): keep the portrait layout in a centred column this wide, as a fraction of the height.
    private static final float COLUMN_ASPECT = 0.75f;

    private androidx.activity.OnBackPressedCallback backCallback;
    private boolean stageInstalled = false;
    private CoordinatorLayout stageParent;
    private WebView stageWeb;
    private int availW, availH;
    /** Height in CSS px the stage is cropped to; null = the whole safe area. */
    private Float croppedCss = null;
    private boolean cropDisabled = false;
    private Integer reportedColor = null;

    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        // Portrait only on phones (Roy, 18.12). NOT locked in the manifest and not on tablets: a locked
        // tablet in landscape is letterboxed by Android with black bars that the app cannot colour (and
        // Android 16 ignores the lock on >= 600dp for targetSdk 36 anyway). Tablets instead keep the
        // portrait layout in a centred column with page-coloured sides (see columnWidth()).
        if (getResources().getConfiguration().smallestScreenWidthDp < 600) {
            setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        }
        registerPlugin(ChefSharePlugin.class); // GC-73: native share sheet (must be before super.onCreate)
        super.onCreate(savedInstanceState);
        // GC-90: Back walks the WebView history first; only at the first page does it leave the app.
        backCallback = new androidx.activity.OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                final WebView web = bridge != null ? bridge.getWebView() : null;
                if (web == null) {
                    leaveApp();
                    return;
                }
                // GC-80: an open PDF/image viewer (assets/pdf-viewer.js) is closed first; Back then stays on the page.
                web.evaluateJavascript("(window.__pvBack&&window.__pvBack())===true", value -> {
                    if ("true".equals(value)) return;
                    if (web.canGoBack()) {
                        web.goBack();
                    } else {
                        leaveApp();
                    }
                });
            }
        };
        getOnBackPressedDispatcher().addCallback(this, backCallback);
    }

    private void leaveApp() {
        backCallback.setEnabled(false);
        getOnBackPressedDispatcher().onBackPressed();
        backCallback.setEnabled(true);
    }

    @Override
    public void onStart() {
        super.onStart();
        installStage();
    }

    private String readStageScript() {
        try (InputStream in = getAssets().open("public/assets/responsive-stage.js")) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return null;
        }
    }

    private void installStage() {
        if (stageInstalled || bridge == null || bridge.getWebView() == null) return;
        if (getResources().getConfiguration().smallestScreenWidthDp < 600) return; // phones: unchanged
        final WebView web = bridge.getWebView();
        if (!(web.getParent() instanceof CoordinatorLayout)) return;
        final String script = readStageScript();
        if (script == null || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return;
        stageInstalled = true;
        stageWeb = web;
        stageParent = (CoordinatorLayout) web.getParent();

        stageParent.setBackgroundColor(DEFAULT_BACKGROUND);
        web.getSettings().setUseWideViewPort(true);
        web.addJavascriptInterface(new StageBridge(), "StageBridge");
        WebViewCompat.addDocumentStartJavaScript(web, script, Collections.singleton("*"));

        stageParent.addOnLayoutChangeListener(
            (v, l, t, r, b, ol, ot, or, ob) -> {
                if (r - l != or - ol || b - t != ob - ot) layoutStage();
            }
        );
        ViewCompat.setOnApplyWindowInsetsListener(
            stageParent,
            (v, insets) -> {
                stageParent.post(this::layoutStage);
                return insets;
            }
        );
        stageParent.post(this::layoutStage);
    }

    /** Width of the web view: the whole safe width in portrait, a portrait-shaped column when turned. */
    private int columnWidth() {
        return availW > availH ? Math.min(availW, Math.round(availH * COLUMN_ASPECT)) : availW;
    }

    private float cssScale() {
        return columnWidth() / PORTRAIT_CSS_WIDTH;
    }

    private void layoutStage() {
        int pw = stageParent.getWidth();
        int ph = stageParent.getHeight();
        if (pw == 0 || ph == 0) return;
        WindowInsetsCompat root = ViewCompat.getRootWindowInsets(stageParent);
        Insets in = root == null
            ? Insets.NONE
            : root.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
        boolean rotated = (pw - in.left - in.right > ph - in.top - in.bottom) != (availW > availH);
        availW = pw - in.left - in.right;
        availH = ph - in.top - in.bottom;
        if (availW <= 0 || availH <= 0) return;
        if (rotated) {
            croppedCss = null;
            stageWeb.postDelayed(this::requestReport, 600);
        }

        int height = availH;
        if (croppedCss != null) {
            float scale = cssScale();
            height = Math.min(availH, Math.round(croppedCss * scale));
        }
        CoordinatorLayout.LayoutParams lp = (CoordinatorLayout.LayoutParams) stageWeb.getLayoutParams();
        int colW = columnWidth();
        lp.width = colW;
        lp.height = height;
        lp.gravity = Gravity.TOP | Gravity.START;
        lp.leftMargin = in.left + (availW - colW) / 2;
        lp.topMargin = in.top + (availH - height) / 2;
        stageWeb.setLayoutParams(lp);
        // GC-99: the PDF viewer plugin places its native view in dp (CSS value x density), but on the stage
        // one CSS px is colW / 430 physical px. Tell the page how many dp one CSS px is (pdf-viewer.js).
        float dpPerCss = colW / PORTRAIT_CSS_WIDTH / getResources().getDisplayMetrics().density;
        stageWeb.evaluateJavascript("window.__stage && (window.__stage.ptPerCss = " + dpPerCss
            + ", window.__stage.apply())", null);
    }

    /**
     * Colours the strips around the WebView (status bar, navigation bar, empty sides) from the page's own
     * pixels: the row at the top edge and at the bottom edge of the WebView (same idea as the iPad stage).
     * If the WebView cannot be drawn into a bitmap, the colour reported by the page is used.
     */
    private void paintBars() {
        int top = reportedColor != null ? reportedColor : DEFAULT_BACKGROUND;
        int bottom = top;
        try {
            int w = stageWeb.getWidth(), h = stageWeb.getHeight();
            if (w > 0 && h > 0) {
                float f = 0.25f;
                Bitmap bmp = Bitmap.createBitmap(Math.max(1, Math.round(w * f)), Math.max(1, Math.round(h * f)), Bitmap.Config.ARGB_8888);
                Canvas cv = new Canvas(bmp);
                cv.scale(f, f);
                stageWeb.draw(cv);
                // Near the left edge, not the centre: the centre of the bottom row is often a card or a button,
                // while the edge is the page background that the strip has to continue.
                int sx = Math.max(1, Math.round(bmp.getWidth() * 0.03f));
                int t = bmp.getPixel(sx, 1);
                int b = bmp.getPixel(sx, bmp.getHeight() - 2);
                bmp.recycle();
                if (Color.alpha(t) == 255) top = t;
                if (Color.alpha(b) == 255) bottom = b;
            }
        } catch (Throwable ignored) {}
        GradientDrawable bg = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[] { top, bottom });
        stageParent.setBackground(bg);
        // Dark strips need light status-bar icons and the other way round.
        boolean topIsLight = (0.299 * Color.red(top) + 0.587 * Color.green(top) + 0.114 * Color.blue(top)) > 150;
        boolean bottomIsLight = (0.299 * Color.red(bottom) + 0.587 * Color.green(bottom) + 0.114 * Color.blue(bottom)) > 150;
        androidx.core.view.WindowInsetsControllerCompat ic = WindowCompat.getInsetsController(getWindow(), stageParent);
        ic.setAppearanceLightStatusBars(topIsLight);
        ic.setAppearanceLightNavigationBars(bottomIsLight);
    }

    private void requestReport() {
        if (stageWeb != null) stageWeb.evaluateJavascript("window.__stage && window.__stage.report()", null);
    }

    private static final Pattern RGB = Pattern.compile("rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)");

    private void handleMessage(String json) {
        try {
            JSONObject m = new JSONObject(json);
            String kind = m.optString("k");
            if ("start".equals(kind)) {
                croppedCss = null;
                cropDisabled = false;
                layoutStage();
                return;
            }
            if (!"measure".equals(kind)) return;
            String c = m.optString("c", "");
            Matcher rgb = RGB.matcher(c);
            if (rgb.find()) {
                reportedColor = Color.rgb(Integer.parseInt(rgb.group(1)), Integer.parseInt(rgb.group(2)), Integer.parseInt(rgb.group(3)));
            }
            paintBars();
            boolean overflow = m.optBoolean("o", false);
            if (croppedCss != null) {
                // Second measurement with the cropped viewport: the content no longer fits, so the crop
                // was wrong for this page; go back to the whole area (it scrolls).
                if (overflow) {
                    cropDisabled = true;
                    croppedCss = null;
                    layoutStage();
                }
                return;
            }
            if (cropDisabled || overflow || availW <= 0) return;
            float scale = cssScale();
            float viewportH = availH / scale;
            float h = Math.max(viewportH * 0.55f, (float) m.optDouble("h", viewportH) + 12f);
            if (h < viewportH - 24f) {
                croppedCss = h;
                layoutStage();
                stageWeb.postDelayed(this::requestReport, 700);
            }
        } catch (Exception ignored) {}
    }

    /** Receives the messages of responsive-stage.js ({k:'start'} / {k:'measure', h, o, c}). */
    private class StageBridge {
        @JavascriptInterface
        public void post(String json) {
            runOnUiThread(() -> handleMessage(json));
        }
    }
}
