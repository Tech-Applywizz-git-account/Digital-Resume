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
    model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5",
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

  const response = await fetch(ANTHROPIC_MESSAGES_URL, {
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
  });

  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data?.error?.message || "Anthropic API request failed");
    error.status = response.status;
    error.code = data?.error?.type;
    error.error = data;
    throw error;
  }

  return {
    ...data,
    requestId: response.headers.get("request-id"),
    model: data.model || config.model,
    text: Array.isArray(data.content)
      ? data.content.filter((block) => block?.type === "text").map((block) => block.text).join("")
      : "",
    usage: {
      prompt_tokens: data.usage?.input_tokens || 0,
      completion_tokens: data.usage?.output_tokens || 0,
      total_tokens: (data.usage?.input_tokens || 0) + (data.usage?.output_tokens || 0),
    },
  };
}
