/* Feedback from Players (CONTEXT.md: Feedback). Sent even when statistics are opted out. */
import type { FeedbackInput, FeedbackSource } from '../net/apiTypes';
import { isApiConfigured, postFeedback } from '../net/api';
import { APP_VERSION, getDeviceKind, getPlayerId, track } from './analytics';

const RATED_STAGES_KEY = 'sqour_feedback_rated_stages';
const LAST_STAGE_KEY = 'sqour_last_stage';
export const FEEDBACK_COMMENT_MAX = 500;

export async function submitFeedback(
  rating: number,
  source: FeedbackSource,
  stageId?: number | null,
  comment?: string
): Promise<boolean> {
  if (!isApiConfigured()) return false;
  const r = Math.max(1, Math.min(5, Math.round(rating))) as FeedbackInput['rating'];
  const text = comment?.trim().slice(0, FEEDBACK_COMMENT_MAX);
  const input: FeedbackInput = {
    playerId: getPlayerId(),
    rating: r,
    source,
    device: getDeviceKind(),
    appVersion: APP_VERSION,
  };
  if (text) input.comment = text;
  if (stageId != null) input.stageId = stageId;
  const res = await postFeedback(input);
  return res.ok;
}

function readRated(): number[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(RATED_STAGES_KEY) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((n): n is number => typeof n === 'number') : [];
  } catch {
    return [];
  }
}

/** The after-win rating is offered at most once per Stage, ever. */
export function shouldOfferStageRating(stageId: number): boolean {
  return isApiConfigured() && !readRated().includes(stageId);
}

export function markStageRatingOffered(stageId: number): void {
  const rated = readRated();
  if (rated.includes(stageId)) return;
  rated.push(stageId);
  try {
    window.localStorage.setItem(RATED_STAGES_KEY, JSON.stringify(rated));
  } catch {
    // Ignore
  }
  track('feedback_prompt_shown', stageId);
}

export function rememberLastStage(stageId: number): void {
  try {
    window.localStorage.setItem(LAST_STAGE_KEY, String(stageId));
  } catch {
    // Ignore
  }
}

export function getLastStage(): number | null {
  try {
    const n = Number(window.localStorage.getItem(LAST_STAGE_KEY));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}
