package com.yusif.joudifyremote;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

/**
 * Joudify Remote. Finds Joudify on the home network (Finder), then shows the phone page the PC
 * serves. While the PC is off it waits and keeps looking, so it can be opened at any time.
 * It keeps the pairing token itself, so a PC whose address changed is found again without pairing.
 */
public class MainActivity extends Activity {
    private static final int BG = Color.rgb(0x12, 0x0d, 0x1f), BAR = Color.rgb(0x1a, 0x13, 0x30);
    private final Handler ui = new Handler(Looper.getMainLooper());
    private SharedPreferences prefs;
    private WebView web;
    private View waiting;
    private TextView hint;
    private String origin = "";          // http://host:port of the page on screen
    private volatile boolean searching, resumed, playing;
    private boolean pageFailed;
    private int searchRun;

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        prefs = getSharedPreferences("joudify", MODE_PRIVATE);
        getWindow().setStatusBarColor(BAR);
        getWindow().setNavigationBarColor(BAR);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(BG);
        if (Build.VERSION.SDK_INT >= 35) root.setFitsSystemWindows(true);

        web = new WebView(this);
        web.setBackgroundColor(BG);
        web.setVisibility(View.INVISIBLE);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setSupportZoom(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        web.addJavascriptInterface(new Bridge(), "JoudifyApp");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !sameOrigin(r.getUrl());            // never leave the PC's page
            }
            @Override public void onPageStarted(WebView v, String url, Bitmap icon) { pageFailed = false; }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) { pageFailed = true; lookForPc(); }
            }
            @Override public void onPageFinished(WebView v, String url) {
                if (!pageFailed && !searching && sameOrigin(Uri.parse(url))) show(true);
            }
        });
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        waiting = waitingView();
        root.addView(waiting, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
    }

    private int dp(int v) { return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()); }

    private View waitingView() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(BG);
        box.setPadding(dp(32), dp(32), dp(32), dp(32));

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.mipmap.ic_launcher);
        box.addView(logo, new LinearLayout.LayoutParams(dp(96), dp(96)));

        TextView title = new TextView(this);
        title.setText("Joudify Remote");
        title.setTextColor(Color.rgb(0xf3, 0xee, 0xfc));
        title.setTextSize(24);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, dp(18), 0, dp(18));
        box.addView(title);

        ProgressBar spin = new ProgressBar(this);
        box.addView(spin, new LinearLayout.LayoutParams(dp(40), dp(40)));

        hint = new TextView(this);
        hint.setTextColor(Color.rgb(0xa7, 0x9b, 0xc4));
        hint.setTextSize(15);
        hint.setGravity(Gravity.CENTER);
        hint.setLineSpacing(0, 1.25f);
        hint.setPadding(0, dp(18), 0, 0);
        hint.setText("Looking for Joudify on the PC...");
        box.addView(hint);
        return box;
    }

    private void show(boolean page) {
        web.setVisibility(page ? View.VISIBLE : View.INVISIBLE);
        waiting.setVisibility(page ? View.GONE : View.VISIBLE);
    }

    private boolean sameOrigin(Uri u) {
        return u != null && origin.length() > 0 && origin.equals(u.getScheme() + "://" + u.getHost() + ":" + u.getPort());
    }

    private String token() { return prefs.getString("token", ""); }

    /** Shows the waiting screen and keeps looking until Joudify answers. */
    private void lookForPc() {
        if (searching) return;
        searching = true; playing = false;
        final int run = ++searchRun;
        show(false);
        hint.setText("Looking for Joudify on the PC...");
        new Thread(new Runnable() {
            public void run() {
                int tries = 0;
                while (resumed && run == searchRun) {
                    final Finder.Found f = Finder.search(prefs.getString("host", ""), prefs.getInt("port", 0), token());
                    if (f != null) {
                        ui.post(new Runnable() { public void run() { if (run == searchRun) open(f); } });
                        return;
                    }
                    if (++tries == 2) ui.post(new Runnable() { public void run() {
                        hint.setText("Looking for Joudify on the PC...\n\nTurn the PC on and open Joudify.\nThe phone must be on the same Wi-Fi.\nFirst time: on the PC switch on\nSettings > Phone remote.");
                    } });
                    try { Thread.sleep(3000); } catch (InterruptedException e) { return; }
                }
                if (run == searchRun) searching = false;      // paused: onResume starts again
            }
        }, "find-joudify").start();
    }

    private void open(Finder.Found f) {
        searching = false;
        prefs.edit().putString("host", f.host).putInt("port", f.port).apply();
        origin = "http://" + f.host + ":" + f.port;
        // Only a PC that proved it knows the token gets it. The token goes in the fragment, which
        // is not sent over the network; the page stores it and removes it from the address.
        web.loadUrl(origin + "/?v=" + System.currentTimeMillis() + (f.proven ? "#t=" + token() : ""));
    }

    /** What the page may ask of the app. Nothing here gives anything back to the page. */
    private final class Bridge {
        @JavascriptInterface public void paired(String t) {
            if (t != null && t.matches("[0-9a-f]{32}")) prefs.edit().putString("token", t).apply();
        }
        @JavascriptInterface public void forget() { prefs.edit().remove("token").apply(); }
        @JavascriptInterface public void playing(boolean on) { playing = on; }
        @JavascriptInterface public void lost() {
            ui.post(new Runnable() { public void run() { if (resumed) lookForPc(); } });
        }
    }

    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        web.onResume();
        if (origin.length() == 0 || web.getVisibility() != View.VISIBLE) { searching = false; lookForPc(); return; }
        // still there? (the PC may have been switched off, or got another address, meanwhile)
        final String host = prefs.getString("host", ""); final int port = prefs.getInt("port", 0);
        new Thread(new Runnable() {
            public void run() {
                if (Finder.probe(host, port, token(), 1500) == null && Finder.probe(host, port, token(), 1500) == null)
                    ui.post(new Runnable() { public void run() { if (resumed) lookForPc(); } });
            }
        }, "check-joudify").start();
    }

    @Override protected void onPause() {
        resumed = false;
        searchRun++; searching = false;
        web.onPause();
        super.onPause();
    }

    @Override protected void onDestroy() {
        web.removeJavascriptInterface("JoudifyApp");
        web.destroy();
        super.onDestroy();
    }

    /** The phone's volume buttons change the PC's volume while something is playing there. */
    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        if ((k == KeyEvent.KEYCODE_VOLUME_UP || k == KeyEvent.KEYCODE_VOLUME_DOWN) && playing && web.getVisibility() == View.VISIBLE) {
            if (e.getAction() == KeyEvent.ACTION_DOWN)
                web.evaluateJavascript("window.joudifyVol&&window.joudifyVol(" + (k == KeyEvent.KEYCODE_VOLUME_UP ? "0.05" : "-0.05") + ")", null);
            return true;
        }
        return super.dispatchKeyEvent(e);
    }

    /** Back closes what is open in the page first, then leaves the app in the background. */
    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if (web.getVisibility() != View.VISIBLE) { moveTaskToBack(true); return; }
        web.evaluateJavascript("!!(window.joudifyBack&&window.joudifyBack())", new ValueCallback<String>() {
            public void onReceiveValue(String v) { if (!"true".equals(v)) moveTaskToBack(true); }
        });
    }
}
