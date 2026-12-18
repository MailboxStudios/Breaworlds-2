const BASE_URL = (import.meta.env?.BASE_URL || './').replace(/\/?$/, '/');
const FEAT_MUSIC_URL = `${BASE_URL}assets/aistudio/Breaworlds_Mini_Game_Theme_364215a9.mp3`;

type SoundListener = (enabled: boolean) => void;

class BreaworldsAudio {
  private ctx: AudioContext | null = null;
  private musicEl: HTMLAudioElement | null = null;
  private soundEnabled = false;
  private musicPlaying = false;
  private listeners = new Set<SoundListener>();

  public isEnabled(): boolean {
    return this.soundEnabled;
  }

  public isMusicStreaming(): boolean {
    return this.musicPlaying;
  }

  public subscribe(listener: SoundListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const fn of this.listeners) {
      try {
        fn(this.soundEnabled);
      } catch {
        // ignore subscriber errors
      }
    }
  }

  private ensureCtx(): AudioContext | null {
    if (!this.soundEnabled) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private ensureMusicEl(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.musicEl) {
      const audio = new Audio(FEAT_MUSIC_URL);
      audio.loop = true;
      audio.preload = 'auto';
      audio.volume = 0.38;
      audio.addEventListener('playing', () => {
        this.musicPlaying = true;
      });
      audio.addEventListener('pause', () => {
        this.musicPlaying = false;
      });
      audio.addEventListener('ended', () => {
        if (this.soundEnabled && this.musicEl) {
          this.musicEl.currentTime = 0;
          this.musicEl.play().catch(() => {});
        }
      });
      this.musicEl = audio;
    }
    return this.musicEl;
  }

  public async setEnabled(enabled: boolean): Promise<{ enabled: boolean; statusText: string }> {
    if (enabled) {
      this.soundEnabled = true;
      this.ensureCtx();
      const audio = this.ensureMusicEl();
      this.notify();

      if (audio) {
        try {
          if (audio.paused) {
            await audio.play();
          }
          this.musicPlaying = true;
          return {
            enabled: true,
            statusText: 'Now playing: Breaworlds Mini Game Theme — By Feat',
          };
        } catch {
          this.musicPlaying = false;
          return {
            enabled: true,
            statusText: 'Sound enabled! Click again if your browser paused audio.',
          };
        }
      }
      return { enabled: true, statusText: 'Game SFX enabled.' };
    }

    this.soundEnabled = false;
    if (this.musicEl) {
      this.musicEl.pause();
      this.musicEl.currentTime = 0;
    }
    this.musicPlaying = false;
    this.notify();
    return { enabled: false, statusText: 'Sound disabled.' };
  }

  public async toggleSound(): Promise<{ enabled: boolean; statusText: string }> {
    return this.setEnabled(!this.soundEnabled);
  }

  public ensureMusicPlayingIfEnabled(): void {
    if (!this.soundEnabled) return;
    this.ensureCtx();
    const audio = this.ensureMusicEl();
    if (audio && audio.paused) {
      audio.play().catch(() => {});
    }
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainVal = 0.1,
    endFreq?: number,
    delay = 0,
  ): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playJump(doubleJump = false): void {
    this.tone(doubleJump ? 320 : 220, 0.12, 'sine', 0.09, doubleJump ? 640 : 460);
  }

  public playPunch(): void {
    this.tone(150, 0.07, 'square', 0.07, 75);
  }

  public playBreak(): void {
    this.tone(240, 0.08, 'triangle', 0.11, 110);
    this.tone(420, 0.06, 'sine', 0.06, 220, 0.02);
  }

  public playPlace(): void {
    this.tone(280, 0.07, 'triangle', 0.08, 360);
  }

  public playPlant(): void {
    this.tone(360, 0.09, 'sine', 0.08, 520);
  }

  public playSplice(): void {
    this.tone(440, 0.14, 'triangle', 0.1, 660, 0);
    this.tone(554, 0.16, 'triangle', 0.1, 880, 0.08);
    this.tone(659, 0.22, 'sine', 0.11, 1046, 0.16);
  }

  public playGem(): void {
    this.tone(784, 0.08, 'sine', 0.09, 1046, 0);
    this.tone(1174, 0.12, 'sine', 0.08, 1568, 0.05);
  }

  public playLock(): void {
    this.tone(392, 0.12, 'triangle', 0.1, undefined, 0);
    this.tone(493.88, 0.12, 'triangle', 0.1, undefined, 0.09);
    this.tone(587.33, 0.24, 'sine', 0.12, undefined, 0.18);
  }

  public playHurt(): void {
    this.tone(160, 0.18, 'sawtooth', 0.11, 55);
  }

  public playPortal(): void {
    this.tone(330, 0.15, 'sine', 0.09, 660, 0);
    this.tone(495, 0.2, 'sine', 0.09, 990, 0.07);
  }

  public playBounce(): void {
    this.tone(240, 0.09, 'sine', 0.1, 620, 0);
    this.tone(480, 0.12, 'triangle', 0.08, 880, 0.04);
  }

  public playSplash(): void {
    this.tone(280, 0.11, 'sine', 0.07, 130, 0);
    this.tone(420, 0.09, 'triangle', 0.05, 190, 0.03);
  }

  public playTreasure(): void {
    this.tone(523.25, 0.1, 'triangle', 0.1, undefined, 0);
    this.tone(659.25, 0.1, 'triangle', 0.1, undefined, 0.06);
    this.tone(783.99, 0.12, 'sine', 0.11, undefined, 0.12);
    this.tone(1046.5, 0.24, 'sine', 0.12, 1318.5, 0.18);
  }

  public playQuestReward(): void {
    this.tone(440, 0.1, 'triangle', 0.09, undefined, 0);
    this.tone(554.37, 0.1, 'triangle', 0.09, undefined, 0.07);
    this.tone(659.25, 0.12, 'triangle', 0.1, undefined, 0.14);
    this.tone(880, 0.26, 'sine', 0.12, undefined, 0.21);
  }
}

export const gameAudio = new BreaworldsAudio();
