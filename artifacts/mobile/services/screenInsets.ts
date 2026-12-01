export interface ScreenInsets {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

/** Insets plus breathing room for custom headers and fixed actions. Never replace a larger device inset. */
export function screenInsets(
  insets: ScreenInsets,
  platform: string,
  width: number,
  statusBarHeight = 0,
  topConsumed = false,
): ScreenInsets {
  const mobileWeb = platform === "web" && width <= 600;
  // A narrow browser preview may report zero safe area despite showing phone chrome.
  const topFallback = mobileWeb
    ? 48
    : platform === "android"
      ? statusBarHeight
      : 0;
  return {
    ...insets,
    top: topConsumed ? 0 : Math.max(insets.top, topFallback) + 8,
    bottom: Math.max(insets.bottom, mobileWeb ? 20 : 0) + 12,
  };
}

export function isMissingPositiveAmount(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    String(value).trim() === "" ||
    !Number.isFinite(Number(value)) ||
    Number(value) <= 0
  );
}

export function isRequirementEditorPath(pathname: string): boolean {
  return /^\/requirement\/[^/]+$/.test(pathname);
}
export function isCircleWorkspacePath(pathname: string): boolean {
  return (
    pathname === "/circle" ||
    pathname === "/trust-circle" ||
    pathname.startsWith("/circle-invite/")
  );
}

export function isAccountWorkspacePath(pathname: string): boolean {
  return pathname === "/account" || pathname.startsWith("/account/");
}

export function isHomeWorkspacePath(pathname: string): boolean {
  return pathname === "/" || pathname === "/search";
}

export function isPropertyWorkspacePath(pathname: string): boolean {
  return (
    pathname === "/properties" ||
    pathname === "/capture" ||
    pathname.startsWith("/capture/") ||
    pathname.startsWith("/property/")
  );
}

export function isCollaborationWorkspacePath(pathname: string): boolean {
  return (
    isCircleWorkspacePath(pathname) ||
    pathname === "/matching" ||
    pathname === "/people" ||
    pathname.startsWith("/person/") ||
    pathname.startsWith("/requirement/view/") ||
    pathname === "/intake" ||
    pathname.startsWith("/intake-review/")
  );
}
