package expo.modules.t3nativecontrols

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ArgbEvaluator
import android.animation.ValueAnimator
import android.app.Activity
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.os.Build
import android.text.Layout
import android.text.SpannableString
import android.text.Spanned
import android.text.StaticLayout
import android.text.TextPaint
import android.text.style.LineHeightSpan
import android.view.View
import android.view.ViewGroup
import android.view.animation.LinearInterpolator
import android.view.animation.PathInterpolator
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.facebook.react.common.assets.ReactFontManager
import com.facebook.react.uimanager.util.ReactFindViewUtil
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.lang.ref.WeakReference
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max

internal class SendGhostSpec : Record {
  @Field val id: Int = 0
  @Field val editorNativeId: String = ""
  @Field val targetNativeId: String = ""
  @Field val text: String = ""
  @Field val fontSize: Double = 16.0
  @Field val lineHeight: Double = 25.0
  @Field val fontFamily: String? = null
  @Field val bubbleStartColor: Double = 0.0
  @Field val bubbleColor: Double = 0.0
  @Field val composerTextColor: Double = 0.0
  @Field val bubbleTextColor: Double = 0.0
  @Field val isDraft: Boolean = false
}

/**
 * The Android send flight: the composer text lifts off as a pill and glides into the new user
 * bubble. It draws on the window's decor view and runs on Android's animator, so no frame of it
 * goes through React or a React Native layout pass; React only gives the destination bubble a
 * `nativeID`, which this finds (and hides) the moment the bubble mounts.
 */
internal object T3SendGhost {
  private const val PAD_X_DP = 14f
  private const val PAD_Y_DP = 10f
  private const val RADIUS_DP = 23f
  private const val FEED_RIGHT_INSET_DP = 18f
  private const val ESTIMATED_RISE_DP = 88f
  private const val DRAFT_LANDING_DP = 78f
  private const val CHAT_FLIGHT_MS = 300L
  private const val DRAFT_FLIGHT_MS = 360L
  private const val HANDOFF_START = 0.94f
  private const val FADE_OUT_AT = 0.99f

  private var active: Flight? = null

  /** Starts a flight; false when it cannot (no editor on screen, animations off). */
  fun launch(activity: Activity, spec: SendGhostSpec, onFinished: (Int) -> Unit): Boolean {
    active?.end(notify = true)
    val animatorsOff =
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ValueAnimator.areAnimatorsEnabled()
    if (animatorsOff || spec.text.isBlank()) return false
    val decor = activity.window?.decorView as? ViewGroup ?: return false
    val editor = ReactFindViewUtil.findView(decor, spec.editorNativeId)
      ?.takeIf { it.isShown && it.width > 0 }
      ?: return false
    val from = IntArray(2).also(editor::getLocationInWindow)
    val flight = Flight(activity, decor, spec, from, editor.height, onFinished)
    active = flight
    flight.start()
    return true
  }

  fun cancel(id: Int) {
    active?.takeIf { it.spec.id == id }?.end(notify = true)
  }

  private class Flight(
    context: Context,
    val decor: ViewGroup,
    val spec: SendGhostSpec,
    fromLocation: IntArray,
    fromHeight: Int,
    val onFinished: (Int) -> Unit,
  ) : ReactFindViewUtil.OnViewFoundListener {
    private val density = context.resources.displayMetrics.density
    private val padX = PAD_X_DP * density
    private val padY = PAD_Y_DP * density
    private val ghost = GhostView(context)
    private val animator = ValueAnimator.ofFloat(0f, 1f)
    private var target: WeakReference<View>? = null
    private var ended = false
    private val textLayout: StaticLayout
    private val textWidth: Float
    private val startX: Float
    private val startY: Float
    private val fallbackEndY: Float

    private val detachWatcher = object : View.OnAttachStateChangeListener {
      override fun onViewAttachedToWindow(view: View) = Unit

      // A recycled view must never keep the alpha this flight gave it.
      override fun onViewDetachedFromWindow(view: View) {
        view.alpha = 1f
        view.removeOnAttachStateChangeListener(this)
        if (target?.get() === view) target = null
      }
    }

    init {
      // Outside `apply`: inside it, `density` would resolve to TextPaint.density (always 1).
      val textSizePx = spec.fontSize.toFloat() * density
      val paint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        textSize = textSizePx
        typeface = resolveTypeface(context, spec.fontFamily)
      }
      val maxTextWidth =
        max(80f * density, decor.width * 0.85f - 2 * padX - 16f * density).toInt()
      val text = SpannableString(spec.text.trim()).apply {
        setSpan(
          ExactLineHeight(ceil(spec.lineHeight * density).toInt()),
          0,
          length,
          Spanned.SPAN_INCLUSIVE_INCLUSIVE,
        )
      }
      textLayout = StaticLayout.Builder.obtain(text, 0, text.length, paint, maxTextWidth)
        .setAlignment(Layout.Alignment.ALIGN_NORMAL)
        .setIncludePad(false)
        .build()
      textWidth = ceil((0 until textLayout.lineCount).maxOf(textLayout::getLineWidth))
      val textHeight = textLayout.height.toFloat()
      startX = fromLocation[0] - padX
      startY = fromLocation[1] + (fromHeight - textHeight) / 2f - padY
      val statusTop = ViewCompat.getRootWindowInsets(decor)
        ?.getInsets(WindowInsetsCompat.Type.statusBars())?.top ?: 0
      fallbackEndY =
        if (spec.isDraft) statusTop + DRAFT_LANDING_DP * density
        else startY - ESTIMATED_RISE_DP * density
    }

    override fun getNativeId(): String = spec.targetNativeId

    override fun onViewFound(view: View) {
      if (ended || target?.get() === view) return
      target?.get()?.let(::release)
      target = WeakReference(view)
      if (animator.animatedFraction < HANDOFF_START) view.alpha = 0f
      view.addOnAttachStateChangeListener(detachWatcher)
    }

    fun start() {
      decor.addView(
        ghost,
        ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT),
      )
      ReactFindViewUtil.findView(decor, spec.targetNativeId)?.let(::onViewFound)
      ReactFindViewUtil.addViewListener(this)
      animator.duration = if (spec.isDraft) DRAFT_FLIGHT_MS else CHAT_FLIGHT_MS
      animator.interpolator = LinearInterpolator()
      animator.addUpdateListener {
        if (it.animatedFraction >= HANDOFF_START) target?.get()?.alpha = 1f
        ghost.invalidate()
      }
      animator.addListener(object : AnimatorListenerAdapter() {
        override fun onAnimationEnd(animation: Animator) = end(notify = true)
      })
      animator.start()
    }

    private fun release(view: View) {
      view.alpha = 1f
      view.removeOnAttachStateChangeListener(detachWatcher)
    }

    fun end(notify: Boolean) {
      if (ended) return
      ended = true
      if (active === this) active = null
      animator.removeAllListeners()
      animator.removeAllUpdateListeners()
      animator.cancel()
      // notifyViewRendered may be iterating listeners right now; detach after it returns.
      decor.post { ReactFindViewUtil.removeViewListener(this) }
      target?.get()?.let(::release)
      target = null
      decor.removeView(ghost)
      if (notify) onFinished(spec.id)
    }

    private inner class GhostView(context: Context) : View(context) {
      private val ease = PathInterpolator(0.22f, 0.72f, 0.24f, 1f)
      private val argb = ArgbEvaluator()
      private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
      private val rect = RectF()
      private val clip = Path()
      private val radius = RADIUS_DP * density
      private val location = IntArray(2)
      private val origin = IntArray(2)
      private var lastEnd: RectF? = null

      init {
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
      }

      override fun onDraw(canvas: Canvas) {
        val t = animator.animatedFraction
        if (t >= FADE_OUT_AT) return
        val p = ease.getInterpolation(t)
        getLocationInWindow(origin)
        val compactW = textWidth + 2 * padX
        val compactH = textLayout.height + 2 * padY
        val sx = startX - origin[0]
        val sy = startY - origin[1]
        // Measured after layout, so a feed that scrolls or a keyboard that moves mid-flight is tracked.
        val end = target?.get()?.takeIf { it.isAttachedToWindow && it.width > 0 }?.let {
          it.getLocationInWindow(location)
          RectF(
            (location[0] - origin[0]).toFloat(),
            (location[1] - origin[1]).toFloat(),
            (location[0] - origin[0] + it.width).toFloat(),
            (location[1] - origin[1] + it.height).toFloat(),
          ).also { measured -> lastEnd = measured }
        } ?: lastEnd ?: RectF(
          width - FEED_RIGHT_INSET_DP * density - compactW,
          fallbackEndY - origin[1],
          width - FEED_RIGHT_INSET_DP * density,
          fallbackEndY - origin[1] + compactH,
        )
        // Starts wide, spanning from the typed text to the destination's right edge, then narrows.
        val startW = max(compactW, end.right - sx)
        val x = lerp(sx, end.left, p)
        val y = lerp(sy, end.top, p)
        rect.set(x, y, x + lerp(startW, end.width(), p), y + lerp(compactH, end.height(), p))
        fill.color = mixColor(spec.bubbleStartColor, spec.bubbleColor, p / 0.16f)
        canvas.drawRoundRect(rect, radius, radius, fill)
        clip.rewind()
        clip.addRoundRect(rect, radius, radius, Path.Direction.CW)
        canvas.save()
        canvas.clipPath(clip)
        canvas.translate(rect.left + padX, rect.top + padY)
        textLayout.paint.color = mixColor(spec.composerTextColor, spec.bubbleTextColor, p / 0.25f)
        textLayout.draw(canvas)
        canvas.restore()
      }

      private fun mixColor(from: Double, to: Double, fraction: Float): Int =
        argb.evaluate(fraction.coerceIn(0f, 1f), argbInt(from), argbInt(to)) as Int
    }
  }

  private fun lerp(a: Float, b: Float, t: Float) = a + (b - a) * t

  private fun argbInt(color: Double): Int = color.toLong().toInt()

  private fun resolveTypeface(context: Context, family: String?): Typeface =
    family?.takeIf { it.isNotBlank() }?.let {
      runCatching {
        ReactFontManager.getInstance().getTypeface(it, Typeface.NORMAL, context.assets)
      }.getOrNull()
    } ?: Typeface.DEFAULT

  /** Every line exactly `height` tall, glyphs centered, like React Native's `lineHeight`. */
  private class ExactLineHeight(private val height: Int) : LineHeightSpan {
    override fun chooseHeight(
      text: CharSequence,
      start: Int,
      end: Int,
      spanstartv: Int,
      lineHeight: Int,
      fm: Paint.FontMetricsInt,
    ) {
      val leading = height - (fm.descent - fm.ascent)
      fm.ascent -= ceil(leading / 2f).toInt()
      fm.descent += floor(leading / 2f).toInt()
      fm.top = fm.ascent
      fm.bottom = fm.descent
    }
  }
}
