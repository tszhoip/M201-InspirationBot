import Anthropic from "@anthropic-ai/sdk";

export type VisionProvider = "anthropic" | "openai" | "google";

export interface VisionConfig {
  provider: VisionProvider;
  model: string;
}

export interface EvaluationResult {
  matches: boolean;
  reason: string;
}

const DEFAULT_MODELS: Record<VisionProvider, string> = {
  anthropic: "claude-3-5-haiku-20241022",
  openai: "gpt-4o-mini",
  google: "gemini-2.5-flash",
};

const AESTHETIC_PROMPT = `You are a strict visual curator. Evaluate whether this image matches ALL of the following criteria:
- High-end, minimalist technical visual system
- Custom typography OR industrial/aerospace markings (stenciled numerals, spec-sheet callouts, schematic linework, etc.)

Reject anything generic, cluttered, low-production-value, or purely photographic with no typographic/technical system.
Respond only with the requested structured output.`;

const TAG_PROMPT = `Generate 3-5 highly accurate, lowercase, kebab-case design tags describing this image's visual system
(e.g. "typography", "minimalist", "industrial-marking", "schematic", "grid-system").
Respond only with the requested structured output.`;

export function getVisionConfig(): VisionConfig {
  const provider = (process.env.VISION_PROVIDER as VisionProvider) || "anthropic";
  if (!DEFAULT_MODELS[provider]) {
    throw new Error(`Unsupported VISION_PROVIDER: ${provider}`);
  }
  const model = process.env.VISION_MODEL || DEFAULT_MODELS[provider];
  return { provider, model };
}

async function fetchImageAsBase64(imageUrl: string): Promise<{ data: string; mediaType: string }> {
  const res = await fetch(imageUrl);
  if (!res.ok) throw new Error(`Failed to fetch image ${imageUrl}: ${res.status}`);
  const mediaType = res.headers.get("content-type") ?? "image/jpeg";
  const buffer = Buffer.from(await res.arrayBuffer());
  return { data: buffer.toString("base64"), mediaType };
}

function assertEvaluationShape(value: unknown): EvaluationResult {
  const v = value as Partial<EvaluationResult> | null;
  if (v && typeof v.matches === "boolean") {
    return { matches: v.matches, reason: typeof v.reason === "string" ? v.reason : "" };
  }
  throw new Error("Vision provider returned an invalid evaluation shape");
}

function assertTagsShape(value: unknown): string[] {
  const tags = Array.isArray(value) ? value : (value as { tags?: unknown } | null)?.tags;
  if (Array.isArray(tags) && tags.every((t) => typeof t === "string")) return tags;
  throw new Error("Vision provider returned an invalid tags shape");
}

export async function evaluateAestheticMatch(imageUrl: string): Promise<EvaluationResult> {
  const config = getVisionConfig();
  const { data, mediaType } = await fetchImageAsBase64(imageUrl);
  const raw = await routeVisionCall(config, data, mediaType, {
    prompt: AESTHETIC_PROMPT,
    toolName: "submit_evaluation",
    openAiSchema: {
      type: "object",
      properties: { matches: { type: "boolean" }, reason: { type: "string" } },
      required: ["matches", "reason"],
    },
    googleSchema: {
      type: "OBJECT",
      properties: { matches: { type: "BOOLEAN" }, reason: { type: "STRING" } },
      required: ["matches", "reason"],
    },
  });
  return assertEvaluationShape(raw);
}

export async function generateDesignTags(imageUrl: string): Promise<string[]> {
  const config = getVisionConfig();
  const { data, mediaType } = await fetchImageAsBase64(imageUrl);
  const raw = await routeVisionCall(config, data, mediaType, {
    prompt: TAG_PROMPT,
    toolName: "submit_tags",
    openAiSchema: {
      type: "object",
      properties: {
        tags: { type: "array", items: { type: "string" }, minItems: 3, maxItems: 5 },
      },
      required: ["tags"],
    },
    googleSchema: {
      type: "OBJECT",
      properties: {
        tags: { type: "ARRAY", items: { type: "STRING" }, minItems: 3, maxItems: 5 },
      },
      required: ["tags"],
    },
  });
  return assertTagsShape(raw);
}

interface RoutedCallSpec {
  prompt: string;
  toolName: string;
  openAiSchema: Record<string, unknown>;
  googleSchema: Record<string, unknown>;
}

async function routeVisionCall(
  config: VisionConfig,
  data: string,
  mediaType: string,
  spec: RoutedCallSpec
): Promise<unknown> {
  switch (config.provider) {
    case "anthropic":
      return callAnthropic(config.model, data, mediaType, spec);
    case "openai":
      return callOpenAI(config.model, data, mediaType, spec);
    case "google":
      return callGoogle(config.model, data, mediaType, spec);
    default:
      throw new Error(`Unsupported VISION_PROVIDER: ${config.provider}`);
  }
}

const anthropicClient = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

async function callAnthropic(
  model: string,
  data: string,
  mediaType: string,
  spec: RoutedCallSpec
): Promise<unknown> {
  const message = await anthropicClient.messages.create({
    model,
    max_tokens: 256,
    tools: [
      {
        name: spec.toolName,
        description: `Submit the ${spec.toolName.replace("submit_", "")}`,
        input_schema: spec.openAiSchema as Anthropic.Tool.InputSchema,
      },
    ],
    tool_choice: { type: "tool", name: spec.toolName },
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType as any, data } },
          { type: "text", text: spec.prompt },
        ],
      },
    ],
  });

  const toolUse = message.content.find((block) => block.type === "tool_use");
  if (!toolUse || toolUse.type !== "tool_use") throw new Error("Anthropic response returned no tool_use block");
  return toolUse.input;
}

async function callOpenAI(model: string, data: string, mediaType: string, spec: RoutedCallSpec): Promise<unknown> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: spec.prompt },
            { type: "image_url", image_url: { url: `data:${mediaType};base64,${data}` } },
          ],
        },
      ],
      tools: [{ type: "function", function: { name: spec.toolName, parameters: spec.openAiSchema } }],
      tool_choice: { type: "function", function: { name: spec.toolName } },
    }),
  });

  if (!res.ok) throw new Error(`OpenAI vision request failed: ${res.status} ${res.statusText}`);
  const json = await res.json();
  const call = json.choices?.[0]?.message?.tool_calls?.[0];
  if (!call) throw new Error("OpenAI response missing tool_calls");
  return JSON.parse(call.function.arguments);
}

async function callGoogle(model: string, data: string, mediaType: string, spec: RoutedCallSpec): Promise<unknown> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GOOGLE_API_KEY}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [{ text: spec.prompt }, { inline_data: { mime_type: mediaType, data } }],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: spec.googleSchema,
      },
    }),
  });

  if (!res.ok) throw new Error(`Gemini vision request failed: ${res.status} ${res.statusText}`);
  const json = await res.json();
  const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Gemini response missing content");
  return JSON.parse(text);
}
