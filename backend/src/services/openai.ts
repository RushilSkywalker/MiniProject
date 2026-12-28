import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { AppError } from "../errors.js";
export type UsageObserver = (usage: {
  stage: string;
  input: number;
  output: number;
  cached: number;
  model: string;
}) => void;
export function createOpenAI(apiKey: string) {
  return new OpenAI({
    apiKey,
    baseURL: "https://api.openai.com/v1",
    timeout: 30000,
    maxRetries: 0,
  });
}
export async function structuredRequest<T extends z.ZodType>(
  client: OpenAI,
  model: string,
  schema: T,
  name: string,
  instructions: string,
  input: unknown,
  onUsage?: UsageObserver,
  signal?: AbortSignal,
): Promise<z.infer<T>> {
  try {
    const response = await client.responses.parse(
      {
        model,
        ...(model.startsWith("gpt-4.1") ? { temperature: 0 } : {}),
        store: false,
        max_output_tokens: name === "cypher_review" ? 1200 : 2200,
        input: [
          { role: "system", content: instructions },
          { role: "user", content: JSON.stringify(input) },
        ],
        text: { format: zodTextFormat(schema, name) },
      },
      { signal },
    );
    if (response.usage)
      onUsage?.({
        stage: name,
        model: response.model,
        input: response.usage.input_tokens,
        output: response.usage.output_tokens,
        cached: response.usage.input_tokens_details?.cached_tokens ?? 0,
      });
    if (
      response.output.some(
        (item) =>
          item.type === "message" &&
          item.content.some((part) => part.type === "refusal"),
      )
    )
      throw new AppError(
        "MODEL_REFUSAL",
        "The model declined this request. Try a different question.",
      );
    if (response.status !== "completed")
      throw new AppError(
        "MODEL_INCOMPLETE",
        "The model did not finish its response. Try a shorter, more specific question.",
      );
    const parsed = schema.safeParse(response.output_parsed);
    if (!parsed.success)
      throw new AppError(
        "MODEL_INVALID",
        "The model returned an invalid structured response. Nothing was executed.",
      );
    return parsed.data;
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (signal?.aborted)
      throw new AppError(
        "REQUEST_TIMEOUT",
        "The search stopped before completion. Please try again.",
        504,
      );
    if (
      error instanceof OpenAI.AuthenticationError ||
      error instanceof OpenAI.PermissionDeniedError
    )
      throw new AppError(
        "OPENAI_AUTH",
        "OpenAI authentication failed. Check the server API key.",
        502,
      );
    if (
      error instanceof OpenAI.RateLimitError &&
      error.code === "insufficient_quota"
    )
      throw new AppError(
        "OPENAI_QUOTA",
        "The API project has no available quota. Check credits and billing before retrying.",
        429,
      );
    if (error instanceof OpenAI.RateLimitError)
      throw new AppError(
        "OPENAI_RATE_LIMIT",
        "OpenAI rate limit reached. Wait a minute and try again.",
        429,
      );
    if (error instanceof OpenAI.APIConnectionTimeoutError)
      throw new AppError("OPENAI_TIMEOUT", "OpenAI timed out. Try again.", 504);
    if (
      error instanceof OpenAI.NotFoundError ||
      error instanceof OpenAI.BadRequestError
    )
      throw new AppError(
        "MODEL_UNAVAILABLE",
        "Check the configured model and its support for structured responses.",
        502,
      );
    if (
      error instanceof OpenAI.APIError ||
      error instanceof OpenAI.APIConnectionError
    )
      throw new AppError(
        "OPENAI_UNAVAILABLE",
        "OpenAI could not complete the request. Check connectivity and configured model access.",
        502,
      );
    throw new AppError(
      "MODEL_INVALID",
      "The model response could not be parsed. Nothing was executed.",
      502,
    );
  }
}
