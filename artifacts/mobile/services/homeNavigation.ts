import type { Router } from "expo-router";

export function navigateHome(
  router: Pick<Router, "dismissTo" | "navigate">,
): void {
  router.dismissTo("/");
  router.navigate("/");
}
