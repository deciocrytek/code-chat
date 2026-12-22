package expo.modules.t3nativecontrols

import java.lang.ref.WeakReference

/**
 * Whether Back goes to JavaScript. Android previews a back swipe only while no callback that
 * ignores its progress is enabled, so MainActivity turns its own off when this is false.
 */
object T3BackGate {
  fun interface Host {
    fun setJsHandlesBack(handles: Boolean)
  }

  var jsHandlesBack = true
    private set
  private var host: WeakReference<Host>? = null

  /** A recreated activity starts from what JavaScript last asked for. */
  fun attach(next: Host) {
    host = WeakReference(next)
    next.setJsHandlesBack(jsHandlesBack)
  }

  fun set(handles: Boolean) {
    jsHandlesBack = handles
    host?.get()?.setJsHandlesBack(handles)
  }
}
