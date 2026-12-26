/**
 * What a user tells the app about themselves, synced between their devices. It is also the
 * smallest example of a kind of data: a type, `encode` and `decode`.
 */
export interface Profile {
  /** How the app addresses the user. */
  readonly name: string;
}

export const PROFILE_KIND = "profile";
/** One profile per user: every device writes to the same document. */
export const PROFILE_ID = "profile";
export const MAX_NAME_LENGTH = 80;

export function encodeProfile(profile: Profile): string {
  if (profile.name.length > MAX_NAME_LENGTH) {
    throw new RangeError(`A name is limited to ${MAX_NAME_LENGTH} characters`);
  }
  return JSON.stringify({ name: profile.name });
}

/** Tolerant on purpose: synced rows may come from an older or newer app version. */
export function decodeProfile(content: string): Profile {
  let raw: { name?: unknown } = {};
  try {
    raw = JSON.parse(content) ?? {};
  } catch {
    // Unreadable content reads as an empty profile; the raw version stays in history.
  }
  return { name: typeof raw.name === "string" ? raw.name : "" };
}
