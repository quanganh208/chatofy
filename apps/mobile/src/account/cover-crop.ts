/**
 * The largest centred square inside a `srcW` x `srcH` image: what a round profile
 * photo shows. The same rule as web's `avatar-crop-geometry.ts`, so a photo set on
 * the phone is framed as one set on web.
 */

export interface CoverCrop {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export function coverCrop(srcW: number, srcH: number): CoverCrop {
  const edge = Math.min(srcW, srcH);
  return {
    sx: Math.round((srcW - edge) / 2),
    sy: Math.round((srcH - edge) / 2),
    sw: edge,
    sh: edge,
  };
}
