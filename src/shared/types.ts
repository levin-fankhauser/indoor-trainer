export type DigitalButtonId =
  | "LEFT"
  | "UP"
  | "RIGHT"
  | "DOWN"
  | "A"
  | "B"
  | "Y"
  | "Z"
  | "SHFT_UP_L"
  | "SHFT_DN_L"
  | "POWERUP_L"
  | "ONOFF_L"
  | "SHFT_UP_R"
  | "SHFT_DN_R"
  | "POWERUP_R"
  | "ONOFF_R";

export type AnalogLeverInputId =
  | "LEVER_L_NEG"
  | "LEVER_L_POS"
  | "LEVER_R_NEG"
  | "LEVER_R_POS";

export type RideInputId = DigitalButtonId | AnalogLeverInputId;

export type MappingContext = "ride" | "menu";

export type RideAction =
  | "GEAR_UP"
  | "GEAR_DOWN"
  | "SPRINT_MACRO_TOGGLE"
  | "ERG_OFFSET_UP"
  | "ERG_OFFSET_DOWN"
  | "SKIP_INTERVAL"
  | "PREV_INTERVAL"
  | "PAUSE_RESUME"
  | "TOGGLE_HUD_MODE"
  | "TOGGLE_ERG_SLOPE"
  | "TOGGLE_MUTE"
  | "MARK_LAP";

export type MenuAction =
  | "MENU_UP"
  | "MENU_DOWN"
  | "MENU_LEFT"
  | "MENU_RIGHT"
  | "MENU_SELECT"
  | "MENU_BACK"
  | "PAUSE_RESUME"
  | "MENU_SCROLL_UP"
  | "MENU_SCROLL_DOWN";

export type AppAction = RideAction | MenuAction;

export interface ControllerMappingRecord {
  id: number;
  context: MappingContext;
  action: AppAction;
  inputId: RideInputId;
  enabled: boolean;
}

export interface GearProfile {
  id: string;
  name: string;
  grades: number[];
  sprintGearIndex: number;
  recoveryGearIndex: number;
}

export interface BleSavedDevice {
  deviceId: string | null;
  deviceName: string | null;
}

export interface BleSavedDevices {
  trainer: BleSavedDevice;
  zwiftRide: {
    masterId: string | null;
    slaveId: string | null;
  };
  hr: BleSavedDevice;
}

export interface AppSettings {
  ftpWatts: number;
  weightKg: number;
  audioEnabled: boolean;
  speechEnabled: boolean;
  audioVolume: number;
  preSwitchSec: number;
  activeGearProfileId: string;
  ble: BleSavedDevices;
}

export type MatchWhistleKind = "kickoff" | "halftime" | "fulltime";

export type WorkoutMode = "erg" | "slope" | "resistance";

export type WorkoutCategory =
  | "radball"
  | "endurance"
  | "diagnostic"
  | "custom";

export type WorkoutSource = "builtin" | "custom" | "zwo" | "mrc" | "erg" | "json";

export interface WorkoutBlock {
  id: string;
  label: string;
  durationSec: number;
  mode: WorkoutMode;
  targetFtpPct?: number;
  targetWatts?: number;
  targetGradePct?: number;
  targetResistance?: number;
  cadenceTargetRpm?: number;
  preSwitchGradePct?: number;
  cueText?: string;
  isSprint?: boolean;
  useSprintGear?: boolean;
  reactiveAllowed?: boolean;
  whistle?: MatchWhistleKind;
  isFtpTestBlock?: boolean;
  rampStepWatts?: number;
  seriesIndex?: number;
}

export interface ReactiveCommandDef {
  id: string;
  label: string;
  durationSec: number;
  gradePct?: number;
  useSprintGear?: boolean;
  cadenceTargetRpm?: number;
  cueText?: string;
}

export interface WorkoutDefinition {
  description?: string;
  ftpTestType?: "20min" | "ramp";
  reactive?: {
    enabled: boolean;
    minIntervalSec: number;
    maxIntervalSec: number;
    commands: ReactiveCommandDef[];
  };
  blocks: WorkoutBlock[];
}

export interface WorkoutRecord {
  id: string;
  name: string;
  category: WorkoutCategory;
  source: WorkoutSource;
  definition: WorkoutDefinition;
  createdAt: number;
  updatedAt: number;
}

export interface UpsertWorkoutInput {
  id: string;
  name: string;
  category: WorkoutCategory;
  source: WorkoutSource;
  definition: WorkoutDefinition;
}

export interface SessionSprintMetric {
  index: number;
  peakWatts: number;
  timeToPeakSec: number | null;
  durationSec: number;
  label?: string;
  startElapsedSec?: number;
}

export interface SessionSummary {
  pdcWatts?: Record<string, number>;
  sprints?: SessionSprintMetric[];
  laps?: Array<{ index: number; elapsedSec: number }>;
  ftpEstimate?: {
    watts: number;
    source: "20min" | "ramp";
    detail: string;
  };
  notes?: string;
}

export interface SessionRecord {
  id: string;
  workoutId: string | null;
  title: string;
  startedAt: number;
  endedAt: number | null;
  durationSec: number;
  ftpAtTime: number;
  avgPower: number | null;
  maxPower1s: number | null;
  maxPower5s: number | null;
  maxPower10s: number | null;
  avgHr: number | null;
  avgCadence: number | null;
  fatigueIndexPct: number | null;
  summary: SessionSummary | null;
}

export interface CreateSessionInput {
  id: string;
  workoutId?: string | null;
  title: string;
  startedAt: number;
  ftpAtTime: number;
}

export interface FinishSessionInput {
  endedAt: number;
  durationSec: number;
  avgPower?: number | null;
  maxPower1s?: number | null;
  maxPower5s?: number | null;
  maxPower10s?: number | null;
  avgHr?: number | null;
  avgCadence?: number | null;
  fatigueIndexPct?: number | null;
  summary?: SessionSummary | null;
}

export interface SessionSampleInput {
  elapsedSec: number;
  powerW: number | null;
  cadenceRpm: number | null;
  torqueNm: number | null;
  speedKmh: number | null;
  hrBpm: number | null;
  mode: WorkoutMode;
  targetValue: number | null;
  intervalIndex: number | null;
  eventTag: string | null;
}

export interface SessionSampleRecord extends SessionSampleInput {
  id: number;
  sessionId: string;
}

export type FtpSource = "20min" | "ramp" | "manual";

export interface FtpHistoryRecord {
  id: number;
  recordedAt: number;
  ftpWatts: number;
  source: FtpSource;
  sessionId: string | null;
}

export interface AddFtpEntryInput {
  ftpWatts: number;
  source: FtpSource;
  recordedAt?: number;
  sessionId?: string | null;
  updateSettings?: boolean;
}

export interface DbInfo {
  path: string;
  journalMode: string;
  foreignKeys: boolean;
}

export interface BleDeviceInfo {
  deviceId: string;
  deviceName: string;
}

export interface BleBridgeApi {
  onDeviceList: (callback: (devices: BleDeviceInfo[]) => void) => () => void;
  selectDevice: (deviceId: string) => void;
  cancelSelection: () => void;
}

export interface DbApi {
  getInfo: () => Promise<DbInfo>;
  settings: {
    getAll: () => Promise<AppSettings>;
    update: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  };
  mappings: {
    list: (context?: MappingContext) => Promise<ControllerMappingRecord[]>;
    replaceAction: (
      context: MappingContext,
      action: AppAction,
      inputIds: RideInputId[],
    ) => Promise<ControllerMappingRecord[]>;
    setEnabled: (id: number, enabled: boolean) => Promise<ControllerMappingRecord | null>;
    reset: (context?: MappingContext) => Promise<ControllerMappingRecord[]>;
  };
  gearProfiles: {
    list: () => Promise<GearProfile[]>;
    get: (id: string) => Promise<GearProfile | null>;
    upsert: (profile: GearProfile) => Promise<GearProfile>;
    remove: (id: string) => Promise<boolean>;
  };
  workouts: {
    list: () => Promise<WorkoutRecord[]>;
    get: (id: string) => Promise<WorkoutRecord | null>;
    upsert: (input: UpsertWorkoutInput) => Promise<WorkoutRecord>;
    remove: (id: string) => Promise<boolean>;
  };
  sessions: {
    list: () => Promise<SessionRecord[]>;
    get: (id: string) => Promise<SessionRecord | null>;
    create: (input: CreateSessionInput) => Promise<SessionRecord>;
    finish: (id: string, input: FinishSessionInput) => Promise<SessionRecord | null>;
    remove: (id: string) => Promise<boolean>;
    insertSamples: (sessionId: string, samples: SessionSampleInput[]) => Promise<number>;
    getSamples: (sessionId: string) => Promise<SessionSampleRecord[]>;
  };
  ftp: {
    list: () => Promise<FtpHistoryRecord[]>;
    latest: () => Promise<FtpHistoryRecord | null>;
    add: (input: AddFtpEntryInput) => Promise<FtpHistoryRecord>;
  };
}

export interface ExportFitResult {
  saved: boolean;
  filePath?: string;
  cancelled?: boolean;
  error?: string;
}

export interface ImportWorkoutFileResult {
  cancelled?: boolean;
  fileName?: string;
  extension?: string;
  content?: string;
  error?: string;
}

export interface ExportWorkoutJsonResult {
  saved: boolean;
  filePath?: string;
  cancelled?: boolean;
  error?: string;
}

export interface ExportApi {
  exportSessionFit: (sessionId: string) => Promise<ExportFitResult>;
  openWorkoutFile: () => Promise<ImportWorkoutFileResult>;
  saveWorkoutJson: (
    suggestedFileName: string,
    jsonContent: string,
  ) => Promise<ExportWorkoutJsonResult>;
  saveWorkoutZwo: (
    suggestedFileName: string,
    zwoContent: string,
  ) => Promise<ExportWorkoutJsonResult>;
}

export interface AppInfoApi {
  platform: string;
}

export type WindowCloseAction = "save" | "discard";

export interface WindowNativeState {
  isFullScreen: boolean;
  isAlwaysOnTop: boolean;
}

export interface WindowApi {
  getState: () => Promise<WindowNativeState>;
  onStateChange: (cb: (state: WindowNativeState) => void) => () => void;
  setAlwaysOnTop: (flag: boolean) => Promise<boolean>;
  setPreventSleep: (active: boolean) => void;
  setWorkoutActive: (active: boolean) => void;
  onCloseAction: (cb: (action: WindowCloseAction) => void) => () => void;
  confirmClose: () => void;
}
