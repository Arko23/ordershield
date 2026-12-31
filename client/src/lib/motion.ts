import type { Transition, Variants } from "motion/react";

/**
 * Nothing OS tactile spring preset — crisp, physical, zero wobble.
 */
export const TACTILE_SPRING: Transition = {
  type: "spring",
  stiffness: 420,
  damping: 32,
  mass: 0.8,
};

export const STAGGER_CONTAINER: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
      delayChildren: 0.02,
    },
  },
};

export const STAGGER_ITEM: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: TACTILE_SPRING,
  },
};

export const CARD_ENTRANCE: Variants = {
  hidden: { opacity: 0, y: 14, scale: 0.99 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: TACTILE_SPRING,
  },
};

/**
 * High-response spring preset for sliding pill navigation (`layoutId`)
 * and segmented mode selectors.
 */
export const NAV_PILL_SPRING: Transition = {
  type: "spring",
  stiffness: 460,
  damping: 34,
  mass: 0.75,
};

/**
 * Backdrop overlay fade variants for Nothing OS modals and drawers.
 */
export const MODAL_OVERLAY_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: 0.16, ease: "easeOut" },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.14, ease: "easeIn" },
  },
};

/**
 * Tactile dialog surface entrance/exit variants paired with `MODAL_OVERLAY_VARIANTS`.
 */
export const MODAL_CARD_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 16, scale: 0.97 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: TACTILE_SPRING,
  },
  exit: {
    opacity: 0,
    y: 10,
    scale: 0.98,
    transition: { duration: 0.14, ease: "easeIn" },
  },
};
