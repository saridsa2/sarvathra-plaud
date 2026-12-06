package dev.sarvathra.recorder

import org.json.JSONObject
import java.io.IOException
import java.net.URL
import javax.net.ssl.HttpsURLConnection

internal class ProcessingHTTPError(val status: Int) : IOException(when (status) {
  401, 403 -> "Processing access was rejected. Import your setup again."
  413 -> "This recording exceeds the server's upload limit."
  404 -> "This processing job could not be found."
  else -> "The processing service could not complete the request (HTTP $status)."
})
/** All application processing uses the authenticated Cloudflare origin and system TLS trust. */
internal class ProcessingTransport(private val config: JSONObject) {
  fun request(path: String, method: String = "GET", allowed: Set<Int> = emptySet(), body: ByteArray? = null,
    contentType: String = "application/json", checksum: String? = null): Pair<Int, String> {
    require(path.startsWith("/v1/") && !path.contains("..") && !path.contains('#'))
    require(config.getString("origin") == ASSISTANT_ORIGIN) { "Processing must use Cloudflare." }
    val connection = URL(ASSISTANT_ORIGIN + path).openConnection() as HttpsURLConnection
    // Standard certificate-chain and hostname verification stay enabled.
    connection.instanceFollowRedirects = false
    connection.connectTimeout = 15_000; connection.readTimeout = if (method == "PUT" || path.endsWith("/complete")) 120_000 else 30_000
    connection.requestMethod = method
    connection.setRequestProperty("Authorization", "Bearer " + config.getString("token"))
    connection.setRequestProperty("Accept", "application/json")
    connection.setRequestProperty("User-Agent", "Sarvathra/1.0 Android")
    try {
      if (body != null && method in setOf("POST", "PUT")) {
        connection.doOutput = true; connection.setRequestProperty("Content-Type", contentType)
        if (checksum != null) connection.setRequestProperty("X-Content-SHA256", checksum)
        connection.setFixedLengthStreamingMode(body.size); connection.outputStream.use { it.write(body) }
      } else if (method == "POST") {
        connection.doOutput = true; connection.setFixedLengthStreamingMode(0)
        connection.outputStream.close()
      }
      val status = connection.responseCode
      if (status !in 200..299 && status !in allowed) throw ProcessingHTTPError(status)
      val stream = if (status >= 400) connection.errorStream else connection.inputStream
      return status to (stream?.use { String(it.readBytesLimited(32 * 1024 * 1024), Charsets.UTF_8) } ?: "{}")
    } finally { connection.disconnect() }
  }
}

internal const val ASSISTANT_ORIGIN = "https://sarvathra-edge.s-satya-suman-f4c.workers.dev"
