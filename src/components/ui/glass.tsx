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

/**
 * `panel` never blurs: how well a blur hides what is behind differs per phone, and where it fails the page's text
 * shows through the buttons. Its fill is solid: even at 97% the words behind the plus menu could be read (2027-01-02).
 * For `hero`, expo-blur ties the fill's strength to `intensity`; `reduction` then sets the blur itself
 * (intensity / reduction).
 */
const LOOK = {
  panel: {
    light: { solid: "#FFFFFF", edge: "rgba(211,219,229,0.9)" },
    dark: { solid: "#1A2534", edge: "rgba(255,255,255,0.16)" },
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
  /** `panel` floats over the page (nav bar, plus menu, Save bar), `hero` is glass on the blue header. */
  tone: keyof typeof LOOK;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

/** For floating parts and the blue header's main card only. Lists and forms use plain cards. */
export function Glass({
  tone,
  radius = Radius.card,
  style,
  children,
}: GlassProps) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const target = useContext(GlassTarget);
  const look = LOOK[tone][scheme];
  const blur = CAN_BLUR && target && "wash" in look ? look : null;

  return (
    <View
      style={[
        { borderRadius: radius },
        tone === "hero" ? styles.resting : styles.floating,
        style,
      ]}
    >
      {blur ? (
        <BlurView
          blurTarget={{ current: target }}
          blurMethod="dimezisBlurViewSdk31Plus"
          tint={blur.tint}
          intensity={blur.intensity}
          blurReductionFactor={blur.intensity / BLUR_RADIUS}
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
            backgroundColor: blur ? blur.wash : look.solid,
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
