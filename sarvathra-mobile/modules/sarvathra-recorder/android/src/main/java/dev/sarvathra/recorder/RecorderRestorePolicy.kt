package dev.sarvathra.recorder

/** Re-discover saved recorders once per foreground visit; never retain a BLE address as identity. */
internal class RecorderRestorePolicy(var preferredSerial: String?, var enabled: Boolean) {
  private var attempted = false
  fun begin(): Boolean {
    if (!enabled || attempted) return false
    attempted = true
    return true
  }
  fun background() { attempted = false }
  fun manualScan() { attempted = true }
  fun disconnectedByUser() { enabled = false; attempted = true }
  fun authenticated(serial: String) { preferredSerial = serial; enabled = true; attempted = true }
  fun choose(available: List<String>, scanComplete: Boolean): String? {
    if (!enabled) return null
    return preferredSerial?.takeIf { it in available }
      ?: available.firstOrNull()?.takeIf { preferredSerial == null || scanComplete }
  }
}
