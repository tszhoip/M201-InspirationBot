import { sql } from "@vercel/postgres";

export interface PostRecord {
  id: string;
  image_url: string;
  local_archive_path: string | null;
  source_link: string;
  tags: string[];
  created_at: string;
}

export async function getTotalPostCount(): Promise<number> {
  const { rows } = await sql<{ count: string }>`
    SELECT COUNT(*)::text AS count FROM posts
  `;
  return Number(rows[0].count);
}

export async function getWeeklyPostCount(): Promise<number> {
  const { rows } = await sql<{ count: string }>`
    SELECT COUNT(*)::text AS count
    FROM posts
    WHERE created_at >= NOW() - INTERVAL '7 days'
  `;
  return Number(rows[0].count);
}

export async function imageUrlExists(imageUrl: string): Promise<boolean> {
  const { rows } = await sql<{ exists: boolean }>`
    SELECT EXISTS(SELECT 1 FROM posts WHERE image_url = ${imageUrl}) AS exists
  `;
  return rows[0].exists;
}

function toPostgresTextArrayLiteral(values: string[]): string {
  const escaped = values.map((v) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`);
  return `{${escaped.join(",")}}`;
}

export async function insertPost(post: {
  imageUrl: string;
  localArchivePath: string | null;
  sourceLink: string;
  tags: string[];
}): Promise<void> {
  const tagsLiteral = toPostgresTextArrayLiteral(post.tags);
  await sql`
    INSERT INTO posts (id, image_url, local_archive_path, source_link, tags, created_at)
    VALUES (gen_random_uuid(), ${post.imageUrl}, ${post.localArchivePath}, ${post.sourceLink}, ${tagsLiteral}::text[], NOW())
    ON CONFLICT (image_url) DO NOTHING
  `;
}

export async function getConfigValue(key: string): Promise<string | null> {
  const { rows } = await sql<{ value: string }>`
    SELECT value FROM bot_config WHERE key = ${key} LIMIT 1
  `;
  return rows[0]?.value ?? null;
}
