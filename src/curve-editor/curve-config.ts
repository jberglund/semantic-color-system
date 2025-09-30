import type { AllPoints } from './curve-math';

export const CUSTOMIZER_ATTRIBUTE = 'theme-customizer';

export const DEFAULT_STEPS = [
  0, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700, 750, 800, 850, 900, 950,
] as const;

export const LIGHTNESS_CURVE: AllPoints = {
  start: { x: 0, y: 0.99 },
  control1: { x: 0.4878567091681845, y: 0.9351149338942307 },
  control2: { x: 0.457498482088646, y: 0.43751878004807687 },
  end: { x: 1, y: 0.17 },
};

export const CHROMA_CURVE: AllPoints = {
  start: {
    x: 0,
    y: 0,
  },
  control1: {
    x: 0.5625,
    y: 0.0049,
  },
  control2: {
    x: 0.4744,
    y: 1.4851,
  },
  end: {
    x: 1,
    y: 0.0734,
  },
};
