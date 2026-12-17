/**
 * DateRange: a time range picker in the style of Grafana's.
 *
 * A button shows the active preset or the custom range. It opens a popover with the
 * presets and two native inputs for a custom range. It sets a range input, which a
 * chart's `brush` may share.
 */

import { isRange, sameInput, unsetRange } from "../inputs.ts";
import type { Component, Context, InputState, RangeInput } from "../types.ts";
import { type Attrs, checkColumns, requiredText, rowsAttr, textAttr } from "./attrs.ts";
import {
  activePreset,
  boundsTimeline,
  customRange,
  dataTimeline,
  defaultPreset,
  type Preset,
  pickerText,
  presetMenu,
  presetRange,
  rangeText,
  type Timeline,
  timePickerText,
  withinBounds,
} from "./date-range-model.ts";
import { fieldCaption, mountField } from "./field.ts";
import type { WallTime } from "./wall-time.ts";

const component = "DateRange";

/** The attributes of a DateRange, read and checked. */
interface DateRangeSpec {
  /** The name of the range input that the picker sets. */
  readonly name: string;
  /** The caption above the picker. */
  readonly title: string | undefined;
  /** The help text of the caption. */
  readonly description: string | undefined;
  /** The presets the popover lists, in order. */
  readonly menu: readonly Preset[];
  /** The preset the picker selects first. */
  readonly preset: Preset;
  /** The dates the picker selects from; undefined while the data has no dates. */
  readonly timeline: Timeline | undefined;
}

/** Get the reader's local date, as a wall time: the end of a DateRange without data. */
function localToday(): WallTime {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * Make the timeline of a DateRange from its `data`, `dates`, `start` and `end`.
 *
 * Throws when `dates` comes without `data`, or a column or a date is not valid.
 */
function dateRangeTimeline(attrs: Attrs, today: WallTime): Timeline | undefined {
  const dates = textAttr(attrs, "dates");
  if (attrs["data"] === undefined) {
    if (dates !== undefined) {
      throw new Error(`${component}: data is required to read the ${dates} column`);
    }
    return boundsTimeline(attrs["start"], attrs["end"], today);
  }
  const rows = rowsAttr(component, attrs, "data");
  const column = requiredText(component, attrs, "dates");
  checkColumns(component, rows, [column]);
  const timeline = dataTimeline(
    rows.map((row) => row[column]),
    column,
  );
  return timeline && withinBounds(timeline, attrs["start"], attrs["end"]);
}

/** Read and check the attributes of a DateRange. */
function dateRangeSpec(attrs: Attrs): DateRangeSpec {
  return {
    description: textAttr(attrs, "description"),
    menu: presetMenu(attrs["presetRanges"]),
    name: requiredText(component, attrs, "name"),
    preset: defaultPreset(attrs["defaultValue"]),
    timeline: dateRangeTimeline(attrs, localToday()),
    title: textAttr(attrs, "title"),
  };
}

/** Get the range of an input state; the unset range for no state or a single value. */
function rangeOf(state: InputState | undefined): RangeInput {
  return state !== undefined && isRange(state) ? state : unsetRange;
}

// ---- Elements ---------------------------------------------------------------

/** The calendar icon of the trigger, as inline SVG: the page needs no icon font. */
const calendarIcon =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h4"/><path d="M8 2v4M15 2v4M3 9h17"/><circle cx="16.5" cy="16.5" r="5"/><path d="M16.5 14.5v2l1.5 1"/></svg>';
const chevronIcon =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const checkIcon =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

/** Make the button that shows the range and opens the popover. */
function triggerElement(
  spec: DateRangeSpec,
  text: string,
  hint: string,
): HTMLButtonElement {
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "input leaf0-field leaf0-date-trigger";
  trigger.ariaHasPopup = "dialog";
  trigger.ariaExpanded = "false";
  trigger.ariaLabel = `${spec.title ?? spec.name}: ${text}`;
  if (spec.description !== undefined) {
    trigger.setAttribute("aria-description", spec.description);
  }
  trigger.title = hint;
  const label = document.createElement("span");
  label.textContent = text;
  trigger.insertAdjacentHTML("afterbegin", calendarIcon);
  trigger.append(label);
  trigger.insertAdjacentHTML("beforeend", chevronIcon);
  return trigger;
}

/** Make the list of preset buttons; a click calls `choose` with the preset. */
function presetList(
  menu: readonly Preset[],
  active: Preset | undefined,
  choose: (preset: Preset) => void,
): HTMLElement {
  const list = document.createElement("ul");
  list.className = "leaf0-date-presets";
  list.ariaLabel = "Preset ranges";
  list.append(
    ...menu.map((preset) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "leaf0-date-preset";
      button.textContent = preset.label;
      if (preset === active) {
        button.ariaCurrent = "true";
        button.insertAdjacentHTML("beforeend", checkIcon);
      }
      button.addEventListener("click", () => choose(preset));
      const item = document.createElement("li");
      item.append(button);
      return item;
    }),
  );
  return list;
}

/** Make a labelled native date input, limited to the dates of the timeline. */
function pickerInput(
  label: string,
  value: string,
  timeline: Timeline,
): HTMLLabelElement {
  const input = document.createElement("input");
  input.type = timeline.clock ? "datetime-local" : "date";
  input.className = "input input-sm leaf0-field w-full";
  input.required = true;
  input.value = value;
  input.min = timePickerText(timeline.first, timeline.clock);
  input.max = timePickerText(timeline.last, timeline.clock);
  const caption = document.createElement("span");
  caption.textContent = label;
  const field = document.createElement("label");
  field.className = "leaf0-date-field";
  field.append(caption, input);
  return field;
}

/** Make the form for a custom range; a submit calls `apply` with the input values. */
function customForm(
  range: RangeInput,
  timeline: Timeline,
  apply: (from: string, to: string) => void,
): HTMLFormElement {
  const heading = document.createElement("p");
  heading.className = "leaf0-date-heading";
  heading.textContent = "Custom range";
  const from = pickerInput("From", pickerText(range.start, timeline.clock), timeline);
  const to = pickerInput("To", pickerText(range.end, timeline.clock), timeline);
  const submit = document.createElement("button");
  submit.type = "submit";
  submit.className = "btn btn-primary btn-sm w-full";
  submit.textContent = "Apply";
  const form = document.createElement("form");
  form.className = "leaf0-date-custom";
  form.append(heading, from, to, submit);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const [fromInput, toInput] = form.querySelectorAll("input");
    apply(fromInput?.value ?? "", toInput?.value ?? "");
  });
  return form;
}

/** The gap between the trigger and the popover, in pixels. */
const panelGap = 6;
/** The least room between the popover and the viewport edge, in pixels. */
const viewportMargin = 8;

/**
 * Put the popover at a fixed place under the trigger.
 *
 * It goes above the trigger when the room below is too small and the room above is
 * larger. The popover lives in the top layer, out of the FilterBar's clip-path.
 */
function placePanel(panel: HTMLElement, trigger: HTMLElement): void {
  const anchor = trigger.getBoundingClientRect();
  const left = Math.max(
    viewportMargin,
    Math.min(anchor.left, window.innerWidth - panel.offsetWidth - viewportMargin),
  );
  const below = window.innerHeight - anchor.bottom - panelGap - viewportMargin;
  const above = anchor.top - panelGap - viewportMargin;
  const flip = panel.scrollHeight > below && above > below;
  const room = Math.max(flip ? above : below, 0);
  const top = flip
    ? anchor.top - panelGap - Math.min(panel.scrollHeight, room)
    : anchor.bottom + panelGap;
  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
  panel.style.maxHeight = `${room}px`;
}

/**
 * Open and close the popover with the trigger.
 *
 * When open, the popover stays in place while the page scrolls or resizes.
 */
function bindPanel(panel: HTMLElement, trigger: HTMLButtonElement): void {
  let open: AbortController | undefined;
  trigger.popoverTargetElement = panel;
  // "toggle" fires after the first paint, so without this the first opening
  // shows one frame at the default place. The size is unknown here; "toggle"
  // corrects the place.
  panel.addEventListener("beforetoggle", (event) => {
    if ((event as ToggleEvent).newState === "open") {
      placePanel(panel, trigger);
    }
  });
  panel.addEventListener("toggle", (event) => {
    const opened = (event as ToggleEvent).newState === "open";
    trigger.ariaExpanded = String(opened);
    open?.abort();
    open = undefined;
    if (!opened) {
      // After Escape or an outside click, focus goes back to the trigger, unless
      // the click moved it elsewhere. A hidden element may still hold focus.
      const lost =
        document.activeElement === document.body ||
        panel.contains(document.activeElement);
      if (lost && trigger.isConnected) {
        trigger.focus();
      }
      return;
    }
    open = new AbortController();
    const { signal } = open;
    /** Put the popover in place again, or stop when a rerun removed it. */
    function place(): void {
      // A rerun can remove the open popover, and removal fires no toggle.
      if (panel.isConnected) {
        placePanel(panel, trigger);
      } else {
        open?.abort();
      }
    }
    place();
    window.addEventListener("scroll", place, {
      capture: true,
      passive: true,
      signal,
    });
    window.addEventListener("resize", place, { signal });
    (
      panel.querySelector<HTMLElement>("[aria-current]") ??
      panel.querySelector<HTMLElement>("button")
    )?.focus();
  });
}

// ---- Component --------------------------------------------------------------

/**
 * Draw the caption, the trigger and the popover into `element`.
 *
 * When the input is unset, it sets the default preset after the paint.
 */
function draw(element: HTMLElement, context: Context): void {
  const spec = dateRangeSpec(context.attrs);
  const { timeline } = spec;
  const range = rangeOf(context.inputs[spec.name]);
  const caption = fieldCaption(spec.title, spec.description);
  if (timeline === undefined) {
    const trigger = triggerElement(spec, "No dates", "The data has no dates");
    trigger.disabled = true;
    mountField(element, caption, trigger);
    return;
  }
  // `init` saw the data with every input unset. When the dates only came with
  // the defaults, the default is set now, after the paint. It wins over the
  // extent a brushed chart that shares the input may set then.
  if (sameInput(unsetRange, range)) {
    queueMicrotask(() =>
      context.setInput(spec.name, presetRange(timeline, spec.preset)),
    );
  }
  const active = activePreset(timeline, spec.menu, range);
  const custom = rangeText(range, timeline.clock);
  const trigger = triggerElement(spec, active?.label ?? custom, custom);
  const panel = document.createElement("div");
  panel.className = "leaf0-card leaf0-date-panel";
  panel.popover = "auto";
  panel.role = "dialog";
  panel.ariaLabel = spec.title ?? spec.name;

  /**
   * Close the popover and set the input to a range.
   *
   * The input keeps the preset's name as its label, so a preset whose range equals
   * another's (Last 7 Days and All Time on a week of data) keeps it.
   */
  function commit(next: RangeInput): void {
    panel.hidePopover();
    trigger.focus();
    context.setInput(spec.name, next);
  }

  panel.append(
    presetList(spec.menu, active, (preset) => commit(presetRange(timeline, preset))),
    customForm(range, timeline, (from, to) => {
      const next = customRange(timeline, from, to);
      if (next !== undefined) {
        commit(next);
      }
    }),
  );
  bindPanel(panel, trigger);
  // The panel sits outside the label, so a click inside it never reaches the
  // trigger through the label.
  mountField(element, caption, trigger, panel);
}

/** The DateRange component. */
const dateRange: Component = {
  /**
   * Set the default preset.
   *
   * It wins over a brushed chart that shares the input, wherever the chart sits: the
   * chart sets its extent only when the input is unset.
   */
  init({ attrs, setInput }) {
    const spec = dateRangeSpec(attrs);
    if (spec.timeline !== undefined) {
      setInput(spec.name, presetRange(spec.timeline, spec.preset));
    }
  },
  render: draw,
};

export { dateRange, dateRangeTimeline };
