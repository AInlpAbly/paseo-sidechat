import { useAgent, useComposers, usePaseo, useTranslation, type PluginAgentPanelProps } from "@getpaseo/plugin/client";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import type { DraftSettings } from "../shared/contracts";
import { validOptions } from "../shared/model-config";
import { messages } from "./messages";

type Providers = ReturnType<typeof usePaseo>["providers"];
type Models = NonNullable<Awaited<ReturnType<Providers["listModels"]>>["models"]>;
type Controls = NonNullable<Awaited<ReturnType<Providers["listControls"]>>["controls"]>;
export type Draft = { model?: string; settings?: DraftSettings };

interface Props {
  theme: PluginAgentPanelProps["theme"];
  agentId: string;
  thread?: { id: string; model: string | null };
  busy: boolean;
  maxHeight: number;
  saving: boolean;
  setSaving: (value: boolean) => void;
  draft: Draft;
  setDraft: (draft: Draft) => void;
}

export function ModelSettings({ theme, agentId, thread, busy, maxHeight, saving, setSaving, draft, setDraft }: Props) {
  const { t } = useTranslation(messages);
  const { providers } = usePaseo();
  const id = thread?.id ?? agentId;
  const [composer] = useComposers({ agentId: id });
  const agent = useAgent(id);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [models, setModels] = useState<Models>([]);
  const [controls, setControls] = useState<Controls>([]);
  const [failed, setFailed] = useState(false);
  const provider = agent?.provider ?? composer?.agent.provider;
  const cwd = agent?.cwd;
  const current = composer?.agent.model ?? agent?.model ?? thread?.model;
  const model = (!thread && draft.model) || current || "";
  const catalog = models.find(m => m.id === model || m.aliases?.includes(model)) ??
    (!model ? models.find(m => m.isDefault) : undefined);
  const efforts = catalog?.thinkingOptions ?? [];
  const selected = (!thread && draft.settings?.thinkingOptionId) || composer?.agent.thinking || agent?.thinkingOptionId;
  const thinking = efforts.find(item => item.id === selected)?.id ??
    (model === current ? selected : undefined) ?? catalog?.defaultThinkingOptionId;
  const values = { ...composer?.agent.options, ...(!thread && draft.settings?.options) };
  const locked = saving || busy || Boolean(thread && !composer);
  const colors = theme.colors;
  const line = { fontSize: 12, color: colors.foreground };
  const muted = { fontSize: 11, color: colors.foregroundMuted };
  const row = { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 5, alignItems: "center" as const };

  useEffect(() => {
    if (!provider) return;
    let disposed = false;
    void providers.listModels(provider, { cwd }).then(result => {
      if (!disposed) setModels((result.models ?? []).filter(m => m.isSelectable !== false));
    }).catch(() => { if (!disposed) setModels([]); });
    return () => { disposed = true; };
  }, [providers, provider, cwd]);

  useEffect(() => {
    if (!open || !provider || !cwd) return;
    let disposed = false;
    setFailed(false);
    setControls([]);
    void providers.listControls({
      provider: model ? `${provider}/${model}` : provider,
      cwd, thinkingOptionId: thinking ?? undefined,
    }).then(result => {
      if (disposed) return;
      setControls(result.controls ?? []);
      setFailed(Boolean(result.error));
    }).catch(() => { if (!disposed) setFailed(true); });
    return () => { disposed = true; };
  }, [open, providers, provider, model, cwd, thinking]);

  async function change(next: Draft) {
    if (locked) return;
    setError("");
    if (!thread) {
      setDraft(next);
      setSearch(null);
      return;
    }
    // Never send mutations to the main composer, even while the side agent loads.
    if (!composer || thread.id === agentId) return;
    setSaving(true);
    try {
      if (next.model && next.model !== current) await composer.setModel(next.model);
      if (next.settings?.thinkingOptionId) await composer.setThinking(next.settings.thinkingOptionId);
      if (next.settings?.options) await composer.setOptions(next.settings.options);
      setSearch(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  function choice(label: string, active: boolean, action: () => void, key = label) {
    return <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: active }}
      disabled={locked} onPress={action}
      style={{ paddingHorizontal: 9, paddingVertical: 6, borderRadius: 7, maxWidth: "100%",
        backgroundColor: active ? colors.accent : colors.surface1 }}>
      <Text style={[line, active && { color: colors.accentForeground }]}>{label}</Text>
    </Pressable>;
  }

  const option = (key: string, value: string | boolean) => {
    const options = { ...(!thread && validOptions(controls, draft.settings?.options ?? {})), [key]: value };
    void change(thread ? { settings: { options } } : { ...draft, settings: { ...draft.settings, options } });
  };
  const selectModel = (target: Models[number]) => {
    if (target.id === catalog?.id) {
      setSearch(null);
      return;
    }
    if (thread) {
      void change({ model: target.id });
      return;
    }
    const keepEffort = target.thinkingOptions?.some(e => e.id === draft.settings?.thinkingOptionId);
    void change({ model: target.id, settings: {
      ...(keepEffort && { thinkingOptionId: draft.settings?.thinkingOptionId }),
      ...(draft.settings?.options && { options: draft.settings.options }),
    } });
  };
  const matches = models.filter(m => [m.id, m.label].some(v => v.toLowerCase().includes(search?.trim().toLowerCase() ?? "")));
  const label = catalog?.label || model || t("panel.sessionDefault");
  return <View style={{ flexShrink: 1, minWidth: 0, gap: 6, width: open ? "100%" : undefined }}>
    <Pressable accessibilityRole="button" accessibilityLabel={t("panel.modelSettings")}
      accessibilityState={{ expanded: open }} onPress={() => { setOpen(!open); setSearch(null); }}
      style={{ ...row, flexWrap: "nowrap", borderRadius: 7, paddingHorizontal: 8, paddingVertical: 6,
        backgroundColor: colors.surface1 }}>
      <Text style={[line, { flexShrink: 1 }]} numberOfLines={1}>{label}</Text>
      {thinking ? <Text style={{ ...line, color: colors.accent }}>· {thinking}</Text> : null}
      <Text style={[muted, open && { marginLeft: "auto" }]}>{open ? t("panel.done") : "▼"}</Text>
    </Pressable>
    {open && <ScrollView style={{ maxHeight }} contentContainerStyle={{ gap: 8, paddingBottom: 5 }}
      nestedScrollEnabled keyboardShouldPersistTaps="handled">
      <Text style={muted}>{busy ? t("panel.busyHint") : thread ? t("panel.liveHint") : t("panel.draftHint")}</Text>
      {search !== null ? <>
        <TextInput autoFocus value={search} onChangeText={setSearch} placeholder={t("panel.modelSearchPlaceholder")}
          placeholderTextColor={colors.foregroundMuted} style={{ ...line, padding: 8, backgroundColor: colors.surface1, borderRadius: 7 }}/>
        <View style={row}>
          {choice("‹ " + t("panel.modelLabel").trim(), false, () => setSearch(null))}
          {matches.map(m => choice(m.label, m.id === catalog?.id, () => selectModel(m), m.id))}
        </View>
        {!matches.length && <Text style={muted}>{t("panel.modelNoResults")}</Text>}
      </> : <>
        <View style={row}>
          {choice(t("panel.modelLabel") + label + " ▼", false, () => setSearch(""))}
          {!thread && (draft.model || draft.settings) && choice(t("panel.reset"), false, () => void change({}))}
        </View>
        {efforts.length > 0 && <>
          <Text style={muted}>{t("panel.effort")}</Text>
          <View style={row}>{efforts.map(e => choice(e.label || e.id, e.id === thinking,
            () => void change(thread ? { settings: { thinkingOptionId: e.id } } :
              { ...draft, settings: { ...draft.settings, thinkingOptionId: e.id } }), e.id))}</View>
        </>}
        {controls.map(c => {
          const value = validOptions([c], values)[c.key] ?? c.defaultValue;
          const choices = c.type === "toggle" ? [{ value: false, label: t("panel.off") }, { value: true, label: t("panel.on") }] : c.choices;
          return <View key={c.key} style={row}>
            <Text style={muted}>{c.key === "service_tier" ? t("panel.speed") : c.key === "plan_mode" ? t("panel.plan") : c.label}</Text>
            {choices.map(item => choice(item.label, (value ?? false) === item.value,
              () => option(c.key, item.value), String(item.value)))}
          </View>;
        })}
      </>}
      {(failed || !models.length || (thread && !composer)) && <Text style={muted}>{t("panel.unavailable")}</Text>}
      {error && <Text style={{ ...line, color: colors.statusDanger }}>{error}</Text>}
    </ScrollView>}
  </View>;
}
