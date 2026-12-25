import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatEvent } from "../shared/project";
import { SAMPLE_PLANS } from "../shared/samples/index";
import { demoApi } from "../web/src/demo";

describe("the static demo", () => {
  const network = vi.fn(() => Promise.reject(new Error("the demo must not use the network")));
  beforeEach(() => vi.stubGlobal("fetch", network));
  afterEach(() => {
    expect(network).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  const ask = async (id: string, content: string, stepIndex = 0) => {
    const events: ChatEvent[] = [];
    await demoApi.chat(id, [{ role: "user", content }], stepIndex, (e) => events.push(e));
    const done = events.find((e) => e.type === "done");
    return { text: done?.type === "done" ? done.text : "", actions: events.flatMap((e) => (e.type === "action" ? [e.action] : [])) };
  };

  it("lists and opens every bundled sample under a stable id", async () => {
    const { samples } = await demoApi.config();
    expect(samples.map((s) => s.id)).toEqual(SAMPLE_PLANS.map((s) => s.id));
    for (const s of samples) {
      const { id } = await demoApi.createSample(s.id);
      const project = await demoApi.getProject(id);
      expect(project).toMatchObject({ id: s.id, status: "ready", demo: true });
      expect(project.plan?.steps).toHaveLength(s.steps);
    }
  });
  it("answers a question and moves the view", async () => {
    const { text, actions } = await ask("sample-bookcase", "where does the back panel go?");
    expect(text).toMatch(/^Back panel/);
    expect(text).toContain("highlighted");
    expect(actions.map((a) => a.name)).toEqual(["go_to_step", "highlight_parts", "set_exploded"]);
  });
  it("does not claim a highlight for parts that are not in the 3D model", async () => {
    const { text, actions } = await ask("sample-bookcase", "what is the wall anchoring bracket for?");
    expect(text).toContain("Wall anchoring bracket");
    expect(text).not.toContain("highlighted");
    expect(actions.map((a) => a.name)).not.toContain("highlight_parts");
  });
  it("says that it is not Claude when it cannot answer", async () => {
    expect((await ask("sample-dome-tent", "is it raining")).text).toContain("not with Claude");
  });
  it("refuses what needs a server", async () => {
    await expect(demoApi.createProject("https://example.com/desk", "")).rejects.toThrow(/no server/);
    await expect(demoApi.getProject("abc123")).rejects.toThrow(/bundled samples/);
  });
});
