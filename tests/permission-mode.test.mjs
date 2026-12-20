// Run with Node 22.18+ using node --test tests/*.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { defaultPermissionMode, resolvePermissionMode } from "../shared/permission-mode.ts";
import { modelConfig } from "../shared/model-config.ts";

const main = { provider: "codex", model: "example", cwd: "/project", currentModeId: "full-access" };
const modes = [
  { id: "auto", label: "Default Permissions" },
  { id: "auto-review", label: "Auto-review" },
  { id: "full-access", label: "Full Access", isUnattended: true },
];
const catalog = {
  async listModes(provider, options) {
    assert.equal(provider, main.provider);
    assert.equal(options.cwd, main.cwd);
    return { modes };
  },
};

test("Ask defaults to a plan or read-only mode, never the main session's full access", () => {
  assert.equal(defaultPermissionMode("advice", "full-access", modes), undefined);
  assert.equal(defaultPermissionMode("advice", "full-access", [
    { id: "read-write" }, { id: "plan", isUnattended: true }, { id: "read-only" },
  ]), "read-only");
  assert.equal(defaultPermissionMode("advice", "full-access", [{ id: "x", label: "Plan" }]), "x");
  assert.equal(defaultPermissionMode("advice", "full-access", [
    { id: "unsafe", colorTier: "planning", isUnattended: true },
    { id: "custom", colorTier: "planning", label: "Préparer" },
  ]), "custom");
});

test("Execute inherits the main mode once unless the user chose a preset", async () => {
  assert.equal(await resolvePermissionMode({}, main, "work"), "full-access");
  assert.equal(await resolvePermissionMode(catalog, main, "work", "auto"), "auto");
  assert.equal(await resolvePermissionMode(catalog, main, "advice", "auto-review"), "auto-review");
  assert.equal(main.currentModeId, "full-access");
});

test("an unknown choice or missing catalog never silently falls back to broader permissions", async () => {
  const offline = { async listModes() { throw new Error("offline"); } };
  await assert.rejects(resolvePermissionMode(catalog, main, "advice", "unknown"), /SIDECHAT_INVALID_MODE/);
  await assert.rejects(resolvePermissionMode(offline, main, "work", "auto"), /SIDECHAT_INVALID_MODE/);
  assert.equal(await resolvePermissionMode(offline, main, "advice"), undefined);
});

test("model overrides respect the selected permission mode and exclude raw Codex policies", async () => {
  const providers = {
    async listControls(input) {
      assert.equal(input.modeId, "auto-review");
      return { controls: [{ type: "toggle", key: "plan_mode" }] };
    },
  };
  const options = {
    service_tier: "default", sandbox_mode: "danger-full-access", approval_policy: "never",
    sandbox_workspace_write: { network_access: true },
  };
  const config = await modelConfig({ providers }, { ...main, options }, main.model,
    { modeId: "auto-review", options: { plan_mode: true } });
  assert.deepEqual(config.options, { service_tier: "default", plan_mode: true });
  assert.equal(options.approval_policy, "never");
});
