import confetti from 'canvas-confetti';
import { VoiceGender, VoiceRegion } from '../types';

let audioCtx: AudioContext | null = null;
let activeBufferSource: AudioBufferSourceNode | null = null;
let activeHtmlAudio: HTMLAudioElement | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;
let speakRequestSeq = 0;

// Client-side cache of fetched WAV base64 strings (and in-flight prefetch promises)
const clientAudioCache = new Map<string, string>();
const inflightPrefetch = new Map<string, Promise<string | null>>();

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/**
 * Call synchronously inside user click handlers (e.g., QUAY NGAY) so browser
 * AudioContext stays unlocked for delayed playback when the wheel stops.
 */
export function unlockAudioContext(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

/**
 * Play crisp peg-click tick sound as slices pass under the pointer.
 */
export function playTickSound(intensity = 1): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    const baseFreq = 620 + Math.min(1, Math.max(0, intensity)) * 220;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.035);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.045);
  } catch {
    // Ignore audio errors
  }
}

/**
 * Play cheerful major-chord classroom celebration fanfare.
 */
export function playWinSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.085;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = idx === notes.length - 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.22, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        start + (idx === notes.length - 1 ? 0.55 : 0.25)
      );

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      osc.stop(start + 0.6);
    });
  } catch {
    // Ignore
  }
}

/**
 * Subtle pop chime for dividing groups or adding items.
 */
export function playChimeSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const notes = [587.33, 880]; // D5 -> A5
    notes.forEach((freq, i) => {
      const start = now + i * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.24);
    });
  } catch {
    // Ignore
  }
}

// ============================================================================
// Cheerful Classroom Game-Show Spin Background Music (Web Audio API)
// ============================================================================

let spinMusicTimer: number | null = null;
let spinMusicMasterGain: GainNode | null = null;
let spinMusicStep = 0;
let spinMusicNextTime = 0;
let spinMusicRunning = false;

// 32-step upbeat C-major / F-major / G-major classroom marimba melody (Hz, 0 = rest)
const MELODY_PATTERN = [
  523.25, 0, 659.25, 783.99, 880.0, 0, 783.99, 659.25,
  587.33, 0, 659.25, 783.99, 659.25, 0, 523.25, 0,
  698.46, 0, 880.0, 1046.5, 880.0, 0, 783.99, 698.46,
  783.99, 0, 659.25, 587.33, 523.25, 659.25, 783.99, 0,
];

// Warm bass root groove aligned to every 2nd step (8th notes)
const BASS_PATTERN = [
  130.81, 0, 196.0, 0, 130.81, 0, 196.0, 0,
  146.83, 0, 196.0, 0, 130.81, 0, 196.0, 0,
  174.61, 0, 220.0, 0, 174.61, 0, 220.0, 0,
  196.0, 0, 146.83, 0, 196.0, 0, 130.81, 0,
];

function scheduleSpinMusicStep(
  ctx: AudioContext,
  masterGain: GainNode,
  stepIdx: number,
  time: number
) {
  const melodyFreq = MELODY_PATTERN[stepIdx % MELODY_PATTERN.length];
  if (melodyFreq > 0) {
    const osc = ctx.createOscillator();
    const noteGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(melodyFreq, time);

    noteGain.gain.setValueAtTime(0.001, time);
    noteGain.gain.linearRampToValueAtTime(0.24, time + 0.012);
    noteGain.gain.exponentialRampToValueAtTime(0.001, time + 0.19);

    osc.connect(noteGain);
    noteGain.connect(masterGain);
    osc.start(time);
    osc.stop(time + 0.21);

    // Subtle octave bell shimmer
    const shimmer = ctx.createOscillator();
    const shimmerGain = ctx.createGain();
    shimmer.type = 'sine';
    shimmer.frequency.setValueAtTime(melodyFreq * 2, time);
    shimmerGain.gain.setValueAtTime(0.001, time);
    shimmerGain.gain.linearRampToValueAtTime(0.055, time + 0.008);
    shimmerGain.gain.exponentialRampToValueAtTime(0.001, time + 0.11);
    shimmer.connect(shimmerGain);
    shimmerGain.connect(masterGain);
    shimmer.start(time);
    shimmer.stop(time + 0.12);
  }

  const bassFreq = BASS_PATTERN[stepIdx % BASS_PATTERN.length];
  if (bassFreq > 0) {
    const bassOsc = ctx.createOscillator();
    const bassGain = ctx.createGain();
    bassOsc.type = 'sine';
    bassOsc.frequency.setValueAtTime(bassFreq, time);

    bassGain.gain.setValueAtTime(0.001, time);
    bassGain.gain.linearRampToValueAtTime(0.26, time + 0.015);
    bassGain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);

    bassOsc.connect(bassGain);
    bassGain.connect(masterGain);
    bassOsc.start(time);
    bassOsc.stop(time + 0.24);
  }
}

export function startSpinMusic(): void {
  if (spinMusicRunning) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    spinMusicRunning = true;
    spinMusicStep = 0;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.001, ctx.currentTime);
    masterGain.gain.linearRampToValueAtTime(0.32, ctx.currentTime + 0.15);
    masterGain.connect(ctx.destination);
    spinMusicMasterGain = masterGain;

    const stepDuration = 0.115; // ~130 BPM 16th notes
    spinMusicNextTime = ctx.currentTime + 0.03;

    const scheduler = () => {
      if (!spinMusicRunning || !spinMusicMasterGain) return;
      const now = ctx.currentTime;
      while (spinMusicNextTime < now + 0.18) {
        scheduleSpinMusicStep(ctx, spinMusicMasterGain, spinMusicStep, spinMusicNextTime);
        spinMusicNextTime += stepDuration;
        spinMusicStep = (spinMusicStep + 1) % MELODY_PATTERN.length;
      }
    };

    scheduler();
    spinMusicTimer = window.setInterval(scheduler, 45);
  } catch {
    spinMusicRunning = false;
  }
}

export function stopSpinMusic(): void {
  if (!spinMusicRunning && !spinMusicTimer && !spinMusicMasterGain) return;
  spinMusicRunning = false;

  if (spinMusicTimer !== null) {
    clearInterval(spinMusicTimer);
    spinMusicTimer = null;
  }

  const gainToFade = spinMusicMasterGain;
  spinMusicMasterGain = null;

  if (gainToFade && audioCtx) {
    try {
      const now = audioCtx.currentTime;
      gainToFade.gain.cancelScheduledValues(now);
      gainToFade.gain.setValueAtTime(Math.max(0.001, gainToFade.gain.value), now);
      gainToFade.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      setTimeout(() => {
        try {
          gainToFade.disconnect();
        } catch {
          // Ignore
        }
      }, 120);
    } catch {
      // Ignore
    }
  }
}

let activeObjectUrl: string | null = null;
let lastTtsError: string | null = null;

export function getLastTtsError(): string | null {
  return lastTtsError;
}

function makeCacheKey(
  names: string[],
  region: VoiceRegion,
  gender: VoiceGender
): string {
  return `${region}|${gender}|${names.join('||')}`;
}

function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const buffer = new ArrayBuffer(len);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

async function fetchTtsAudioBase64(
  names: string[],
  region: VoiceRegion,
  gender: VoiceGender
): Promise<string | null> {
  if (names.length === 0) return null;
  const key = makeCacheKey(names, region, gender);

  const cached = clientAudioCache.get(key);
  if (cached) {
    lastTtsError = null;
    return cached;
  }

  const existingInflight = inflightPrefetch.get(key);
  if (existingInflight) return existingInflight;

  const promise = (async () => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 14000);
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ names, region, gender }),
        signal: controller.signal,
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        lastTtsError = `Máy chủ /api/tts trả về định dạng không hợp lệ (HTTP ${res.status}).`;
        return null;
      }

      const data = (await res.json()) as {
        audioBase64?: string;
        error?: string;
      };

      if (!res.ok) {
        lastTtsError =
          data?.error || `Không thể tạo giọng đọc AI (HTTP ${res.status}).`;
        return null;
      }

      if (!data.audioBase64) {
        lastTtsError = 'Không nhận được dữ liệu âm thanh từ dịch vụ giọng đọc AI.';
        return null;
      }

      lastTtsError = null;
      if (clientAudioCache.size >= 80) {
        const oldest = clientAudioCache.keys().next().value;
        if (oldest) clientAudioCache.delete(oldest);
      }
      clientAudioCache.set(key, data.audioBase64);
      return data.audioBase64;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        lastTtsError = 'Kết nối tới máy chủ tạo giọng đọc AI bị quá thời gian.';
      } else {
        lastTtsError = 'Không thể kết nối tới máy chủ /api/tts để tạo giọng đọc AI.';
      }
      return null;
    } finally {
      window.clearTimeout(timeoutId);
      inflightPrefetch.delete(key);
    }
  })();

  inflightPrefetch.set(key, promise);
  return promise;
}

/**
 * Prefetch Southern Vietnamese TTS audio while the wheel is spinning so
 * playback is instantaneous the moment the wheel lands.
 */
export function prefetchVietnameseVoice(
  names: string[],
  region: VoiceRegion = 'southern',
  gender: VoiceGender = 'female'
): void {
  if (names.length === 0) return;
  void fetchTtsAudioBase64(names, region, gender);
}

/**
 * Play base64 WAV audio via unlocked Web AudioContext (most reliable across
 * delayed callbacks and mobile Safari), falling back cleanly to Blob HTMLAudioElement.
 */
async function playWavBase64(base64Audio: string): Promise<boolean> {
  const bytes = base64ToUint8Array(base64Audio);
  const ctx = getAudioContext();

  if (ctx) {
    try {
      if (ctx.state === 'suspended') {
        await Promise.race([
          ctx.resume().catch(() => {}),
          new Promise<void>((resolve) => window.setTimeout(resolve, 250)),
        ]);
      }

      if (ctx.state === 'running') {
        const copyBuffer = bytes.slice().buffer;
        const audioBuffer = await ctx.decodeAudioData(copyBuffer);
        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(ctx.destination);
        activeBufferSource = source;
        source.onended = () => {
          if (activeBufferSource === source) {
            activeBufferSource = null;
          }
        };
        source.start(0);
        return true;
      }
    } catch {
      // Fall through to HTMLAudioElement with Blob URL
    }
  }

  try {
    const blob = new Blob([bytes], { type: 'audio/wav' });
    const objectUrl = URL.createObjectURL(blob);
    activeObjectUrl = objectUrl;
    const audio = new Audio(objectUrl);
    activeHtmlAudio = audio;
    const cleanup = () => {
      if (activeHtmlAudio === audio) {
        activeHtmlAudio = null;
      }
      if (activeObjectUrl === objectUrl) {
        activeObjectUrl = null;
      }
      URL.revokeObjectURL(objectUrl);
    };
    audio.onended = cleanup;
    audio.onerror = cleanup;
    await audio.play();
    return true;
  } catch {
    if (activeObjectUrl) {
      URL.revokeObjectURL(activeObjectUrl);
      activeObjectUrl = null;
    }
    return false;
  }
}

/**
 * Wait briefly for browser SpeechSynthesis voices to populate (fixes Chrome
 * returning empty array on first call) and pick best Vietnamese voice.
 */
function getBrowserVietnameseVoice(
  region: VoiceRegion
): Promise<SpeechSynthesisVoice | null> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve(null);
      return;
    }

    const selectBest = (voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null => {
      const viVoices = voices.filter(
        (v) =>
          v.lang.toLowerCase().startsWith('vi') ||
          v.name.toLowerCase().includes('vietnam') ||
          v.name.toLowerCase().includes('tiếng việt')
      );
      if (viVoices.length === 0) return null;

      if (region === 'southern') {
        const southernHint = viVoices.find((v) => {
          const n = v.name.toLowerCase();
          return (
            n.includes('linh') ||
            n.includes('mai') ||
            n.includes('chi') ||
            n.includes('south') ||
            n.includes('nam') ||
            n.includes('hoaimy')
          );
        });
        if (southernHint) return southernHint;
      }
      return viVoices[0];
    };

    const immediate = window.speechSynthesis.getVoices();
    if (immediate.length > 0) {
      resolve(selectBest(immediate));
      return;
    }

    let settled = false;
    const onVoicesChanged = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener('voiceschanged', onVoicesChanged);
      resolve(selectBest(window.speechSynthesis.getVoices()));
    };

    window.speechSynthesis.addEventListener('voiceschanged', onVoicesChanged);
    setTimeout(() => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener('voiceschanged', onVoicesChanged);
      resolve(selectBest(window.speechSynthesis.getVoices()));
    }, 350);
  });
}

async function speakWithBrowserFallback(
  names: string[],
  region: VoiceRegion,
  requestId: number
): Promise<boolean> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false;
  }

  try {
    const voice = await getBrowserVietnameseVoice(region);
    if (requestId !== speakRequestSeq) return false;

    const text =
      names.length === 1
        ? `Chúc mừng bạn ${names[0]}`
        : `Chúc mừng các bạn: ${names.slice(0, 6).join(', ')}${
            names.length > 6 ? ` và ${names.length - 6} bạn khác` : ''
          }`;

    window.speechSynthesis.cancel();
    // Chrome bug workaround: brief delay after cancel() before speak()
    await new Promise((r) => setTimeout(r, 60));
    if (requestId !== speakRequestSeq) return false;

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'vi-VN';
    utterance.rate = 0.95;
    utterance.pitch = region === 'southern' ? 1.04 : 1.0;
    if (voice) {
      utterance.voice = voice;
    }

    // Keep strong reference until finished to prevent Chrome GC mid-utterance
    activeUtterance = utterance;
    utterance.onend = () => {
      if (activeUtterance === utterance) activeUtterance = null;
    };
    utterance.onerror = () => {
      if (activeUtterance === utterance) activeUtterance = null;
    };

    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

/**
 * Read selected student name(s) using Southern Vietnamese AI TTS (/api/tts),
 * falling back cleanly to fixed browser Speech Synthesis if unavailable.
 */
export async function speakVietnameseWinner(
  names: string[],
  region: VoiceRegion = 'southern',
  gender: VoiceGender = 'female'
): Promise<'ai' | 'browser' | 'none'> {
  if (names.length === 0) return 'none';

  stopSpeech();
  const requestId = ++speakRequestSeq;

  const base64Audio = await fetchTtsAudioBase64(names, region, gender);
  if (requestId !== speakRequestSeq) return 'none';

  if (base64Audio) {
    const played = await playWavBase64(base64Audio);
    if (played) return 'ai';
  }

  const spokeFallback = await speakWithBrowserFallback(names, region, requestId);
  return spokeFallback ? 'browser' : 'none';
}

export function stopSpeech(): void {
  speakRequestSeq++;

  if (activeBufferSource) {
    try {
      activeBufferSource.stop();
      activeBufferSource.disconnect();
    } catch {
      // Ignore
    }
    activeBufferSource = null;
  }

  if (activeHtmlAudio) {
    try {
      activeHtmlAudio.pause();
      activeHtmlAudio.src = '';
    } catch {
      // Ignore
    }
    activeHtmlAudio = null;
  }

  if (activeObjectUrl) {
    try {
      URL.revokeObjectURL(activeObjectUrl);
    } catch {
      // Ignore
    }
    activeObjectUrl = null;
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
  activeUtterance = null;
}

/**
 * Trigger celebratory fireworks, stars, and confetti bursts.
 */
export function triggerFireworksCelebration(): void {
  try {
    const colors = ['#2563EB', '#7C3AED', '#F59E0B', '#F97316', '#FACC15', '#10B981'];

    confetti({
      particleCount: 80,
      spread: 75,
      origin: { y: 0.58 },
      colors,
      shapes: ['star', 'circle', 'square'],
    });

    setTimeout(() => {
      confetti({
        particleCount: 45,
        angle: 60,
        spread: 55,
        origin: { x: 0.12, y: 0.65 },
        colors,
      });
      confetti({
        particleCount: 45,
        angle: 120,
        spread: 55,
        origin: { x: 0.88, y: 0.65 },
        colors,
      });
    }, 220);
  } catch {
    // Ignore confetti errors
  }
}
