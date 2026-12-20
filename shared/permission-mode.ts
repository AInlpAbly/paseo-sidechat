import type { BtwMode } from "./contracts";

type Mode = {
  id: string;
  label?: string;
  isUnattended?: boolean;
  colorTier?: string;
};

type ModeCatalog = {
  listModes(provider: string, options: { cwd: string }): Promise<{
    modes?: Mode[];
    error?: string | null;
  }>;
};

/** Used by both the draft preview and the server. An omitted id uses the provider default. */
export function defaultPermissionMode(
  lane: BtwMode,
  mainMode: string | null | undefined,
  modes: readonly Mode[],
): string | undefined {
  if (lane === "work") return mainMode || undefined;
  // Avoid matching "read-write" or "unrestricted" as read-only modes.
  const advice = /^(?:plan(?:ning)?(?:[ _-]mode)?|read[ _-]?only|read)$/i;
  return modes.find(mode =>
    !mode.isUnattended && mode.colorTier !== "dangerous" &&
    (mode.colorTier === "planning" || advice.test(mode.id) || advice.test(mode.label ?? "")),
  )?.id;
}

export async function resolvePermissionMode(
  providers: ModeCatalog,
  main: { provider: string; cwd: string; currentModeId?: string | null },
  lane: BtwMode,
  requested?: string,
): Promise<string | undefined> {
  if (!requested && lane === "work") return main.currentModeId || undefined;
  let modes: Mode[] = [];
  try {
    const result = await providers.listModes(main.provider, { cwd: main.cwd });
    if (!result.error) modes = result.modes ?? [];
  } catch {
    // A missing catalog may use the original Ask default, never discard an explicit choice.
  }
  if (!requested) return defaultPermissionMode(lane, main.currentModeId, modes);
  if (!modes.some(mode => mode.id === requested)) throw new Error("SIDECHAT_INVALID_MODE");
  return requested;
}
