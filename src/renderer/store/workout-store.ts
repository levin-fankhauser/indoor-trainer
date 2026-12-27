import { create } from "zustand";
import type {
  FinishSessionInput,
  SessionRecord,
  SessionSummary,
  WorkoutDefinition,
} from "@shared/types";
import type {
  WorkoutEngineSnapshot,
  WorkoutEngineStatus,
} from "../engine/workout-engine";

export interface PowerTracePoint {
  timelineSec: number;
  powerW: number;
  segmentId: number;
}

export interface CompletedSessionModalData {
  sessionId: string;
  workoutId: string | null;
  title: string;
  result: FinishSessionInput;
  savedSession: SessionRecord | null;
  oldFtpWatts: number;
  ftpTestType?: "20min" | "ramp" | null;
  ftpEstimate: SessionSummary["ftpEstimate"] | null;
  ftpApplied: boolean;
}

interface WorkoutState {
  status: WorkoutEngineStatus;
  sessionId: string | null;
  workoutId: string | null;
  title: string;
  definition: WorkoutDefinition | null;
  snapshot: WorkoutEngineSnapshot | null;
  livePowerTrace: PowerTracePoint[];
  completedSummary: CompletedSessionModalData | null;
  trainerDisconnectedDuringWorkout: boolean;
  startError: string | null;

  setSessionActive: (payload: {
    sessionId: string;
    workoutId: string | null;
    title: string;
    definition: WorkoutDefinition;
    snapshot: WorkoutEngineSnapshot;
  }) => void;
  setSnapshot: (snapshot: WorkoutEngineSnapshot) => void;
  appendPowerTrace: (points: PowerTracePoint[]) => void;
  setStatus: (status: WorkoutEngineStatus) => void;
  setTrainerDisconnectedDuringWorkout: (disconnected: boolean) => void;
  setStartError: (message: string | null) => void;
  setCompletedSummary: (data: CompletedSessionModalData | null) => void;
  markFtpApplied: () => void;
  resetActiveWorkout: () => void;
}

export const useWorkoutStore = create<WorkoutState>((set) => ({
  status: "idle",
  sessionId: null,
  workoutId: null,
  title: "",
  definition: null,
  snapshot: null,
  livePowerTrace: [],
  completedSummary: null,
  trainerDisconnectedDuringWorkout: false,
  startError: null,

  setSessionActive: ({ sessionId, workoutId, title, definition, snapshot }) =>
    set({
      status: snapshot.status,
      sessionId,
      workoutId,
      title,
      definition,
      snapshot,
      livePowerTrace: [],
      trainerDisconnectedDuringWorkout: false,
      startError: null,
      completedSummary: null,
    }),

  setSnapshot: (snapshot) =>
    set({
      status: snapshot.status,
      snapshot,
    }),

  appendPowerTrace: (points) =>
    set((s) => {
      if (points.length === 0) return s;
      return {
        livePowerTrace: [...s.livePowerTrace, ...points],
      };
    }),

  setStatus: (status) => set({ status }),

  setTrainerDisconnectedDuringWorkout: (disconnected) =>
    set({ trainerDisconnectedDuringWorkout: disconnected }),

  setStartError: (message) => set({ startError: message }),

  setCompletedSummary: (data) => set({ completedSummary: data }),

  markFtpApplied: () =>
    set((s) =>
      s.completedSummary
        ? { completedSummary: { ...s.completedSummary, ftpApplied: true } }
        : s,
    ),

  resetActiveWorkout: () =>
    set({
      status: "idle",
      sessionId: null,
      workoutId: null,
      title: "",
      definition: null,
      snapshot: null,
      livePowerTrace: [],
      trainerDisconnectedDuringWorkout: false,
      startError: null,
    }),
}));
