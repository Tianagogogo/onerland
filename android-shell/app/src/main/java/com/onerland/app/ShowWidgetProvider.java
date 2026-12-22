package com.onerland.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.TypedValue;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;
import java.util.Locale;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class ShowWidgetProvider extends AppWidgetProvider {
    static final String ACTION_REFRESH = "com.onerland.app.action.REFRESH_WIDGET";
    private static final String DATA_URL = "https://onerland.com/data/shows-fallback.json";
    private static final String PREFS = "onerland_widget_shows";
    private static final String KEY_CACHE = "shows_json";
    private static final String TZ = "Asia/Shanghai";
    private static final long DAY_MS = 24L * 60L * 60L * 1000L;
    private static final int REQ_REFRESH = 9301;
    private static final Pattern YMD = Pattern.compile("(\\d{4})[-/.年](\\d{1,2})[-/.月](\\d{1,2})");
    private static final Object REFRESH_LOCK = new Object();
    private static boolean refreshing = false;

    private static final class ShowInfo {
        final String artist;
        final String station;
        final String date;
        final String dateLabel;
        final String countdown;

        ShowInfo(String artist, String station, String date, String dateLabel, String countdown) {
            this.artist = artist;
            this.station = station;
            this.date = date;
            this.dateLabel = dateLabel;
            this.countdown = countdown;
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        scheduleDaily(context);
        refreshAsync(context);
    }

    @Override
    public void onEnabled(Context context) {
        scheduleDaily(context);
        refreshAsync(context);
    }

    @Override
    public void onDisabled(Context context) {
        cancelDaily(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent == null ? "" : String.valueOf(intent.getAction());
        if (ACTION_REFRESH.equals(action)
                || Intent.ACTION_DATE_CHANGED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            scheduleDaily(context);
            refreshAsync(context);
        }
    }

    static void triggerRefresh(Context context) {
        Intent intent = new Intent(context, ShowWidgetProvider.class);
        intent.setAction(ACTION_REFRESH);
        context.sendBroadcast(intent);
    }

    private static void scheduleDaily(Context context) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return;
        Intent intent = new Intent(context, ShowWidgetProvider.class);
        intent.setAction(ACTION_REFRESH);
        PendingIntent pendingIntent = PendingIntent.getBroadcast(
                context,
                REQ_REFRESH,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        alarmManager.setInexactRepeating(
                AlarmManager.RTC,
                System.currentTimeMillis() + DAY_MS,
                DAY_MS,
                pendingIntent);
    }

    private static void cancelDaily(Context context) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return;
        Intent intent = new Intent(context, ShowWidgetProvider.class);
        intent.setAction(ACTION_REFRESH);
        PendingIntent pendingIntent = PendingIntent.getBroadcast(
                context,
                REQ_REFRESH,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        alarmManager.cancel(pendingIntent);
    }

    private void refreshAsync(final Context context) {
        final Context appContext = context.getApplicationContext();
        synchronized (REFRESH_LOCK) {
            if (refreshing) return;
            refreshing = true;
        }
        final PendingResult pendingResult = goAsync();
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    SharedPreferences prefs = appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
                    String fetched = fetchJson();
                    String raw;
                    if (fetched != null && fetched.trim().startsWith("[")) {
                        raw = fetched;
                        prefs.edit().putString(KEY_CACHE, raw).apply();
                    } else {
                        raw = prefs.getString(KEY_CACHE, "");
                    }
                    renderAll(appContext, raw);
                } catch (Throwable ignored) {
                    try {
                        renderAll(appContext,
                                appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_CACHE, ""));
                    } catch (Throwable ignoredAgain) {
                        // 小组件渲染失败时不崩溃，保留系统上次画面
                    }
                } finally {
                    synchronized (REFRESH_LOCK) {
                        refreshing = false;
                    }
                    if (pendingResult != null) pendingResult.finish();
                }
            }
        }, "onerland-widget-refresh").start();
    }

    private static String fetchJson() {
        HttpURLConnection connection = null;
        try {
            URL url = new URL(DATA_URL);
            connection = (HttpURLConnection) url.openConnection();
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(8000);
            connection.setInstanceFollowRedirects(true);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("User-Agent", "ONERLAND-Widget/1.1.0");
            if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) return null;
            StringBuilder out = new StringBuilder();
            try (InputStream in = connection.getInputStream();
                 BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) out.append(line);
            }
            return out.toString();
        } catch (Exception ignored) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static void renderAll(Context context, String raw) {
        ShowInfo info = parseNextShow(raw);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_onerland);
        if (info == null) {
            views.setTextViewText(R.id.widget_show_title, "ONERLAND");
            views.setTextViewText(R.id.widget_show_date, "");
            views.setTextViewText(R.id.widget_countdown, "暂无待开演场次");
            views.setTextViewTextSize(R.id.widget_countdown, TypedValue.COMPLEX_UNIT_SP, 14f);
        } else {
            views.setTextViewText(R.id.widget_show_title, info.artist + " · " + info.station);
            views.setTextViewText(R.id.widget_show_date, info.dateLabel);
            views.setTextViewText(R.id.widget_countdown, info.countdown);
            views.setTextViewTextSize(R.id.widget_countdown, TypedValue.COMPLEX_UNIT_SP, 24f);
        }
        views.setOnClickPendingIntent(R.id.widget_countdown_area,
                launchIntent(context, "shows", 9401, true));
        views.setOnClickPendingIntent(R.id.widget_btn_materials,
                launchIntent(context, "materials", 9402, false));
        views.setOnClickPendingIntent(R.id.widget_btn_shows,
                launchIntent(context, "shows", 9403, false));
        views.setOnClickPendingIntent(R.id.widget_btn_chant,
                launchIntent(context, "chant", 9404, false));
        views.setOnClickPendingIntent(R.id.widget_btn_tools,
                launchIntent(context, "tools", 9405, false));
        views.setOnClickPendingIntent(R.id.widget_btn_phone,
                launchIntent(context, "phone", 9406, false));

        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, ShowWidgetProvider.class));
        for (int id : ids) manager.updateAppWidget(id, views);
    }

    private static PendingIntent launchIntent(Context context, String feature, int requestCode, boolean refresh) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction("com.onerland.app.action.OPEN_SHORTCUT");
        intent.putExtra("shortcut", feature);
        if (refresh) intent.putExtra("widget_refresh", true);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_CLEAR_TOP
                | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(
                context,
                requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static ShowInfo parseNextShow(String raw) {
        if (raw == null || raw.trim().isEmpty()) return null;
        try {
            JSONArray rows = new JSONArray(raw);
            Calendar today = todayShanghai();
            String todayText = formatYmd(today);
            ShowInfo best = null;
            for (int i = 0; i < rows.length(); i++) {
                JSONObject row = rows.optJSONObject(i);
                if (row == null) continue;
                String title = row.optString("title", "").trim();
                if (title.startsWith("ARCHIVE|")) continue;

                JSONObject meta = new JSONObject();
                String platform = row.optString("platform", "");
                if (platform.startsWith("META:")) {
                    try {
                        meta = new JSONObject(platform.substring(5));
                    } catch (Exception ignored) {
                        meta = new JSONObject();
                    }
                }
                String status = meta.optString("status", "").trim().toLowerCase(Locale.ROOT);
                if ("canceled".equals(status) || "cancelled".equals(status)) continue;

                String date = normalizeDate(meta.optString("date", ""));
                if (date.isEmpty()) date = dateFromTitle(title);
                if (!isYmd(date) || date.compareTo(todayText) < 0) continue;

                // 连开多天按开始日期排序，取最早一天
                if (best == null || date.compareTo(best.date) < 0) {
                    best = buildInfo(title, meta, date, today);
                }
            }
            return best;
        } catch (Exception ignored) {
            return null;
        }
    }

    private static ShowInfo buildInfo(String title, JSONObject meta, String date, Calendar today) {
        String[] parts = title.split("\\|");
        String artist = parts.length > 0 && !parts[0].trim().isEmpty() ? parts[0].trim() : "ONER";
        String city = meta.optString("city", "").trim();
        String theme = meta.optString("theme", "").trim();
        String titleBody = parts.length > 1 ? parts[1].trim() : "";
        String venue = meta.optString("venue", "").trim();
        String station = stationFrom(theme, titleBody, city, venue);

        String[] ymd = date.split("-");
        int year = Integer.parseInt(ymd[0]);
        int month = Integer.parseInt(ymd[1]);
        int day = Integer.parseInt(ymd[2]);
        Calendar target = Calendar.getInstance(TimeZone.getTimeZone(TZ), Locale.US);
        target.clear();
        target.set(year, month - 1, day);
        long days = Math.round((target.getTimeInMillis() - today.getTimeInMillis()) / (double) DAY_MS);
        String countdown = days <= 0 ? "今天开演" : "还有 " + days + " 天";
        String dateLabel = String.format(Locale.CHINA, "%d月%d日", month, day);
        return new ShowInfo(artist, station, date, dateLabel, countdown);
    }

    private static String stationFrom(String theme, String titleBody, String city, String venue) {
        String fromTheme = stationTail(theme);
        if (!fromTheme.isEmpty()) return fromTheme;
        String fromTitle = stationTail(titleBody);
        if (!fromTitle.isEmpty()) return fromTitle;
        if (city != null && !city.trim().isEmpty()) {
            String c = city.trim().replaceAll("市$", "");
            return c.endsWith("站") ? c : c + "站";
        }
        if (venue != null && !venue.trim().isEmpty()) return venue.trim();
        return "演出";
    }

    private static String stationTail(String text) {
        String t = text == null ? "" : text.trim();
        int dot = Math.max(t.lastIndexOf("·"), t.lastIndexOf("•"));
        if (dot >= 0 && dot + 1 < t.length()) {
            String tail = t.substring(dot + 1).trim();
            if (tail.endsWith("站")) return tail;
        }
        return "";
    }

    private static Calendar todayShanghai() {
        TimeZone tz = TimeZone.getTimeZone(TZ);
        Calendar now = Calendar.getInstance(tz);
        Calendar out = Calendar.getInstance(tz, Locale.US);
        out.clear();
        out.set(now.get(Calendar.YEAR), now.get(Calendar.MONTH), now.get(Calendar.DAY_OF_MONTH));
        return out;
    }

    private static String formatYmd(Calendar calendar) {
        return String.format(Locale.US, "%04d-%02d-%02d",
                calendar.get(Calendar.YEAR), calendar.get(Calendar.MONTH) + 1, calendar.get(Calendar.DAY_OF_MONTH));
    }

    private static String normalizeDate(String raw) {
        if (raw == null) return "";
        Matcher matcher = YMD.matcher(raw.trim());
        if (!matcher.find()) return "";
        return String.format(Locale.US, "%04d-%02d-%02d",
                Integer.parseInt(matcher.group(1)),
                Integer.parseInt(matcher.group(2)),
                Integer.parseInt(matcher.group(3)));
    }

    private static String dateFromTitle(String title) {
        if (title == null) return "";
        String[] parts = title.split("\\|");
        for (int i = parts.length - 1; i >= 0; i--) {
            String date = normalizeDate(parts[i]);
            if (!date.isEmpty()) return date;
        }
        return "";
    }

    private static boolean isYmd(String value) {
        return value != null && value.matches("\\d{4}-\\d{2}-\\d{2}");
    }
}