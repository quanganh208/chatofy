// Depth for the className world, read from @chatofy/ui so it changes with the theme.
//
// NativeWind's `shadow-*` utilities write the old iOS shadow props, which cannot
// carry the per-theme layer lists `elevation` and `insetField` are. React Native's
// `boxShadow` style can (inset layers included), so depth goes through a style
// rather than a class. The light and dark halves are different shapes on purpose —
// see `elevation` in packages/ui/src/tokens.ts.

import type { TextStyle, ViewStyle } from 'react-native';
import { elevation, insetField, overlay, palettes, type Elevation } from '@chatofy/ui';
import { useTheme } from '@/providers/theme-provider';

/**
 * The scrim under a sheet: the dark ground at 40% in both themes, because a scrim
 * dims and never lightens. Kept here with the other depth values, since a class
 * cannot hold it: the colour variables follow the theme, and this must not.
 */
export const scrim: ViewStyle = { backgroundColor: palettes.dark.bg, opacity: 0.4 };

/**
 * The ground behind a code meant to be scanned (VietQR): the light surface in both
 * themes, since a camera reads dark modules on light. Here for the same reason as
 * `scrim`: a class follows the theme, and this must not.
 */
export const scanGround: ViewStyle = { backgroundColor: palettes.light.surface };

/**
 * A label or caption laid over live video: the shared dark `overlay` ground with the
 * dark palette's text on it, in both themes, because the picture under it is never
 * the theme's. The pair is the one web's captions are solved against.
 */
export const overVideo: ViewStyle = { backgroundColor: overlay.bg };
export const onVideoText: TextStyle = { color: palettes.dark.text };

/** `{ boxShadow }` for an object lifted off the surface: a control at `sm`, a sheet at `lg`. */
export function useElevation(step: Elevation): ViewStyle {
  const { scheme } = useTheme();
  return { boxShadow: elevation[step][scheme] };
}

/** `{ boxShadow }` for a text field: a well cut into the surface, never lifted. */
export function useFieldRecess(): ViewStyle {
  const { scheme } = useTheme();
  return { boxShadow: insetField[scheme] };
}
