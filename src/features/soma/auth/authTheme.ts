import type { CSSProperties } from "react";

type Palette = {
  background: string;
  surface: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  accentForeground: string;
  border: string;
  focus: string;
  error: string;
  success: string;
};

export interface AuthTheme {
  appName: string;
  description: string;
  fontFamily: string;
  headingWeight: number;
  bodyWeight: number;
  light: Palette;
  dark: Palette;
}


const palette: Palette = {
  background:"#f5f7f6", surface:"#fff", textPrimary:"#19251e", textSecondary:"#52615a",
  accent:"#08705a", accentForeground:"#fff", border:"#7a8b80",focus:"#075341",
  error:"#b42332", success:"#08705a",
};
export const theme: AuthTheme = {
  appName: "PRIC", description:"관심 상품과 장바구니를 다른 기기에서도 확인하세요.",
  fontFamily:'var(--font-suit), "Apple SD Gothic Neo", system-ui, sans-serif',
  headingWeight:700, bodyWeight:400, light:palette, dark:palette,
};

export function themeStyle(theme: AuthTheme) {
  const style: Record<string, string | number> = {
    "--auth-font": theme.fontFamily,
    "--auth-heading": theme.headingWeight,
    "--auth-body": theme.bodyWeight,
  };
  for (const mode of ["light", "dark"] as const) {
    for (const [role, value] of Object.entries(theme[mode])) {
      style["--auth-" + mode + "-" + role] = value;
    }
  }
  return style as CSSProperties;
}
