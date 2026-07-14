import Parser from "rss-parser";
import type { SourceConfig } from "./source-config";

export interface ScoutedImage {
  imageUrl: string;
  sourceLink: string;
}

const rssParser = new Parser();

export async function fetchLatestImages(config: SourceConfig): Promise<ScoutedImage[]> {
  return config.type === "arena" ? fetchFromArenaChannel(config.target) : fetchFromRss(config.target);
}

async function fetchFromArenaChannel(slug: string): Promise<ScoutedImage[]> {
  const res = await fetch(
    `https://api.are.na/v2/channels/${encodeURIComponent(slug)}/contents?per=50&sort=created_at&direction=desc`,
    { headers: { Accept: "application/json" } }
  );

  if (!res.ok) {
    throw new Error(`Are.na API request failed: ${res.status} ${res.statusText}`);
  }

  const data = (await res.json()) as {
    contents: Array<{
      id: number;
      class: string;
      image?: { original?: { url?: string }; display?: { url?: string } };
      source?: { url?: string };
    }>;
  };

  return (data.contents ?? [])
    .filter((block) => block.class === "Image" && (block.image?.original?.url || block.image?.display?.url))
    .map((block) => ({
      imageUrl: (block.image!.original?.url ?? block.image!.display?.url)!,
      sourceLink: block.source?.url ?? `https://www.are.na/block/${block.id}`,
    }));
}

async function fetchFromRss(feedUrl: string): Promise<ScoutedImage[]> {
  const feed = await rssParser.parseURL(feedUrl);

  return (feed.items ?? [])
    .map((item) => {
      const enclosureUrl = item.enclosure?.url;
      const contentImageMatch = item.content?.match(/<img[^>]+src="([^">]+)"/i);
      const imageUrl = enclosureUrl ?? contentImageMatch?.[1];
      return imageUrl ? { imageUrl, sourceLink: item.link ?? feedUrl } : null;
    })
    .filter((entry): entry is ScoutedImage => entry !== null);
}
