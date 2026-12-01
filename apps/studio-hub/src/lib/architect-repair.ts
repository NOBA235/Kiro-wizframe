import type { Spec } from "@json-render/core";
import {
  InteractionEffectSchema,
  InteractionRuleSchema,
  isDangerousKey,
  type InteractionEffect,
  type InteractionGuard,
  type InteractionRule,
  type InteractionTrigger,
  type VerifiedCatalog,
} from "@genui-studio/core";

/**
 * Reshapes the JSON that LLMs commonly get wrong when they write WizFrame specs and
 * interaction rules (props on the element instead of under `props`, children inside props,
 * `"$state.x"` bindings, string triggers, JsonLogic-style guards, `amount` instead of `by`...)
 * into the documented format.
 *
 * Nothing here trusts its input: the stream compiler and `sanitizeInteractionRules` still
 * validate and sanitize every repaired value. A repair never turns a valid rule invalid; when
 * a rule can't be repaired it is returned unchanged so the sanitizer drops and counts it.
 */

type Json = Record<string, unknown>;

export interface RepairContext {
  readonly catalog?: VerifiedCatalog<any, any>;
  /** True when spec state has a top-level `state` key, so `/state/...` is a real path. */
  readonly stateHasStateKey?: boolean;
}

const MAX_KEY_LENGTH = 80;
const MAX_GUARD_REPAIR_DEPTH = 6;
const DEFAULT_TIMER_INTERVAL_MS = 1000;

function isRecord(value: unknown): value is Json {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}

function firstString(...values: readonly unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim().slice(0, MAX_KEY_LENGTH);
    }
  }
  return undefined;
}

function firstNumber(...values: readonly unknown[]): number | undefined {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
      return Number(value);
    }
  }
  return undefined;
}

function lower(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

/** Lowercase, drop a leading "on"/"$" and separators: "onTimerTick" -> "timertick". */
function aliasKey(value: unknown): string {
  return lower(value).replace(/^\$/, "").replace(/^on(?=[a-z])/, "").replace(/[-_\s]/g, "");
}

/** Guard operator spelling: "$LT" -> "lt", ">=" stays ">=". Keeps words like "oneOf" intact. */
function opKey(value: string): string {
  return value.trim().replace(/^\$/, "").toLowerCase();
}

/**
 * Converts the state path spellings models use ("$state.relay.charge", "relay.charge",
 * "pressure", "/state/pressure", "$experience.outcome") into the store pointer the rule
 * engine and `$state` bindings read ("/relay/charge", "/experience/outcome").
 */
export function toStatePointer(raw: unknown, ctx: RepairContext = {}): string | null {
  if (typeof raw !== "string") return null;
  let path = raw.trim();
  if (!path) return null;

  let prefix = "";
  const stateRef = /^\$state(?:[./:]|$)/.exec(path);
  if (stateRef) {
    path = path.slice(stateRef[0].length);
  } else {
    const experienceRef = /^\$experience(?:[./:]|$)/.exec(path);
    if (experienceRef) {
      path = path.slice(experienceRef[0].length);
      prefix = "/experience";
    }
  }

  if (!path.startsWith("/")) {
    path = `/${path.includes("/") ? path : path.replace(/\./g, "/")}`;
  }
  path = `${prefix}${path}`;
  if (!ctx.stateHasStateKey && /^\/state\/./.test(path)) {
    path = path.slice("/state".length);
  }
  return path.length > 1 ? path : null;
}

/* -------------------------------------------------------------------------- */
/* Elements                                                                    */
/* -------------------------------------------------------------------------- */

const ELEMENT_FIELDS = new Set(["type", "props", "children", "slots", "visible", "on", "repeat", "watch"]);
/** Identifier echoes that are not UIElement fields (the element key is the map key). */
const IDENTIFIER_FIELDS = new Set(["key", "id", "elementKey"]);
const CHILD_ALIASES = ["children", "panels", "items", "sections", "blocks", "childKeys", "content"] as const;
const KNOWN_EXPRESSION_KEYS = new Set([
  "$state",
  "$bindState",
  "$bindItem",
  "$cond",
  "$item",
  "$index",
  "$template",
  "$computed",
]);

function declaredPropNames(ctx: RepairContext, componentType: string): ReadonlySet<string> | null {
  const schema = ctx.catalog?.getComponentZodSchema(componentType) as
    | { shape?: Record<string, unknown> }
    | undefined;
  return schema?.shape && typeof schema.shape === "object" ? new Set(Object.keys(schema.shape)) : null;
}

type BindingRepair = { readonly kind: "keep" } | { readonly kind: "replace"; readonly value: unknown } | { readonly kind: "drop" };

/** Repairs one prop value that is meant to be a state binding. */
function repairBindingValue(value: unknown, ctx: RepairContext): BindingRepair {
  if (typeof value === "string") {
    if (/^\$(?:state|experience)[./:]/.test(value)) {
      const pointer = toStatePointer(value, ctx);
      return pointer ? { kind: "replace", value: { $state: pointer } } : { kind: "drop" };
    }
    return { kind: "keep" };
  }
  if (!isRecord(value)) return { kind: "keep" };

  const keys = Object.keys(value);
  for (const field of ["$state", "$bindState"] as const) {
    const pointerValue = value[field];
    if (typeof pointerValue === "string") {
      const pointer = toStatePointer(pointerValue, ctx);
      if (!pointer) return { kind: "drop" };
      return pointer === pointerValue ? { kind: "keep" } : { kind: "replace", value: { ...value, [field]: pointer } };
    }
  }
  if (keys.some((k) => KNOWN_EXPRESSION_KEYS.has(k))) return { kind: "keep" };

  if (keys.length === 1) {
    const only = keys[0]!;
    const inner = value[only];
    if ((only === "$experience" || only === "experience") && typeof inner === "string") {
      const pointer = toStatePointer(`$experience.${inner}`, ctx);
      return pointer ? { kind: "replace", value: { $state: pointer } } : { kind: "drop" };
    }
    if ((only === "var" || only === "$var") && typeof inner === "string") {
      const pointer = toStatePointer(inner, ctx);
      return pointer ? { kind: "replace", value: { $state: pointer } } : { kind: "drop" };
    }
  }
  // Unknown expression objects ({"$expr": ...}) can't render; drop them so the prop default applies.
  if (keys.length > 0 && keys.every((k) => k.startsWith("$"))) return { kind: "drop" };
  return { kind: "keep" };
}

/**
 * Repairs one element value: moves stray top-level props under `props`, lifts child keys
 * from `props.children` / `panels` / `items` onto `children`, turns `valuePath`-style props
 * into `$state` bindings and fixes binding spellings. Returns the input when nothing changed.
 */
export function repairElement(raw: unknown, ctx: RepairContext, notes: string[], elementKey: string): unknown {
  if (!isRecord(raw) || typeof raw.type !== "string") return raw;

  const componentType = raw.type;
  const declared = declaredPropNames(ctx, componentType);
  const props: Json = isRecord(raw.props) ? { ...raw.props } : {};
  const element: Json = {};
  let changed = raw.props !== undefined && !isRecord(raw.props);

  const extras: [string, unknown][] = [];
  for (const [field, value] of Object.entries(raw)) {
    if (isDangerousKey(field)) {
      changed = true;
      continue;
    }
    if (ELEMENT_FIELDS.has(field)) {
      if (field !== "props") element[field] = value;
    } else if (IDENTIFIER_FIELDS.has(field)) {
      changed = true;
    } else {
      extras.push([field, value]);
    }
  }

  // Children: keep a real children array; otherwise lift the first child-key list we find.
  const hasChildren = Array.isArray(raw.children) && raw.children.length > 0;
  if (!hasChildren) {
    let lifted: string[] | null = null;
    for (const alias of CHILD_ALIASES) {
      if (alias === "children") continue;
      const index = extras.findIndex(([field, value]) => field === alias && isStringArray(value) && value.length > 0);
      if (index !== -1) {
        lifted = extras[index]![1] as string[];
        extras.splice(index, 1);
        break;
      }
    }
    if (!lifted) {
      for (const alias of CHILD_ALIASES) {
        if (declared?.has(alias)) continue;
        const candidate = props[alias];
        if (isStringArray(candidate) && candidate.length > 0) {
          lifted = candidate;
          delete props[alias];
          break;
        }
      }
    }
    if (lifted) {
      element.children = lifted;
      changed = true;
      notes.push(`Element "${elementKey}": moved child keys onto "children".`);
    }
  }

  if (extras.length > 0) {
    for (const [field, value] of extras) {
      if (!Object.prototype.hasOwnProperty.call(props, field)) props[field] = value;
    }
    changed = true;
    notes.push(`Element "${elementKey}": moved ${extras.length} top-level field(s) under "props".`);
  }

  for (const propName of Object.keys(props)) {
    if (isDangerousKey(propName)) continue;
    const value = props[propName];

    // "valuePath": "$state.pressure"  ->  "value": { "$state": "/pressure" }
    const pathAlias = /^(.+)Path$/.exec(propName);
    if (pathAlias && declared?.has(pathAlias[1]!) && !Object.prototype.hasOwnProperty.call(props, pathAlias[1]!)) {
      const pointer = typeof value === "string" ? toStatePointer(value, ctx) : null;
      if (pointer) {
        delete props[propName];
        props[pathAlias[1]!] = { $state: pointer };
        changed = true;
        notes.push(`Element "${elementKey}": bound "${pathAlias[1]}" to ${pointer}.`);
        continue;
      }
    }

    const binding = repairBindingValue(value, ctx);
    if (binding.kind === "replace") {
      props[propName] = binding.value;
      changed = true;
      notes.push(`Element "${elementKey}": fixed the state binding of "${propName}".`);
    } else if (binding.kind === "drop") {
      delete props[propName];
      changed = true;
      notes.push(`Element "${elementKey}": removed unsupported expression in "${propName}".`);
    }
  }

  if (!changed) return raw;
  return { ...element, type: componentType, props };
}

function repairPropsObject(raw: unknown, ctx: RepairContext, notes: string[], elementKey: string): unknown {
  if (!isRecord(raw)) return raw;
  let changed = false;
  const props: Json = { ...raw };
  for (const propName of Object.keys(props)) {
    if (isDangerousKey(propName)) continue;
    const binding = repairBindingValue(props[propName], ctx);
    if (binding.kind === "replace") {
      props[propName] = binding.value;
      changed = true;
    } else if (binding.kind === "drop") {
      delete props[propName];
      changed = true;
    }
  }
  if (changed) notes.push(`Element "${elementKey}": fixed prop bindings.`);
  return changed ? props : raw;
}

function repairElementsMap(raw: unknown, ctx: RepairContext, notes: string[]): unknown {
  if (!isRecord(raw)) return raw;
  let changed = false;
  const out: Json = {};
  for (const [key, value] of Object.entries(raw)) {
    if (isDangerousKey(key)) {
      changed = true;
      continue;
    }
    const repaired = repairElement(value, ctx, notes, key);
    if (repaired !== value) changed = true;
    out[key] = repaired;
  }
  return changed ? out : raw;
}

function decodePointerSegment(segment: string): string {
  return segment.replace(/~1/g, "/").replace(/~0/g, "~");
}

export interface SpecLineRepair {
  /** Repaired line value (the input itself when unchanged). */
  readonly value: unknown;
  readonly changed: boolean;
  /** The line replaces the whole element map, i.e. the model is rebuilding the layout. */
  readonly replacesLayout: boolean;
}

/** Repairs one parsed spec line: an RFC 6902 patch or a whole `{ root, elements }` spec. */
export function repairSpecLine(parsed: unknown, ctx: RepairContext, notes: string[]): SpecLineRepair {
  const unchanged: SpecLineRepair = { value: parsed, changed: false, replacesLayout: false };
  if (!isRecord(parsed)) return unchanged;

  if (typeof parsed.op !== "string") {
    if (typeof parsed.root === "string" && isRecord(parsed.elements)) {
      const elements = repairElementsMap(parsed.elements, ctx, notes);
      return elements === parsed.elements
        ? { ...unchanged, replacesLayout: true }
        : { value: { ...parsed, elements }, changed: true, replacesLayout: true };
    }
    return unchanged;
  }

  const op = parsed.op;
  const path = typeof parsed.path === "string" ? parsed.path : "";
  if ((op !== "add" && op !== "replace") || !("value" in parsed)) return unchanged;

  const withValue = (value: unknown, replacesLayout = false): SpecLineRepair =>
    value === parsed.value
      ? { ...unchanged, replacesLayout }
      : { value: { ...parsed, value }, changed: true, replacesLayout };

  if (path === "/elements") {
    return withValue(repairElementsMap(parsed.value, ctx, notes), true);
  }
  const elementMatch = /^\/elements\/([^/]+)$/.exec(path);
  if (elementMatch) {
    const key = decodePointerSegment(elementMatch[1]!);
    return withValue(repairElement(parsed.value, ctx, notes, key));
  }
  const propsMatch = /^\/elements\/([^/]+)\/props$/.exec(path);
  if (propsMatch) {
    return withValue(repairPropsObject(parsed.value, ctx, notes, decodePointerSegment(propsMatch[1]!)));
  }
  const propMatch = /^\/elements\/([^/]+)\/props\/[^/]+$/.exec(path);
  if (propMatch) {
    const binding = repairBindingValue(parsed.value, ctx);
    if (binding.kind === "replace") {
      notes.push(`Element "${decodePointerSegment(propMatch[1]!)}": fixed a prop binding.`);
      return withValue(binding.value);
    }
  }
  return unchanged;
}

/* -------------------------------------------------------------------------- */
/* Structure helpers                                                           */
/* -------------------------------------------------------------------------- */

/** Element keys reachable from `spec.root` through `children` and `slots`. */
export function collectReachableElementKeys(spec: Spec): Set<string> {
  const reachable = new Set<string>();
  const stack = [spec.root];
  while (stack.length > 0) {
    const key = stack.pop()!;
    if (reachable.has(key)) continue;
    const element = spec.elements[key] as (Spec["elements"][string] & { slots?: Record<string, unknown> }) | undefined;
    if (!element) continue;
    reachable.add(key);
    for (const child of element.children ?? []) stack.push(child);
    for (const slot of Object.values(element.slots ?? {})) {
      if (isStringArray(slot)) stack.push(...slot);
    }
  }
  return reachable;
}

/** Drops elements that can't be reached from the root (leftovers of a previous design). */
export function pruneUnreachableElements(spec: Spec): { readonly spec: Spec; readonly removed: number } {
  if (!spec.elements[spec.root]) return { spec, removed: 0 };
  const reachable = collectReachableElementKeys(spec);
  const keys = Object.keys(spec.elements);
  if (reachable.size === keys.length) return { spec, removed: 0 };
  const elements: Spec["elements"] = {};
  for (const key of keys) {
    if (reachable.has(key)) elements[key] = spec.elements[key]!;
  }
  return { spec: { ...spec, elements }, removed: keys.length - reachable.size };
}

/* -------------------------------------------------------------------------- */
/* Interaction rules                                                           */
/* -------------------------------------------------------------------------- */

const TRIGGER_ALIASES = new Map<string, InteractionTrigger["type"]>([
  ["click", "onClick"],
  ["tap", "onClick"],
  ["press", "onClick"],
  ["hover", "onHover"],
  ["mouseenter", "onHover"],
  ["dragstart", "onDragStart"],
  ["drag", "onDragStart"],
  ["pickup", "onDragStart"],
  ["drop", "onDrop"],
  ["keypress", "onKeyPress"],
  ["keydown", "onKeyPress"],
  ["keyup", "onKeyPress"],
  ["key", "onKeyPress"],
  ["enterzone", "onEnterZone"],
  ["timertick", "onTimerTick"],
  ["timer", "onTimerTick"],
  ["tick", "onTimerTick"],
  ["interval", "onTimerTick"],
  ["event", "onEvent"],
  ["customevent", "onEvent"],
  ["statematch", "onStateMatch"],
  ["statechange", "onStateMatch"],
  ["state", "onStateMatch"],
  ["watch", "onStateMatch"],
  ["condition", "onStateMatch"],
]);

const COMPARE_OPS = new Map<string, "eq" | "neq" | "gt" | "gte" | "lt" | "lte">([
  ["eq", "eq"],
  ["==", "eq"],
  ["===", "eq"],
  ["equals", "eq"],
  ["is", "eq"],
  ["neq", "neq"],
  ["ne", "neq"],
  ["!=", "neq"],
  ["!==", "neq"],
  ["gt", "gt"],
  [">", "gt"],
  ["gte", "gte"],
  ["ge", "gte"],
  [">=", "gte"],
  ["lt", "lt"],
  ["<", "lt"],
  ["lte", "lte"],
  ["le", "lte"],
  ["<=", "lte"],
]);

const FLIPPED: Readonly<Record<"eq" | "neq" | "gt" | "gte" | "lt" | "lte", "eq" | "neq" | "gt" | "gte" | "lt" | "lte">> = {
  eq: "eq",
  neq: "neq",
  gt: "lt",
  lt: "gt",
  gte: "lte",
  lte: "gte",
};

const EFFECT_ALIASES = new Map<string, InteractionEffect["type"]>([
  ["set", "set"],
  ["assign", "set"],
  ["setstate", "set"],
  ["update", "set"],
  ["inc", "inc"],
  ["increment", "inc"],
  ["incr", "inc"],
  ["dec", "dec"],
  ["decrement", "dec"],
  ["decr", "dec"],
  ["subtract", "dec"],
  ["toggle", "toggle"],
  ["flip", "toggle"],
  ["append", "append"],
  ["push", "append"],
  ["remove", "remove"],
  ["pull", "remove"],
  ["navigatescene", "navigateScene"],
  ["navigate", "navigateScene"],
  ["goto", "navigateScene"],
  ["setscene", "navigateScene"],
  ["scene", "navigateScene"],
  ["playsynthsound", "playSynthSound"],
  ["playsound", "playSynthSound"],
  ["sound", "playSynthSound"],
  ["sfx", "playSynthSound"],
  ["play", "playSynthSound"],
  ["setoutcome", "setOutcome"],
  ["outcome", "setOutcome"],
  ["endgame", "setOutcome"],
  ["emitevent", "emitEvent"],
  ["emit", "emitEvent"],
  ["dispatch", "emitEvent"],
  ["resetexperience", "resetExperience"],
  ["reset", "resetExperience"],
  ["restart", "resetExperience"],
]);

const CUE_ALIASES = new Map<string, string>([
  ...["click", "tap", "press", "beep", "pump", "button", "pickup", "pick", "select", "lift"].map((k) => [k, "click"] as const),
  ...["drop", "place", "insert", "thud", "clunk", "connect", "plug"].map((k) => [k, "drop"] as const),
  ...["powerup", "power", "charge", "boost", "levelup", "energy"].map((k) => [k, "powerup"] as const),
  ...["unlock", "open", "hatch", "door", "ready", "chime", "success", "ding"].map((k) => [k, "unlock"] as const),
  ...["alert", "alarm", "warning", "warn", "error", "buzz", "fail", "wrong", "denied", "siren"].map((k) => [k, "alert"] as const),
  ...["win", "victory", "fanfare", "triumph"].map((k) => [k, "win"] as const),
  ...["lose", "loss", "gameover", "defeat", "death", "failure"].map((k) => [k, "lose"] as const),
]);

const OUTCOME_ALIASES = new Map<string, "win" | "lose" | "complete" | "playing">([
  ...["win", "won", "victory", "success", "escaped"].map((k) => [k, "win"] as const),
  ...["lose", "lost", "loss", "fail", "failure", "gameover", "defeat"].map((k) => [k, "lose"] as const),
  ...["complete", "completed", "done", "finished"].map((k) => [k, "complete"] as const),
  ["playing", "playing"],
]);

/** Returns a state pointer when the value is a path reference rather than a literal. */
function pathReference(value: unknown, ctx: RepairContext): string | null {
  if (typeof value === "string") {
    return /^\$(?:state|experience)(?:[./:]|$)/.test(value) || value.startsWith("/") ? toStatePointer(value, ctx) : null;
  }
  if (isRecord(value)) {
    const keys = Object.keys(value);
    if (keys.length !== 1) return null;
    const key = keys[0]!;
    const inner = value[key];
    if (key === "var" || key === "$var" || key === "$state" || key === "path") return toStatePointer(inner, ctx);
    if (key === "$experience" && typeof inner === "string") return toStatePointer(`$experience.${inner}`, ctx);
  }
  return null;
}

function repairGuard(raw: unknown, ctx: RepairContext, depth = 0): InteractionGuard | null {
  if (depth > MAX_GUARD_REPAIR_DEPTH) return null;
  if (!isRecord(raw)) {
    const path = pathReference(raw, ctx);
    return path ? { op: "truthy", path } : null;
  }

  const repairList = (list: unknown): InteractionGuard[] | null => {
    if (!Array.isArray(list) || list.length === 0) return null;
    const out: InteractionGuard[] = [];
    for (const item of list) {
      const guard = repairGuard(item, ctx, depth + 1);
      if (!guard) return null;
      out.push(guard);
    }
    return out;
  };

  // Canonical-ish `{ op, path, value }` with op spelling variants.
  if (typeof raw.op === "string") {
    const op = opKey(raw.op);
    const compare = COMPARE_OPS.get(op);
    const path = toStatePointer(raw.path ?? raw.left ?? raw.var, ctx);
    if (compare) {
      if (!path) return null;
      if ("value" in raw) return { op: compare, path, value: raw.value };
      if ("right" in raw) return { op: compare, path, value: raw.right };
      return null;
    }
    if (op === "in" || op === "oneof") {
      const values = Array.isArray(raw.values) ? raw.values : Array.isArray(raw.value) ? raw.value : null;
      return path && values ? { op: "in", path, values } : null;
    }
    if (["truthy", "exists", "true", "istrue"].includes(op)) return path ? { op: "truthy", path } : null;
    if (["falsy", "false", "isfalse", "notexists"].includes(op)) return path ? { op: "falsy", path } : null;
    if (op === "and" || op === "all" || op === "or" || op === "any") {
      const guards = repairList(raw.guards ?? raw.conditions ?? raw.args);
      return guards ? { op: op === "and" || op === "all" ? "and" : "or", guards } : null;
    }
    if (op === "not") {
      const inner = repairGuard(raw.guard ?? raw.condition ?? raw.arg, ctx, depth + 1);
      return inner ? { op: "not", guard: inner } : null;
    }
    return null;
  }

  const keys = Object.keys(raw);
  if (keys.length !== 1) {
    if (typeof raw.path === "string" && "value" in raw) {
      const path = toStatePointer(raw.path, ctx);
      return path ? { op: "eq", path, value: raw.value } : null;
    }
    return null;
  }

  // JsonLogic-style `{ "<op>": args }`.
  const key = keys[0]!;
  const arg = raw[key];
  const op = opKey(key);

  if (op === "var" || op === "state" || op === "experience") {
    const path = pathReference(raw, ctx);
    return path ? { op: "truthy", path } : null;
  }
  const compare = COMPARE_OPS.get(op);
  if (compare) {
    if (!Array.isArray(arg) || arg.length !== 2) return null;
    const left = pathReference(arg[0], ctx);
    const right = pathReference(arg[1], ctx);
    if (left && !right) return { op: compare, path: left, value: arg[1] };
    if (right && !left) return { op: FLIPPED[compare], path: right, value: arg[0] };
    return null;
  }
  if (op === "and" || op === "all" || op === "or" || op === "any") {
    const guards = repairList(arg);
    return guards ? { op: op === "and" || op === "all" ? "and" : "or", guards } : null;
  }
  if (op === "not" || op === "!") {
    const target = Array.isArray(arg) && arg.length === 1 ? arg[0] : arg;
    const path = pathReference(target, ctx);
    if (path) return { op: "falsy", path };
    const inner = repairGuard(target, ctx, depth + 1);
    return inner ? { op: "not", guard: inner } : null;
  }
  if (op === "!!" || op === "truthy") {
    const target = Array.isArray(arg) && arg.length === 1 ? arg[0] : arg;
    const path = pathReference(target, ctx);
    return path ? { op: "truthy", path } : null;
  }
  if (op === "in" && Array.isArray(arg) && arg.length === 2 && Array.isArray(arg[1])) {
    const path = pathReference(arg[0], ctx);
    return path ? { op: "in", path, values: arg[1] } : null;
  }
  return null;
}

/** `{ path, match: { eq: 0 } }` / `{ path, op, value }` style conditions placed on an onStateMatch trigger. */
function stateMatchConditions(source: Json, ctx: RepairContext): unknown[] {
  if (typeof source.path !== "string") return [];
  const path = toStatePointer(source.path, ctx);
  if (!path) return [];
  if (typeof source.op === "string") return [{ op: source.op, path, value: source.value }];
  const match = source.match ?? source.equals;
  if (isRecord(match)) {
    return Object.entries(match).map(([op, value]) => ({ op, path, value }));
  }
  if (match !== undefined) return [{ op: "eq", path, value: match }];
  if ("value" in source) return [{ op: "eq", path, value: source.value }];
  return [{ op: "truthy", path }];
}

function repairTrigger(rule: Json, ctx: RepairContext): { trigger: InteractionTrigger; conditions: unknown[] } | null {
  const rawTrigger = rule.trigger;
  const t: Json = isRecord(rawTrigger) ? rawTrigger : {};
  const type =
    TRIGGER_ALIASES.get(aliasKey(isRecord(rawTrigger) ? (t.type ?? t.event ?? t.on) : rawTrigger)) ??
    TRIGGER_ALIASES.get(aliasKey(rule.on)) ??
    TRIGGER_ALIASES.get(aliasKey(rule.event));
  if (!type) return null;

  const pick = (...fields: readonly string[]): string | undefined =>
    firstString(...fields.map((f) => t[f]), ...fields.map((f) => rule[f]));

  switch (type) {
    case "onClick":
    case "onHover": {
      const elementKey = pick("elementKey", "target", "element", "targetElementKey");
      return elementKey ? { trigger: { type, elementKey }, conditions: [] } : null;
    }
    case "onDragStart": {
      const elementKey = pick("elementKey", "source", "sourceElementKey", "element", "item", "target");
      return elementKey ? { trigger: { type, elementKey }, conditions: [] } : null;
    }
    case "onDrop": {
      const targetElementKey = pick("targetElementKey", "target", "slot", "zone", "dropTarget", "to");
      const sourceElementKey = pick("sourceElementKey", "source", "item", "from", "draggable", "elementKey");
      if (!targetElementKey) return null;
      return {
        trigger: { type, targetElementKey, ...(sourceElementKey && sourceElementKey !== targetElementKey ? { sourceElementKey } : {}) },
        conditions: [],
      };
    }
    case "onKeyPress": {
      const key = pick("key", "keyName", "code");
      return key ? { trigger: { type, key: key.slice(0, 32) }, conditions: [] } : null;
    }
    case "onEnterZone": {
      const zoneKey = pick("zoneKey", "zone", "target");
      const entityKey = pick("entityKey", "entity", "source");
      return zoneKey ? { trigger: { type, zoneKey, ...(entityKey ? { entityKey } : {}) }, conditions: [] } : null;
    }
    case "onTimerTick": {
      const interval = firstNumber(t.intervalMs, rule.intervalMs, t.interval, rule.interval, t.everyMs, rule.everyMs, t.ms);
      const intervalMs = Math.round(Math.min(60_000, Math.max(50, interval ?? DEFAULT_TIMER_INTERVAL_MS)));
      const timerId = firstString(t.timerId, t.timer, rule.timerId, t.id);
      return { trigger: { type, intervalMs, ...(timerId ? { timerId: timerId.slice(0, 64) } : {}) }, conditions: [] };
    }
    case "onEvent": {
      const eventName = firstString(t.eventName, t.name, t.event !== t.type ? t.event : undefined, rule.eventName);
      return eventName ? { trigger: { type, eventName }, conditions: [] } : null;
    }
    case "onStateMatch": {
      const conditions = [...stateMatchConditions(t, ctx)];
      for (const field of ["condition", "when", "guard", "guards"]) {
        const value = t[field];
        if (value === undefined) continue;
        if (Array.isArray(value)) conditions.push(...value);
        else conditions.push(value);
      }
      return { trigger: { type }, conditions };
    }
  }
}

function repairEffect(raw: unknown, ctx: RepairContext): InteractionEffect | "drop-sound" | null {
  if (!isRecord(raw)) return null;
  const typeKey = aliasKey(raw.type ?? raw.action ?? raw.effect);
  const directOutcome = OUTCOME_ALIASES.get(typeKey);
  const type = EFFECT_ALIASES.get(typeKey) ?? (directOutcome && directOutcome !== "playing" ? "setOutcome" : undefined);
  if (!type) return null;

  const path = () => toStatePointer(raw.path ?? raw.target ?? raw.statePath ?? raw.state ?? raw.key, ctx);
  let effect: Json | null = null;

  switch (type) {
    case "set": {
      const p = path();
      const value = "value" in raw ? raw.value : "to" in raw ? raw.to : undefined;
      if (p && value !== undefined) effect = { type, path: p, value };
      break;
    }
    case "inc":
    case "dec": {
      const p = path();
      if (!p) break;
      const by = firstNumber(raw.by, raw.amount, raw.step, raw.delta, raw.value);
      const max = firstNumber(raw.max);
      const min = firstNumber(raw.min);
      effect = {
        type,
        path: p,
        ...(by !== undefined ? { by } : {}),
        ...(type === "inc" && max !== undefined ? { max } : {}),
        ...(type === "dec" && min !== undefined ? { min } : {}),
      };
      break;
    }
    case "toggle": {
      const p = path();
      if (p) effect = { type, path: p };
      break;
    }
    case "append":
    case "remove": {
      const p = path();
      const value = "value" in raw ? raw.value : raw.item;
      const maxLength = firstNumber(raw.maxLength);
      if (p && value !== undefined) {
        effect = {
          type,
          path: p,
          value,
          ...(type === "append" && maxLength !== undefined ? { maxLength: Math.round(Math.min(200, Math.max(1, maxLength))) } : {}),
        };
      }
      break;
    }
    case "navigateScene": {
      const sceneId = firstString(raw.sceneId, raw.scene, raw.to, raw.target);
      if (sceneId) effect = { type, sceneId: sceneId.slice(0, 64) };
      break;
    }
    case "playSynthSound": {
      const cue = CUE_ALIASES.get(aliasKey(raw.cue ?? raw.sound ?? raw.name ?? raw.sfx));
      if (!cue) return "drop-sound";
      effect = { type, cue };
      break;
    }
    case "setOutcome": {
      // `{ "type": "win" }` carries the outcome in the type itself.
      const outcome = EFFECT_ALIASES.has(typeKey)
        ? OUTCOME_ALIASES.get(aliasKey(raw.outcome ?? raw.status ?? raw.value ?? raw.result))
        : directOutcome;
      const rawReason = typeof raw.reason === "string" ? raw.reason : typeof raw.message === "string" ? raw.message : "";
      const reason = rawReason.trim().slice(0, 180);
      if (outcome) effect = { type, outcome, ...(reason ? { reason } : {}) };
      break;
    }
    case "emitEvent": {
      const eventName = firstString(raw.eventName, raw.event, raw.name);
      if (eventName) effect = { type, eventName, ...(isRecord(raw.payload) ? { payload: raw.payload } : {}) };
      break;
    }
    case "resetExperience":
      effect = { type };
      break;
  }

  if (!effect) return null;
  const parsed = InteractionEffectSchema.safeParse(effect);
  return parsed.success ? parsed.data : null;
}

function humanizeId(id: string): string {
  const words = id.replace(/[-_]+/g, " ").trim();
  return words ? `${words[0]!.toUpperCase()}${words.slice(1)}`.slice(0, 120) : "Rule";
}

function normalizeGuardPaths(guard: InteractionGuard, ctx: RepairContext): InteractionGuard {
  switch (guard.op) {
    case "and":
    case "or":
      return { op: guard.op, guards: guard.guards.map((g) => normalizeGuardPaths(g, ctx)) };
    case "not":
      return { op: "not", guard: normalizeGuardPaths(guard.guard, ctx) };
    default: {
      const path = toStatePointer(guard.path, ctx) ?? guard.path;
      return path === guard.path ? guard : { ...guard, path };
    }
  }
}

/** Valid rules keep their shape; only `$state.x` / `/state/x` style paths are rewritten. */
function normalizeValidRulePaths(rule: InteractionRule, ctx: RepairContext): InteractionRule | null {
  const before = JSON.stringify(rule);
  const guards = rule.guards?.map((g) => normalizeGuardPaths(g, ctx));
  const effects = rule.effects.map((effect) => {
    if (!("path" in effect)) return effect;
    const path = toStatePointer(effect.path, ctx) ?? effect.path;
    return path === effect.path ? effect : { ...effect, path };
  });
  const next: InteractionRule = { ...rule, ...(guards ? { guards } : {}), effects };
  return JSON.stringify(next) === before ? null : next;
}

function repairRule(raw: Json, index: number, ctx: RepairContext): InteractionRule | null {
  const id =
    firstString(raw.id, raw.name)
      ?.toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || `rule-${index + 1}`;
  const label = (firstString(raw.label, raw.title, raw.name, raw.description) ?? humanizeId(id)).slice(0, 120);

  const triggerResult = repairTrigger(raw, ctx);
  if (!triggerResult) return null;

  const guardInputs: unknown[] = [...triggerResult.conditions];
  for (const field of ["guards", "guard", "conditions", "condition", "when", "if"]) {
    const value = raw[field];
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) guardInputs.push(...value);
    else guardInputs.push(value);
  }
  if (triggerResult.trigger.type === "onStateMatch" && guardInputs.length === 0) {
    guardInputs.push(...stateMatchConditions(raw, ctx));
  }
  const guards: InteractionGuard[] = [];
  for (const input of guardInputs) {
    const guard = repairGuard(input, ctx);
    // An unreadable guard would make the rule fire when it shouldn't; drop the whole rule.
    if (!guard) return null;
    guards.push(guard);
  }

  const effectInputs = Array.isArray(raw.effects) ? raw.effects : raw.effects !== undefined ? [raw.effects] : raw.effect !== undefined ? [raw.effect] : [];
  const effects: InteractionEffect[] = [];
  for (const input of effectInputs) {
    const effect = repairEffect(input, ctx);
    if (effect === "drop-sound") continue;
    if (!effect) return null;
    effects.push(effect);
  }
  if (effects.length === 0) return null;

  const rule: InteractionRule = {
    id: id.slice(0, MAX_KEY_LENGTH),
    label,
    ...(typeof raw.description === "string" && raw.description.trim() ? { description: raw.description.trim().slice(0, 240) } : {}),
    ...(typeof raw.sourceSection === "string" && raw.sourceSection.trim() ? { sourceSection: raw.sourceSection.trim().slice(0, 120) } : {}),
    ...(typeof raw.enabled === "boolean" ? { enabled: raw.enabled } : {}),
    ...(typeof raw.once === "boolean" ? { once: raw.once } : {}),
    trigger: triggerResult.trigger,
    ...(guards.length > 0 ? { guards } : {}),
    effects,
  };
  return InteractionRuleSchema.safeParse(rule).success ? rule : null;
}

export interface RuleRepairResult {
  /** Repaired rules, plus unrepairable ones unchanged (the sanitizer drops and counts those). */
  readonly rules: readonly unknown[];
  readonly notes: readonly string[];
}

/** Repairs an untrusted rule array before `sanitizeInteractionRules` validates it. */
export function repairInteractionRules(rawRules: readonly unknown[], ctx: RepairContext): RuleRepairResult {
  const notes: string[] = [];
  const rules = rawRules.map((raw, index) => {
    if (!isRecord(raw)) return raw;
    const valid = InteractionRuleSchema.safeParse(raw);
    if (valid.success) {
      const normalized = normalizeValidRulePaths(valid.data, ctx);
      if (!normalized) return raw;
      notes.push(`Rule "${valid.data.id}": fixed state paths.`);
      return normalized;
    }
    const repaired = repairRule(raw, index, ctx);
    if (!repaired) return raw;
    notes.push(`Rule "${repaired.id}": rewrote it into the rule format.`);
    return repaired;
  });
  return { rules, notes };
}
