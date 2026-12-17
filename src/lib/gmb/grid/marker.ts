// The marks of the business itself on the scan maps. Pure, client-safe.
import { distanceM } from "./geo";
import type { LatLng } from "./types";

const SHOP = "M3 9l1.5-5h15L21 9M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0M4.5 12v8h15v-8M9.5 20v-5h5v5";
/** A drop with a shop in it (the tip is at the bottom centre), and a small round one. */
export const BIZ_PIN = { w: 34, h: 42, fill: "#4f46e5", shape: "M17 41C17 41 32 27 32 16.5A15 15 0 1 0 2 16.5C2 27 17 41 17 41z", shop: SHOP, shopAt: "translate(8.2 7.4) scale(.73)" };
export const BIZ_BADGE = { w: 24, h: 24, fill: "#4f46e5", shape: "M12 1a11 11 0 1 0 0 22 11 11 0 0 0 0-22z", shop: SHOP, shopAt: "translate(5.4 5.1) scale(.55)" };

/**
 * Which mark to draw, and where its top left corner goes, measured in pixels from the place of the business.
 * A grid point on the business has its own number: the drop stands on top of that pin when there is room for it,
 * and the round one sits at its corner when the pin above is too close.
 */
export function bizMark(b: LatLng, points: LatLng[], spacingM: number, pinPx: number, metresPerPx: number) {
  const onPoint = points.some((p) => distanceM(p, b) < spacingM * 0.4);
  if (onPoint && spacingM / metresPerPx < pinPx + BIZ_PIN.h) {
    const size = Math.max(16, Math.min(24, Math.round(pinPx * 0.75)));
    return { mark: BIZ_BADGE, size: size / BIZ_BADGE.w, x: pinPx * 0.42 - size / 2, y: -pinPx * 0.42 - size / 2 };
  }
  return { mark: BIZ_PIN, size: 1, x: -BIZ_PIN.w / 2, y: -BIZ_PIN.h - (onPoint ? pinPx / 2 : 0) };
}

/** Metres on the ground per pixel of the map. */
export const metresPerPixel = (lat: number, zoom: number) => (156543.03 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
