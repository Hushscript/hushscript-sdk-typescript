import type { Utterance } from "../transcript.ts";
import { wrapIntoCues } from "./captionLines.ts";

/** One subtitle cue; `speaker` is the raw label and `speakerName` its display form. */
export interface Cue {
  startMs: number;
  endMs: number;
  speaker: string;
  speakerName: string;
  text: string;
}

const MAX_LINES = 2;
export const MAX_CUE_MS = 7000;

/** One cue per utterance (`captions: false`). */
export function utteranceCues(utterances: readonly Utterance[]): Cue[] {
  return utterances.map((u) => ({
    startMs: u.startMs,
    endMs: u.endMs,
    speaker: u.speaker,
    speakerName: u.speakerName,
    text: u.text,
  }));
}

/**
 * Re-slices utterances into readable cues: lines wrapped for the text's script, two lines to a
 * cue, the utterance span split by character share, and every cue, the last of an utterance
 * included, capped at 7000 ms (R38: the last cue ends at its utterance's end only when that is within the cap).
 */
export function segmentCaptions(utterances: readonly Utterance[]): Cue[] {
  const textChars = (cue: string): number => cue.replaceAll("\n", " ").length;
  const out: Cue[] = [];
  for (const u of utterances) {
    const span = Math.max(0, u.endMs - u.startMs);
    const chunks = wrapIntoCues(u.text, span, { maxLines: MAX_LINES, maxCueMs: MAX_CUE_MS });
    const totalChars = chunks.reduce((sum, chunk) => sum + textChars(chunk), 0) || 1;
    let accChars = 0;
    chunks.forEach((text, index) => {
      // Positions come from the cumulative character share, not from the previous cue's capped end,
      // so the cap never shifts later cues.
      const startMs = u.startMs + Math.round((span * accChars) / totalChars);
      accChars += Math.max(1, textChars(text));
      let endMs =
        index === chunks.length - 1
          ? u.endMs
          : u.startMs + Math.round((span * accChars) / totalChars);
      if (endMs - startMs > MAX_CUE_MS) endMs = startMs + MAX_CUE_MS;
      if (endMs < startMs) endMs = startMs;
      out.push({ startMs, endMs, speaker: u.speaker, speakerName: u.speakerName, text });
    });
  }
  return out;
}
