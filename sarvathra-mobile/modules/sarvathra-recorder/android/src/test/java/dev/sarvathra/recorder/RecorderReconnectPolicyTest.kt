package dev.sarvathra.recorder

import org.junit.Assert.*
import org.junit.Test

class RecorderReconnectPolicyTest {
  @Test fun defersRecoveryUntilForeground() {
    val policy = RecorderReconnectPolicy()
    policy.starting(false)
    policy.foreground = false
    policy.disconnected("recorder", authenticated = true, importing = false)
    assertNull(policy.take())
    assertEquals("recorder", policy.pendingID)
    policy.foreground = true
    assertEquals("recorder", policy.take())
    assertNull(policy.take())
  }

  @Test fun neverLoopsAfterAutomaticConnectionEvenIfItAuthenticated() {
    val policy = RecorderReconnectPolicy()
    policy.starting(true)
    policy.disconnected("recorder", authenticated = true, importing = false)
    assertNull(policy.take())
    policy.starting(false)
    policy.disconnected("recorder", authenticated = true, importing = false)
    assertEquals("recorder", policy.take())
  }

  @Test fun doesNotRetryAuthenticationFailuresOrInterruptedImports() {
    val policy = RecorderReconnectPolicy()
    policy.starting(false)
    policy.disconnected("recorder", authenticated = false, importing = false)
    assertNull(policy.take())
    policy.disconnected("recorder", authenticated = true, importing = true)
    assertNull(policy.take())
  }

  @Test fun manualDisconnectOrNewSelectionCancelsPendingRecovery() {
    val policy = RecorderReconnectPolicy()
    policy.disconnected("old", authenticated = true, importing = false)
    policy.cancel()
    assertNull(policy.take())
    policy.disconnected("old", authenticated = true, importing = false)
    policy.starting(false)
    assertNull(policy.take())
  }
}
