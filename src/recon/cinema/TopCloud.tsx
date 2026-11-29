// The top row (§5A): the decision that was just taken (or the opening question) in a wide soft cloud, flanked by
// the options of the previous step that were not chosen. No caption above it. This file holds what a cloud looks
// like in each role; the motion between roles lives in Carousel.tsx.
import type { ParticleCloudProps } from "./ParticleCloud";
import { cloudBox, flankSlot, topSlot, type SlotTarget, type StageLayout } from "./ringGeometry";

export type Role = "ring" | "top" | "flank";

export interface CloudLook {
  width: number;
  height: number;
  density: number;
  dim: number;
  accent: boolean;
  interactive: boolean;
}

export const FLANK_BOX = { width: 176, height: 86 };
export const OWN_BOX = { width: 250, height: 138 };

/** ParticleCloud props of a cloud in a role. Weight shows only as size and density: no numbers anywhere. */
export function cloudLook(role: Role, kind: "decision" | "own" | "title", weight: number, layout: StageLayout, front: boolean): CloudLook {
  if (role === "top") return { width: layout.topW, height: layout.topH, density: 1, dim: 1, accent: false, interactive: true };
  if (role === "flank") return { ...FLANK_BOX, density: 0.3, dim: 0.28, accent: false, interactive: false };
  if (kind === "own") return { ...OWN_BOX, density: 0.2, dim: 0.9, accent: front, interactive: true };
  return { ...cloudBox(weight), density: Math.max(0.15, Math.min(1, weight)), dim: 1, accent: front, interactive: true };
}

/** Where a cloud rests when it is not on the ring. */
export function slotFor(role: Role, slot: number, slotCount: number, layout: StageLayout): SlotTarget | null {
  if (role === "top") return topSlot(layout);
  if (role === "flank") return flankSlot(slot, slotCount, layout);
  return null;
}

export type { ParticleCloudProps };
