export class AudioCuesEngine {
  private ctx: AudioContext | null = null;

  unlock(): void {
    const AudioCtx = this.getAudioContextCtor();
    if (!AudioCtx) return;

    try {
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => {});
      }
    } catch {
      // Audio playback is optional and must never break workout execution.
    }
  }

  playCountdownTick(sec: 3 | 2 | 1, enabled: boolean): void {
    if (!enabled) return;
    const freq = sec === 1 ? 784 : 523;
    this.beep(freq, 0.1, 0.16, "sine");
  }

  playGoCue(enabled: boolean): void {
    if (!enabled) return;
    this.beep(1046, 0.22, 0.22, "triangle");
    this.beep(1318, 0.16, 0.16, "sine", 0.12);
  }

  playModeSwitchCue(mode: "slope" | "erg", enabled: boolean): void {
    if (!enabled) return;
    if (mode === "slope") {
      this.beep(520, 0.09, 0.15, "triangle");
      this.beep(780, 0.11, 0.16, "triangle", 0.1);
    } else {
      this.beep(660, 0.09, 0.13, "sine");
      this.beep(440, 0.11, 0.13, "sine", 0.1);
    }
  }

  playReactiveCommandCue(
    label: string,
    audioEnabled: boolean,
    speechEnabled: boolean,
  ): void {
    if (audioEnabled) {
      this.beep(880, 0.09, 0.24, "triangle");
      this.beep(1175, 0.12, 0.24, "triangle", 0.11);
      this.beep(1397, 0.18, 0.22, "triangle", 0.24);
    }
    if (speechEnabled) {
      this.speak(label);
    }
  }

  playLapCue(enabled: boolean): void {
    if (!enabled) return;
    this.beep(740, 0.08, 0.14, "sine");
  }

  playWorkoutCompleteCue(enabled: boolean): void {
    if (!enabled) return;
    this.beep(523, 0.12, 0.18, "triangle", 0);
    this.beep(659, 0.12, 0.18, "triangle", 0.13);
    this.beep(784, 0.14, 0.18, "triangle", 0.26);
    this.beep(1046, 0.28, 0.22, "triangle", 0.42);
  }

  private getAudioContextCtor(): typeof AudioContext | null {
    if (typeof window === "undefined") return null;
    const win = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    return win.AudioContext ?? win.webkitAudioContext ?? null;
  }

  private ensureContext(): AudioContext | null {
    if (!this.ctx) {
      this.unlock();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private beep(
    frequencyHz: number,
    durationSec: number,
    peakGain: number,
    type: OscillatorType,
    delaySec = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      const start = ctx.currentTime + delaySec;
      const stop = start + durationSec;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(frequencyHz, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peakGain, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, stop);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(stop + 0.02);
    } catch {
      // Ignore synthesis errors cleanly.
    }
  }

  private speak(text: string): void {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "de-DE";
      utterance.rate = 1.15;
      utterance.volume = 1.0;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Speech synthesis is optional.
    }
  }
}

export const audioCues = new AudioCuesEngine();
