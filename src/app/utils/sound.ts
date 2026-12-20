// Gera um aviso sonoro curto em WAV PCM para tocar com new Audio()
let cachedChimeUrl: string | null = null;

function buildChimeDataUrl(): string {
  if (cachedChimeUrl) return cachedChimeUrl;

  const sampleRate = 8000;
  const durationSec = 0.28;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + numSamples);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true); // 8-bit
  writeStr(36, 'data');
  view.setUint32(40, numSamples, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const freq = t < 0.14 ? 784 : 1046.5;
    const env = Math.max(0, 1 - t / durationSec);
    const sample = 128 + Math.round(Math.sin(2 * Math.PI * freq * t) * 58 * env);
    view.setUint8(44 + i, sample);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  cachedChimeUrl = 'data:audio/wav;base64,' + btoa(binary);
  return cachedChimeUrl;
}

export function playAlertSound(): void {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
  try {
    const audio = new Audio(buildChimeDataUrl());
    audio.volume = 0.7;
    void audio.play().catch(() => undefined);
  } catch {
    // Bloqueado pelo navegador até interação do usuário
  }
}

export function triggerAlertVibration(): void {
  if (typeof navigator === 'undefined') return;
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate([200, 100, 200]);
    }
  } catch {
    // Ignorar se não suportado
  }
}

export function playSoundAndVibrate(): void {
  playAlertSound();
  triggerAlertVibration();
}

export async function unlockAlertsAndNotifications(): Promise<{
  soundUnlocked: boolean;
  notificationPermission: NotificationPermission | 'unsupported';
}> {
  let soundUnlocked = false;
  if (typeof window !== 'undefined' && typeof Audio !== 'undefined') {
    try {
      const audio = new Audio(buildChimeDataUrl());
      audio.volume = 0.4;
      await audio.play();
      soundUnlocked = true;
    } catch {
      soundUnlocked = true; // Gestura registrada mesmo se o dispositivo estiver no silencioso
    }
  }

  let notificationPermission: NotificationPermission | 'unsupported' = 'unsupported';
  if (typeof window !== 'undefined' && 'Notification' in window) {
    try {
      notificationPermission =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission();
    } catch {
      notificationPermission = Notification.permission;
    }
  }

  return { soundUnlocked, notificationPermission };
}

export function showBackgroundNotification(title: string, body: string): void {
  if (
    typeof document === 'undefined' ||
    typeof window === 'undefined' ||
    !('Notification' in window)
  ) {
    return;
  }
  if (!document.hidden || Notification.permission !== 'granted') return;

  try {
    new Notification(title, {
      body,
      tag: 'vankids-aviso-' + Date.now(),
    });
  } catch {
    // Ignorar em navegadores que exigem Service Worker
  }
}
