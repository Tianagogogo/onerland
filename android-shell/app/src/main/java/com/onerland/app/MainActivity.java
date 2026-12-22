package com.onerland.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.view.View;
import android.view.animation.AlphaAnimation;
import android.webkit.CookieManager;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.util.Locale;

public class MainActivity extends Activity {
    private static final String HOME_URL = "https://onerland.com/?go=home";
    private static final String MATERIALS_URL = "https://onerland.com/?mode=full&go=daily";
    private static final String SHOWS_URL = "https://onerland.com/?mode=full&go=shows";
    private static final String CHANT_URL = "https://onerland.com/?mode=full&go=chant";
    private static final String TOOLS_URL = "https://onerland.com/?mode=tools";
    private static final String PRIMARY_HOST = "onerland.com";

    private WebView webView;
    private View splashView;
    private String pendingFeature = "home";
    private boolean offlineShowing = false;
    private final Handler handler = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);
        if (getIntent() != null && getIntent().getBooleanExtra("widget_refresh", false)) {
            ShowWidgetProvider.triggerRefresh(this);
        }

        webView = findViewById(R.id.webview);
        splashView = findViewById(R.id.splash);
        webView.setBackgroundColor(Color.rgb(241, 245, 249));

        configureWebView();

        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    this::handleBack);
        }

        String url = resolveUrlForIntent(getIntent());
        pendingFeature = resolveFeature(getIntent());
        webView.loadUrl(url);

        handler.postDelayed(() -> hideSplash(), 4500);
    }

    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " ONERLANDShell/1.1.0");

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleUri(request.getUrl());
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleUri(Uri.parse(url));
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                if (url != null && !url.startsWith("data:")) {
                    offlineShowing = false;
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                hideSplash();
                if (url != null && isOnerlandUrl(Uri.parse(url))) {
                    String feature = pendingFeature;
                    if (feature != null && !"home".equals(feature)) {
                        // 只在本次快捷方式落地页执行一次，避免用户后续站内跳转被拉回
                        pendingFeature = "home";
                        applyFeatureLanding(feature);
                    }
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    showOfflinePage();
                }
            }

            @Override
            @SuppressWarnings("deprecation")
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                if (failingUrl != null && failingUrl.equals(view.getUrl()) && isOnerlandUrl(Uri.parse(failingUrl))) {
                    showOfflinePage();
                }
            }

            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, android.net.http.SslError error) {
                handler.cancel();
                showOfflinePage();
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                if (resultMsg == null || !(resultMsg.obj instanceof WebView.WebViewTransport)) {
                    return false;
                }
                final WebView temp = new WebView(MainActivity.this);
                temp.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                        Uri uri = request.getUrl();
                        if (isOnerlandUrl(uri)) {
                            webView.loadUrl(uri.toString());
                        } else {
                            openExternal(uri);
                        }
                        return true;
                    }
                });
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(temp);
                resultMsg.sendToTarget();
                return true;
            }
        });
    }

    private boolean isOnerlandUrl(Uri uri) {
        if (uri == null || uri.getHost() == null) return false;
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        return host.equals(PRIMARY_HOST) || host.endsWith("." + PRIMARY_HOST);
    }

    private boolean handleUri(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        if (scheme == null) return false;
        scheme = scheme.toLowerCase(Locale.ROOT);
        if ("http".equals(scheme) || "https".equals(scheme)) {
            if (isOnerlandUrl(uri)) return false;
            openExternal(uri);
            return true;
        }
        if ("javascript".equals(scheme) || "blob".equals(scheme) || "data".equals(scheme)) {
            return false;
        }
        openExternal(uri);
        return true;
    }

    private void openExternal(Uri uri) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "没有可打开这个链接的应用", Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            Toast.makeText(this, "无法打开外部链接", Toast.LENGTH_SHORT).show();
        }
    }

    private String normalizeFeature(String raw) {
        if (raw == null) return null;
        String feature = raw.trim().toLowerCase(Locale.ROOT);
        if ("materials".equals(feature) || "cover".equals(feature) || "daily".equals(feature)) return "materials";
        if ("shows".equals(feature) || "shows-card".equals(feature)) return "shows";
        if ("chant".equals(feature) || "chant-book".equals(feature)) return "chant";
        if ("tools".equals(feature) || "tool".equals(feature) || "toolbox".equals(feature)) return "tools";
        if ("phone".equals(feature) || "mini-phone".equals(feature)) return "phone";
        if ("home".equals(feature)) return "home";
        return null;
    }

    private String resolveFeature(Intent intent) {
        if (intent == null) return "home";
        String action = intent.getAction();
        if (action != null) {
            String actionFeature = normalizeFeature(action.substring(action.lastIndexOf('.') + 1));
            if (actionFeature != null && action.startsWith("com.onerland.app.action.")) {
                return actionFeature;
            }
        }
        String extra = intent.getStringExtra("shortcut");
        if (extra == null) extra = intent.getStringExtra("shortcut_id");
        String extraFeature = normalizeFeature(extra);
        if (extraFeature != null) return extraFeature;
        Uri data = intent.getData();
        if (data != null) {
            String scheme = data.getScheme();
            if ("onerland".equalsIgnoreCase(scheme)) {
                String fromHost = normalizeFeature(data.getHost());
                if (fromHost != null) return fromHost;
                String path = data.getPath();
                if (path != null) {
                    String trimmed = path.startsWith("/") ? path.substring(1) : path;
                    int slash = trimmed.indexOf('/');
                    if (slash >= 0) trimmed = trimmed.substring(0, slash);
                    String fromPath = normalizeFeature(trimmed);
                    if (fromPath != null) return fromPath;
                }
            }
            if (("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme))
                    && isOnerlandUrl(data)) {
                String go = data.getQueryParameter("go");
                String fromGo = normalizeFeature(go);
                if (fromGo != null) return fromGo;
            }
        }
        return "home";
    }

    private String resolveUrlForIntent(Intent intent) {
        if (intent != null && intent.getData() != null) {
            Uri data = intent.getData();
            String scheme = data.getScheme() == null ? "" : data.getScheme().toLowerCase(Locale.ROOT);
            if (("http".equals(scheme) || "https".equals(scheme)) && isOnerlandUrl(data)) {
                return data.toString();
            }
        }
        String feature = resolveFeature(intent);
        if ("materials".equals(feature)) return MATERIALS_URL;
        if ("shows".equals(feature)) return SHOWS_URL;
        if ("chant".equals(feature)) return CHANT_URL;
        if ("tools".equals(feature)) return TOOLS_URL;
        if ("phone".equals(feature)) return MATERIALS_URL;
        return HOME_URL;
    }

    private void applyFeatureLanding(String feature) {
        String js;
        if ("materials".equals(feature)) {
            // 物料主界面：?go=daily 默认落在物料合集主界面，不再切封面墙子标签
            js = "(function(){"
                    + "if(window.__onerShortcutTimer){clearTimeout(window.__onerShortcutTimer);window.__onerShortcutTimer=null;}"
                    + "var n=0;"
                    + "function go(){"
                    + "var sec=document.getElementById('view-daily-page');"
                    + "try{"
                    + "if(document.body.classList.contains('tool-mode')&&window.applyToolMode){window.applyToolMode(false,{silent:true});}"
                    + "if(sec&&sec.classList.contains('hidden')&&window.switchMainTab){window.switchMainTab('daily');}"
                    + "}catch(e){}"
                    + "var sec2=document.getElementById('view-daily-page');"
                    + "var ok=sec2&&!sec2.classList.contains('hidden');"
                    + "if(!ok&&n++<28){window.__onerShortcutTimer=setTimeout(go,250);}"
                    + "}"
                    + "window.__onerShortcutTimer=setTimeout(go,200);"
                    + "})();";
        } else if ("tools".equals(feature)) {
            // 仓库没有 ?go=tools；?mode=tools 只打开纯工具模式，再调用已有的 switchMainTab('tools')
            js = "(function(){"
                    + "if(window.__onerShortcutTimer){clearTimeout(window.__onerShortcutTimer);window.__onerShortcutTimer=null;}"
                    + "var n=0;"
                    + "function go(){"
                    + "try{"
                    + "if(!document.body.classList.contains('tool-mode')&&window.applyToolMode){window.applyToolMode(true,{silent:true});}"
                    + "var sec=document.getElementById('view-tools-page');"
                    + "if(sec&&sec.classList.contains('hidden')&&window.switchMainTab){window.switchMainTab('tools');}"
                    + "}catch(e){}"
                    + "var sec2=document.getElementById('view-tools-page');"
                    + "var ok=sec2&&!sec2.classList.contains('hidden')&&document.body.classList.contains('tool-mode');"
                    + "if(!ok&&n++<40){window.__onerShortcutTimer=setTimeout(go,250);}"
                    + "}"
                    + "window.__onerShortcutTimer=setTimeout(go,200);"
                    + "})();";
        } else if ("chant".equals(feature)) {
            js = "(function(){"
                    + "if(window.__onerShortcutTimer){clearTimeout(window.__onerShortcutTimer);window.__onerShortcutTimer=null;}"
                    + "var n=0;"
                    + "function go(){"
                    + "try{"
                    + "if(document.body.classList.contains('tool-mode')&&window.applyToolMode){window.applyToolMode(false,{silent:true});}"
                    + "var sec=document.getElementById('view-chant-page');"
                    + "if(sec&&sec.classList.contains('hidden')&&window.switchMainTab){window.switchMainTab('chant');}"
                    + "}catch(e){}"
                    + "var sec2=document.getElementById('view-chant-page');"
                    + "if((!sec2||sec2.classList.contains('hidden'))&&n++<24){window.__onerShortcutTimer=setTimeout(go,250);}"
                    + "}"
                    + "window.__onerShortcutTimer=setTimeout(go,200);"
                    + "})();";
        } else if ("phone".equals(feature)) {
            // 小手机：先切完整模式并进入物料封面墙，再切到已有的小手机视图
            js = "(function(){"
                    + "if(window.__onerShortcutTimer){clearTimeout(window.__onerShortcutTimer);window.__onerShortcutTimer=null;}"
                    + "var n=0;"
                    + "function go(){"
                    + "var sec=document.getElementById('view-daily-page');"
                    + "try{"
                    + "if(document.body.classList.contains('tool-mode')&&window.applyToolMode){window.applyToolMode(false,{silent:true});}"
                    + "if(sec&&sec.classList.contains('hidden')&&window.switchMainTab){window.switchMainTab('daily');}"
                    + "var tab=document.querySelector('#daily-subtabs [data-daily-subtab=\"archive\"]');"
                    + "if(window.setDailySubTab&&(!tab||!tab.classList.contains('is-active'))){window.setDailySubTab('archive');}"
                    + "if(window.setMediaArchiveView){window.setMediaArchiveView('phone');}"
                    + "}catch(e){}"
                    + "var ok=document.querySelector('.ma-panel.is-phone');"
                    + "if(!ok&&n++<36){window.__onerShortcutTimer=setTimeout(go,250);}"
                    + "}"
                    + "window.__onerShortcutTimer=setTimeout(go,200);"
                    + "})();";
        } else if ("shows".equals(feature)) {
            js = "(function(){"
                    + "if(window.__onerShortcutTimer){clearTimeout(window.__onerShortcutTimer);window.__onerShortcutTimer=null;}"
                    + "var n=0;"
                    + "function go(){"
                    + "try{"
                    + "if(document.body.classList.contains('tool-mode')&&window.applyToolMode){window.applyToolMode(false,{silent:true});}"
                    + "var sec=document.getElementById('view-shows-page');"
                    + "if(sec&&sec.classList.contains('hidden')&&window.switchMainTab){window.switchMainTab('shows');}"
                    + "}catch(e){}"
                    + "var sec2=document.getElementById('view-shows-page');"
                    + "if((!sec2||sec2.classList.contains('hidden'))&&n++<24){window.__onerShortcutTimer=setTimeout(go,250);}"
                    + "}"
                    + "window.__onerShortcutTimer=setTimeout(go,200);"
                    + "})();";
        } else {
            return;
        }
        webView.evaluateJavascript(js, null);
    }

    private void hideSplash() {
        if (splashView == null || splashView.getVisibility() != View.VISIBLE) return;
        AlphaAnimation anim = new AlphaAnimation(1f, 0f);
        anim.setDuration(220);
        anim.setFillAfter(true);
        splashView.startAnimation(anim);
        splashView.setVisibility(View.GONE);
    }

    private void showOfflinePage() {
        if (offlineShowing) return;
        offlineShowing = true;
        hideSplash();
        String html = "<!doctype html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\">"
                + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1,viewport-fit=cover\">"
                + "<title>ONERLAND</title><style>"
                + "html,body{margin:0;height:100%;background:#f1f5f9;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;}"
                + ".wrap{min-height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:32px;box-sizing:border-box;text-align:center;}"
                + ".logo{font-size:26px;font-weight:800;letter-spacing:.16em;margin-bottom:14px;}"
                + ".bar{width:28px;height:4px;border-radius:2px;background:#dc2626;margin:0 auto 26px;}"
                + "h1{font-size:20px;margin:0 0 10px;font-weight:700;}p{font-size:14px;line-height:1.7;color:#475569;margin:0 0 26px;max-width:320px;}"
                + "button{appearance:none;border:0;border-radius:999px;background:#0f172a;color:#fff;font-size:15px;font-weight:600;padding:12px 28px;}"
                + "</style></head><body><div class=\"wrap\"><div class=\"logo\">ONERLAND</div><div class=\"bar\"></div>"
                + "<h1>网络好像断开了</h1><p>检查一下 Wi-Fi 或移动网络，连上后点下面重新进入。</p>"
                + "<button onclick=\"location.href='https://onerland.com/?go=home'\">重新连接</button></div></body></html>";
        webView.loadDataWithBaseURL("https://onerland.com/", html, "text/html", "UTF-8", null);
    }

    private void handleBack() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            finish();
        }
    }

    @Override
    public void onBackPressed() {
        handleBack();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent != null && intent.getBooleanExtra("widget_refresh", false)) {
            ShowWidgetProvider.triggerRefresh(this);
        }
        pendingFeature = resolveFeature(intent);
        webView.loadUrl(resolveUrlForIntent(intent));
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (webView != null) webView.onPause();
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (webView != null) {
            webView.stopLoading();
            webView.setWebChromeClient(null);
            webView.setWebViewClient(null);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}