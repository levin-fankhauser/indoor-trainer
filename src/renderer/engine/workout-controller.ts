import { DEFAULT_GEAR_PROFILE } from "@shared/default-mappings";
import type {
  FinishSessionInput,
  GearProfile,
  RideAction,
  SessionSampleInput,
  WorkoutDefinition,
} from "@shared/types";
import { deviceManager, type WorkoutActionResult } from "../ble/device-manager";
import { useAppStore } from "../store/app-store";
import { useBleStore } from "../store/ble-store";
import { useWorkoutStore } from "../store/workout-store";
import { audioCues } from "./audio-cues";
import { WorkoutEngine, type WorkoutCueEvent } from "./workout-engine";

function createSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

class WorkoutController {
  private engine: WorkoutEngine | null = null;
  private tickTimer: number | null = null;
  private activeSessionId: string | null = null;
  private activeWorkoutId: string | null = null;
  private activeTitle = "";
  private activeFtpTestType: "20min" | "ramp" | null = null;
  private oldFtpWatts = 250;
  private pendingPersistQueue: Promise<void> = Promise.resolve();
  private completionPromise: Promise<void> | null = null;
  private lastNativeActive = false;
  private hooksInstalled = false;

  init(): void {
    if (this.hooksInstalled) return;
    this.hooksInstalled = true;

    deviceManager.setWorkoutActionHandler((action) =>
      this.handleRideAction(action),
    );
    deviceManager.setTrainerDisconnectHandler(() => {
      this.handleTrainerDisconnect();
    });
  }

  dispose(): void {
    this.stopTimer();
    deviceManager.setWorkoutActionHandler(null);
    deviceManager.setTrainerDisconnectHandler(null);
    this.hooksInstalled = false;
  }

  syncConfig(): void {
    if (!this.engine) return;
    const app = useAppStore.getState();
    const profile = this.getActiveGearProfile();
    const preSwitchSec = app.settings?.preSwitchSec ?? 2.5;
    this.engine.updateConfig(profile, preSwitchSec);
  }

  async startWorkout(payload: {
    workoutId: string | null;
    title: string;
    definition: WorkoutDefinition;
  }): Promise<boolean> {
    this.init();

    const ble = useBleStore.getState();
    if (ble.trainer.status !== "connected") {
      useWorkoutStore
        .getState()
        .setStartError(
          "Bitte zuerst den Smart-Trainer (FTMS) verbinden, um ein Workout zu starten.",
        );
      return false;
    }

    if (this.engine) {
      await this.discard();
    }

    audioCues.unlock();

    const app = useAppStore.getState();
    const ftpWatts = app.settings?.ftpWatts ?? 250;
    const preSwitchSec = app.settings?.preSwitchSec ?? 2.5;
    const gearProfile = this.getActiveGearProfile();
    const sessionId = createSessionId();

    try {
      await window.dbApi.sessions.create({
        id: sessionId,
        workoutId: payload.workoutId,
        title: payload.title,
        startedAt: Date.now(),
        ftpAtTime: ftpWatts,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      useWorkoutStore
        .getState()
        .setStartError(`Session konnte nicht angelegt werden: ${msg}`);
      return false;
    }

    this.activeSessionId = sessionId;
    this.activeWorkoutId = payload.workoutId;
    this.activeTitle = payload.title;
    this.activeFtpTestType = payload.definition.ftpTestType ?? null;
    this.oldFtpWatts = ftpWatts;
    this.pendingPersistQueue = Promise.resolve();

    const engine = new WorkoutEngine({
      definition: payload.definition,
      ftpWatts,
      gearProfile,
      preSwitchSec,
      getTelemetry: () => {
        const state = useBleStore.getState();
        return {
          powerWatts: state.powerWatts,
          cadenceRpm: state.cadenceRpm,
          torqueNm: state.torqueNm,
          speedKmh: state.speedKmh,
          hrBpm: state.hrBpm,
        };
      },
      onApplyErg: (watts) => {
        deviceManager.applyWorkoutErg(watts);
      },
      onApplySlope: (gradePercent, sprintActive) => {
        deviceManager.applyWorkoutSlope(gradePercent, sprintActive);
      },
      onCue: (event) => this.handleCue(event),
      onLiveSample: (point) => {
        useWorkoutStore.getState().appendPowerTrace([point]);
      },
      onSampleBatch: (samples) => this.handleSampleBatch(sessionId, samples),
      onStateChange: (snapshot) => {
        useWorkoutStore.getState().setSnapshot(snapshot);
      },
      onComplete: (result) => {
        const promise = this.finalizeCompletedSession(sessionId, result);
        this.completionPromise = promise;
        void promise.finally(() => {
          if (this.completionPromise === promise) {
            this.completionPromise = null;
          }
        });
      },
    });

    this.engine = engine;
    engine.start();

    const initialSnapshot = engine.getSnapshot();
    useWorkoutStore.getState().setSessionActive({
      sessionId,
      workoutId: payload.workoutId,
      title: payload.title,
      definition: payload.definition,
      snapshot: initialSnapshot,
    });
    useBleStore.getState().setPauseOverlayOpen(false);
    useBleStore.getState().setHudCompact(true);
    useAppStore.getState().setActiveView("hud");
    useAppStore.getState().setNavZone("content");
    this.syncNativeState();

    this.startTimer();
    return true;
  }

  pause(intent: "pause" | "finish" = "pause"): void {
    if (!this.engine) return;
    this.engine.pause();
    useBleStore.getState().setPauseOverlayOpen(true, intent);
  }

  resume(): void {
    if (!this.engine) return;
    const trainerConnected = useBleStore.getState().trainer.status === "connected";
    if (trainerConnected) {
      useWorkoutStore.getState().setTrainerDisconnectedDuringWorkout(false);
    }
    useBleStore.getState().setPauseOverlayOpen(false);
    this.engine.resume();
  }

  skipInterval(): void {
    this.engine?.skipInterval();
  }

  prevInterval(): void {
    this.engine?.prevInterval();
  }

  adjustErgOffset(deltaWatts: number): void {
    this.engine?.adjustErgOffset(deltaWatts);
  }

  resetErgOffset(): void {
    this.engine?.resetErgOffset();
  }

  shiftInWorkout(direction: "up" | "down"): boolean {
    if (!this.engine) return false;
    const snap = this.engine.getSnapshot();
    if (snap.activeMode !== "slope") {
      return false;
    }

    if (direction === "up") {
      deviceManager.shiftUp();
    } else {
      deviceManager.shiftDown();
    }
    const nextGrade = useBleStore.getState().shifter.gradePercent;
    this.engine.syncSlopeGradeFromShifter(nextGrade);
    return true;
  }

  markLap(): void {
    this.engine?.markLap();
  }

  abortRampToCooldown(): void {
    this.engine?.abortRampToCooldown();
  }

  finishAndSave(): void {
    if (!this.engine) return;
    this.stopTimer();
    useBleStore.getState().setPauseOverlayOpen(false);
    this.engine.finish();
  }

  async finishAndSaveAsync(): Promise<void> {
    if (!this.engine) return;
    this.finishAndSave();
    if (this.completionPromise) {
      await this.completionPromise;
    }
  }

  async discard(): Promise<void> {
    this.stopTimer();
    const sessionId = this.activeSessionId;
    const engine = this.engine;

    this.engine = null;
    this.activeSessionId = null;
    this.activeWorkoutId = null;
    this.activeTitle = "";
    this.activeFtpTestType = null;

    engine?.discard();
    useBleStore.getState().setPauseOverlayOpen(false);
    useBleStore.getState().setHudCompact(false);
    useWorkoutStore.getState().resetActiveWorkout();
    this.syncNativeState();

    if (sessionId) {
      await this.pendingPersistQueue.catch(() => {});
      try {
        await window.dbApi.sessions.remove(sessionId);
      } catch {
        // Ignore cleanup failure for discarded session.
      }
      void useAppStore.getState().refreshSessions();
    }
  }

  async applyEstimatedFtp(): Promise<void> {
    const summary = useWorkoutStore.getState().completedSummary;
    if (!summary?.ftpEstimate || summary.ftpApplied) return;
    await useAppStore
      .getState()
      .addFtpEntry(
        summary.ftpEstimate.watts,
        summary.ftpEstimate.source,
        summary.sessionId,
      );
    useWorkoutStore.getState().markFtpApplied();
  }

  dismissCompletedModal(): void {
    useWorkoutStore.getState().setCompletedSummary(null);
  }

  isWorkoutActive(): boolean {
    return this.engine !== null;
  }

  private handleRideAction(action: RideAction): WorkoutActionResult {
    if (!this.engine) return { handled: false };
    const snap = this.engine.getSnapshot();

    switch (action) {
      case "SPRINT_MACRO_TOGGLE":
        return {
          handled: true,
          feedbackLabel: "Sprint-Makro im Workout aus",
        };
      case "GEAR_UP":
      case "GEAR_DOWN":
        if (snap.activeMode !== "slope") {
          return {
            handled: true,
            feedbackLabel: "Im ERG-Modus gesperrt",
          };
        }
        this.shiftInWorkout(action === "GEAR_UP" ? "up" : "down");
        return { handled: true };
      case "ERG_OFFSET_UP":
      case "ERG_OFFSET_DOWN":
        if (snap.isRampStepActive) {
          return {
            handled: true,
            feedbackLabel: "Im Ramp-Test gesperrt",
          };
        }
        if (snap.activeMode !== "erg") {
          return {
            handled: true,
            feedbackLabel: "Nur im ERG-Modus aktiv",
          };
        }
        this.adjustErgOffset(action === "ERG_OFFSET_UP" ? 5 : -5);
        return { handled: true };
      case "TOGGLE_ERG_SLOPE":
        return {
          handled: true,
          feedbackLabel: "Modus im Workout vorgegeben",
        };
      case "SKIP_INTERVAL":
        this.skipInterval();
        return { handled: true };
      case "PREV_INTERVAL":
        this.prevInterval();
        return { handled: true };
      case "MARK_LAP":
        this.markLap();
        return { handled: true };
      case "PAUSE_RESUME":
        this.pause();
        return { handled: true };
      default:
        return { handled: false };
    }
  }

  private handleTrainerDisconnect(): void {
    if (!this.engine) return;
    const status = useWorkoutStore.getState().status;
    if (status === "running") {
      useWorkoutStore.getState().setTrainerDisconnectedDuringWorkout(true);
      const settings = useAppStore.getState().settings;
      audioCues.playDisconnectWarningCue(
        settings?.audioEnabled ?? true,
        settings?.audioVolume ?? 80,
      );
      this.pause();
      useBleStore
        .getState()
        .appendLog(
          "warn",
          "[Workout] Trainer getrennt — Training automatisch pausiert.",
        );
    }
  }

  private handleCue(event: WorkoutCueEvent): void {
    const settings = useAppStore.getState().settings;
    const audioEnabled = settings?.audioEnabled ?? true;
    const speechEnabled = settings?.speechEnabled ?? true;
    const audioVolume = settings?.audioVolume ?? 80;

    switch (event.type) {
      case "countdown":
        audioCues.playCountdownTick(event.secondsLeft, audioEnabled, audioVolume);
        break;
      case "end-countdown":
        audioCues.playEndCountdownTick(
          event.secondsLeft,
          audioEnabled,
          audioVolume,
        );
        break;
      case "go":
        audioCues.playGoCue(audioEnabled, audioVolume);
        break;
      case "effort-end":
        audioCues.playEffortEndCue(audioEnabled, audioVolume);
        break;
      case "erg-step":
        audioCues.playErgStepCue(event.direction, audioEnabled, audioVolume);
        break;
      case "whistle":
        audioCues.playWhistleCue(event.kind, audioEnabled, audioVolume);
        break;
      case "reactive":
        audioCues.playReactiveCommandCue(
          event.commandId,
          event.label,
          audioEnabled,
          speechEnabled,
          audioVolume,
        );
        break;
      case "lap":
        audioCues.playLapCue(audioEnabled, audioVolume);
        break;
      case "complete":
        audioCues.playWorkoutCompleteCue(audioEnabled, audioVolume);
        break;
    }
  }

  private handleSampleBatch(
    sessionId: string,
    samples: SessionSampleInput[],
  ): void {
    this.pendingPersistQueue = this.pendingPersistQueue
      .then(async () => {
        await window.dbApi.sessions.insertSamples(sessionId, samples);
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        useBleStore
          .getState()
          .appendLog("error", `[DB] Samples speichern fehlgeschlagen: ${msg}`);
      });
  }

  private async finalizeCompletedSession(
    sessionId: string,
    result: FinishSessionInput,
  ): Promise<void> {
    this.stopTimer();
    const workoutId = this.activeWorkoutId;
    const title = this.activeTitle;
    const ftpTestType = this.activeFtpTestType;
    const oldFtpWatts = this.oldFtpWatts;

    this.engine = null;
    this.activeSessionId = null;
    this.activeWorkoutId = null;
    this.activeTitle = "";
    this.activeFtpTestType = null;

    await this.pendingPersistQueue.catch(() => {});

    let savedSession = null;
    try {
      savedSession = await window.dbApi.sessions.finish(sessionId, result);
      await useAppStore.getState().refreshSessions();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      useBleStore
        .getState()
        .appendLog("error", `[DB] Session abschliessen fehlgeschlagen: ${msg}`);
    }

    useBleStore.getState().setHudCompact(false);
    useWorkoutStore.getState().resetActiveWorkout();
    this.syncNativeState();
    useWorkoutStore.getState().setCompletedSummary({
      sessionId,
      workoutId,
      title,
      result,
      savedSession,
      oldFtpWatts,
      ftpTestType,
      ftpEstimate: result.summary?.ftpEstimate ?? null,
      ftpApplied: false,
    });
  }

  private syncNativeState(): void {
    const api = typeof window !== "undefined" ? window.windowApi : undefined;
    if (!api) return;

    const active = this.engine !== null;
    if (active !== this.lastNativeActive) {
      this.lastNativeActive = active;
      api.setWorkoutActive(active);
      api.setPreventSleep(active);
    }
  }

  private getActiveGearProfile(): GearProfile {
    const app = useAppStore.getState();
    return (
      app.gearProfiles.find((p) => p.id === app.settings?.activeGearProfileId) ??
      app.gearProfiles[0] ??
      DEFAULT_GEAR_PROFILE
    );
  }

  private startTimer(): void {
    this.stopTimer();
    this.tickTimer = window.setInterval(() => {
      this.engine?.tick();
    }, 100);
  }

  private stopTimer(): void {
    if (this.tickTimer !== null) {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }
}

export const workoutController = new WorkoutController();

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    workoutController.dispose();
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  });
}
