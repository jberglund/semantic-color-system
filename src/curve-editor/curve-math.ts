export type Point = {
  x: number;
  y: number;
};

export type AllPoints = { start: Point; control1: Point; control2: Point; end: Point };

export const createCubicBezier = (allPoints: AllPoints) => {
  return (t: number): Point => {
    const x =
      (1 - t) ** 3 * allPoints.start.x +
      3 * (1 - t) ** 2 * t * allPoints.control1.x +
      3 * (1 - t) * t ** 2 * allPoints.control2.x +
      t ** 3 * allPoints.end.x;

    const y =
      (1 - t) ** 3 * allPoints.start.y +
      3 * (1 - t) ** 2 * t * allPoints.control1.y +
      3 * (1 - t) * t ** 2 * allPoints.control2.y +
      t ** 3 * allPoints.end.y;

    return { x, y };
  };
};

// Pure function to find the parameter t that gives the desired x coordinate on a Bézier curve
export const findTForX = (targetX: number, getBezierValue: (t: number) => Point): number => {
  // Handle edge cases
  if (targetX <= 0) return 0;
  if (targetX >= 1) return 1;

  // Use binary search to find the t value that gives us the target x coordinate
  let tMin = 0;
  let tMax = 1;
  let t = 0.5;
  const tolerance = 0.001;
  const maxIterations = 50;

  for (let i = 0; i < maxIterations; i++) {
    const bezierPoint = getBezierValue(t);
    const currentX = bezierPoint.x;

    if (Math.abs(currentX - targetX) < tolerance) {
      break;
    }

    if (currentX < targetX) {
      tMin = t;
    } else {
      tMax = t;
    }

    t = (tMin + tMax) / 2;
  }

  return Number(t.toPrecision(3));
};

// Sample a curve at specific x values (normalized 0-1)
export const sampleCurveAtSteps = (
  allPoints: AllPoints,
  steps: number[],
): Record<number, number> => {
  const bezierFn = createCubicBezier(allPoints);
  const result: Record<number, number> = {};

  const maxStep = Math.max(...steps);

  for (const step of steps) {
    // Normalize step to 0-1 range
    const normalizedX = step / maxStep;

    // Find the t parameter for this x coordinate
    const t = findTForX(normalizedX, bezierFn);

    // Get the y value at this t
    const point = bezierFn(t);
    result[step] = point.y;
  }

  return result;
};
