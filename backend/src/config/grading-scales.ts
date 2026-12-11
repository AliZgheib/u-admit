// A grading scale turns a percentage into grade points, per university.
// Points are (percent, gpa) pairs and the value between two points is interpolated.

export interface GradingScale {
  id: string;
  name: string;
  maxGpa: number;
  points: [percent: number, gpa: number][];
}

export const GRADING_SCALES: Record<string, GradingScale> = {
  // From the grading key printed on the LIU transcript: 60% = 1.0, 70% = 2.0, 80% = 3.0, 90% and above = 4.0.
  liu: {
    id: "liu",
    name: "Lebanese International University (4.0)",
    maxGpa: 4,
    points: [
      [0, 0],
      [59, 0],
      [60, 1],
      [90, 4],
      [100, 4],
    ],
  },
};

export function percentToGpa(scale: GradingScale, percent: number): number {
  const pts = scale.points;
  if (percent <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [p1, g1] = pts[i];
    if (percent <= p1) {
      const [p0, g0] = pts[i - 1];
      return g0 + ((g1 - g0) * (percent - p0)) / (p1 - p0);
    }
  }
  return pts[pts.length - 1][1];
}
