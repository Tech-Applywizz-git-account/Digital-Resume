// @ts-nocheck
// Provider behavior preserved from main (4e70dc7); credentials remain server-only.
import crypto from "node:crypto";

const ANTHROPIC_BASE_URL = "https://api.anthropic.com";
const ANTHROPIC_MESSAGES_URL = `${ANTHROPIC_BASE_URL}/v1/messages`;
const ANTHROPIC_MODELS_URL = `${ANTHROPIC_BASE_URL}/v1/models`;
const ANTHROPIC_VERSION = "2023-06-01";

export const DEFAULT_PRIMARY_MODEL = "claude-sonnet-5-5";
export const PREFERRED_FALLBACK_MODELS = [
  "claude-sonnet-5-5",
  "claude-sonnet-5",
  "claude-sonnet-4-6",
  "claude-haiku-5-5",
];

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MODELS_TIMEOUT_MS = 10_000;
const DEFAULT_MODEL_CACHE_TTL_MS = 60_000;
const DEFAULT_MAX_TRANSIENT_RETRIES = 2;
const DEFAULT_RETRY_BASE_DELAY_MS = 500;
const MAX_RETRY_DELAY_MS = 5_000;
const MAX_MODELS_PAGES = 10;

const MODEL_UNAVAILABLE_PATTERN =
  /\b(not found|not_found|retired|deprecated|decommissioned|sunset|unavailable|not available|no longer available|unsupported|not supported|does not exist|invalid model|unknown model|disabled|removed)\b/i;

const MODEL_UNAVAILABLE_ERROR_TYPES = new Set([
  "model_not_found",
  "model_retired",
  "model_unavailable",
  "unsupported_model",
]);

/**
 * Per-model thinking configuration so text generation endpoints (teleprompter scripts
 * and resume chat) do not burn their max_tokens budget on internal thinking blocks.
 */
export function getModelThinkingConfig(modelId) {
  const normalized = String(modelId || "").trim().toLowerCase();
  if (normalized.startsWith("claude-sonnet-5-5")) {
    return { type: "between_tools" };
  }
  if (normalized.startsWith("claude-haiku-5-5")) {
    return { type: "disabled" };
  }
  return null;
}

export function buildMessagesRequestPayload({ model, system, messages, maxTokens, thinking }) {
  const payload = {
    model,
    system,
    messages,
    max_tokens: maxTokens,
  };
  if (thinking) {
    payload.thinking = thinking;
  }
  return payload;
}

let modelCache = null;

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hashApiKeyForCache(apiKey) {
  return crypto.createHash("sha256").update(apiKey).digest("hex").slice(0, 16);
}

function getConfiguredCacheTtlMs(overrideTtlMs) {
  if (typeof overrideTtlMs === "number" && Number.isFinite(overrideTtlMs) && overrideTtlMs >= 0) {
    return overrideTtlMs;
  }
  const raw = process.env.ANTHROPIC_MODEL_CACHE_TTL_MS;
  if (raw !== undefined && raw !== "") {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return DEFAULT_MODEL_CACHE_TTL_MS;
}

/**
 * Returns the configured primary Claude model ID from ANTHROPIC_MODEL,
 * falling back to the default primary model constant.
 */
export function getPrimaryAnthropicModel() {
  const configured = process.env.ANTHROPIC_MODEL?.trim();
  return configured || DEFAULT_PRIMARY_MODEL;
}

/**
 * Builds the deduplicated priority list starting with the configured primary model,
 * followed by the preferred fallback models in priority order.
 */
export function getAnthropicFallbackOrder(primaryModel = getPrimaryAnthropicModel()) {
  const ordered = [primaryModel, ...PREFERRED_FALLBACK_MODELS]
    .map((modelId) => (typeof modelId === "string" ? modelId.trim() : ""))
    .filter(Boolean);
  return [...new Set(ordered)];
}

/**
 * Clears the in-memory Anthropic Models API cache.
 */
export function clearAnthropicModelCache() {
  modelCache = null;
}

/**
 * Reads server-side Anthropic credentials and centralized model configuration.
 * Returns null if required credentials are missing.
 */
export function getAnthropicConfig() {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  const workspaceId = process.env.ANTHROPIC_WORKSPACE_ID?.trim();

  if (!apiKey || !workspaceId) {
    return null;
  }

  const model = getPrimaryAnthropicModel();
  return {
    apiKey,
    workspaceId,
    model,
    fallbackOrder: getAnthropicFallbackOrder(model),
  };
}

function requireAnthropicConfig() {
  const config = getAnthropicConfig();
  if (config) {
    return config;
  }

  const missing = [
    !process.env.ANTHROPIC_API_KEY?.trim() && "ANTHROPIC_API_KEY",
    !process.env.ANTHROPIC_WORKSPACE_ID?.trim() && "ANTHROPIC_WORKSPACE_ID",
  ].filter(Boolean);

  const error = new Error(`Anthropic configuration is missing: ${missing.join(", ")}`);
  error.status = 500;
  error.code = "missing_configuration";
  error.publicMessage = "Anthropic is not configured on the server.";
  throw error;
}

/**
 * Classifies Anthropic HTTP error responses into actionable categories so fallback
 * only happens for model availability/compatibility issues and retries only happen
 * for transient rate limits or server/capacity errors.
 */
export function classifyAnthropicHttpError(status, data) {
  const errorType = String(data?.error?.type || "").trim().toLowerCase();
  const message = data?.error?.message || "Anthropic API request failed";
  const lowerMessage = message.toLowerCase();

  if (status === 401 || errorType === "authentication_error") {
    return {
      category: "authentication",
      retryable: false,
      fallbackEligible: false,
      code: data?.error?.type || "authentication_error",
      message,
      publicMessage: "The AI service authentication failed. Please contact support.",
    };
  }

  if (status === 403 || errorType === "permission_error") {
    return {
      category: "permission",
      retryable: false,
      fallbackEligible: false,
      code: data?.error?.type || "permission_error",
      message,
      publicMessage: "The AI service permission check failed. Please contact support.",
    };
  }

  const isModelNotFound404 =
    status === 404 && (errorType === "not_found_error" || lowerMessage.includes("model"));
  const isModelErrorType = MODEL_UNAVAILABLE_ERROR_TYPES.has(errorType);
  const isThinkingConfigError = status === 400 && lowerMessage.includes("thinking");
  const isModelCompatibilityMessage =
    !isThinkingConfigError &&
    (status === 400 || status === 404 || status === 410 || status === 422) &&
    lowerMessage.includes("model") &&
    MODEL_UNAVAILABLE_PATTERN.test(lowerMessage);

  if (isModelNotFound404 || isModelErrorType || isModelCompatibilityMessage) {
    return {
      category: "model_unavailable",
      retryable: false,
      fallbackEligible: true,
      code: data?.error?.type || "model_unavailable",
      message,
      publicMessage: "The selected AI model is currently unavailable. Please try again shortly.",
    };
  }

  if (status === 429 || errorType === "rate_limit_error") {
    return {
      category: "rate_limit",
      retryable: true,
      fallbackEligible: false,
      code: data?.error?.type || "rate_limit_error",
      message,
      publicMessage: "The AI service is temporarily busy. Please try again shortly.",
    };
  }

  if (status === 529 || status >= 500 || errorType === "overloaded_error" || errorType === "api_error") {
    return {
      category: "server_error",
      retryable: true,
      fallbackEligible: false,
      code: data?.error?.type || (status === 529 ? "overloaded_error" : "api_error"),
      message,
      publicMessage: "The AI service is temporarily unavailable. Please try again shortly.",
    };
  }

  return {
    category: "invalid_request",
    retryable: false,
    fallbackEligible: false,
    code: data?.error?.type || "invalid_request_error",
    message,
    publicMessage: "The AI service rejected the request. Please try again.",
  };
}

function buildAnthropicError({ status, code, category, retryable, fallbackEligible, message, publicMessage, model }) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  error.category = category;
  error.retryable = retryable;
  error.fallbackEligible = fallbackEligible;
  error.publicMessage = publicMessage;
  if (model) {
    error.model = model;
  }
  return error;
}

function computeRetryDelayMs(attempt, baseDelayMs, headers) {
  const exponential = Math.min(MAX_RETRY_DELAY_MS, baseDelayMs * (2 ** attempt));
  const retryAfterRaw = headers?.get?.("retry-after");
  if (retryAfterRaw) {
    const parsedSeconds = Number(retryAfterRaw);
    if (Number.isFinite(parsedSeconds) && parsedSeconds > 0) {
      return Math.min(MAX_RETRY_DELAY_MS, Math.max(baseDelayMs, Math.round(parsedSeconds * 1000)));
    }
  }
  return exponential;
}

async function performFetchWithTransientRetries({
  url,
  method,
  headers,
  body,
  timeoutMs,
  maxRetries,
  retryBaseDelayMs,
  fetchImpl,
  sleepImpl,
  logger,
  contextLabel,
  modelId = null,
}) {
  const totalAttempts = maxRetries + 1;

  for (let attempt = 0; attempt < totalAttempts; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    let response;

    try {
      response = await fetchImpl(url, {
        method,
        headers,
        body,
        signal: controller.signal,
      });
    } catch (networkError) {
      const isTimeout = networkError?.name === "AbortError";
      const err = buildAnthropicError({
        status: isTimeout ? 504 : 502,
        code: isTimeout ? "request_timeout" : "network_error",
        category: isTimeout ? "timeout" : "network_error",
        retryable: true,
        fallbackEligible: false,
        message: isTimeout ? "Anthropic request timed out" : "Unable to reach Anthropic",
        publicMessage: "The AI service could not be reached. Please try again shortly.",
        model: modelId,
      });

      if (attempt < maxRetries) {
        const delayMs = computeRetryDelayMs(attempt, retryBaseDelayMs, null);
        logger.warn(
          `[ClaudeModelManager] Retry ${attempt + 1}/${maxRetries} for ${contextLabel}` +
            `${modelId ? ` (model="${modelId}")` : ""}: ${err.code}, waiting ${delayMs}ms`
        );
        await sleepImpl(delayMs);
        continue;
      }

      logger.error(
        `[ClaudeModelManager] API error during ${contextLabel}${modelId ? ` (model="${modelId}")` : ""}: ` +
          `status=${err.status}, code=${err.code}, message=${err.message}`
      );
      throw err;
    } finally {
      clearTimeout(timeout);
    }

    const responseText = await response.text();
    let data = null;

    try {
      data = responseText ? JSON.parse(responseText) : null;
    } catch {
      const parseErr = buildAnthropicError({
        status: response.status >= 500 ? response.status : 502,
        code: "invalid_response",
        category: response.status >= 500 ? "server_error" : "invalid_response",
        retryable: response.status >= 500,
        fallbackEligible: false,
        message: "Anthropic returned an invalid JSON response",
        publicMessage: "The AI service returned an invalid response. Please try again.",
        model: modelId,
      });

      if (parseErr.retryable && attempt < maxRetries) {
        const delayMs = computeRetryDelayMs(attempt, retryBaseDelayMs, response.headers);
        logger.warn(
          `[ClaudeModelManager] Retry ${attempt + 1}/${maxRetries} for ${contextLabel}` +
            `${modelId ? ` (model="${modelId}")` : ""}: invalid JSON with status=${response.status}, waiting ${delayMs}ms`
        );
        await sleepImpl(delayMs);
        continue;
      }

      logger.error(
        `[ClaudeModelManager] API error during ${contextLabel}${modelId ? ` (model="${modelId}")` : ""}: ` +
          `status=${parseErr.status}, code=${parseErr.code}, message=${parseErr.message}`
      );
      throw parseErr;
    }

    if (!response.ok) {
      const classified = classifyAnthropicHttpError(response.status, data);
      const err = buildAnthropicError({
        status: response.status,
        code: classified.code,
        category: classified.category,
        retryable: classified.retryable,
        fallbackEligible: classified.fallbackEligible,
        message: classified.message,
        publicMessage: classified.publicMessage,
        model: modelId,
      });

      if (classified.retryable && attempt < maxRetries) {
        const delayMs = computeRetryDelayMs(attempt, retryBaseDelayMs, response.headers);
        logger.warn(
          `[ClaudeModelManager] Retry ${attempt + 1}/${maxRetries} for ${contextLabel}` +
            `${modelId ? ` (model="${modelId}")` : ""}: status=${response.status}, code=${classified.code}, waiting ${delayMs}ms`
        );
        await sleepImpl(delayMs);
        continue;
      }

      logger.error(
        `[ClaudeModelManager] API error during ${contextLabel}${modelId ? ` (model="${modelId}")` : ""}: ` +
          `status=${err.status}, category=${err.category}, code=${err.code}, message=${err.message}`
      );
      throw err;
    }

    return { data, headers: response.headers };
  }
}

/**
 * Dynamically retrieves available Claude models from Anthropic's Models API (GET /v1/models).
 * Uses a short-lived in-memory cache (keyed by API key hash) unless forceRefresh is true.
 */
export async function fetchAvailableAnthropicModels(options = {}) {
  const {
    config = requireAnthropicConfig(),
    fetchImpl = globalThis.fetch,
    sleepImpl = defaultSleep,
    timeoutMs = DEFAULT_MODELS_TIMEOUT_MS,
    maxRetries = DEFAULT_MAX_TRANSIENT_RETRIES,
    retryBaseDelayMs = DEFAULT_RETRY_BASE_DELAY_MS,
    forceRefresh = false,
    cacheTtlMs: overrideTtlMs,
    logger = console as Pick<Console, 'info' | 'warn' | 'error'>,
  } = options;

  const cacheTtlMs = getConfiguredCacheTtlMs(overrideTtlMs);
  const apiKeyHash = hashApiKeyForCache(config.apiKey);

  if (
    !forceRefresh &&
    cacheTtlMs > 0 &&
    modelCache &&
    modelCache.apiKeyHash === apiKeyHash &&
    Date.now() - modelCache.fetchedAt < cacheTtlMs
  ) {
    logger.info(
      `[ClaudeModelManager] Using cached model availability list (${modelCache.models.length} models).`
    );
    return { models: [...modelCache.models], fromCache: true };
  }

  const collectedIds = [];
  const seenIds = new Set();
  let afterId = null;

  for (let page = 0; page < MAX_MODELS_PAGES; page += 1) {
    const query = new URLSearchParams({ limit: "100" });
    if (afterId) {
      query.set("after_id", afterId);
    }

    const { data } = await performFetchWithTransientRetries({
      url: `${ANTHROPIC_MODELS_URL}?${query.toString()}`,
      method: "GET",
      headers: {
        "x-api-key": config.apiKey,
        "anthropic-version": ANTHROPIC_VERSION,
      },
      timeoutMs,
      maxRetries,
      retryBaseDelayMs,
      fetchImpl,
      sleepImpl,
      logger,
      contextLabel: "GET /v1/models",
    });

    const pageModels = Array.isArray(data?.data) ? data.data : [];
    for (const entry of pageModels) {
      if (typeof entry?.id === "string" && entry.id.trim() && !seenIds.has(entry.id.trim())) {
        const cleanId = entry.id.trim();
        seenIds.add(cleanId);
        collectedIds.push(cleanId);
      }
    }

    if (!data?.has_more || !data?.last_id) {
      break;
    }
    afterId = data.last_id;
  }

  if (cacheTtlMs > 0) {
    modelCache = {
      models: [...collectedIds],
      fetchedAt: Date.now(),
      apiKeyHash,
    };
  }

  logger.info(
    `[ClaudeModelManager] Model availability check complete: ${collectedIds.length} model(s) returned by GET /v1/models.`
  );

  return { models: collectedIds, fromCache: false };
}

/**
 * Verifies primary model availability against Anthropic's Models API and computes
 * the ordered list of available candidate models from the fallback priority list.
 */
export async function resolveAnthropicModels(options = {}) {
  const { config = requireAnthropicConfig(), logger = console as Pick<Console, 'info' | 'warn' | 'error'> } = options;
  const primaryModel = config.model;
  const priorityList = getAnthropicFallbackOrder(primaryModel);

  logger.info(`[ClaudeModelManager] Primary model selected: "${primaryModel}".`);

  const { models: availableModels, fromCache } = await fetchAvailableAnthropicModels({
    ...options,
    config,
    logger,
  });

  const availableSet = new Set(availableModels);
  const candidates = priorityList.filter((modelId) => availableSet.has(modelId));

  if (candidates.length === 0) {
    logger.error(
      `[ClaudeModelManager] No configured Claude models are available (checked: ${priorityList.join(", ")}).`
    );
    throw buildAnthropicError({
      status: 503,
      code: "no_available_model",
      category: "model_unavailable",
      retryable: false,
      fallbackEligible: false,
      message: `No configured Claude models are available (checked: ${priorityList.join(", ")}).`,
      publicMessage: "No compatible AI model is currently available. Please try again later.",
      model: primaryModel,
    });
  }

  if (candidates[0] === primaryModel) {
    logger.info(`[ClaudeModelManager] Primary model "${primaryModel}" verified available.`);
  } else {
    logger.warn(
      `[ClaudeModelManager] Fallback activated: primary model "${primaryModel}" is unavailable; ` +
        `selected "${candidates[0]}" from fallback order.`
    );
  }

  return {
    primaryModel,
    priorityList,
    availableModels,
    candidates,
    selectedModel: candidates[0],
    fallbackUsed: candidates[0] !== primaryModel,
    fromCache,
  };
}

/**
 * Sends a Messages API request using centralized primary model selection,
 * dynamic availability verification, automatic fallback for model availability
 * errors, and bounded retries for transient rate-limit/server/network errors.
 */
export async function createAnthropicMessage({
  system,
  messages,
  maxTokens,
  fetchImpl = globalThis.fetch,
  sleepImpl = defaultSleep,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  modelsTimeoutMs = DEFAULT_MODELS_TIMEOUT_MS,
  maxRetries = DEFAULT_MAX_TRANSIENT_RETRIES,
  retryBaseDelayMs = DEFAULT_RETRY_BASE_DELAY_MS,
  forceRefreshModels = false,
  cacheTtlMs,
  logger = console as Pick<Console, 'info' | 'warn' | 'error'>,
}: any) {
  const config = requireAnthropicConfig();

  const resolution = await resolveAnthropicModels({
    config,
    fetchImpl,
    sleepImpl,
    timeoutMs: modelsTimeoutMs,
    maxRetries,
    retryBaseDelayMs,
    forceRefresh: forceRefreshModels,
    cacheTtlMs,
    logger,
  });

  const attemptedModels = new Set();
  const remainingCandidates = [...resolution.candidates];
  let refreshedAfterFailure = !resolution.fromCache;
  let lastModelError = null;

  while (remainingCandidates.length > 0) {
    const candidateModel = remainingCandidates.shift();
    if (!candidateModel || attemptedModels.has(candidateModel)) {
      continue;
    }
    attemptedModels.add(candidateModel);

    try {
      const configuredThinking = getModelThinkingConfig(candidateModel);
      const sendMessagesRequest = (thinkingOverride) =>
        performFetchWithTransientRetries({
          url: ANTHROPIC_MESSAGES_URL,
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": config.apiKey,
            "anthropic-version": ANTHROPIC_VERSION,
          },
          body: JSON.stringify(
            buildMessagesRequestPayload({
              model: candidateModel,
              system,
              messages,
              maxTokens,
              thinking: thinkingOverride,
            })
          ),
          timeoutMs,
          maxRetries,
          retryBaseDelayMs,
          fetchImpl,
          sleepImpl,
          logger,
          contextLabel: "POST /v1/messages",
          modelId: candidateModel,
        });

      let responseResult;
      try {
        responseResult = await sendMessagesRequest(configuredThinking);
      } catch (innerError) {
        const msg = String(innerError?.message || "").toLowerCase();
        const isThinkingParamError =
          innerError?.status === 400 &&
          !innerError?.fallbackEligible &&
          msg.includes("thinking");

        if (isThinkingParamError && configuredThinking) {
          const fallbackThinking =
            configuredThinking.type !== "between_tools" && msg.includes("between_tools")
              ? { type: "between_tools" }
              : null;
          logger.warn(
            `[ClaudeModelManager] Model "${candidateModel}" rejected thinking config; retrying without unsupported thinking setting.`
          );
          responseResult = await sendMessagesRequest(fallbackThinking);
        } else {
          throw innerError;
        }
      }

      const { data, headers } = responseResult;

      const actualModel = data?.model || candidateModel;
      const fallbackUsed = candidateModel !== resolution.primaryModel;

      logger.info(
        `[ClaudeModelManager] Request completed with actual model="${actualModel}" ` +
          `(primary="${resolution.primaryModel}", fallbackUsed=${fallbackUsed}).`
      );

      return {
        ...data,
        requestId: headers.get("request-id"),
        model: actualModel,
        selectedModel: candidateModel,
        primaryModel: resolution.primaryModel,
        fallbackUsed,
        attemptedModels: Array.from(attemptedModels),
        text: Array.isArray(data?.content)
          ? data.content
              .filter((block) => block?.type === "text")
              .map((block) => block.text)
              .join("")
          : "",
        usage: {
          prompt_tokens: data?.usage?.input_tokens || 0,
          completion_tokens: data?.usage?.output_tokens || 0,
          total_tokens: (data?.usage?.input_tokens || 0) + (data?.usage?.output_tokens || 0),
        },
      };
    } catch (error) {
      if (!error?.fallbackEligible) {
        throw error;
      }

      lastModelError = error;
      clearAnthropicModelCache();

      if (!refreshedAfterFailure) {
        refreshedAfterFailure = true;
        try {
          const refreshed = await fetchAvailableAnthropicModels({
            config,
            fetchImpl,
            sleepImpl,
            timeoutMs: modelsTimeoutMs,
            maxRetries,
            retryBaseDelayMs,
            forceRefresh: true,
            cacheTtlMs,
            logger,
          });
          const refreshedSet = new Set(refreshed.models);
          const refreshedQueue = resolution.priorityList.filter(
            (modelId) => refreshedSet.has(modelId) && !attemptedModels.has(modelId)
          );
          remainingCandidates.splice(0, remainingCandidates.length, ...refreshedQueue);
        } catch (refreshError) {
          logger.warn(
            `[ClaudeModelManager] Failed to refresh models after "${candidateModel}" unavailability: ${refreshError.message}`
          );
        }
      }

      if (remainingCandidates.length > 0) {
        logger.warn(
          `[ClaudeModelManager] Fallback activated: model "${candidateModel}" failed ` +
            `(${error.code || error.status}: ${error.message}); retrying with "${remainingCandidates[0]}".`
        );
      }
    }
  }

  const exhaustedMessage =
    `No configured Claude models are available (attempted: ${Array.from(attemptedModels).join(", ")}).` +
    (lastModelError?.message ? ` Last error: ${lastModelError.message}` : "");

  logger.error(`[ClaudeModelManager] ${exhaustedMessage}`);

  throw buildAnthropicError({
    status: 503,
    code: "no_available_model",
    category: "model_unavailable",
    retryable: false,
    fallbackEligible: false,
    message: exhaustedMessage,
    publicMessage: "No compatible AI model is currently available. Please try again later.",
    model: resolution.primaryModel,
  });
}
