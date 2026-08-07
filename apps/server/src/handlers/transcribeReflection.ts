import { corsHeaders } from "../utils";
import { transcribeAudio } from "../lib/sarvam";

const MAX_AUDIO_BYTES = 8 * 1024 * 1024; // ~8MB — a short clip is far smaller

function jsonResponse(statusCode: number, body: unknown) {
  return {
    statusCode,
    headers: corsHeaders,
    body: JSON.stringify(body),
  };
}

export const handler = async (event: any) => {
  if (event.httpMethod === "OPTIONS") {
    return jsonResponse(204, {});
  }

  try {
    const body = JSON.parse(event.body || "{}");
    const { audio, mimeType, language } = body;

    if (!audio || typeof audio !== "string") {
      return jsonResponse(400, { error: "No audio provided." });
    }

    // Accept a raw base64 string or a data URL ("data:audio/webm;base64,....").
    const base64 = audio.includes(",") ? audio.slice(audio.indexOf(",") + 1) : audio;
    const buffer = Buffer.from(base64, "base64");

    if (buffer.length === 0) {
      return jsonResponse(400, { error: "Audio was empty." });
    }
    if (buffer.length > MAX_AUDIO_BYTES) {
      return jsonResponse(413, {
        error: "That clip is a bit long — try keeping it under ~30 seconds.",
      });
    }

    const transcript = await transcribeAudio(
      buffer,
      typeof mimeType === "string" ? mimeType : "audio/webm",
      typeof language === "string" ? language : "unknown"
    );

    return jsonResponse(200, { text: transcript });
  } catch (err: any) {
    console.error("transcribeReflection error:", err);
    return jsonResponse(500, { error: "Failed to transcribe audio." });
  }
};
