const ANTHROPIC_MESSAGES_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";

export function getAnthropicConfig() {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  const workspaceId = process.env.ANTHROPIC_WORKSPACE_ID;

  if (!apiKey || !workspaceId) {
    return null;
  }

  return {
    apiKey,
    workspaceId,
    model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5",
  };
}

export async function createAnthropicMessage({ system, messages, maxTokens }) {
  const config = getAnthropicConfig();

  if (!config) {
    const missing = [
      !process.env.ANTHROPIC_API_KEY && "ANTHROPIC_API_KEY",
      !process.env.ANTHROPIC_WORKSPACE_ID && "ANTHROPIC_WORKSPACE_ID",
    ].filter(Boolean);
    const error = new Error(`Anthropic configuration is missing: ${missing.join(", ")}`);
    error.status = 500;
    throw error;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  let response;

  try {
    response = await fetch(ANTHROPIC_MESSAGES_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": config.apiKey,
        "anthropic-version": ANTHROPIC_VERSION,
      },
      body: JSON.stringify({
        model: config.model,
        system,
        messages,
        max_tokens: maxTokens,
      }),
      signal: controller.signal,
    });
  } catch (error) {
    const timeoutError = new Error(
      error?.name === "AbortError" ? "Anthropic request timed out" : "Unable to reach Anthropic"
    );
    timeoutError.status = error?.name === "AbortError" ? 504 : 502;
    timeoutError.publicMessage = "The AI service could not be reached. Please try again shortly.";
    throw timeoutError;
  } finally {
    clearTimeout(timeout);
  }

  const responseText = await response.text();
  let data = null;
  try {
    data = responseText ? JSON.parse(responseText) : null;
  } catch {
    const error = new Error("Anthropic returned an invalid response");
    error.status = 502;
    error.publicMessage = "The AI service returned an invalid response. Please try again.";
    throw error;
  }

  if (!response.ok) {
    const providerMessage = data?.error?.message || "Anthropic API request failed";
    const error = new Error(providerMessage);
    error.status = response.status;
    error.code = data?.error?.type;
    error.publicMessage = response.status === 401 || response.status === 403
      ? "The AI service authentication failed. Please contact support."
      : response.status === 429
        ? "The AI service is temporarily busy. Please try again shortly."
        : response.status >= 500
          ? "The AI service is temporarily unavailable. Please try again shortly."
          : "The AI service rejected the request. Please try again.";
    throw error;
  }

  return {
    ...data,
    requestId: response.headers.get("request-id"),
    model: data.model || config.model,
    text: Array.isArray(data?.content)
      ? data.content.filter((block) => block?.type === "text").map((block) => block.text).join("")
      : "",
    usage: {
      prompt_tokens: data?.usage?.input_tokens || 0,
      completion_tokens: data?.usage?.output_tokens || 0,
      total_tokens: (data?.usage?.input_tokens || 0) + (data?.usage?.output_tokens || 0),
    },
  };
}
