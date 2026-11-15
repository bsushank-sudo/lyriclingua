/**
 * One study run of a song. `lines` holds the FULL lyric sheet so the session
 * can continue chunk by chunk ("mark as done & next lines") until the whole
 * song is finished. `linesPerSession` is the chunk size the learner chose.
 */
export interface LearningSession {
  track: { id: string; trackName: string; artistName: string };
  lines: { timeMs: number | null; text: string }[];
  linesPerSession: number;
  startIndex: number;
}

export type MainView = "learn" | "cards" | "log";
