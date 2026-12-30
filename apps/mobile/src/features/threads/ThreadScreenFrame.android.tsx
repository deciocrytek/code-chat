import { BlurTargetView, BlurView } from "expo-blur";
import { type ComponentRef, useRef } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { Defs, LinearGradient, RadialGradient, Rect, Stop, Svg } from "react-native-svg";
import {
  ANDROID_HEADER_FADE_HEIGHT,
  AndroidFloatingHeaderContext,
} from "../../components/ui/AndroidFloatingHeaderContext";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { useControlTheme } from "../../components/ui/useControlTheme";
import type { ThreadScreenFrameProps } from "./ThreadScreenFrame";

const supportsBlur = Platform.OS === "android" && Platform.Version >= 31;
const Canvas = supportsBlur ? BlurTargetView : View;

export function ThreadScreenFrame({ children, header }: ThreadScreenFrameProps) {
  const target = useRef<ComponentRef<typeof View>>(null);
  const { colors, colorScheme } = useControlTheme();
  const canvas = colors["--color-thread-canvas"];

  return (
    <View className="relative flex-1 bg-thread-canvas">
      <Canvas ref={target} style={{ flex: 1 }}>
        <ScreenContent surface="canvas">{children}</ScreenContent>
      </Canvas>
      {header ? (
        <View
          pointerEvents="box-none"
          className="absolute inset-x-0 top-0 z-20"
          style={{ paddingBottom: ANDROID_HEADER_FADE_HEIGHT }}
        >
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {supportsBlur ? (
              <BlurView
                blurTarget={target}
                blurMethod="dimezisBlurViewSdk31Plus"
                tint={colorScheme === "dark" ? "dark" : "light"}
                intensity={8}
                style={{ position: "absolute", top: 0, left: 0, right: 0, height: "68%" }}
              />
            ) : null}
            <Svg width="100%" height="100%">
              <Defs>
                <LinearGradient id="threadFade" x1="0" y1="0" x2="0" y2="100%">
                  <Stop offset="0" stopColor={canvas} stopOpacity={0.98} />
                  <Stop offset="0.43" stopColor={canvas} stopOpacity={0.8} />
                  <Stop offset="0.68" stopColor={canvas} stopOpacity={0.86} />
                  <Stop offset="1" stopColor={canvas} stopOpacity={0} />
                </LinearGradient>
                <RadialGradient id="titleFade" cx="49%" cy="55%" rx="46%" ry="34%">
                  <Stop offset="0" stopColor={canvas} stopOpacity={0.98} />
                  <Stop offset="0.66" stopColor={canvas} stopOpacity={0.66} />
                  <Stop offset="1" stopColor={canvas} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Rect width="100%" height="100%" fill="url(#threadFade)" />
              <Rect width="100%" height="100%" fill="url(#titleFade)" />
            </Svg>
          </View>
          <AndroidFloatingHeaderContext value>{header}</AndroidFloatingHeaderContext>
        </View>
      ) : null}
    </View>
  );
}
