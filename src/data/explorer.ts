import type { CampusId } from "./types";

export type Point = [number, number, number];
export interface Viewpoint {
  name: string;
  feet: Point;
  yaw: number;
}
export const VIEWS: Record<CampusId, Viewpoint[]> = {
  west: [
    { name: "南门 · 入校中轴", feet: [1.45, 0.12, -12], yaw: 0.19 },
    { name: "雪松庭院", feet: [-7, 0.12, -38], yaw: 1.22 },
    { name: "北区运动场", feet: [-50, 0.56, -96], yaw: 0.3 },
    { name: "穿树门厅", feet: [-68.2, 0.52, -134.35], yaw: Math.PI / 2 },
    { name: "百草园", feet: [-56.4, 0.13, -40], yaw: 0 },
  ],
  east: [
    { name: "北门 · 红砖巷", feet: [-6.55, 0.12, -74], yaw: Math.PI },
    { name: "南院 · 双球场", feet: [0, 0.14, -3.3], yaw: -1.45 },
    { name: "教学楼前", feet: [8, 0.12, 17.1], yaw: Math.PI },
  ],
};
