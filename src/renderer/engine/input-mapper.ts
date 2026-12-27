import {
  ANALOG_LEVER_HYSTERESIS,
  SHORT_PRESS_MAX_MS,
} from "@shared/protocol-constants";
import type {
  AppAction,
  ControllerMappingRecord,
  DigitalButtonId,
  MappingContext,
  RideInputId,
} from "@shared/types";
import type { AnalogButtonReading } from "../ble/zwift-ride-client";

const SHORT_PRESS_ONLY_BUTTONS = new Set<DigitalButtonId>([
  "ONOFF_L",
  "ONOFF_R",
]);

export interface MappedActionEvent {
  action: AppAction;
  inputId: RideInputId;
  context: MappingContext;
}

export interface InputMapperOptions {
  now?: () => number;
  onAction?: (event: MappedActionEvent) => void;
}

/**
 * Translates raw Zwift Ride button/lever states into context-aware AppActions
 * with analog hysteresis (±40 activate / ±20 release), ON/OFF short-press (< 800 ms),
 * and one-shot Learn mode capture.
 */
export class InputMapper {
  private readonly now: () => number;
  private readonly onAction: (event: MappedActionEvent) => void;

  private context: MappingContext = "menu";
  private lookup: Record<MappingContext, Map<RideInputId, AppAction[]>> = {
    ride: new Map(),
    menu: new Map(),
  };

  private pressedSince = new Map<DigitalButtonId, number>();
  private consumedByLearn = new Set<DigitalButtonId>();
  private analogState: Record<0 | 1, -1 | 0 | 1> = { 0: 0, 1: 0 };
  private learnCallback: ((inputId: RideInputId) => void) | null = null;

  constructor(options: InputMapperOptions = {}) {
    this.now = options.now ?? (() => performance.now());
    this.onAction = options.onAction ?? (() => {});
  }

  getContext(): MappingContext {
    return this.context;
  }

  setContext(context: MappingContext): void {
    this.context = context;
  }

  setMappings(mappings: ControllerMappingRecord[]): void {
    const rideMap = new Map<RideInputId, AppAction[]>();
    const menuMap = new Map<RideInputId, AppAction[]>();

    for (const entry of mappings) {
      if (!entry.enabled) continue;
      const target = entry.context === "ride" ? rideMap : menuMap;
      const list = target.get(entry.inputId) ?? [];
      if (!list.includes(entry.action)) {
        list.push(entry.action);
      }
      target.set(entry.inputId, list);
    }

    this.lookup = { ride: rideMap, menu: menuMap };
  }

  startLearn(callback: (inputId: RideInputId) => void): void {
    this.learnCallback = callback;
  }

  cancelLearn(): void {
    this.learnCallback = null;
  }

  isLearning(): boolean {
    return this.learnCallback !== null;
  }

  processRideState(state: {
    pressedIds: DigitalButtonId[];
    analogButtons: AnalogButtonReading[];
  }): void {
    const currentSet = new Set<DigitalButtonId>(state.pressedIds);
    const ts = this.now();

    // Handle releases first
    for (const [buttonId, pressedAt] of Array.from(this.pressedSince.entries())) {
      if (!currentSet.has(buttonId)) {
        this.pressedSince.delete(buttonId);
        if (this.consumedByLearn.has(buttonId)) {
          this.consumedByLearn.delete(buttonId);
          continue;
        }
        if (
          !this.learnCallback &&
          SHORT_PRESS_ONLY_BUTTONS.has(buttonId) &&
          ts - pressedAt < SHORT_PRESS_MAX_MS
        ) {
          this.dispatchInput(buttonId);
        }
      }
    }

    // Handle new digital presses (rising edge)
    for (const buttonId of state.pressedIds) {
      if (this.pressedSince.has(buttonId)) continue;
      this.pressedSince.set(buttonId, ts);

      if (this.learnCallback) {
        const cb = this.learnCallback;
        this.learnCallback = null;
        this.consumedByLearn.add(buttonId);
        cb(buttonId);
        return;
      }

      if (!SHORT_PRESS_ONLY_BUTTONS.has(buttonId)) {
        this.dispatchInput(buttonId);
      }
    }

    // Handle analog levers (Loc 0 = Left, Loc 1 = Right)
    const analogMap = new Map<number, number>();
    for (const reading of state.analogButtons) {
      if (reading.location === 0 || reading.location === 1) {
        analogMap.set(reading.location, reading.analogValue ?? 0);
      }
    }

    for (const loc of [0, 1] as const) {
      if (!analogMap.has(loc)) continue;
      const val = analogMap.get(loc)!;
      const prev = this.analogState[loc];
      let next: -1 | 0 | 1 = prev;
      let triggered: RideInputId | null = null;

      if (prev === 0) {
        if (val >= ANALOG_LEVER_HYSTERESIS.ACTIVATE) {
          next = 1;
          triggered = loc === 0 ? "LEVER_L_POS" : "LEVER_R_POS";
        } else if (val <= -ANALOG_LEVER_HYSTERESIS.ACTIVATE) {
          next = -1;
          triggered = loc === 0 ? "LEVER_L_NEG" : "LEVER_R_NEG";
        }
      } else if (prev === 1) {
        if (val <= -ANALOG_LEVER_HYSTERESIS.ACTIVATE) {
          next = -1;
          triggered = loc === 0 ? "LEVER_L_NEG" : "LEVER_R_NEG";
        } else if (val <= ANALOG_LEVER_HYSTERESIS.RELEASE) {
          next = 0;
        }
      } else {
        if (val >= ANALOG_LEVER_HYSTERESIS.ACTIVATE) {
          next = 1;
          triggered = loc === 0 ? "LEVER_L_POS" : "LEVER_R_POS";
        } else if (val >= -ANALOG_LEVER_HYSTERESIS.RELEASE) {
          next = 0;
        }
      }

      this.analogState[loc] = next;

      if (triggered) {
        if (this.learnCallback) {
          const cb = this.learnCallback;
          this.learnCallback = null;
          cb(triggered);
          return;
        }
        this.dispatchInput(triggered);
      }
    }
  }

  reset(): void {
    this.pressedSince.clear();
    this.consumedByLearn.clear();
    this.analogState = { 0: 0, 1: 0 };
    this.learnCallback = null;
  }

  private dispatchInput(inputId: RideInputId): void {
    const actions = this.lookup[this.context].get(inputId);
    if (!actions || actions.length === 0) return;
    for (const action of actions) {
      this.onAction({
        action,
        inputId,
        context: this.context,
      });
    }
  }
}
