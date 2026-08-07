// lib/sarvam.ts — thin wrapper around Sarvam AI speech-to-text (Saarika).
//
// We use the transcription endpoint (same language in, same language out) so a
// spoken reflection stays in the breather's own words — not translated.
// Docs: https://docs.sarvam.ai/api-reference-docs/speech-to-text/transcribe

const SARVAM_STT_URL = "https://api.sarvam.ai/speech-to-text";
// saaras:v3 + mode "codemix" is built for natural Hinglish (mixing Hindi &
// English mid-sentence). Flip SARVAM_STT_MODE to "translit" for all-Roman
// output, or "transcribe" for plain same-language transcription.
const DEFAULT_MODEL = "saaras:v3";
const DEFAULT_MODE = "codemix";

function extensionFor(mimeType: string): string {
  const t = (mimeType || "").toLowerCase();
  if (t.includes("mp4") || t.includes("m4a") || t.includes("aac")) return "m4a";
  if (t.includes("wav")) return "wav";
  if (t.includes("ogg")) return "ogg";
  if (t.includes("mpeg") || t.includes("mp3")) return "mp3";
  return "webm";
}

/**
 * Transcribe a short audio clip. `languageCode` "unknown" lets Sarvam
 * auto-detect the spoken language. Returns the plain transcript (may be "").
 */
export async function transcribeAudio(
  audio: Buffer,
  mimeType: string,
  languageCode = "unknown"
): Promise<string> {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    throw new Error("SARVAM_API_KEY is not configured.");
  }

  const model = process.env.SARVAM_STT_MODEL || DEFAULT_MODEL;
  const mode = process.env.SARVAM_STT_MODE || DEFAULT_MODE;
  // Sarvam exact-matches the MIME type, and MediaRecorder emits
  // "audio/webm;codecs=opus" — strip the codecs parameter to the base type.
  const type = (mimeType || "audio/webm").split(";")[0].trim();

  const form = new FormData();
  form.append(
    "file",
    new Blob([audio as unknown as BlobPart], { type }),
    `reflection.${extensionFor(type)}`
  );
  form.append("model", model);
  // `mode` is a saaras-model feature (codemix / translit / transcribe / …).
  if (mode && model.startsWith("saaras")) form.append("mode", mode);
  if (languageCode) form.append("language_code", languageCode);

  const response = await fetch(SARVAM_STT_URL, {
    method: "POST",
    headers: { "api-subscription-key": apiKey },
    body: form as any,
  });

  const data: any = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      data?.error?.message ||
      data?.message ||
      `Sarvam transcription failed (${response.status}).`;
    throw new Error(message);
  }

  return String(data?.transcript || "").trim();
}
