package com.tankvar.game;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 从 B站公开接口下载视频的音频流（DASH 音轨，AAC/m4a）。 */
final class Bili {
    private static final String UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
    private static final long MAX_BYTES = 60L * 1024 * 1024;
    private static final Pattern BV = Pattern.compile("BV[0-9A-Za-z]{10}");
    private static final Pattern SHORT = Pattern.compile("https?://b23\\.tv/[0-9A-Za-z]+");

    private static String cookie;

    static String download(String input, File out) throws Exception {
        // 不带访客 cookie 时接口返回 412
        JSONObject finger = api("https://api.bilibili.com/x/frontend/finger/spi");
        cookie = "buvid3=" + finger.getString("b_3") + "; buvid4=" + finger.getString("b_4");

        String bvid = find(BV, input);
        if (bvid == null) {
            String link = find(SHORT, input);
            if (link != null) {
                HttpURLConnection c = open(link);
                c.setInstanceFollowRedirects(false);
                String location = c.getHeaderField("Location");
                c.disconnect();
                if (location != null) bvid = find(BV, location);
            }
        }
        if (bvid == null) throw new IOException("没有找到 BV 号");

        JSONObject view = api("https://api.bilibili.com/x/web-interface/view?bvid=" + bvid);
        String title = view.getString("title");
        long cid = view.getLong("cid");
        JSONObject play = api("https://api.bilibili.com/x/player/playurl?bvid=" + bvid + "&cid=" + cid + "&fnval=16");
        JSONObject dash = play.optJSONObject("dash");
        JSONArray audio = dash == null ? null : dash.optJSONArray("audio");
        if (audio == null || audio.length() == 0) throw new IOException("该视频没有可提取的音频");
        JSONObject track = audio.getJSONObject(0);
        JSONArray backup = track.optJSONArray("backupUrl");
        IOException failure = null;
        // 部分 CDN 节点会拒绝请求，逐个尝试
        for (int i = -1; i < (backup == null ? 0 : backup.length()); i++) {
            HttpURLConnection c = open(i < 0 ? track.getString("baseUrl") : backup.getString(i));
            c.setRequestProperty("Referer", "https://www.bilibili.com/video/" + bvid);
            c.setRequestProperty("Range", "bytes=0-");
            try (InputStream in = c.getInputStream(); OutputStream os = new FileOutputStream(out)) {
                copy(in, os);
                return title;
            } catch (IOException e) {
                failure = e;
            } finally {
                c.disconnect();
            }
        }
        throw new IOException("音频下载失败: " + failure.getMessage());
    }

    private static String find(Pattern p, String s) {
        Matcher m = p.matcher(s);
        return m.find() ? m.group() : null;
    }

    private static HttpURLConnection open(String url) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setRequestProperty("User-Agent", UA);
        c.setRequestProperty("Referer", "https://www.bilibili.com/");
        if (cookie != null) c.setRequestProperty("Cookie", cookie);
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        return c;
    }

    private static void copy(InputStream in, OutputStream os) throws IOException {
        byte[] buf = new byte[65536];
        long total = 0;
        for (int n; (n = in.read(buf)) > 0; ) {
            total += n;
            if (total > MAX_BYTES) throw new IOException("音频超过 60MB");
            os.write(buf, 0, n);
        }
    }

    private static JSONObject api(String url) throws Exception {
        ByteArrayOutputStream os = new ByteArrayOutputStream();
        try (InputStream in = open(url).getInputStream()) {
            copy(in, os);
        }
        JSONObject json = new JSONObject(os.toString("UTF-8"));
        if (json.getInt("code") != 0) throw new IOException(json.optString("message", "接口返回错误"));
        return json.getJSONObject("data");
    }
}
