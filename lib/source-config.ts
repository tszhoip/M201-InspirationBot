import { getConfigValue } from "./db";

export type SourceType = "arena" | "rss";

export interface SourceConfig {
  type: SourceType;
  /** Are.na channel slug, or full RSS feed URL depending on `type`. */
  target: string;
}

const CONFIG_KEY_TYPE = "scout_source_type";
const CONFIG_KEY_TARGET = "scout_source_target";

/**
 * Resolves the active source dynamically: DB `bot_config` row wins,
 * falling back to env vars so the source can be changed without a deploy.
 */
export async function getSourceConfig(): Promise<SourceConfig> {
  const [dbType, dbTarget] = await Promise.all([
    getConfigValue(CONFIG_KEY_TYPE),
    getConfigValue(CONFIG_KEY_TARGET),
  ]);

  const type = (dbType ?? process.env.SCOUT_SOURCE_TYPE ?? "arena") as SourceType;
  const target = dbTarget ?? process.env.SCOUT_SOURCE_TARGET;

  if (!target) {
    throw new Error(
      "No source configured: set SCOUT_SOURCE_TARGET env var or bot_config.scout_source_target row"
    );
  }

  return { type, target };
}
