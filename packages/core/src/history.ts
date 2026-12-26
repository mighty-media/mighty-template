/**
 * Append-only document history.
 *
 * Why versions instead of mutable rows: two offline devices can never overwrite each other,
 * every state stays restorable, and syncing is just "exchange the rows the other side lacks".
 */
export interface Version {
  /** Client generated UUID. Makes every push idempotent. */
  readonly id: string;
  readonly documentId: string;
  readonly kind: string;
  /** The version this one was edited from. `null` for the first version. */
  readonly parentId: string | null;
  /** A second parent, set when this version settles a conflict. */
  readonly mergeParentId: string | null;
  /** Empty while nobody is signed in. */
  readonly ownerId: string;
  /** JSON encoded document body. */
  readonly content: string;
  /** Deletion is a version too, so it syncs and can be undone. */
  readonly deleted: boolean;
  readonly deviceId: string;
  /** Milliseconds since the epoch, taken from the writing device. */
  readonly createdAt: number;
}

/** Newest first. The id breaks ties so that all devices pick the same winner. */
export function compareVersions(a: Version, b: Version): number {
  return b.createdAt - a.createdAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}

/** Versions that nothing was built on. More than one means two devices edited concurrently. */
export function heads(versions: readonly Version[]): Version[] {
  const parents = new Set(versions.flatMap((v) => [v.parentId, v.mergeParentId]));
  return versions.filter((v) => !parents.has(v.id)).sort(compareVersions);
}

export interface DocumentState {
  readonly current: Version;
  /** Concurrent versions that lost. They stay in the history. */
  readonly conflicts: readonly Version[];
}

export function resolveDocument(versions: readonly Version[]): DocumentState | null {
  const [current, ...conflicts] = heads(versions);
  return current ? { current, conflicts } : null;
}
