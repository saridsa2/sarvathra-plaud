package dev.sarvathra.recorder

import org.junit.Assert.*
import org.junit.Test

class RecorderRestorePolicyTest {
  @Test fun restoresOncePerForegroundVisitIncludingColdStart() {
    val policy = RecorderRestorePolicy("pro", true)
    assertTrue(policy.begin())
    assertFalse(policy.begin())
    policy.background()
    assertTrue(policy.begin())
    assertEquals("pro", RecorderRestorePolicy(policy.preferredSerial, policy.enabled).choose(listOf("pro"), false))
  }
  @Test fun waitsForPreferredRecorderThenUsesAnotherSavedAvailableRecorder() {
    val policy = RecorderRestorePolicy("pro", true)
    assertNull(policy.choose(listOf("pin"), false))
    assertEquals("pro", policy.choose(listOf("pin", "pro"), false))
    assertEquals("pin", policy.choose(listOf("pin"), true))
    assertNull(policy.choose(emptyList(), true))
  }
  @Test fun upgradesExistingCredentialsWithoutMakingUserConnectAgain() {
    val policy = RecorderRestorePolicy(null, true)
    assertEquals("pin", policy.choose(listOf("pin"), false))
    policy.authenticated("pin")
    assertEquals("pin", policy.preferredSerial)
  }
  @Test fun manualDisconnectSurvivesForegroundAndProcessRestart() {
    val policy = RecorderRestorePolicy("pro", true)
    policy.disconnectedByUser(); policy.background()
    assertFalse(policy.begin())
    assertFalse(RecorderRestorePolicy(policy.preferredSerial, policy.enabled).begin())
    assertNull(policy.choose(listOf("pro"), true))
    policy.authenticated("pin"); policy.background()
    assertTrue(policy.begin())
    assertEquals("pin", policy.choose(listOf("pin"), false))
  }
  @Test fun manualDiscoveryDoesNotStartCompetingAutomaticScan() {
    val policy = RecorderRestorePolicy("pro", true)
    policy.manualScan()
    assertFalse(policy.begin())
  }
}
