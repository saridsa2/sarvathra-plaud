package dev.sarvathra.recorder

/** One recovery attempt per user connection; never restart an interrupted import. */
internal class RecorderReconnectPolicy {
  var foreground = true
  var pendingID: String? = null
    private set
  private var automatic = false

  fun starting(automatic: Boolean) { this.automatic = automatic; cancel() }
  fun cancel() { pendingID = null }
  fun disconnected(id: String?, authenticated: Boolean, importing: Boolean) {
    pendingID = id?.takeIf { authenticated && !importing && !automatic }
  }
  fun take(): String? {
    if (!foreground) return null
    return pendingID.also { pendingID = null }
  }
}
