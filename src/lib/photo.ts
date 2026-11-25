import type { Focus } from "@/lib/types";

/** `object-position` de CSS a partir del foco: "52% 40%". undefined si no hay foco. */
export function objectPosition(image: { focus?: Focus } | null | undefined): string | undefined {
  const focus = image?.focus;
  return focus ? `${focus.x}% ${focus.y}%` : undefined;
}
