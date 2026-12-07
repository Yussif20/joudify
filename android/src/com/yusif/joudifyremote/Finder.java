package com.yusif.joudifyremote;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.URL;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** Finds Joudify on the home network. Plain Java (no Android classes), so it can be tried on a PC. */
public final class Finder {
    public static final int FIRST_PORT = 8730;   // remote-main.js starts here and moves up if it is taken
    private static final Pattern PROOF = Pattern.compile("\"proof\"\\s*:\\s*\"([0-9a-f]*)\"");

    public static final class Found {
        public final String host; public final int port;
        /** true: the PC proved it knows our token, so it is the PC this phone was paired with */
        public final boolean proven;
        Found(String host, int port, boolean proven) { this.host = host; this.port = port; this.proven = proven; }
    }

    private Finder() {}

    static String hex(byte[] b) {
        StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(String.format("%02x", x & 0xff));
        return s.toString();
    }

    /** Asks one address "are you Joudify?". Null when it is not, or does not answer in time. */
    public static Found probe(String host, int port, String token, int timeoutMs) {
        HttpURLConnection c = null;
        try {
            byte[] nb = new byte[16];
            new SecureRandom().nextBytes(nb);
            String nonce = hex(nb);
            c = (HttpURLConnection) new URL("http://" + host + ":" + port + "/api/ping?n=" + nonce).openConnection();
            c.setConnectTimeout(timeoutMs); c.setReadTimeout(Math.max(timeoutMs, 1500));
            c.setUseCaches(false); c.setInstanceFollowRedirects(false);
            if (c.getResponseCode() != 200) return null;
            InputStream in = c.getInputStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[512]; int n;
            while ((n = in.read(buf)) > 0 && out.size() < 4096) out.write(buf, 0, n);
            String body = out.toString("UTF-8");
            if (!body.contains("\"joudify\":1")) return null;
            boolean proven = false;
            Matcher m = PROOF.matcher(body);
            if (token != null && token.length() > 0 && m.find()) {
                Mac mac = Mac.getInstance("HmacSHA256");
                mac.init(new SecretKeySpec(token.getBytes("UTF-8"), "HmacSHA256"));
                proven = hex(mac.doFinal(nonce.getBytes("UTF-8"))).equals(m.group(1));
            }
            return new Found(host, port, proven);
        } catch (Exception e) {
            return null;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** Every address of the phone's own Wi-Fi network(s): x.y.z.1 to x.y.z.254. */
    public static List<String> neighbours() {
        LinkedHashSet<String> out = new LinkedHashSet<String>();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (ni.isLoopback() || !ni.isUp()) continue;
                for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                    InetAddress a = ia.getAddress();
                    if (!(a instanceof Inet4Address) || !a.isSiteLocalAddress()) continue;
                    byte[] b = a.getAddress();
                    String base = (b[0] & 0xff) + "." + (b[1] & 0xff) + "." + (b[2] & 0xff) + ".";
                    for (int i = 1; i < 255; i++) if (i != (b[3] & 0xff)) out.add(base + i);
                }
            }
        } catch (Exception e) { /* no network: nothing to try */ }
        return new ArrayList<String>(out);
    }

    private static Found scan(List<String> hosts, final int port, final String token) {
        final AtomicReference<Found> proven = new AtomicReference<Found>();
        final AtomicReference<Found> any = new AtomicReference<Found>();
        ExecutorService pool = Executors.newFixedThreadPool(48);
        for (final String h : hosts) {
            pool.execute(new Runnable() {
                public void run() {
                    if (proven.get() != null) return;
                    Found f = probe(h, port, token, 450);
                    if (f == null) return;
                    if (f.proven) proven.compareAndSet(null, f); else any.compareAndSet(null, f);
                }
            });
        }
        pool.shutdown();
        try { pool.awaitTermination(20, TimeUnit.SECONDS); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        pool.shutdownNow();
        return proven.get() != null ? proven.get() : any.get();
    }

    /**
     * Looks where Joudify was last time, then over the whole home network.
     * A PC that proves it knows the token wins; otherwise any Joudify (the phone then pairs with the code).
     */
    public static Found search(String lastHost, int lastPort, String token) {
        Found best = null, f;
        if (lastHost != null && lastHost.length() > 0) {
            f = probe(lastHost, lastPort > 0 ? lastPort : FIRST_PORT, token, 900);
            if (f != null && f.proven) return f;
            best = f;
        }
        List<String> hosts = neighbours();
        for (int port = FIRST_PORT; port < FIRST_PORT + 3; port++) {
            f = scan(hosts, port, token);
            if (f != null && f.proven) return f;
            if (best == null) best = f;
            if (best != null && (token == null || token.length() == 0)) return best;
        }
        return best;
    }

    /** Try it on a PC:  java -cp classes com.yusif.joudifyremote.Finder [host port [token]] */
    public static void main(String[] a) {
        Found f = a.length >= 2 ? probe(a[0], Integer.parseInt(a[1]), a.length > 2 ? a[2] : "", 1500) : search("", 0, "");
        System.out.println(f == null ? "not found" : f.host + ":" + f.port + (f.proven ? " proven" : " unproven"));
    }
}
