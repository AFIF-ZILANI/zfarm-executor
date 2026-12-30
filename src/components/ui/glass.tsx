import {
  createContext,
  useContext,
  type ComponentRef,
  type ReactNode,
} from "react";
import {
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { BlurView } from "expo-blur";

import { Radius } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";

export type GlassTargetView = ComponentRef<typeof View>;

/** The view a <Glass> blurs: it must sit behind the glass, wrapped in a <BlurTargetView>, never around it. */
export const GlassTarget = createContext<GlassTargetView | null>(null);

/** Blurring below Android 12 is slow, so older phones get a nearly solid fill instead. */
const CAN_BLUR = Platform.OS !== "android" || Platform.Version >= 31;

/** expo-blur ties the fill's strength to `intensity`; `reduction` then sets the blur itself (intensity / reduction). */
const LOOK = {
  panel: {
    light: {
      tint: "light",
      intensity: 54,
      solid: "rgba(255,255,255,0.96)",
      edge: "rgba(255,255,255,0.85)",
    },
    dark: {
      tint: "dark",
      intensity: 80,
      solid: "rgba(26,37,52,0.97)",
      edge: "rgba(255,255,255,0.16)",
    },
  },
  sheet: {
    light: {
      tint: "light",
      intensity: 98,
      solid: "rgba(255,255,255,0.97)",
      edge: "rgba(255,255,255,0.85)",
    },
    dark: {
      tint: "dark",
      intensity: 100,
      solid: "rgba(26,37,52,0.98)",
      edge: "rgba(255,255,255,0.16)",
    },
  },
  hero: {
    // `wash` keeps the glass blue: white alone over navy goes grey.
    light: {
      tint: "default",
      intensity: 10,
      wash: "rgba(96,152,224,0.26)",
      solid: "rgba(96,152,224,0.34)",
      edge: "rgba(196,220,250,0.42)",
    },
    dark: {
      tint: "default",
      intensity: 8,
      wash: "rgba(96,152,224,0.20)",
      solid: "rgba(96,152,224,0.28)",
      edge: "rgba(196,220,250,0.28)",
    },
  },
} as const;
const BLUR_RADIUS = 16;

type GlassProps = {
  /** `panel` is the nav bar, `sheet` the plus menu (more solid: it holds text), `hero` sits on the blue header. */
  tone: keyof typeof LOOK;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

/** Frosted glass, for floating parts and the blue header's main card only. Lists and forms stay solid. */
export function Glass({
  tone,
  radius = Radius.card,
  style,
  children,
}: GlassProps) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const target = useContext(GlassTarget);
  const look = LOOK[tone][scheme];
  const blurs = CAN_BLUR && !!target;

  return (
    <View
      style={[
        { borderRadius: radius },
        tone === "hero" ? styles.resting : styles.floating,
        style,
      ]}
    >
      {blurs ? (
        <BlurView
          blurTarget={{ current: target }}
          blurMethod="dimezisBlurViewSdk31Plus"
          tint={look.tint}
          intensity={look.intensity}
          blurReductionFactor={look.intensity / BLUR_RADIUS}
          style={[
            StyleSheet.absoluteFill,
            { borderRadius: radius, overflow: "hidden" },
          ]}
        />
      ) : null}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { borderRadius: radius, borderWidth: 1, borderColor: look.edge },
          {
            backgroundColor: blurs
              ? "wash" in look
                ? look.wash
                : undefined
              : look.solid,
          },
        ]}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  floating: { boxShadow: "0px 8px 32px rgba(12,24,42,0.24)" },
  resting: { boxShadow: "0px 8px 24px rgba(8,20,40,0.22)" },
});
