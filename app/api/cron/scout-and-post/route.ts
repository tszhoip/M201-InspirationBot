import { NextRequest, NextResponse } from "next/server";
import { getTotalPostCount, getWeeklyPostCount, imageUrlExists, insertPost } from "@/lib/db";
import { getSourceConfig } from "@/lib/source-config";
import { fetchLatestImages } from "@/lib/arena";
import { evaluateAestheticMatch, generateDesignTags, getVisionConfig } from "@/lib/vision";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BOOTSTRAP_TARGET = 50;
const WEEKLY_QUOTA = 7;
const MAX_INSERTS_PER_RUN = 5;

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const visionConfig = getVisionConfig();

  const [totalCount, weeklyCount] = await Promise.all([getTotalPostCount(), getWeeklyPostCount()]);
  const bootstrapping = totalCount < BOOTSTRAP_TARGET;

  if (!bootstrapping && weeklyCount >= WEEKLY_QUOTA) {
    return NextResponse.json({
      status: "skipped",
      reason: "weekly_quota_reached",
      weeklyCount,
      visionProvider: visionConfig.provider,
      visionModel: visionConfig.model,
    });
  }

  const sourceConfig = await getSourceConfig();
  const candidates = await fetchLatestImages(sourceConfig);

  const remainingQuota = bootstrapping ? MAX_INSERTS_PER_RUN : WEEKLY_QUOTA - weeklyCount;
  const insertCap = Math.min(MAX_INSERTS_PER_RUN, remainingQuota);

  let inserted = 0;
  let evaluated = 0;
  let rejected = 0;
  let skippedDuplicates = 0;

  for (const candidate of candidates) {
    if (inserted >= insertCap) break;

    if (await imageUrlExists(candidate.imageUrl)) {
      skippedDuplicates++;
      continue;
    }

    evaluated++;
    const { matches } = await evaluateAestheticMatch(candidate.imageUrl);
    if (!matches) {
      rejected++;
      continue;
    }

    const tags = await generateDesignTags(candidate.imageUrl);

    await insertPost({
      imageUrl: candidate.imageUrl,
      localArchivePath: null,
      sourceLink: candidate.sourceLink,
      tags,
    });

    inserted++;
  }

  return NextResponse.json({
    status: "ok",
    bootstrapping,
    totalCount: totalCount + inserted,
    weeklyCount: weeklyCount + inserted,
    candidatesFetched: candidates.length,
    evaluated,
    rejected,
    skippedDuplicates,
    inserted,
    visionProvider: visionConfig.provider,
    visionModel: visionConfig.model,
  });
}
