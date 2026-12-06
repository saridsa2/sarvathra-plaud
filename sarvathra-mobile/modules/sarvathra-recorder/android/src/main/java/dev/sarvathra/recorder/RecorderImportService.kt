package dev.sarvathra.recorder

import android.app.*
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

/** Keeps the native transfer alive independently of the React activity. */
class RecorderImportService : Service() {
  private var wakeLock: PowerManager.WakeLock? = null
  override fun onBind(intent: Intent?): IBinder? = null
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (!active) { stopSelf(); return START_NOT_STICKY }
    channels(this)
    val notification = progressNotification(this)
    if (Build.VERSION.SDK_INT >= 29) startForeground(PROGRESS_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
    else startForeground(PROGRESS_ID, notification)
    if (wakeLock == null) wakeLock = (getSystemService(POWER_SERVICE) as PowerManager)
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Sarvathra:RecorderImport")
      .apply { acquire(7_260_000L) }
    return START_NOT_STICKY
  }
  override fun onDestroy() {
    wakeLock?.let { if (it.isHeld) it.release() }; wakeLock = null
    super.onDestroy()
  }
  companion object {
    private const val PROGRESS_ID = 7310
    private const val PROGRESS_CHANNEL = "recorder-import-progress"
    private const val READY_CHANNEL = "recorder-import-ready"
    const val RECORDING_EXTRA = "sarvathra.import.recording"
    var active = false; private set
    private var percent = 0
    private var verifying = false
    private fun channels(c: Context) {
      if (Build.VERSION.SDK_INT >= 26) {
        val manager = c.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(PROGRESS_CHANNEL, "Recording imports", NotificationManager.IMPORTANCE_LOW))
        manager.createNotificationChannel(NotificationChannel(READY_CHANNEL, "Import results", NotificationManager.IMPORTANCE_DEFAULT))
      }
    }
    private fun openApp(c: Context, id: String? = null): PendingIntent {
      val intent = requireNotNull(c.packageManager.getLaunchIntentForPackage(c.packageName))
        .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      if (id != null) intent.putExtra(RECORDING_EXTRA, id)
      return PendingIntent.getActivity(c, id?.hashCode() ?: PROGRESS_ID, intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
    private fun progressNotification(c: Context) = NotificationCompat.Builder(c, PROGRESS_CHANNEL)
      .setSmallIcon(dev.sarvathra.recorder.R.drawable.ic_recorder_import)
      .setContentTitle(if (verifying) "Preparing recording" else "Importing recording")
      .setContentText(if (verifying) "Checking and saving your audio" else "$percent% imported")
      .setContentIntent(openApp(c)).setOngoing(true).setOnlyAlertOnce(true)
      .setProgress(100, percent, verifying).setCategory(NotificationCompat.CATEGORY_PROGRESS)
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).build()
    fun begin(c: Context) {
      channels(c); active = true; percent = 0; verifying = false
      try { ContextCompat.startForegroundService(c, Intent(c, RecorderImportService::class.java)) }
      catch (e: Exception) { active = false; throw e }
    }
    fun progress(c: Context, value: Int, saving: Boolean = false) {
      if (!active) return
      percent = value; verifying = saving
      val manager = NotificationManagerCompat.from(c)
      if (manager.areNotificationsEnabled()) manager.notify(PROGRESS_ID, progressNotification(c))
    }
    fun finish(c: Context, recordingID: String? = null, failed: Boolean = false) {
      val wasActive = active; active = false
      c.stopService(Intent(c, RecorderImportService::class.java))
      val manager = NotificationManagerCompat.from(c)
      manager.cancel(PROGRESS_ID)
      if (wasActive && (recordingID != null || failed) && manager.areNotificationsEnabled()) {
        channels(c)
        manager.notify(recordingID?.hashCode() ?: PROGRESS_ID + 1,
          NotificationCompat.Builder(c, READY_CHANNEL)
            .setSmallIcon(dev.sarvathra.recorder.R.drawable.ic_recorder_import)
            .setContentTitle(if (failed) "Import interrupted" else "Recording ready")
            .setContentText(if (failed) "Open Sarvathra to retry." else "Your recording is ready to listen to.")
            .setContentIntent(openApp(c, recordingID)).setAutoCancel(true)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).build())
      }
    }
  }
}

/** Keep active links and imports through activity/React teardown within this process. */
internal object RecorderRuntime {
  private var controller: RecorderBluetooth? = null
  private var attached = false
  fun attach(context: Context, changed: (Map<String, Any?>) -> Unit): RecorderBluetooth {
    attached = true
    return (controller ?: RecorderBluetooth(context.applicationContext, changed).also { controller = it })
      .also { it.observe(changed); it.foreground() }
  }
  fun detach() { attached = false; controller?.observe(null); controller?.background(); releaseIfIdle() }
  fun releaseIfIdle() {
    if (!attached && !RecorderImportService.active && controller?.hasConnectionWork != true) {
      val old = controller; controller = null; old?.destroy()
    }
  }
}
