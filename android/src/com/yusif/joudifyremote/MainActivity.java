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
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;

/**
 * Joudify Remote. Finds Joudify on the home network (Finder), on the PC or on the TV, then shows
 * the phone page that device serves. While nothing is on it waits and keeps looking, so it can be
 * opened at any time. It keeps one pairing token for each device it was paired with, so a device
 * whose address changed is found again without pairing, and pairing with the TV does not forget
 * the PC. With both on, it opens the one used last; "Switch" in the page offers the other.
 */
public class MainActivity extends Activity {
    private static final int BG = Color.rgb(0x12, 0x0d, 0x1f), BAR = Color.rgb(0x1a, 0x13, 0x30);
    private final Handler ui = new Handler(Looper.getMainLooper());
    private SharedPreferences prefs;
    private WebView web;
    private View waiting;
    private TextView hint;
    private ProgressBar spin;
    private LinearLayout choices;
    private volatile String currentToken = "";   // the token given to the page on screen ("" = none)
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

        spin = new ProgressBar(this);
        box.addView(spin, new LinearLayout.LayoutParams(dp(40), dp(40)));

        hint = new TextView(this);
        hint.setTextColor(Color.rgb(0xa7, 0x9b, 0xc4));
        hint.setTextSize(15);
        hint.setGravity(Gravity.CENTER);
        hint.setLineSpacing(0, 1.25f);
        hint.setPadding(0, dp(18), 0, 0);
        hint.setText(LOOKING);
        box.addView(hint);

        choices = new LinearLayout(this);
        choices.setOrientation(LinearLayout.VERTICAL);
        choices.setPadding(0, dp(12), 0, 0);
        box.addView(choices, new LinearLayout.LayoutParams(dp(260), ViewGroup.LayoutParams.WRAP_CONTENT));
        return box;
    }

    private void show(boolean page) {
        web.setVisibility(page ? View.VISIBLE : View.INVISIBLE);
        waiting.setVisibility(page ? View.GONE : View.VISIBLE);
    }

    private boolean sameOrigin(Uri u) {
        return u != null && origin.length() > 0 && origin.equals(u.getScheme() + "://" + u.getHost() + ":" + u.getPort());
    }

    /** The pairing tokens this phone holds: one for each Joudify (PC, TV) it was paired with. */
    private List<String> tokens() {
        List<String> out = new ArrayList<String>();
        for (String t : (prefs.getString("tokens", "") + "," + prefs.getString("token", "")).split(","))
            if (t.matches("[0-9a-f]{32}") && !out.contains(t)) out.add(t);
        return out;
    }
    private void saveTokens(List<String> list) {
        StringBuilder s = new StringBuilder();
        for (String t : list) { if (s.length() > 0) s.append(','); s.append(t); }
        prefs.edit().putString("tokens", s.toString()).remove("token").apply();
    }
    private synchronized void addToken(String t) {
        List<String> list = tokens();
        list.remove(t);
        list.add(0, t);
        while (list.size() > 8) list.remove(list.size() - 1);
        saveTokens(list);
    }
    private synchronized void removeToken(String t) {
        List<String> list = tokens();
        if (list.remove(t)) saveTokens(list);
    }

    private static final String LOOKING = "Looking for Joudify on the PC or TV...";

    private void lookForPc() { lookFor(false); }

    /**
     * Shows the waiting screen and keeps looking until Joudify answers.
     * choose: the user asked to switch, so offer every Joudify found instead of the last one.
     */
    private void lookFor(final boolean choose) {
        if (searching) return;
        searching = true; playing = false;
        final int run = ++searchRun;
        show(false);
        choices.removeAllViews();
        spin.setVisibility(View.VISIBLE);
        hint.setText(LOOKING);
        new Thread(new Runnable() {
            public void run() {
                int tries = 0;
                while (resumed && run == searchRun) {
                    final String host = prefs.getString("host", ""); final int port = prefs.getInt("port", 0);
                    final List<String> tokens = tokens();
                    Finder.Found same = choose ? null : Finder.last(host, port, tokens);
                    final List<Finder.Found> all = new ArrayList<Finder.Found>();
                    if (same != null && same.proven) all.add(same);          // the one used last: open it at once
                    else all.addAll(Finder.searchAll(host, port, tokens));
                    int paired = 0;
                    for (Finder.Found x : all) if (x.proven) paired++;
                    // one Joudify, or (when not switching) exactly one this phone is paired with: open it
                    final Finder.Found f = all.size() == 1 || (!choose && paired == 1) ? all.get(0) : null;
                    if (!all.isEmpty()) {
                        ui.post(new Runnable() { public void run() {
                            if (run != searchRun) return;
                            if (f != null) open(f); else offer(all);
                        } });
                        return;
                    }
                    if (++tries == 2) ui.post(new Runnable() { public void run() {
                        if (run == searchRun) hint.setText(LOOKING + "\n\nTurn the PC or TV on and open Joudify.\nThe phone must be on the same Wi-Fi.\nFirst time: in Joudify switch on\nSettings > Phone remote.");
                    } });
                    try { Thread.sleep(3000); } catch (InterruptedException e) { return; }
                }
                if (run == searchRun) searching = false;      // paused: onResume starts again
            }
        }, "find-joudify").start();
    }

    /** Several Joudifys answered (the PC and the TV): let the user choose. */
    private void offer(List<Finder.Found> all) {
        searching = false;
        spin.setVisibility(View.GONE);
        hint.setText("Choose what to control");
        choices.removeAllViews();
        for (final Finder.Found f : all) {
            Button b = new Button(this);
            b.setAllCaps(false);
            b.setText("Joudify on the " + f.name() + "\n" + f.host + (f.proven ? "" : "  (not paired yet)"));
            b.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { open(f); } });
            choices.addView(b, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        }
    }

    private void open(Finder.Found f) {
        searching = false;
        choices.removeAllViews();
        spin.setVisibility(View.VISIBLE);
        hint.setText("Connecting to the " + f.name() + "...");
        currentToken = f.token;
        prefs.edit().putString("host", f.host).putInt("port", f.port).apply();
        origin = "http://" + f.host + ":" + f.port;
        // Only a device that proved it knows a token gets that token. The token goes in the fragment, which
        // is not sent over the network; the page stores it and removes it from the address.
        web.loadUrl(origin + "/?v=" + System.currentTimeMillis() + (f.proven ? "#t=" + f.token : ""));
    }

    /** What the page may ask of the app. Nothing here gives anything back to the page. */
    private final class Bridge {
        @JavascriptInterface public void paired(String t) {
            if (t != null && t.matches("[0-9a-f]{32}")) { addToken(t); currentToken = t; }
        }
        /** The device on screen refused its token: forget that one only, never another device's. */
        @JavascriptInterface public void forget() {
            String t = currentToken;
            currentToken = "";
            if (t.length() > 0) removeToken(t);
        }
        @JavascriptInterface public void switchDevice() {
            ui.post(new Runnable() { public void run() { if (resumed) { searchRun++; searching = false; lookFor(true); } } });
        }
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
                if (Finder.probe(host, port, tokens(), 1500) == null && Finder.probe(host, port, tokens(), 1500) == null)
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
