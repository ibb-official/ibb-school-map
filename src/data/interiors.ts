import type { CampusId } from "./types";
export type Style =
  "library" | "studio" | "science" | "gallery" | "dining" | "class";
export interface Building {
  id: string;
  title: string;
  floors: Style[];
  portal: [number, number];
}
export const programs: Record<Style, string> = {
  library: "阅览室",
  class: "自习教室",
  studio: "绘画工坊",
  science: "自然实验室",
  gallery: "艺术展厅",
  dining: "学生餐厅",
};
// All programs, room counts and circulation are invented for play.
// Portals are links from the existing exterior scene, not measured real-world entries.
export const buildings: Record<CampusId, Building[]> = {
  west: [
    {
      id: "W-B4",
      title: "A 座 · 图书馆",
      portal: [-32.27, -39.3],
      floors: ["library", "library", "studio"],
    },
    {
      id: "W-B3",
      title: "B 座 · 教学楼",
      portal: [-23.3, -62],
      floors: ["class", "class", "library", "science", "class", "studio"],
    },
    {
      id: "W-B2",
      title: "中央楼",
      portal: [-51, -78.9],
      floors: ["gallery", "library", "studio", "class", "library", "gallery"],
    },
    {
      id: "W-B1",
      title: "C 座 · 实验楼",
      portal: [-74, -78],
      floors: ["science", "class", "science", "science", "studio", "gallery"],
    },
    { id: "W-B5", title: "北院平房", portal: [-55, -135], floors: ["class"] },
    {
      id: "W-H1",
      title: "D 座 · 校史馆",
      portal: [-84, -124],
      floors: ["gallery", "gallery"],
    },
    { id: "W-B6", title: "食堂", portal: [-7.4, -121.8], floors: ["dining"] },
  ],
  east: [
    {
      id: "E-B1",
      title: "南主教学楼",
      portal: [8.6, 16.65],
      floors: ["class", "library", "science", "studio"],
    },
    {
      id: "E-B2",
      title: "西南教学楼",
      portal: [-15.2, 24.5],
      floors: ["gallery", "class", "class", "library"],
    },
    {
      id: "E-B3",
      title: "东南配楼",
      portal: [46.8, 15.6],
      floors: ["studio", "class", "science"],
    },
    {
      id: "E-B4",
      title: "西中教学楼",
      portal: [-13.3, 3.3],
      floors: ["library", "science", "class"],
    },
    {
      id: "E-B5",
      title: "东缘教学楼",
      portal: [35.6, 1],
      floors: ["dining", "studio"],
    },
  ],
};
