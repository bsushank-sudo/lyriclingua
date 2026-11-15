// Shared voice-selection logic for the device-native pronunciation layer.
// Client-side only (never imported from server code).

export interface DeviceVoice {
  voiceUri: string;
  name: string;
  lang: string; // BCP-47, e.g. "it-IT"
  raw?: SpeechSynthesisVoice;
}

// Internal language codes -> BCP-47 locales to look for, best first.
const BCP47: Record<string, string[]> = {
  en: ["en-US", "en-GB", "en-AU", "en-IN", "en"],
  it: ["it-IT", "it-CH", "it"],
  es: ["es-ES", "es-MX", "es-US", "es-AR", "es"],
  fr: ["fr-FR", "fr-CA", "fr"],
  de: ["de-DE", "de-AT", "de-CH", "de"],
  pt: ["pt-BR", "pt-PT", "pt"],
  ja: ["ja-JP", "ja"],
  ko: ["ko-KR", "ko"],
  hi: ["hi-IN", "hi"],
};

// Higher-quality voice name markers (Chrome network voices, Microsoft
// Natural/Online voices, macOS Enhanced/Premium voices).
const PREMIUM = /(google|microsoft|natural|premium|enhanced|neural|online|siri)/i;

function byQuality(a: DeviceVoice, b: DeviceVoice): number {
  const pa = PREMIUM.test(a.name) ? 1 : 0;
  const pb = PREMIUM.test(b.name) ? 1 : 0;
  return pb - pa || a.name.length - b.name.length;
}

function targetsFor(lang: string): string[] {
  const codes = BCP47[lang] ?? [lang];
  return codes.map((c) => c.toLowerCase());
}

/** All device voices that can pronounce `lang`, best quality first. */
export function voicesForLang(lang: string, voices: DeviceVoice[]): DeviceVoice[] {
  const targets = targetsFor(lang);
  const matches = voices.filter((v) => {
    const l = v.lang.toLowerCase();
    return targets.some((t) => l === t || l.startsWith(`${t}-`));
  });
  return matches.sort(byQuality);
}

/** Preferred voice if valid for the language, else the best available. */
export function pickDeviceVoice(
  lang: string,
  voices: DeviceVoice[],
  preferredUri: string | null,
): DeviceVoice | null {
  const forLang = voicesForLang(lang, voices);
  if (forLang.length === 0) return null;
  if (preferredUri) {
    const pref = forLang.find((v) => v.voiceUri === preferredUri);
    if (pref) return pref;
  }
  return forLang[0];
}
