package expo.modules.t3nativecontrols

import android.content.Context
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scrim
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.ViewCompositionStrategy
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.lerp
import androidx.compose.ui.unit.sp
import com.facebook.react.uimanager.PointerEvents
import com.facebook.react.uimanager.util.ReactFindViewUtil
import com.facebook.react.views.view.ReactViewGroup
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

class T3WorkspaceNavigationModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("T3WorkspaceNavigation")
    View(T3WorkspaceNavigationView::class) {
      Prop("tabs") { view: T3WorkspaceNavigationView, value: List<String> -> view.tabs = value }
      Prop("tabTitles") { view: T3WorkspaceNavigationView, value: Map<String, String> ->
        view.tabTitles = value
      }
      Prop("expandedTabTitles") { view: T3WorkspaceNavigationView, value: Map<String, String> ->
        view.expandedTabTitles = value
      }
      Prop("newThreadTitle") { view: T3WorkspaceNavigationView, value: String ->
        view.newThreadTitle = value
      }
      Prop("selectedTab") { view: T3WorkspaceNavigationView, value: String ->
        view.confirmTab(value)
      }
      Prop("floating") { view: T3WorkspaceNavigationView, value: Boolean ->
        view.floating = value
        view.updateClipping()
      }
      Prop("rail") { view: T3WorkspaceNavigationView, value: Boolean ->
        view.rail = value
        view.updateClipping()
      }
      Prop("switchesPanes") { view: T3WorkspaceNavigationView, value: Boolean ->
        view.switchesPanes = value
      }
      Prop("dark") { view: T3WorkspaceNavigationView, value: Boolean -> view.dark = value }
      Prop("textScale") { view: T3WorkspaceNavigationView, value: Float -> view.textScale = value }
      Prop("newEnabled") { view: T3WorkspaceNavigationView, value: Boolean ->
        view.newEnabled = value
      }
      Prop("safeAreaTop") { view: T3WorkspaceNavigationView, value: Float ->
        view.safeAreaTop = value
      }
      Prop("safeAreaBottom") { view: T3WorkspaceNavigationView, value: Float ->
        view.safeAreaBottom = value
      }
      Prop("headerHeight") { view: T3WorkspaceNavigationView, value: Float ->
        view.headerHeight = value
      }
      Prop("containerColor") { view: T3WorkspaceNavigationView, value: Int ->
        view.containerColor = value
      }
      Prop("borderColor") { view: T3WorkspaceNavigationView, value: Int ->
        view.borderColor = value
      }
      Prop("selectedColor") { view: T3WorkspaceNavigationView, value: Int ->
        view.selectedColor = value
      }
      Prop("indicatorColor") { view: T3WorkspaceNavigationView, value: Int ->
        view.indicatorColor = value
      }
      Prop("unselectedColor") { view: T3WorkspaceNavigationView, value: Int ->
        view.unselectedColor = value
      }
      Prop("actionColor") { view: T3WorkspaceNavigationView, value: Int ->
        view.actionColor = value
      }
      Prop("actionContentColor") { view: T3WorkspaceNavigationView, value: Int ->
        view.actionContentColor = value
      }
      Events("onTabSelected", "onNewThread", "onOverlayChange")
    }
  }
}

/** One Material3 selection surface moves from below the list to its leading edge. */
class T3WorkspaceNavigationView(
  context: Context,
  appContext: AppContext
) : ExpoView(context, appContext) {
  // Compose must remeasure native children when Yoga resizes the folded window.
  override val shouldUseAndroidLayout = true

  private val onTabSelected by EventDispatcher()
  private val onNewThread by EventDispatcher()
  private val onOverlayChange by EventDispatcher()
  var tabs by mutableStateOf(listOf("threads", "pullRequests", "issues", "usage", "settings"))
  var tabTitles by mutableStateOf(emptyMap<String, String>())
  var expandedTabTitles by mutableStateOf(emptyMap<String, String>())
  var newThreadTitle by mutableStateOf("New thread")
  var selectedTab by mutableStateOf("threads")
    private set
  private var confirmedTab = "threads"
  private var tappedTab: String? = null
  private val dropTap = Runnable { revertTap() }
  var switchesPanes = false
  private var paneHost: ViewGroup? = null
  // Older selections JavaScript still commits after a quick second tap must not reach the screen.
  private val keepTappedPane = ViewTreeObserver.OnPreDrawListener {
    tappedTab?.let(::showPane)
    true
  }
  var rail by mutableStateOf(false)
  var floating by mutableStateOf(false)
  var dark by mutableStateOf(false)
  var textScale by mutableStateOf(1f)
  var newEnabled by mutableStateOf(false)
  var safeAreaTop by mutableStateOf(0f)
  var safeAreaBottom by mutableStateOf(0f)
  var headerHeight by mutableStateOf(56f)
  var containerColor by mutableStateOf(0)
  var borderColor by mutableStateOf(0)
  var selectedColor by mutableStateOf(0)
  var indicatorColor by mutableStateOf(0)
  var unselectedColor by mutableStateOf(0)
  var actionColor by mutableStateOf(0)
  var actionContentColor by mutableStateOf(0)

  override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
    // Fabric measures the replacement bar before attaching it on a fold.
    // Compose needs an attached window to obtain its lifecycle recomposer.
    if (!isAttachedToWindow) {
      setMeasuredDimension(
        MeasureSpec.getSize(widthMeasureSpec),
        MeasureSpec.getSize(heightMeasureSpec)
      )
      return
    }
    super.onMeasure(widthMeasureSpec, heightMeasureSpec)
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    if (isAttachedToWindow) super.onLayout(changed, left, top, right, bottom)
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    requestLayout()
  }

  override fun onDetachedFromWindow() {
    if (tappedTab != null) revertTap()
    super.onDetachedFromWindow()
  }

  /**
   * The highlight and the page move on the tap. Until JavaScript catches up, its older selections
   * are ignored.
   */
  private fun tapTab(tab: String) {
    endTap()
    tappedTab = tab
    selectedTab = tab
    if (switchesPanes) {
      paneHost = findPaneHost()
      showPane(tab)
      viewTreeObserver.addOnPreDrawListener(keepTappedPane)
    }
    postDelayed(dropTap, TAP_CONFIRM_MS)
    onTabSelected(mapOf("tab" to tab))
  }

  private fun endTap() {
    tappedTab = null
    removeCallbacks(dropTap)
    viewTreeObserver.removeOnPreDrawListener(keepTappedPane)
  }

  private fun revertTap() {
    endTap()
    selectedTab = confirmedTab
    showPane(confirmedTab)
  }

  private fun findPaneHost(): ViewGroup? {
    var ancestor = parent
    while (ancestor is ViewGroup) {
      (ReactFindViewUtil.findView(ancestor, PANES_ID) as? ViewGroup)?.let { return it }
      ancestor = ancestor.parent
    }
    return null
  }

  /** Mirrors what `WorkspaceTabPanes.tsx` renders. A tab never visited has no pane yet. */
  private fun showPane(tab: String) {
    val host = paneHost ?: return
    val panes = (0 until host.childCount).map(host::getChildAt)
    val shown = panes.firstOrNull { it.paneId() == PANE_ID_PREFIX + tab } ?: return
    for (pane in panes) {
      pane.alpha = if (pane === shown) 1f else 0f
      val touches = if (pane === shown) PointerEvents.AUTO else PointerEvents.NONE
      if (pane is ReactViewGroup && pane.pointerEvents != touches) pane.pointerEvents = touches
    }
  }

  private fun View.paneId() = getTag(com.facebook.react.R.id.view_tag_native_id) as? String

  fun confirmTab(tab: String) {
    confirmedTab = tab
    if (tappedTab != null && tappedTab != tab) return
    endTap()
    selectedTab = tab
  }

  fun updateClipping() {
    val clip = rail
    clipToPadding = clip
    clipChildren = clip
  }

  init {
    updateClipping()
    addView(
      ComposeView(context).apply {
        clipChildren = false
        setViewCompositionStrategy(
          ViewCompositionStrategy.DisposeOnDetachedFromWindowOrReleasedFromPool
        )
        setContent {
          MaterialTheme(colorScheme = if (dark) darkColorScheme() else lightColorScheme()) {
            if (rail) {
              rail()
            } else if (floating) {
              tabSwitcher()
            } else {
              capsule()
            }
          }
        }
      },
      LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
    )
  }

  /** Feedii's floating capsule: icons, with the selected tab a dark pill carrying its name. */
  @Composable
  private fun capsule() {
    val colors = if (dark) CapsuleColors.Dark else CapsuleColors.Light
    val shape = RoundedCornerShape(31.dp)
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.BottomCenter) {
      Row(
        Modifier
          .padding(horizontal = 16.dp)
          .padding(bottom = maxOf(safeAreaBottom.dp, 8.dp) + 6.dp)
          .widthIn(max = 328.dp).fillMaxWidth().height(62.dp)
          .shadow(16.dp, shape, ambientColor = Color(0x30000000), spotColor = Color(0x30000000))
          .clip(shape).background(colors.container).border(1.dp, colors.edge, shape)
          .padding(6.dp)
          .selectableGroup(),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        tabs.forEach { tab ->
          key(tab) { capsuleTab(tab, colors, Modifier.weight(capsuleWeight(tab))) }
        }
      }
    }
  }

  @Composable
  private fun capsuleWeight(tab: String): Float {
    val weight by animateFloatAsState(
      if (selectedTab == tab) 2.2f else 1f,
      tween(320, easing = CapsuleEase),
      label = "Tab width",
    )
    return weight
  }

  @Composable
  private fun capsuleTab(tab: String, colors: CapsuleColors, modifier: Modifier) {
    val on = selectedTab == tab
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scale = animateFloatAsState(
      if (pressed) 0.96f else 1f,
      tween(120, easing = CapsuleEase),
      label = "Tab press",
    )
    Box(
      modifier.height(50.dp)
        .semantics {
          contentDescription = expandedTabTitle(tab)
          selected = on
        }
        .graphicsLayer {
          scaleX = scale.value
          scaleY = scale.value
        }
        .clickable(interactionSource = interaction, indication = null, role = Role.Tab) {
          tapTab(tab)
        }
        .clip(RoundedCornerShape(25.dp))
        .background(if (on) colors.ink else Color.Transparent),
      contentAlignment = Alignment.Center,
    ) {
      if (on) {
        Row(
          verticalAlignment = Alignment.CenterVertically,
          horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
          Icon(barIconPainter(tab, true), null, Modifier.size(22.dp), tint = colors.onInk)
          Text(
            tabTitle(tab),
            Modifier.clearAndSetSemantics {},
            color = colors.onInk,
            fontSize = 14.sp,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            softWrap = false,
          )
        }
      } else {
        Icon(barIconPainter(tab, false), null, Modifier.size(24.dp), tint = colors.icon)
      }
    }
  }

  @Composable
  private fun barIconPainter(tab: String, selected: Boolean) =
    if (tab == "threads") {
      painterResource(if (selected) R.drawable.code_home_active else R.drawable.code_home)
    } else {
      tabIconPainter(tab)
    }

  @Composable
  private fun tabSwitcher() {
    if (tabs.isEmpty()) return
    val target = tabs.indexOf(selectedTab).coerceAtLeast(0).toFloat()
    // Settings mounts its own bar, so a bar a tap creates slides from where the tapped one was.
    val position = remember { Animatable(takeTapHandoff() ?: target) }
    LaunchedEffect(target) {
      position.animateTo(target, spring(dampingRatio = 0.86f, stiffness = 580f))
    }
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
      Surface(
        modifier = Modifier.padding(8.dp).fillMaxSize(),
        shape = CircleShape,
        color = Color(containerColor),
        border = null,
        shadowElevation = 5.dp,
      ) {
        BoxWithConstraints(Modifier.fillMaxSize()) {
          val cell = maxWidth / tabs.size
          val direction = if (LocalLayoutDirection.current == LayoutDirection.Rtl) -1 else 1
          // Read animated values in the layer so motion never remeasures the bar or its icons.
          Box(
            Modifier
              .align(Alignment.CenterStart)
              .width(cell)
              .height(minOf(maxHeight, 46.dp))
              .padding(horizontal = 5.dp, vertical = 3.dp)
              .graphicsLayer { translationX = direction * position.value * cell.toPx() }
              .background(Color(indicatorColor), CircleShape)
          )
          Row(Modifier.fillMaxSize().selectableGroup()) {
            tabs.forEach { tab ->
              val selected = selectedTab == tab
              val interaction = remember(tab) { MutableInteractionSource() }
              val pressed by interaction.collectIsPressedAsState()
              val scale = animateFloatAsState(
                if (pressed) 0.82f else if (selected) 1.06f else 1f,
                animationSpec = spring(dampingRatio = 0.76f, stiffness = 820f),
                label = "Tab press",
              )
              Box(
                modifier = Modifier.weight(1f).fillMaxHeight().clip(CircleShape)
                  .selectable(
                    selected = selected,
                    interactionSource = interaction,
                    indication = androidx.compose.material3.ripple(),
                    role = Role.Tab,
                    onClick = {
                      tapHandoff = position.value to SystemClock.uptimeMillis()
                      tapTab(tab)
                    },
                  )
                  .semantics { contentDescription = expandedTabTitle(tab) },
                contentAlignment = Alignment.Center,
              ) {
                Icon(
                  barIconPainter(tab, selected),
                  contentDescription = null,
                  modifier = Modifier.size((23 * textScale).dp).graphicsLayer {
                    scaleX = scale.value
                    scaleY = scale.value
                  },
                  tint = Color(if (selected) selectedColor else unselectedColor),
                )
              }
            }
          }
        }
      }
    }
  }

  @Composable
  private fun rail() {
    // One rail surface widens in place over the list. Material's ModalWideNavigationRail
    // instead moves its destinations into a dialog window copy, which blanks them for a few
    // frames while the window attaches and lays them out at a different height.
    var expanded by remember { mutableStateOf(false) }
    // React Native sizes this view to the rail. While the rail is open it spans the workspace,
    // and it only widens once the host has made room, so the surface is never clipped.
    var roomy by remember { mutableStateOf(false) }
    val progress by animateFloatAsState(
      targetValue = if (expanded && roomy) 1f else 0f,
      animationSpec = MaterialTheme.motionScheme.defaultSpatialSpec(),
    )
    val overlay = expanded || progress != 0f
    LaunchedEffect(overlay) { onOverlayChange(mapOf("overlay" to overlay)) }
    // The activity handles Back before React Native, so an open rail closes first.
    val backDispatcher = (appContext.currentActivity as? ComponentActivity)?.onBackPressedDispatcher
    DisposableEffect(backDispatcher, expanded) {
      val callback = object : OnBackPressedCallback(expanded) {
        override fun handleOnBackPressed() {
          expanded = false
        }
      }
      backDispatcher?.addCallback(callback)
      onDispose { callback.remove() }
    }
    val density = LocalDensity.current
    Box(
      Modifier.fillMaxSize().onSizeChanged {
        roomy = with(density) { it.width.toDp() } >= EXPANDED_RAIL_WIDTH
      },
    ) {
      val fraction = progress.coerceIn(0f, 1f)
      val railShape = RoundedCornerShape(topEnd = 16.dp * fraction, bottomEnd = 16.dp * fraction)
      if (fraction > 0f) {
        Scrim(
          contentDescription = "Close navigation rail",
          onClick = { expanded = false },
          alpha = { fraction },
        )
      }
      Column(
        Modifier
          .fillMaxHeight()
          .width(lerp(RAIL_WIDTH, EXPANDED_RAIL_WIDTH, progress.coerceAtLeast(0f)))
          .shadow(RAIL_SHADOW * fraction, railShape, clip = false)
          .background(Color(containerColor), railShape)
          .padding(top = safeAreaTop.dp, bottom = safeAreaBottom.dp + 12.dp)
          .selectableGroup(),
      ) {
        // As tall as the list toolbar so the menu lines up with the toolbar's actions.
        Box(
          Modifier.height(headerHeight.dp).padding(start = RAIL_INSET),
          contentAlignment = Alignment.CenterStart,
        ) {
          IconButton(
            onClick = { expanded = !expanded },
            modifier = Modifier.semantics {
              contentDescription =
                if (expanded) "Collapse navigation rail" else "Expand navigation rail"
            },
          ) {
            Icon(
              painterResource(R.drawable.t3_menu),
              contentDescription = null,
              tint = Color(unselectedColor),
            )
          }
        }
        newThreadButton(fraction) {
          expanded = false
          onNewThread(emptyMap<String, Any>())
        }
        Spacer(Modifier.weight(1f))
        tabs.forEach { tab ->
          railItem(tab, fraction) {
            expanded = false
            tapTab(tab)
          }
        }
        Spacer(Modifier.weight(1f))
      }
    }
  }

  /** The collapsed FAB widens with the rail and reveals its label as it goes. */
  @Composable
  private fun newThreadButton(fraction: Float, onClick: () -> Unit) {
    Surface(
      onClick = onClick,
      enabled = newEnabled,
      shape = MaterialTheme.shapes.large,
      color = Color(actionColor),
      contentColor = Color(actionContentColor),
      shadowElevation = 3.dp,
      modifier = Modifier
        .padding(start = RAIL_INSET, top = 12.dp)
        .height(FAB_SIZE)
        .width(lerp(FAB_SIZE, EXPANDED_RAIL_WIDTH - RAIL_INSET * 2, fraction))
        .alpha(if (newEnabled) 1f else DISABLED_ALPHA)
        .semantics { contentDescription = newThreadTitle },
    ) {
      Row(
        Modifier.padding(start = (FAB_SIZE - ICON_SIZE) / 2).clipToBounds(),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Icon(painterResource(R.drawable.t3_new_thread), contentDescription = null)
        Text(
          newThreadTitle,
          Modifier.padding(start = 12.dp).alpha(labelAlpha(fraction)).clearAndSetSemantics {},
          style = MaterialTheme.typography.labelLarge,
          fontSize = (14 * textScale).sp,
          maxLines = 1,
          softWrap = false,
        )
      }
    }
  }

  /**
   * A destination whose indicator stretches from a circle around the icon into a pill around
   * the icon and label. The icon never moves, so the collapsed and expanded rails share it.
   */
  @Composable
  private fun railItem(tab: String, fraction: Float, onClick: () -> Unit) {
    val selected = selectedTab == tab
    val title = expandedTabTitle(tab)
    val tint = Color(if (selected) selectedColor else unselectedColor)
    Box(
      Modifier
        .padding(start = RAIL_INSET, bottom = 4.dp)
        .height(ITEM_HEIGHT)
        .width(lerp(ITEM_HEIGHT, EXPANDED_RAIL_WIDTH - RAIL_INSET * 2, fraction))
        .clip(CircleShape)
        .background(if (selected) Color(indicatorColor) else Color.Transparent)
        .selectable(selected = selected, role = Role.Tab, onClick = onClick)
        .semantics { contentDescription = title },
    ) {
      Row(
        Modifier.fillMaxHeight().padding(start = (ITEM_HEIGHT - ICON_SIZE) / 2).clipToBounds(),
        verticalAlignment = Alignment.CenterVertically,
      ) {
        Icon(tabIconPainter(tab), contentDescription = null, tint = tint)
        Text(
          title,
          Modifier.padding(start = 12.dp).alpha(labelAlpha(fraction)).clearAndSetSemantics {},
          color = tint,
          style = MaterialTheme.typography.labelLarge,
          fontSize = (14 * textScale).sp,
          maxLines = 1,
          softWrap = false,
        )
      }
    }
  }

  private fun tabTitle(tab: String) = tabTitles[tab] ?: when (tab) {
    "threads" -> "Chats"
    "pullRequests" -> "Pulls"
    "issues" -> "Issues"
    "workflows" -> "Workflows"
    "usage" -> "Usage"
    else -> "Settings"
  }

  private fun expandedTabTitle(tab: String) =
    expandedTabTitles[tab] ?: if (tab == "pullRequests") "Pull requests" else tabTitle(tab)

  @Composable
  private fun tabIconPainter(tab: String) = painterResource(
    when (tab) {
      "threads" -> R.drawable.t3_chats
      "pullRequests" -> R.drawable.t3_pull_requests
      "issues" -> R.drawable.t3_issues
      "workflows" -> R.drawable.t3_workflows
      "usage" -> R.drawable.t3_usage
      else -> R.drawable.t3_settings
    }
  )

  private companion object {
    // Material's 80dp compact rail, minus 8dp: still a 48dp touch target with 12dp margins.
    val RAIL_WIDTH = 72.dp
    val EXPANDED_RAIL_WIDTH = 240.dp
    val RAIL_INSET = 12.dp
    val ITEM_HEIGHT = 48.dp
    val FAB_SIZE = 48.dp
    val ICON_SIZE = 24.dp
    val RAIL_SHADOW = 6.dp
    const val DISABLED_ALPHA = 0.4f

    // Labels fade in over the second half of the widening, once there is room for them, and
    // fade out over the first half of the narrowing, before the surface clips them.
    fun labelAlpha(fraction: Float) = ((fraction - 0.5f) / 0.5f).coerceIn(0f, 1f)

    // Long enough for a slow first visit to a tab; a tap JavaScript refused then snaps back.
    const val TAP_CONFIRM_MS = 2000L

    // Set in WorkspaceTabPanes.tsx.
    const val PANES_ID = "workspace-tab-panes"
    const val PANE_ID_PREFIX = "workspace-tab-pane-"

    private const val TAP_HANDOFF_MS = 1000L
    private var tapHandoff: Pair<Float, Long>? = null

    fun takeTapHandoff(): Float? {
      val handoff = tapHandoff ?: return null
      tapHandoff = null
      return handoff.first.takeIf { SystemClock.uptimeMillis() - handoff.second < TAP_HANDOFF_MS }
    }
  }
}

private val CapsuleEase = CubicBezierEasing(0.2f, 0.9f, 0.25f, 1f)

private enum class CapsuleColors(
  val container: Color,
  val edge: Color,
  val ink: Color,
  val onInk: Color,
  val icon: Color,
) {
  Light(
    container = Color(0xFFE6E6EB),
    edge = Color.Transparent,
    ink = Color(0xFF1C1C1E),
    onInk = Color.White,
    icon = Color(0xFF48484A),
  ),
  Dark(
    container = Color(0xFF232328),
    edge = Color(0xFF34343B),
    ink = Color(0xFFF7F7F9),
    onInk = Color.Black,
    icon = Color(0xFFE5E5EA),
  ),
}
