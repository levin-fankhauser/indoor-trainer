import type { GearProfile } from "@shared/types";

export type ShifterMode = "slope" | "erg";

export interface VirtualShifterState {
  profile: GearProfile;
  mode: ShifterMode;
  gearIndex: number;
  gradePercent: number;
  sprintMacroActive: boolean;
  ergTargetWatts: number;
}

const MIN_ERG_WATTS = 50;
const MAX_ERG_WATTS = 1500;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export class VirtualShifter {
  private profile: GearProfile;
  private mode: ShifterMode = "slope";
  private gearIndex: number;
  private customGradePercent: number | null = null;
  private sprintMacroActive = false;
  private ergTargetWatts: number;

  constructor(profile: GearProfile, ftpWatts = 250) {
    this.profile = profile;
    this.gearIndex = this.clampGearIndex(profile.recoveryGearIndex);
    this.ergTargetWatts = clamp(Math.round(ftpWatts * 0.65), MIN_ERG_WATTS, MAX_ERG_WATTS);
  }

  private clampGearIndex(index: number): number {
    const maxIdx = Math.max(0, this.profile.grades.length - 1);
    return clamp(Math.round(index), 0, maxIdx);
  }

  setProfile(profile: GearProfile): VirtualShifterState {
    this.profile = profile;
    this.gearIndex = this.clampGearIndex(this.gearIndex);
    this.sprintMacroActive = this.gearIndex === this.clampGearIndex(profile.sprintGearIndex);
    return this.getState();
  }

  shiftUp(): VirtualShifterState {
    this.mode = "slope";
    this.customGradePercent = null;
    this.gearIndex = this.clampGearIndex(this.gearIndex + 1);
    this.sprintMacroActive =
      this.gearIndex === this.clampGearIndex(this.profile.sprintGearIndex);
    return this.getState();
  }

  shiftDown(): VirtualShifterState {
    this.mode = "slope";
    this.customGradePercent = null;
    this.gearIndex = this.clampGearIndex(this.gearIndex - 1);
    this.sprintMacroActive =
      this.gearIndex === this.clampGearIndex(this.profile.sprintGearIndex);
    return this.getState();
  }

  setGearIndex(index: number): VirtualShifterState {
    this.mode = "slope";
    this.customGradePercent = null;
    this.gearIndex = this.clampGearIndex(index);
    this.sprintMacroActive =
      this.gearIndex === this.clampGearIndex(this.profile.sprintGearIndex);
    return this.getState();
  }

  setSlopeGrade(gradePercent: number, sprintActive?: boolean): VirtualShifterState {
    this.mode = "slope";
    const safeGrade = Math.round(gradePercent * 10) / 10;
    const matchIndex = this.profile.grades.findIndex(
      (g) => Math.abs(g - safeGrade) < 0.05,
    );
    if (matchIndex >= 0) {
      this.gearIndex = matchIndex;
      this.customGradePercent = null;
    } else {
      this.customGradePercent = safeGrade;
    }
    this.sprintMacroActive =
      sprintActive !== undefined
        ? sprintActive
        : this.gearIndex === this.clampGearIndex(this.profile.sprintGearIndex);
    return this.getState();
  }

  toggleSprintMacro(): VirtualShifterState {
    this.mode = "slope";
    this.customGradePercent = null;
    if (!this.sprintMacroActive) {
      this.gearIndex = this.clampGearIndex(this.profile.sprintGearIndex);
      this.sprintMacroActive = true;
    } else {
      this.gearIndex = this.clampGearIndex(this.profile.recoveryGearIndex);
      this.sprintMacroActive = false;
    }
    return this.getState();
  }

  toggleMode(): VirtualShifterState {
    this.mode = this.mode === "slope" ? "erg" : "slope";
    return this.getState();
  }

  setMode(mode: ShifterMode): VirtualShifterState {
    this.mode = mode;
    return this.getState();
  }

  adjustErgWatts(delta: number): VirtualShifterState {
    this.ergTargetWatts = clamp(
      Math.round(this.ergTargetWatts + delta),
      MIN_ERG_WATTS,
      MAX_ERG_WATTS,
    );
    return this.getState();
  }

  setErgWatts(watts: number): VirtualShifterState {
    this.ergTargetWatts = clamp(
      Math.round(Number(watts) || MIN_ERG_WATTS),
      MIN_ERG_WATTS,
      MAX_ERG_WATTS,
    );
    return this.getState();
  }

  getState(): VirtualShifterState {
    return {
      profile: this.profile,
      mode: this.mode,
      gearIndex: this.gearIndex,
      gradePercent:
        this.customGradePercent ?? this.profile.grades[this.gearIndex] ?? 0,
      sprintMacroActive: this.sprintMacroActive,
      ergTargetWatts: this.ergTargetWatts,
    };
  }
}
