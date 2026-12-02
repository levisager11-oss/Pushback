// Icons, as 24x24 SVG paths. The same shapes are used in buttons and drawn on the airport.

export const ICON = {
  bags: "M9 3.5h6a1.5 1.5 0 0 1 1.5 1.5v2H19a2 2 0 0 1 2 2v9.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h2.5V5A1.5 1.5 0 0 1 9 3.5zm.8 3.5h4.4V5.6H9.800z",
  fuel: "M12 2.2c3.7 4.4 6.8 8.1 6.8 12a6.8 6.8 0 0 1-13.6 0c0-3.9 3.1-7.6 6.8-12z",
  catering: "M12 4.500a1.6 1.6 0 0 1 1.6 1.600v.7A8.3 8.3 0 0 1 20.3 15H3.700a8.3 8.3 0 0 1 6.7-8.200v-.7A1.6 1.6 0 0 1 12 4.500zM2.5 16.800h19v2.400h-19z",
  pushback: "M12 21.500l-8-9h5V2.500h6v10h5z",
  plane: "M12 2c.9 0 1.6.9 1.6 2v5.200l8 4.600v2.200l-8-2.400v4.600l2.3 1.700V22L12 21l-3.9 1v-2.100l2.3-1.700v-4.600l-8 2.400v-2.200l8-4.600V4c0-1.1.7-2 1.6-2z",
  pause: "M6 4h4.500v16H6zM13.5 4H18v16h-4.500z",
  play: "M7 3.500l13 8.5-13 8.500z",
  menu: "M3 5.500h18v2.800H3zM3 10.600h18v2.800H3zM3 15.700h18v2.800H3z",
  star: "M12 2.300l2.9 6.3 6.9.8-5.1 4.7 1.4 6.800L12 17.500l-6.1 3.4 1.4-6.800L2.2 9.400l6.9-.8z",
  lock: "M12 2.500a4.5 4.5 0 0 1 4.5 4.500v2.500H18a1.5 1.5 0 0 1 1.5 1.500v8A1.5 1.5 0 0 1 18 20.500H6A1.5 1.5 0 0 1 4.5 19v-8A1.5 1.5 0 0 1 6 9.500h1.500V7A4.5 4.5 0 0 1 12 2.500zm0 2.500a2 2 0 0 0-2 2v2.500h4V7a2 2 0 0 0-2-2z",
  check: "M9.3 17.800L3.5 12l2.2-2.2 3.6 3.6 9-9L20.5 6.600z",
  clock: "M12 2.500a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19zm-1.2 4v6.200l4.8 2.9 1.2-2-3.6-2.200V6.500z",
  sound: "M3.5 9v6h4l5 4.500v-15L7.5 9zm12.3-.9a5.5 5.5 0 0 1 0 7.800l-1.5-1.500a3.4 3.4 0 0 0 0-4.800zm2.7-2.700a9.3 9.3 0 0 1 0 13.200L17 17.100a7.2 7.2 0 0 0 0-10.200z",
  mute: "M3.5 9v6h4l5 4.500v-15L7.5 9zm11.2.6l1.6-1.6 2.2 2.2 2.2-2.2 1.6 1.6-2.2 2.2 2.2 2.2-1.6 1.6-2.2-2.2-2.2 2.2-1.6-1.6 2.2-2.200z",
  bolt: "M13.5 2L5 13.500h5.500L9.5 22 19 10h-6z",
  close: "M6.2 4.500L12 10.300l5.8-5.8 1.7 1.700L13.7 12l5.8 5.8-1.7 1.700L12 13.700l-5.8 5.8-1.7-1.700L10.3 12 4.5 6.200z",
  back: "M14.5 4.500L7 12l7.5 7.5 2-2L11 12l5.5-5.500z",
  retry: "M12 4.500V1.800L7.5 6 12 10.200V7.300a5.2 5.2 0 1 1-5.2 5.200H4a8 8 0 1 0 8-8z",
  money: "M12 2.500a9.5 9.5 0 1 1 0 19 9.5 9.5 0 0 1 0-19zm-.9 3.800v1.200c-1.7.3-2.9 1.4-2.9 3 0 1.8 1.4 2.5 3.3 3 1.5.4 1.9.7 1.9 1.3 0 .6-.6 1-1.5 1-1 0-1.7-.5-1.9-1.400H8c.2 1.7 1.4 2.8 3.1 3.100v1.200h1.800v-1.200c1.8-.3 3-1.4 3-3.1 0-1.9-1.5-2.6-3.4-3.1-1.4-.4-1.8-.700-1.8-1.3 0-.5.5-.9 1.3-.9.9 0 1.4.5 1.6 1.200h1.900c-.2-1.5-1.2-2.5-2.6-2.800V6.300z",
  fit: "M4 4h6v2.5H6.5V10H4zM14 4h6v6h-2.5V6.5H14zM4 14h2.5v3.5H10V20H4zM17.5 14H20v6h-6v-2.5h3.5z",
  hold: "M12 3a9 9 0 0 1 8.9 7.700l-2.3.4A6.7 6.7 0 0 0 5.6 9.500H8.500L4.8 13.8 1.2 9.500h2.100A9 9 0 0 1 12 3zm7.2 7.200l3.6 4.300h-2.100A9 9 0 0 1 3.1 13.300l2.3-.4a6.7 6.7 0 0 0 13 1.600H15.500z",
} as const;

export type IconName = keyof typeof ICON;

export const JOB_COLOR: Record<string, string> = {
  bags: "#3b82f6",
  fuel: "#f59e0b",
  catering: "#22a06b",
  pushback: "#ef5b45",
  tug: "#ef5b45",
};

export function svg(name: IconName, cls = "ico"): string {
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[name]}"/></svg>`;
}

const paths = new Map<string, Path2D>();
/** Draw an icon centred at x, y with the given size. */
export function drawIcon(ctx: CanvasRenderingContext2D, name: IconName, x: number, y: number, size: number, color: string): void {
  let p = paths.get(name);
  if (!p) paths.set(name, (p = new Path2D(ICON[name])));
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.fillStyle = color;
  ctx.fill(p);
  ctx.restore();
}
