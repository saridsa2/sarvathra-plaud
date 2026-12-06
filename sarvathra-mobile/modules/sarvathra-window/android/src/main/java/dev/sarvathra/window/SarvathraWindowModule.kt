package dev.sarvathra.window

import androidx.window.layout.FoldingFeature
import androidx.window.layout.WindowInfoTracker
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

class SarvathraWindowModule : Module() {
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
  private var job: Job? = null
  private var observing = false
  private var latest: Map<String, Any> = mapOf("features" to emptyList<Any>())

  override fun definition() = ModuleDefinition {
    Name("SarvathraWindow")
    Events("onLayout")
    AsyncFunction("getLayout") { latest }
    OnStartObserving { observing = true; start() }
    OnStopObserving { observing = false; job?.cancel(); job = null }
    OnActivityEntersForeground { if (observing) start() }
    OnActivityEntersBackground { job?.cancel(); job = null }
    OnActivityDestroys { job?.cancel(); job = null }
    OnDestroy { scope.cancel() }
  }

  private fun start() {
    job?.cancel()
    job = scope.launch {
      val activity = appContext.currentActivity ?: return@launch
      val density = activity.resources.displayMetrics.density
      WindowInfoTracker.getOrCreate(activity).windowLayoutInfo(activity).collect { info ->
        val features = info.displayFeatures.filterIsInstance<FoldingFeature>().map { fold ->
          mapOf(
            "x" to fold.bounds.left / density,
            "y" to fold.bounds.top / density,
            "width" to fold.bounds.width() / density,
            "height" to fold.bounds.height() / density,
            "vertical" to (fold.orientation == FoldingFeature.Orientation.VERTICAL),
            "separating" to fold.isSeparating,
            "occluding" to (fold.occlusionType == FoldingFeature.OcclusionType.FULL),
            "halfOpened" to (fold.state == FoldingFeature.State.HALF_OPENED)
          )
        }
        latest = mapOf("features" to features)
        sendEvent("onLayout", latest)
      }
    }
  }
}
