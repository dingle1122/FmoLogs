package com.fmologs.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;

import androidx.core.content.FileProvider;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "FmoUpdater")
public class FmoUpdaterPlugin extends Plugin {

    private static final String TAG = "FmoUpdaterPlugin";
    private static final String CHANNEL_ID = "fmo_update";
    private static final String APK_MIME_TYPE = "application/vnd.android.package-archive";
    private static final String UPDATE_APK_NAME = "FmoLogs-update.apk";
    private static final String UPDATE_TMP_NAME = "FmoLogs-update.tmp.apk";
    private static final int NOTIFICATION_ID = 2601;
    private static final int READY_NOTIFICATION_ID = 2602;
    private static final int CONNECT_TIMEOUT_MS = 15000;
    private static final int READ_TIMEOUT_MS = 120000;
    private static final int MAX_REDIRECTS = 5;
    private static final long PROGRESS_THROTTLE_MS = 250L;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final AtomicBoolean downloading = new AtomicBoolean(false);
    private volatile boolean cancelRequested = false;
    private volatile HttpURLConnection currentConnection = null;
    private volatile File currentDownloadFile = null;
    private volatile File downloadedApkFile = null;

    @PluginMethod
    public void getCurrentVersion(PluginCall call) {
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            JSObject ret = new JSObject();
            ret.put("versionName", info.versionName);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                ret.put("versionCode", info.getLongVersionCode());
            } else {
                ret.put("versionCode", info.versionCode);
            }
            call.resolve(ret);
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? "getCurrentVersion failed" : e.getMessage());
        }
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String apkUrl = call.getString("apkUrl");
        String sha256 = call.getString("sha256", "");
        if (apkUrl == null || apkUrl.trim().isEmpty()) {
            call.reject("apkUrl is required");
            return;
        }
        final String trimmedUrl = apkUrl.trim();
        try {
            URL parsed = new URL(trimmedUrl);
            if (!"https".equalsIgnoreCase(parsed.getProtocol())) {
                call.reject("Only HTTPS apkUrl is allowed");
                return;
            }
        } catch (Exception e) {
            call.reject("Invalid apkUrl");
            return;
        }

        if (!downloading.compareAndSet(false, true)) {
            call.reject("Update download already in progress");
            return;
        }

        cancelRequested = false;
        try {
            executor.execute(() -> {
                File dir = new File(getContext().getCacheDir(), "updates");
                File tmpFile = new File(dir, UPDATE_TMP_NAME);
                File finalFile = new File(dir, UPDATE_APK_NAME);
                try {
                    downloadApk(trimmedUrl, dir, tmpFile);
                    if (sha256 != null && !sha256.trim().isEmpty()) {
                        String actual = sha256(tmpFile);
                        if (!actual.equalsIgnoreCase(sha256.trim())) {
                            deleteUpdateFiles(tmpFile, finalFile);
                            clearNotification();
                            call.reject("APK SHA-256 mismatch");
                            return;
                        }
                    }
                    if (!verifyApkSignatureMatchesSelf(getContext(), tmpFile)) {
                        deleteUpdateFiles(tmpFile, finalFile);
                        clearNotification();
                        call.reject("APK signature mismatch");
                        return;
                    }
                    if (finalFile.exists() && !finalFile.delete()) {
                        throw new IllegalStateException("Cannot replace existing update APK");
                    }
                    if (!tmpFile.renameTo(finalFile)) {
                        throw new IllegalStateException("Cannot finalize downloaded update APK");
                    }
                    downloadedApkFile = finalFile;
                    showReadyNotification(finalFile);
                    JSObject ret = new JSObject();
                    ret.put("path", finalFile.getAbsolutePath());
                    call.resolve(ret);
                    mainHandler.post(() -> installApk(finalFile, true));
                } catch (Exception e) {
                    deleteUpdateFiles(tmpFile, finalFile);
                    clearNotification();
                    Log.e(TAG, "downloadAndInstall failed", e);
                    call.reject(e.getMessage() == null ? "downloadAndInstall failed" : e.getMessage());
                } finally {
                    downloading.set(false);
                }
            });
        } catch (Exception e) {
            downloading.set(false);
            call.reject(e.getMessage() == null ? "downloadAndInstall failed" : e.getMessage());
        }
    }

    @PluginMethod
    public void cancelUpdate(PluginCall call) {
        cancelCurrentDownload();
        JSObject ret = new JSObject();
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void installDownloadedUpdate(PluginCall call) {
        File apkFile = downloadedApkFile;
        if (apkFile == null || !apkFile.exists()) {
            File fallback = new File(getContext().getCacheDir(), "updates/" + UPDATE_APK_NAME);
            if (fallback.exists()) {
                apkFile = fallback;
                downloadedApkFile = apkFile;
            } else {
                call.reject("No downloaded update found");
                return;
            }
        }
        if (!installApk(apkFile)) {
            call.reject("APK signature verification failed or installer unavailable");
            return;
        }
        JSObject ret = new JSObject();
        ret.put("path", apkFile.getAbsolutePath());
        call.resolve(ret);
    }

    @Override
    protected void handleOnDestroy() {
        cancelCurrentDownload();
        mainHandler.removeCallbacksAndMessages(null);
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    private void cancelCurrentDownload() {
        cancelRequested = true;
        HttpURLConnection conn = currentConnection;
        if (conn != null) {
            try {
                conn.disconnect();
            } catch (Exception ignore) {}
        }
        File file = currentDownloadFile;
        if (file != null && file.exists()) {
            //noinspection ResultOfMethodCallIgnored
            file.delete();
        }
        downloadedApkFile = null;
        clearNotification();
    }

    private void deleteUpdateFiles(File tmpFile, File finalFile) {
        if (tmpFile != null && tmpFile.exists()) {
            //noinspection ResultOfMethodCallIgnored
            tmpFile.delete();
        }
        if (finalFile != null && finalFile.exists()) {
            //noinspection ResultOfMethodCallIgnored
            finalFile.delete();
        }
        downloadedApkFile = null;
    }

    private void downloadApk(String apkUrl, File dir, File tmpFile) throws Exception {
        HttpURLConnection conn = openSecureHttpsConnection(apkUrl);
        currentConnection = conn;
        try {
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                throw new IllegalStateException("Download failed: HTTP " + code);
            }
            long totalBytes = conn.getContentLengthLong();

            if (!dir.exists() && !dir.mkdirs()) {
                throw new IllegalStateException("Cannot create update cache directory");
            }
            if (tmpFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                tmpFile.delete();
            }
            currentDownloadFile = tmpFile;

            long lastNotifyTimeMs = 0L;
            int lastNotifyPercent = -1;
            long downloaded = 0L;

            try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(tmpFile)) {
                byte[] buf = new byte[64 * 1024];
                int len;
                while ((len = in.read(buf)) != -1) {
                    if (cancelRequested || Thread.currentThread().isInterrupted()) {
                        throw new InterruptedException("Update cancelled");
                    }
                    out.write(buf, 0, len);
                    downloaded += len;
                    double percent = totalBytes > 0 ? (downloaded * 100.0 / totalBytes) : 0;
                    int intPercent = (int) Math.floor(Math.max(0, Math.min(100, percent)));
                    long now = SystemClock.elapsedRealtime();
                    if (now - lastNotifyTimeMs >= PROGRESS_THROTTLE_MS
                            || (totalBytes > 0 && intPercent != lastNotifyPercent)) {
                        lastNotifyTimeMs = now;
                        lastNotifyPercent = intPercent;
                        notifyProgress(percent, downloaded, totalBytes > 0 ? totalBytes : 0, "downloading");
                    }
                }
                out.flush();
            }
            notifyProgress(totalBytes > 0 ? 100.0 : 0, downloaded, totalBytes > 0 ? totalBytes : 0, "downloading");
        } finally {
            try {
                conn.disconnect();
            } catch (Exception ignore) {}
            currentConnection = null;
            currentDownloadFile = null;
        }
    }

    private HttpURLConnection openSecureHttpsConnection(String startUrl) throws Exception {
        URL currentUrl = new URL(startUrl);
        for (int redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
            if (!"https".equalsIgnoreCase(currentUrl.getProtocol())) {
                throw new SecurityException("Only HTTPS URLs are allowed");
            }
            HttpURLConnection conn = (HttpURLConnection) currentUrl.openConnection();
            currentConnection = conn;
            conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(READ_TIMEOUT_MS);
            conn.setInstanceFollowRedirects(false);
            conn.connect();

            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM
                    || code == HttpURLConnection.HTTP_MOVED_TEMP
                    || code == HttpURLConnection.HTTP_SEE_OTHER
                    || code == 307
                    || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.trim().isEmpty()) {
                    throw new IllegalStateException("Redirect missing Location header");
                }
                currentUrl = new URL(currentUrl, location.trim());
                if (!"https".equalsIgnoreCase(currentUrl.getProtocol())) {
                    throw new SecurityException("Redirect to non-HTTPS URL is not allowed");
                }
                continue;
            }
            return conn;
        }
        throw new IllegalStateException("Too many redirects");
    }

    private String sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (FileInputStream in = new FileInputStream(file)) {
            byte[] buf = new byte[64 * 1024];
            int len;
            while ((len = in.read(buf)) != -1) {
                digest.update(buf, 0, len);
            }
        }

        byte[] hash = digest.digest();
        StringBuilder hex = new StringBuilder(hash.length * 2);
        for (byte b : hash) {
            hex.append(String.format("%02x", b));
        }
        return hex.toString();
    }

    @SuppressWarnings("deprecation")
    public static boolean verifyApkSignatureMatchesSelf(Context ctx, File apkFile) {
        if (ctx == null || apkFile == null || !apkFile.exists()) {
            Log.w(TAG, "APK signature verify failed: context or apkFile missing");
            return false;
        }
        try {
            PackageManager pm = ctx.getPackageManager();
            if (pm == null) {
                Log.w(TAG, "APK signature verify failed: PackageManager unavailable");
                return false;
            }
            String selfPackageName = ctx.getPackageName();
            PackageInfo selfInfo;
            PackageInfo apkInfo;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                // Android 9/10/13 的 AOSP PackageManager.getPackageArchiveInfo 仅检查 GET_SIGNATURES
                // 才触发 collectCertificates()，单传 GET_SIGNING_CERTIFICATES 会导致 signingInfo 为 null。
                int flags = PackageManager.GET_SIGNING_CERTIFICATES | PackageManager.GET_SIGNATURES;
                selfInfo = pm.getPackageInfo(selfPackageName, flags);
                apkInfo = pm.getPackageArchiveInfo(apkFile.getAbsolutePath(), flags);
            } else {
                selfInfo = pm.getPackageInfo(selfPackageName, PackageManager.GET_SIGNATURES);
                apkInfo = pm.getPackageArchiveInfo(apkFile.getAbsolutePath(), PackageManager.GET_SIGNATURES);
            }
            if (selfInfo == null || apkInfo == null) {
                Log.w(TAG, "APK signature verify failed: selfInfo=" + (selfInfo != null)
                        + ", apkInfo=" + (apkInfo != null) + ", path=" + apkFile.getAbsolutePath());
                return false;
            }
            if (apkInfo.packageName == null || !selfPackageName.equals(apkInfo.packageName)) {
                Log.w(TAG, "APK signature verify failed: packageName mismatch, expected="
                        + selfPackageName + ", actual=" + apkInfo.packageName);
                return false;
            }

            Set<String> selfDigests = extractSigningDigests(selfInfo);
            Set<String> apkDigests = extractSigningDigests(apkInfo);
            if (selfDigests == null || selfDigests.isEmpty() || apkDigests == null || apkDigests.isEmpty()) {
                Log.w(TAG, "APK signature verify failed: empty digests, selfEmpty="
                        + (selfDigests == null || selfDigests.isEmpty())
                        + ", apkEmpty=" + (apkDigests == null || apkDigests.isEmpty())
                        + ", sdk=" + Build.VERSION.SDK_INT);
                return false;
            }
            boolean matched = selfDigests.equals(apkDigests);
            if (!matched) {
                Log.w(TAG, "APK signature verify failed: digest mismatch, self=" + selfDigests
                        + ", apk=" + apkDigests);
            }
            return matched;
        } catch (Exception e) {
            Log.e(TAG, "Failed to verify APK signature", e);
            return false;
        }
    }

    @SuppressWarnings("deprecation")
    private static Set<String> extractSigningDigests(PackageInfo info) throws Exception {
        if (info == null) return null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && info.signingInfo != null) {
            SigningInfo signingInfo = info.signingInfo;
            Signature[] sigs = signingInfo.getApkContentsSigners();
            if (sigs == null || sigs.length == 0) {
                sigs = signingInfo.getSigningCertificateHistory();
            }
            Set<String> digests = signatureDigests(sigs);
            if (digests != null && !digests.isEmpty()) {
                return digests;
            }
        }
        return signatureDigests(info.signatures);
    }

    private static Set<String> signatureDigests(Signature[] signatures) throws Exception {
        if (signatures == null || signatures.length == 0) return null;
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        Set<String> digests = new HashSet<>(signatures.length);
        for (Signature sig : signatures) {
            if (sig == null) continue;
            md.reset();
            byte[] hash = md.digest(sig.toByteArray());
            StringBuilder hex = new StringBuilder(hash.length * 2);
            for (byte b : hash) {
                hex.append(String.format("%02x", b));
            }
            digests.add(hex.toString());
        }
        return digests;
    }

    private boolean installApk(File apkFile) {
        return installApk(apkFile, false);
    }

    private boolean installApk(File apkFile, boolean alreadyVerified) {
        Context ctx = getContext();
        if (ctx == null || apkFile == null || !apkFile.exists()) {
            return false;
        }
        if (!alreadyVerified && !verifyApkSignatureMatchesSelf(ctx, apkFile)) {
            Log.e(TAG, "Refusing to install APK: signing certificate mismatch");
            //noinspection ResultOfMethodCallIgnored
            apkFile.delete();
            if (apkFile.equals(downloadedApkFile)) {
                downloadedApkFile = null;
            }
            clearNotification();
            return false;
        }

        Uri uri = FileProvider.getUriForFile(
                ctx,
                ctx.getPackageName() + ".fileprovider",
                apkFile
        );

        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(uri, APK_MIME_TYPE);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            ctx.startActivity(intent);
            return true;
        } catch (ActivityNotFoundException | SecurityException e) {
            Log.e(TAG, "Failed to start APK installer activity", e);
            return false;
        }
    }

    private void notifyProgress(double percent, long downloadedBytes, long totalBytes, String status) {
        JSObject data = new JSObject();
        data.put("percent", Math.max(0, Math.min(100, percent)));
        data.put("downloadedBytes", downloadedBytes);
        data.put("totalBytes", totalBytes);
        data.put("status", status);
        notifyListeners("progress", data);
        updateNotification((int) Math.round(Math.max(0, Math.min(100, percent))), downloadedBytes, totalBytes, status);
    }

    private void updateNotification(int percent, long downloadedBytes, long totalBytes, String status) {
        Context ctx = getContext();
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "应用更新",
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("FmoLogs 应用更新进度");
            nm.createNotificationChannel(channel);
        }

        String title = "downloading".equals(status) ? "正在下载更新"
                : "downloaded".equals(status) ? "下载完成，点击更新"
                : "正在安装更新";
        NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.stat_sys_download)
                .setContentTitle(title)
                .setContentText("downloaded".equals(status)
                        ? "下载完成，点击更新"
                        : totalBytes > 0
                            ? String.format("%d%%  %s / %s", percent, humanBytes(downloadedBytes), humanBytes(totalBytes))
                            : String.format("%d%%", percent))
                .setOnlyAlertOnce(true)
                .setOngoing(!"downloaded".equals(status))
                .setSilent(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setProgress("downloaded".equals(status) ? 0 : 100, Math.max(0, Math.min(100, percent)), false);

        nm.notify(NOTIFICATION_ID, builder.build());
    }

    private void showReadyNotification(File apkFile) {
        Context ctx = getContext();
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        Intent intent = new Intent(ctx, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        intent.setAction(Intent.ACTION_VIEW);
        intent.setData(Uri.parse("fmologs://update-install"));

        android.app.PendingIntent pendingIntent = android.app.PendingIntent.getActivity(
                ctx,
                2602,
                intent,
                android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_IMMUTABLE
        );

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "应用更新",
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("FmoLogs 应用更新进度");
            nm.createNotificationChannel(channel);
        }

        nm.cancel(NOTIFICATION_ID);
        NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.stat_sys_download_done)
                .setContentTitle("下载完成，点击更新")
                .setContentText("点击打开安装器")
                .setOnlyAlertOnce(true)
                .setOngoing(false)
                .setAutoCancel(true)
                .setSilent(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setContentIntent(pendingIntent);

        nm.notify(READY_NOTIFICATION_ID, builder.build());
    }

    private void clearNotification() {
        Context ctx = getContext();
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(NOTIFICATION_ID);
            nm.cancel(READY_NOTIFICATION_ID);
        }
    }

    private String humanBytes(long value) {
        if (value <= 0) return "0 B";
        String[] units = {"B", "KB", "MB", "GB"};
        double size = value;
        int unit = 0;
        while (size >= 1024 && unit < units.length - 1) {
            size /= 1024;
            unit++;
        }
        return String.format(unit == 0 ? "%.0f %s" : "%.1f %s", size, units[unit]);
    }
}
