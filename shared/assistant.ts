/**
 * The rule-based assistant: answers from the plan alone, with no model call.
 * The server uses it when there is no API key; the static demo runs it in the browser.
 */
import { describeHardware, instancesByComponent, type AssemblyPlan } from "./plan.js";
import type { ChatEvent, ChatMessage, UiAction } from "./project.js";
import { parseVoiceCommand, type VoiceCommand } from "./voice.js";

export interface AssistantContext {
  plan: AssemblyPlan;
  history: ChatMessage[];
  stepIndex: number;
  /** Aborted when the user leaves; stops the answer (and, on the server, the model call). */
  signal?: AbortSignal;
}

export type Emit = (event: ChatEvent) => void;

type Component = AssemblyPlan["components"][number];

/** How the demo assistant decided to handle a message. Pure, so it can be unit-tested. */
export type MockRoute =
  | { kind: "command"; command: Exclude<VoiceCommand, { type: "ask" }> }
  | { kind: "component"; component: Component }
  | { kind: "tools" }
  | { kind: "duration" }
  | { kind: "safety" }
  | { kind: "step_parts" }
  | { kind: "explode" }
  | { kind: "repeat" }
  | { kind: "fallback" };

/**
 * One parser for both voice and typed input: navigation and other commands go
 * through the shared parseVoiceCommand; anything else is a question, and a
 * question that names a part is about that part before any other heuristic
 * ("back panel" is a part, not "go back"; "how long does step 3 take" is a
 * duration question, not a jump).
 */
export function routeMockQuestion(plan: AssemblyPlan, text: string): MockRoute {
  const command = parseVoiceCommand(text);
  if (command.type !== "ask") return { kind: "command", command };
  const q = command.text.toLowerCase();
  const component = findComponentInQuestion(plan, q);
  if (component) return { kind: "component", component };
  if (/\btools?\b/.test(q)) return { kind: "tools" };
  if (/how long|time|minutes|hours/.test(q)) return { kind: "duration" };
  if (/safety|warning|danger|careful/.test(q)) return { kind: "safety" };
  if (/(parts|hardware|need|which screws|what do i need)/.test(q)) return { kind: "step_parts" };
  if (/explode|exploded|spread/.test(q)) return { kind: "explode" };
  if (/repeat|again|what do i do/.test(q)) return { kind: "repeat" };
  return { kind: "fallback" };
}

export async function runMockChat(ctx: AssistantContext, emit: Emit): Promise<void> {
  const { plan } = ctx;
  const last = ctx.history[ctx.history.length - 1];
  const step = plan.steps[ctx.stepIndex];
  const say = async (text: string) => {
    // Simulate streaming so the UI path is identical to the real assistant;
    // stop as soon as the browser has gone away, like the Claude path does.
    const words = text.split(/(\s+)/);
    for (const w of words) {
      if (ctx.signal?.aborted) return;
      emit({ type: "text", text: w });
      await new Promise((r) => setTimeout(r, 12));
    }
    if (ctx.signal?.aborted) return;
    emit({ type: "done", text });
  };
  const act = (action: UiAction) => emit({ type: "action", action });
  const goTo = (n: number) => {
    const target = plan.steps[n - 1];
    act({ name: "go_to_step", input: { step: n } });
    return say(`Step ${n}: ${target.title}. ${target.voiceScript}`);
  };
  const stepParts = () => {
    if (!step) return say("Pick a step first and I'll list its parts.");
    const hw = describeHardware(plan, step);
    act({ name: "highlight_parts", input: { instanceIds: step.addInstances } });
    return say(
      `For step ${step.id} you need ${hw || "no hardware"}${step.tools.length ? `, plus ${step.tools.join(" and ")}` : ""}. Parts added: ${step.addInstances.length ? step.addInstances.map((id) => plan.instances.find((i) => i.id === id)?.label || id).join(", ") : "none"}.`,
    );
  };
  const toolsAnswer = () => {
    const req = plan.tools.filter((t) => t.required).map((t) => t.name);
    const opt = plan.tools.filter((t) => !t.required).map((t) => t.name);
    return say(`You need: ${req.join(", ") || "no tools beyond what's in the box"}.${opt.length ? ` Optional: ${opt.join(", ")}.` : ""}`);
  };

  const route = routeMockQuestion(plan, last?.content ?? "");
  switch (route.kind) {
    case "command": {
      const c = route.command;
      switch (c.type) {
        case "next":
          if (ctx.stepIndex + 1 >= plan.steps.length) return say("That was the last step. Nice work!");
          return goTo(ctx.stepIndex + 2);
        case "prev":
          if (ctx.stepIndex === 0) return say("You're already on the first step.");
          return goTo(ctx.stepIndex);
        case "goto":
          if (c.step < 1 || c.step > plan.steps.length) return say(`This plan has ${plan.steps.length} steps, so there is no step ${c.step}.`);
          return goTo(c.step);
        case "first":
          return goTo(1);
        case "last":
          return goTo(plan.steps.length);
        case "repeat":
          return say(step ? step.voiceScript : "Pick a step and I'll read it to you.");
        case "parts":
          return stepParts();
        case "tools":
          return toolsAnswer();
        case "explode":
          act({ name: "set_exploded", input: { enabled: c.enabled } });
          return say(c.enabled ? "Here's the exploded view so you can see how the parts fit together." : "Back to the assembled view.");
        case "stop":
          return say("Okay.");
      }
      return say("Okay.");
    }
    case "component": {
      const comp = route.component;
      const ids = instancesByComponent(plan).get(comp.id) ?? [];
      const usedIn = plan.steps.filter((s) => s.addInstances.some((id) => ids.includes(id)) || s.hardware.some((h) => h.componentId === comp.id));
      // Step first: a step change resets highlights on the client, so highlight after it.
      if (usedIn[0]) act({ name: "go_to_step", input: { step: usedIn[0].id } });
      if (ids.length) act({ name: "highlight_parts", input: { instanceIds: ids } });
      act({ name: "set_exploded", input: { enabled: ids.length > 0 && !comp.isHardware } });
      return say(
        `${comp.name}${comp.label ? ` (${comp.label})` : ""}: ${comp.description || "see the highlighted part in the 3D view."} There ${comp.qty === 1 ? "is one" : `are ${comp.qty}`} in the box${usedIn.length ? `, used in step${usedIn.length > 1 ? "s" : ""} ${usedIn.map((s) => s.id).join(", ")}` : ""}.${ids.length ? " I've highlighted it for you." : ""}`,
      );
    }
    case "tools":
      return toolsAnswer();
    case "duration":
      return say(
        `Plan on about ${plan.product.estimatedMinutes} minutes with ${plan.product.peopleNeeded === 1 ? "one person" : `${plan.product.peopleNeeded} people`}. ${step ? `Step ${step.id} should take around ${Math.max(1, Math.round(step.durationMinutes))} minutes.` : ""}`,
      );
    case "safety":
      return say(`Key safety notes: ${plan.safety.join(" ")}${step?.warnings.length ? ` For this step: ${step.warnings.join(" ")}` : ""}`);
    case "step_parts":
      return stepParts();
    case "explode":
      act({ name: "set_exploded", input: { enabled: true } });
      return say("Here's the exploded view so you can see how the parts fit together.");
    case "repeat":
      return say(step ? step.voiceScript : "Pick a step and I'll read it to you.");
    case "fallback":
      return say(
        `I'm the demo assistant: I answer from the plan with simple rules, not with Claude. ${step ? `Right now you're on step ${step.id}: ${step.voiceScript}` : ""} Try asking "where does part A go", "what tools do I need", or "go to step 3". To chat with Claude about the actual manual, run BuildGuide locally with your own ANTHROPIC_API_KEY.`,
      );
  }
}

/**
 * Which component is a (lower-cased) question about? Component names win,
 * longest match first. Labels match on their own only when they are longer
 * than one character and not purely numeric; single letters ("A") and numbers
 * ("12") match only as "part A" / "part 12", so the article "a" and step or
 * quantity numbers never hijack a question.
 */
export function findComponentInQuestion(plan: AssemblyPlan, q: string): Component | undefined {
  const byName = plan.components
    .filter((c) => c.name.trim() && new RegExp(`(?<![\\w])${escapeRe(c.name.toLowerCase())}s?(?![\\w])`).test(q))
    .sort((a, b) => b.name.length - a.name.length);
  if (byName.length) return byName[0];
  return plan.components.find((c) => {
    const label = c.label.trim().toLowerCase();
    if (!label) return false;
    const needsPartPrefix = label.length === 1 || /^\d+$/.test(label);
    const re = needsPartPrefix ? new RegExp(`(?<![\\w])part\\s+${escapeRe(label)}(?![\\w])`) : new RegExp(`(?<![\\w])(?:part\\s+)?${escapeRe(label)}(?![\\w])`);
    return re.test(q);
  });
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
