import type { CampusId } from "./types";
// Derived from the outdoor beds in generate_campus_glb.py. World Z points south.
interface Bed {
  bounds: [number, number, number, number, number];
  trees: [number, number][];
  skip: (x: number, z: number) => boolean;
}
export const gardens: Record<CampusId, Bed[]> = {
  west: [
    {
      bounds: [-41.5, -5.2, -68, -42.5, 0.028],
      trees: [
        [-27.5, -50.5],
        [-19.35, -58.15],
        [-22, -52],
        [-35, -51],
      ],
      skip: (x, z) =>
        -z > Math.max(55.6, 55.6 + (x + 35.5) * 0.49) ||
        Math.abs(z + 58.9) < 1.33 ||
        Math.hypot(x + 16.5, z + 58.8) < 2,
    },
    {
      bounds: [-67.2, -45.5, -57.2, -39, 0.046],
      trees: [
        [-61.5, -43.6],
        [-46.4, -38.2],
        [-63, -53.6],
        [-48.2, -54],
      ],
      skip: (x, z) =>
        Math.abs(x + 56.4) < 1.14 ||
        Math.abs(z + 48) < 1.15 ||
        Math.hypot(x + 56.4, z + 48) < 2.4 ||
        (Math.abs(x + 52.4) < 2.6 && Math.abs(z + 43.2) < 2.6),
    },
  ],
  east: [
    {
      bounds: [-2.9, 8.2, -75.8, -48, 0.038],
      trees: [
        [0.6, -74],
        [1.4, -62],
        [3.6, -68],
        [4.6, -56],
        [2.2, -50.5],
      ],
      skip: () => false,
    },
  ],
};
