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
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * Finds Joudify on the home network: on the PC, on the TV, or both. Plain Java (no Android
 * classes), so it can be tried on a PC. A phone can be paired with several of them: it keeps one
 * token for each and only ever hands a token to the device that proves it already knows it.
 */
public final class Finder {
    public static final int FIRST_PORT = 8730;   // remote-main.js starts here and moves up if it is taken
    private static final Pattern PROOF = Pattern.compile("\"proof\"\\s*:\\s*\"([0-9a-f]*)\"");
    private static final Pattern KIND = Pattern.compile("\"kind\"\\s*:\\s*\"tv\"");

    public static final class Found {
        public final String host; public final int port;
        /** true: it proved it knows one of our tokens, so this phone was paired with it */
        public final boolean proven;
        /** the token it proved ("" when not proven) */
        public final String token;
        /** true: Joudify on a TV; false: on a PC */
        public final boolean tv;
        Found(String host, int port, String token, boolean tv) { this.host = host; this.port = port; this.token = token; this.proven = token.length() > 0; this.tv = tv; }
        public String name() { return tv ? "TV" : "PC"; }
    }

    private Finder() {}

    static String hex(byte[] b) {
        StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(String.format("%02x", x & 0xff));
        return s.toString();
    }

    /** Asks one address "are you Joudify?". Null when it is not, or does not answer in time. */
    public static Found probe(String host, int port, List<String> tokens, int timeoutMs) {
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
            String proven = "";
            Matcher m = PROOF.matcher(body);
            if (tokens != null && m.find() && m.group(1).length() > 0) {
                for (String token : tokens) {
                    if (token == null || token.length() == 0) continue;
                    Mac mac = Mac.getInstance("HmacSHA256");
                    mac.init(new SecretKeySpec(token.getBytes("UTF-8"), "HmacSHA256"));
                    if (hex(mac.doFinal(nonce.getBytes("UTF-8"))).equals(m.group(1))) { proven = token; break; }
                }
            }
            return new Found(host, port, proven, KIND.matcher(body).find());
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

    private static List<Found> scan(List<String> hosts, final int port, final List<String> tokens) {
        final List<Found> out = Collections.synchronizedList(new ArrayList<Found>());
        ExecutorService pool = Executors.newFixedThreadPool(48);
        for (final String h : hosts) {
            pool.execute(new Runnable() {
                public void run() {
                    Found f = probe(h, port, tokens, 450);
                    if (f != null) out.add(f);
                }
            });
        }
        pool.shutdown();
        try { pool.awaitTermination(20, TimeUnit.SECONDS); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        pool.shutdownNow();
        return new ArrayList<Found>(out);
    }

    /** Where Joudify was last time, if it is still there. */
    public static Found last(String lastHost, int lastPort, List<String> tokens) {
        if (lastHost == null || lastHost.length() == 0) return null;
        return probe(lastHost, lastPort > 0 ? lastPort : FIRST_PORT, tokens, 900);
    }

    /**
     * Every Joudify on the home network (a PC, a TV, or both), paired ones first.
     * The next ports are tried only when the first one has nothing (it moves up when taken).
     */
    public static List<Found> searchAll(String lastHost, int lastPort, List<String> tokens) {
        List<Found> all = new ArrayList<Found>();
        Found f = last(lastHost, lastPort, tokens);
        if (f != null) all.add(f);
        List<String> hosts = neighbours();
        for (int port = FIRST_PORT; port < FIRST_PORT + 3; port++) {
            for (Found x : scan(hosts, port, tokens)) {
                boolean seen = false;
                for (Found y : all) if (y.host.equals(x.host)) seen = true;
                if (!seen) all.add(x);
            }
            if (!all.isEmpty()) break;
        }
        List<Found> out = new ArrayList<Found>();
        for (Found x : all) if (x.proven) out.add(x);
        for (Found x : all) if (!x.proven) out.add(x);
        return out;
    }

    /** Try it on a PC:  java -cp classes com.yusif.joudifyremote.Finder [host port [token ...]] */
    public static void main(String[] a) {
        List<String> tokens = new ArrayList<String>();
        for (int i = 2; i < a.length; i++) tokens.add(a[i]);
        if (a.length >= 2) {
            Found f = probe(a[0], Integer.parseInt(a[1]), tokens, 1500);
            System.out.println(f == null ? "not found" : f.host + ":" + f.port + (f.proven ? " proven" : " unproven") + (f.tv ? " tv" : ""));
            return;
        }
        List<Found> all = searchAll("", 0, tokens);
        if (all.isEmpty()) System.out.println("not found");
        for (Found f : all) System.out.println(f.host + ":" + f.port + (f.proven ? " proven" : " unproven") + (f.tv ? " tv" : ""));
    }
}
