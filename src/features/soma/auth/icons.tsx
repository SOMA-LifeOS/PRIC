import type { SVGProps } from "react";

function glyph(path: string) {
  return function Icon(props: SVGProps<SVGSVGElement>) {
    return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" {...props}><path d={path} /></svg>;
  };
}
export const Eye = glyph("M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z");
export const EyeOff = glyph("M3 3l18 18M9 5.4Q16 3 22 12l-2.7 3.4M5.3 7.2L2 12Q8 21 16.2 18M10 10a3 3 0 0 0 4 4");
export const LoaderCircle = glyph("M21 12a9 9 0 1 1-9-9");
export const ArrowLeft = glyph("M20 12H4m7-7-7 7 7 7");
export const CircleHelp = glyph("M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 5 2.3L12 13v1m0 3v.1");
export const X = glyph("M6 6l12 12M18 6 6 18");
export const MonitorSmartphone = glyph("M11 16H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v1M5 20h6m-2-4v4m5-11h8v12h-8ZM18 18h.1");
export const CheckCircle2 = glyph("M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM7 12l3.5 3.5L17 9");
export const LogOut = glyph("M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5");
