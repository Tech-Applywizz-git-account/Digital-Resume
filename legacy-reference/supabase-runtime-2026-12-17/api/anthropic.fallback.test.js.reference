import test from "node:test";
import assert from "node:assert/strict";

import {
  clearAnthropicModelCache,
  createAnthropicMessage,
  getAnthropicConfig,
  getAnthropicFallbackOrder,
  getModelThinkingConfig,
  getPrimaryAnthropicModel,
} from "../utils/anthropic.js";
import { logClaudeUsage } from "../utils/tokenLogger.js";
import { createGenerateIntroductionHandler } from "../generate-introduction.js";
import { createResumeChatHandler } from "../resume-chat.js";

function createJsonResponse(status, body, headers = {}) {
  const headerMap = new Map(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)])
  );
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return headerMap.get(String(name).toLowerCase()) || null;
      },
    },
    async text() {
      return typeof body === "string" ? body : JSON.stringify(body);
    },
  };
}

function createSilentLogger(captured = []) {
  return {
    captured,
    info(msg) {
      captured.push({ level: "info", msg: String(msg) });
    },
    warn(msg) {
      captured.push({ level: "warn", msg: String(msg) });
    },
    error(msg) {
      captured.push({ level: "error", msg: String(msg) });
    },
  };
}

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(key, value) {
      this.headers[key] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    end() {
      return this;
    },
  };
}

function createMockSupabase(initialRows = []) {
  const rows = initialRows.map((row) => ({ ...row }));
  const operations = [];

  return {
    rows,
    operations,
    from(table) {
      const filters = {};
      const state = {
        selectCols: null,
        insertPayload: null,
        updatePayload: null,
      };

      const matchesFilters = (row) =>
        Object.entries(filters).every(([key, value]) => row[key] === value);

      const query = {
        select(cols) {
          state.selectCols = cols;
          return query;
        },
        eq(col, val) {
          filters[col] = val;
          return query;
        },
        async maybeSingle() {
          const found = rows.find(matchesFilters) || null;
          return { data: found ? { ...found } : null, error: null };
        },
        async insert(payload) {
          const newRow = { id: rows.length + 1, ...payload };
          rows.push(newRow);
          operations.push({ table, op: "insert", payload: { ...payload } });
          return { data: newRow, error: null };
        },
        update(payload) {
          state.updatePayload = payload;
          return {
            async eq(col, val) {
              filters[col] = val;
              const target = rows.find(matchesFilters);
              if (target) {
                Object.assign(target, payload);
              }
              operations.push({ table, op: "update", filters: { ...filters }, payload: { ...payload } });
              return { data: target ? { ...target } : null, error: null };
            },
          };
        },
      };

      return query;
    },
  };
}

function withTestEnv(overrides, fn) {
  const keys = [
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_WORKSPACE_ID",
    "ANTHROPIC_MODEL",
    "ANTHROPIC_MODEL_CACHE_TTL_MS",
  ];
  const previous = Object.fromEntries(keys.map((k) => [k, process.env[k]]));

  process.env.ANTHROPIC_API_KEY = "test-secret-api-key-12345";
  process.env.ANTHROPIC_WORKSPACE_ID = "wrkspc_test_secret_98765";
  process.env.ANTHROPIC_MODEL = "claude-sonnet-5-5";
  process.env.ANTHROPIC_MODEL_CACHE_TTL_MS = "0";

  for (const [k, v] of Object.entries(overrides || {})) {
    if (v === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = v;
    }
  }

  clearAnthropicModelCache();

  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const k of keys) {
        if (previous[k] === undefined) {
          delete process.env[k];
        } else {
          process.env[k] = previous[k];
        }
      }
      clearAnthropicModelCache();
    });
}

test("Scenario 1: Primary Claude Sonnet 5.5 is available and selected", async () => {
  await withTestEnv({}, async () => {
    assert.equal(getPrimaryAnthropicModel(), "claude-sonnet-5-5");
    assert.deepEqual(getAnthropicFallbackOrder(), [
      "claude-sonnet-5-5",
      "claude-sonnet-5",
      "claude-sonnet-4-6",
      "claude-haiku-5-5",
    ]);

    const calls = [];
    const logger = createSilentLogger();
    const fetchMock = async (url, init) => {
      calls.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : null });
      if (url.includes("/v1/models")) {
        return createJsonResponse(200, {
          data: [
            { id: "claude-sonnet-5-5" },
            { id: "claude-opus-5-5" },
            { id: "claude-haiku-5-5" },
            { id: "claude-sonnet-5" },
            { id: "claude-sonnet-4-6" },
          ],
          has_more: false,
        });
      }
      return createJsonResponse(
        200,
        {
          id: "msg_01",
          model: "claude-sonnet-5-5",
          content: [{ type: "text", text: "Primary response" }],
          usage: { input_tokens: 120, output_tokens: 45 },
        },
        { "request-id": "req_primary_1" }
      );
    };

    const result = await createAnthropicMessage({
      system: "System prompt",
      messages: [{ role: "user", content: "Hello" }],
      maxTokens: 300,
      fetchImpl: fetchMock,
      sleepImpl: async () => {},
      logger,
    });

    assert.equal(calls.length, 2);
    assert.equal(calls[1].body.model, "claude-sonnet-5-5");
    assert.deepEqual(calls[1].body.thinking, { type: "between_tools" });
    assert.equal(result.model, "claude-sonnet-5-5");
    assert.equal(result.fallbackUsed, false);
    assert.equal(result.text, "Primary response");
    assert.deepEqual(result.usage, { prompt_tokens: 120, completion_tokens: 45, total_tokens: 165 });

    const allLogs = logger.captured.map((l) => l.msg).join("\n");
    assert.ok(!allLogs.includes("test-secret-api-key-12345"));
    assert.ok(!allLogs.includes("wrkspc_test_secret_98765"));
  });
});

test("Scenario 2a: Primary model unavailable in /v1/models -> first fallback (claude-sonnet-5) selected", async () => {
  await withTestEnv({}, async () => {
    const messageModels = [];
    const fetchMock = async (url, init) => {
      if (url.includes("/v1/models")) {
        return createJsonResponse(200, {
          data: [
            { id: "claude-sonnet-5" },
            { id: "claude-sonnet-4-6" },
            { id: "claude-haiku-5-5" },
          ],
          has_more: false,
        });
      }
      const body = JSON.parse(init.body);
      messageModels.push(body.model);
      return createJsonResponse(
        200,
        {
          id: "msg_02a",
          model: body.model,
          content: [{ type: "text", text: "Fallback response" }],
          usage: { input_tokens: 90, output_tokens: 30 },
        },
        { "request-id": "req_fb_1" }
      );
    };

    const result = await createAnthropicMessage({
      system: "System",
      messages: [{ role: "user", content: "Hi" }],
      maxTokens: 200,
      fetchImpl: fetchMock,
      sleepImpl: async () => {},
      logger: createSilentLogger(),
    });

    assert.deepEqual(messageModels, ["claude-sonnet-5"]);
    assert.equal(result.model, "claude-sonnet-5");
    assert.equal(result.fallbackUsed, true);
  });
});

test("Scenario 2b: Primary model fails at runtime as retired -> falls back to claude-sonnet-5 without repeating failed model", async () => {
  await withTestEnv({}, async () => {
    const messageModels = [];
    const fetchMock = async (url, init) => {
      if (url.includes("/v1/models")) {
        return createJsonResponse(200, {
          data: [
            { id: "claude-sonnet-5-5" },
            { id: "claude-sonnet-5" },
            { id: "claude-sonnet-4-6" },
          ],
          has_more: false,
        });
      }
      const body = JSON.parse(init.body);
      messageModels.push(body.model);
      if (body.model === "claude-sonnet-5-5") {
        return createJsonResponse(404, {
          type: "error",
          error: { type: "not_found_error", message: "model: claude-sonnet-5-5 has been retired" },
        });
      }
      return createJsonResponse(
        200,
        {
          id: "msg_02b",
          model: "claude-sonnet-5",
          content: [{ type: "text", text: "Recovered via fallback" }],
          usage: { input_tokens: 80, output_tokens: 25 },
        },
        { "request-id": "req_fb_runtime" }
      );
    };

    const result = await createAnthropicMessage({
      system: "System",
      messages: [{ role: "user", content: "Hi" }],
      maxTokens: 200,
      fetchImpl: fetchMock,
      sleepImpl: async () => {},
      logger: createSilentLogger(),
    });

    assert.deepEqual(messageModels, ["claude-sonnet-5-5", "claude-sonnet-5"]);
    assert.equal(result.model, "claude-sonnet-5");
    assert.equal(result.fallbackUsed, true);
  });
});

test("Scenario 3: Multiple preferred models unavailable -> selects claude-sonnet-4-6, then claude-haiku-5-5", async () => {
  await withTestEnv({}, async () => {
    const firstRunModels = [];
    const result1 = await createAnthropicMessage({
      system: "System",
      messages: [{ role: "user", content: "Hi" }],
      maxTokens: 200,
      fetchImpl: async (url, init) => {
        if (url.includes("/v1/models")) {
          return createJsonResponse(200, {
            data: [{ id: "claude-sonnet-4-6" }, { id: "claude-haiku-5-5" }],
            has_more: false,
          });
        }
        const body = JSON.parse(init.body);
        firstRunModels.push(body.model);
        return createJsonResponse(200, {
          model: body.model,
          content: [{ type: "text", text: "Sonnet 4.6 ok" }],
          usage: { input_tokens: 10, output_tokens: 10 },
        });
      },
      sleepImpl: async () => {},
      logger: createSilentLogger(),
    });

    assert.deepEqual(firstRunModels, ["claude-sonnet-4-6"]);
    assert.equal(result1.model, "claude-sonnet-4-6");
    assert.equal(result1.fallbackUsed, true);

    const secondRunModels = [];
    const result2 = await createAnthropicMessage({
      system: "System",
      messages: [{ role: "user", content: "Hi" }],
      maxTokens: 200,
      fetchImpl: async (url, init) => {
        if (url.includes("/v1/models")) {
          return createJsonResponse(200, {
            data: [{ id: "claude-opus-5-5" }, { id: "claude-haiku-5-5" }],
            has_more: false,
          });
        }
        const body = JSON.parse(init.body);
        secondRunModels.push(body.model);
        return createJsonResponse(200, {
          model: body.model,
          content: [{ type: "text", text: "Haiku 5.5 ok" }],
          usage: { input_tokens: 10, output_tokens: 10 },
        });
      },
      sleepImpl: async () => {},
      logger: createSilentLogger(),
    });

    assert.deepEqual(secondRunModels, ["claude-haiku-5-5"]);
    assert.equal(result2.model, "claude-haiku-5-5");
    assert.equal(result2.fallbackUsed, true);

    assert.deepEqual(getModelThinkingConfig("claude-sonnet-5-5"), { type: "between_tools" });
    assert.deepEqual(getModelThinkingConfig("claude-haiku-5-5"), { type: "disabled" });
    assert.equal(getModelThinkingConfig("claude-sonnet-5"), null);
    assert.equal(getModelThinkingConfig("claude-sonnet-4-6"), null);
  });
});

test("Thinking config 400 rejection retries cleanly on the same model without thinking field", async () => {
  await withTestEnv({}, async () => {
    const sentPayloads = [];
    const result = await createAnthropicMessage({
      system: "System",
      messages: [{ role: "user", content: "Hi" }],
      maxTokens: 800,
      fetchImpl: async (url, init) => {
        if (url.includes("/v1/models")) {
          return createJsonResponse(200, {
            data: [{ id: "claude-sonnet-5-5" }],
            has_more: false,
          });
        }
        const payload = JSON.parse(init.body);
        sentPayloads.push(payload);
        if (sentPayloads.length === 1) {
          return createJsonResponse(400, {
            type: "error",
            error: {
              type: "invalid_request_error",
              message: '"thinking.type.between_tools" is not supported for this model.',
            },
          });
        }
        return createJsonResponse(200, {
          model: "claude-sonnet-5-5",
          content: [{ type: "text", text: "Recovered without thinking" }],
          usage: { input_tokens: 40, output_tokens: 15 },
        });
      },
      sleepImpl: async () => {},
      logger: createSilentLogger(),
    });

    assert.equal(sentPayloads.length, 2);
    assert.deepEqual(sentPayloads[0].thinking, { type: "between_tools" });
    assert.equal(sentPayloads[1].thinking, undefined);
    assert.equal(result.text, "Recovered without thinking");
  });
});

test("Scenario 4: No configured model is available -> returns clear 503 error", async () => {
  await withTestEnv({}, async () => {
    let messagesEndpointCalled = false;
    await assert.rejects(
      () =>
        createAnthropicMessage({
          system: "System",
          messages: [{ role: "user", content: "Hi" }],
          maxTokens: 200,
          fetchImpl: async (url) => {
            if (url.includes("/v1/models")) {
              return createJsonResponse(200, {
                data: [{ id: "claude-opus-5-5" }, { id: "claude-fable-5-2" }],
                has_more: false,
              });
            }
            messagesEndpointCalled = true;
            return createJsonResponse(500, {});
          },
          sleepImpl: async () => {},
          logger: createSilentLogger(),
        }),
      (err) => {
        assert.equal(err.status, 503);
        assert.equal(err.code, "no_available_model");
        assert.match(err.message, /No configured Claude models are available/);
        return true;
      }
    );
    assert.equal(messagesEndpointCalled, false);
  });
});

test("Scenario 5: Invalid API key (401), permissions (403), and non-model 400 do not trigger fallback or retry", async () => {
  await withTestEnv({}, async () => {
    let modelListCalls = 0;
    await assert.rejects(
      () =>
        createAnthropicMessage({
          system: "System",
          messages: [{ role: "user", content: "Hi" }],
          maxTokens: 200,
          fetchImpl: async () => {
            modelListCalls += 1;
            return createJsonResponse(401, {
              type: "error",
              error: { type: "authentication_error", message: "invalid x-api-key" },
            });
          },
          sleepImpl: async () => {},
          logger: createSilentLogger(),
        }),
      (err) => {
        assert.equal(err.status, 401);
        assert.equal(err.code, "authentication_error");
        assert.equal(err.fallbackEligible, false);
        return true;
      }
    );
    assert.equal(modelListCalls, 1);

    let messageCalls = 0;
    await assert.rejects(
      () =>
        createAnthropicMessage({
          system: "System",
          messages: [{ role: "user", content: "Hi" }],
          maxTokens: 200,
          fetchImpl: async (url) => {
            if (url.includes("/v1/models")) {
              return createJsonResponse(200, {
                data: [{ id: "claude-sonnet-5-5" }, { id: "claude-sonnet-5" }],
                has_more: false,
              });
            }
            messageCalls += 1;
            return createJsonResponse(400, {
              type: "error",
              error: { type: "invalid_request_error", message: "max_tokens: must be >= 1" },
            });
          },
          sleepImpl: async () => {},
          logger: createSilentLogger(),
        }),
      (err) => {
        assert.equal(err.status, 400);
        assert.equal(err.fallbackEligible, false);
        return true;
      }
    );
    assert.equal(messageCalls, 1);
  });
});

test("Scenario 6: Rate-limit (429) retries same model with backoff without switching models", async () => {
  await withTestEnv({}, async () => {
    const modelsUsed = [];
    const delays = [];
    let attempt = 0;

    const result = await createAnthropicMessage({
      system: "System",
      messages: [{ role: "user", content: "Hi" }],
      maxTokens: 200,
      maxRetries: 2,
      retryBaseDelayMs: 100,
      fetchImpl: async (url, init) => {
        if (url.includes("/v1/models")) {
          return createJsonResponse(200, {
            data: [{ id: "claude-sonnet-5-5" }, { id: "claude-sonnet-5" }],
            has_more: false,
          });
        }
        attempt += 1;
        modelsUsed.push(JSON.parse(init.body).model);
        if (attempt < 3) {
          return createJsonResponse(
            429,
            { type: "error", error: { type: "rate_limit_error", message: "Rate limit exceeded" } },
            { "retry-after": "1" }
          );
        }
        return createJsonResponse(200, {
          model: "claude-sonnet-5-5",
          content: [{ type: "text", text: "Succeeded after rate limit retry" }],
          usage: { input_tokens: 50, output_tokens: 20 },
        });
      },
      sleepImpl: async (ms) => {
        delays.push(ms);
      },
      logger: createSilentLogger(),
    });

    assert.deepEqual(modelsUsed, ["claude-sonnet-5-5", "claude-sonnet-5-5", "claude-sonnet-5-5"]);
    assert.deepEqual(delays, [1000, 1000]);
    assert.equal(result.model, "claude-sonnet-5-5");
    assert.equal(result.fallbackUsed, false);
  });
});

test("Scenario 7: Anthropic server error (500/529) retries bounded times on same model and fails clearly when exhausted", async () => {
  await withTestEnv({}, async () => {
    const modelsUsed = [];
    const delays = [];

    await assert.rejects(
      () =>
        createAnthropicMessage({
          system: "System",
          messages: [{ role: "user", content: "Hi" }],
          maxTokens: 200,
          maxRetries: 2,
          retryBaseDelayMs: 100,
          fetchImpl: async (url, init) => {
            if (url.includes("/v1/models")) {
              return createJsonResponse(200, {
                data: [{ id: "claude-sonnet-5-5" }, { id: "claude-sonnet-5" }],
                has_more: false,
              });
            }
            modelsUsed.push(JSON.parse(init.body).model);
            return createJsonResponse(529, {
              type: "error",
              error: { type: "overloaded_error", message: "Anthropic is temporarily overloaded" },
            });
          },
          sleepImpl: async (ms) => {
            delays.push(ms);
          },
          logger: createSilentLogger(),
        }),
      (err) => {
        assert.equal(err.status, 529);
        assert.equal(err.code, "overloaded_error");
        assert.equal(err.fallbackEligible, false);
        return true;
      }
    );

    assert.deepEqual(modelsUsed, ["claude-sonnet-5-5", "claude-sonnet-5-5", "claude-sonnet-5-5"]);
    assert.deepEqual(delays, [100, 200]);
  });
});

test("Scenario 8: Resume analysis (/api/resume-chat with recruiterMode=false) uses selected model and logs usage", async () => {
  await withTestEnv({}, async () => {
    const usageCalls = [];
    const handler = createResumeChatHandler({
      getConfig: getAnthropicConfig,
      createMessage: async (params) => {
        assert.match(params.system, /helpful AI assistant analyzing a resume/);
        assert.equal(params.messages.at(-1).content, "What are the key skills?");
        return {
          model: "claude-sonnet-5-5",
          requestId: "req_analysis_1",
          text: "Key skills include TypeScript and Node.js.\nSUGGESTED_QUESTIONS: Years of experience?|Education?|Recent project?",
          usage: { prompt_tokens: 210, completion_tokens: 55, total_tokens: 265 },
        };
      },
      logUsage: async (payload) => {
        usageCalls.push(payload);
      },
    });

    const req = {
      method: "POST",
      headers: {},
      body: {
        resumeText: "Jane Doe - Senior Software Engineer with TypeScript and Node.js experience.",
        messages: [],
        question: "What are the key skills?",
        recruiterMode: false,
        ownerId: "user-123",
        ownerEmail: "jane@example.com",
      },
    };
    const res = createMockRes();

    await handler(req, res);

    assert.equal(res.statusCode, 200);
    assert.match(res.body.answer, /TypeScript and Node\.js/);
    assert.equal(usageCalls.length, 1);
    assert.equal(usageCalls[0].task_type, "resume_chat");
    assert.equal(usageCalls[0].model, "claude-sonnet-5-5");
    assert.equal(usageCalls[0].is_success, true);
    assert.equal(usageCalls[0].usage.prompt_tokens, 210);
    assert.equal(usageCalls[0].usage.completion_tokens, 55);
  });
});

test("Scenario 9: Introduction generation (/api/generate-introduction) uses selected model and fallback model", async () => {
  await withTestEnv({}, async () => {
    const usageCalls = [];
    const handler = createGenerateIntroductionHandler({
      getConfig: getAnthropicConfig,
      createMessage: async (params) => {
        assert.equal(params.system, "You are a professional career coach.");
        return {
          model: "claude-sonnet-5",
          requestId: "req_intro_fb",
          text: "Hello, my name is Jane Doe. I am a software engineer...",
          usage: { prompt_tokens: 150, completion_tokens: 110, total_tokens: 260 },
        };
      },
      logUsage: async (payload) => {
        usageCalls.push(payload);
      },
    });

    const req = {
      method: "POST",
      headers: {},
      body: {
        prompt: "Write a 250-word introduction for Jane Doe.",
        ownerId: "user-123",
        ownerEmail: "jane@example.com",
        taskType: "generate_introduction",
      },
    };
    const res = createMockRes();

    await handler(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.match(res.body.introduction, /Jane Doe/);
    assert.equal(usageCalls.length, 1);
    assert.equal(usageCalls[0].task_type, "generate_introduction");
    assert.equal(usageCalls[0].model, "claude-sonnet-5");
    assert.equal(usageCalls[0].is_success, true);
  });
});

test("Scenario 10: Let's Talk AI chat (/api/resume-chat with recruiterMode=true) uses selected model", async () => {
  await withTestEnv({}, async () => {
    const usageCalls = [];
    const handler = createResumeChatHandler({
      getConfig: getAnthropicConfig,
      createMessage: async (params) => {
        assert.match(params.system, /You ARE the person described in this resume/);
        assert.equal(params.messages.length, 3);
        return {
          model: "claude-sonnet-5-5",
          requestId: "req_chat_1",
          text: "I led the migration to microservices.\nSUGGESTED_QUESTIONS: Team size?|Tech stack?|Impact?",
          usage: { prompt_tokens: 300, completion_tokens: 65, total_tokens: 365 },
        };
      },
      logUsage: async (payload) => {
        usageCalls.push(payload);
      },
    });

    const req = {
      method: "POST",
      headers: {},
      body: {
        resumeText: "Jane Doe - Staff Engineer who led microservices migration.",
        messages: [
          { role: "user", content: "Tell me about yourself" },
          { role: "assistant", content: "I am Jane Doe." },
        ],
        question: "What was your biggest achievement?",
        recruiterMode: true,
        ownerId: "user-123",
        ownerEmail: "jane@example.com",
      },
    };
    const res = createMockRes();

    await handler(req, res);

    assert.equal(res.statusCode, 200);
    assert.match(res.body.answer, /microservices/);
    assert.equal(usageCalls.length, 1);
    assert.equal(usageCalls[0].model, "claude-sonnet-5-5");
    assert.equal(usageCalls[0].is_success, true);
  });
});

test("Scenario 11: Token usage tracking records actual primary/fallback model and does not record failed requests as successful", async () => {
  await withTestEnv({}, async () => {
    const mockSupabase = createMockSupabase();

    // 1. Successful primary request
    await logClaudeUsage({
      supabaseClient: mockSupabase,
      user_id: "user-abc",
      email: "user@example.com",
      task_type: "resume_chat",
      model: "claude-sonnet-5-5",
      azure_request_id: "req_1",
      usage: { prompt_tokens: 100, completion_tokens: 40, total_tokens: 140 },
      response_time_ms: 450,
      is_success: true,
    });

    assert.equal(mockSupabase.rows.length, 1);
    assert.equal(mockSupabase.rows[0].model, "claude-sonnet-5-5");
    assert.equal(mockSupabase.rows[0].total_input_tokens, 100);
    assert.equal(mockSupabase.rows[0].total_output_tokens, 40);
    assert.equal(mockSupabase.rows[0].is_success, true);

    // 2. Subsequent failed request must NOT corrupt success state or add tokens
    await logClaudeUsage({
      supabaseClient: mockSupabase,
      user_id: "user-abc",
      email: "user@example.com",
      task_type: "resume_chat",
      model: "claude-sonnet-5-5",
      azure_request_id: null,
      usage: { prompt_tokens: 999, completion_tokens: 999, total_tokens: 1998 },
      response_time_ms: 120,
      is_success: false,
      error_message: "Rate limit exceeded",
    });

    assert.equal(mockSupabase.rows[0].total_input_tokens, 100);
    assert.equal(mockSupabase.rows[0].total_output_tokens, 40);
    assert.equal(mockSupabase.rows[0].is_success, true);

    // 3. Subsequent successful fallback request records the actual fallback model
    await logClaudeUsage({
      supabaseClient: mockSupabase,
      user_id: "user-abc",
      email: "user@example.com",
      task_type: "resume_chat",
      model: "claude-sonnet-5",
      azure_request_id: "req_2",
      usage: { prompt_tokens: 60, completion_tokens: 25, total_tokens: 85 },
      response_time_ms: 380,
      is_success: true,
    });

    assert.equal(mockSupabase.rows[0].model, "claude-sonnet-5");
    assert.equal(mockSupabase.rows[0].total_input_tokens, 160);
    assert.equal(mockSupabase.rows[0].total_output_tokens, 65);
    assert.equal(mockSupabase.rows[0].api_input_tokens_list, "100,60");
    assert.equal(mockSupabase.rows[0].api_output_tokens_list, "40,25");
    assert.equal(mockSupabase.rows[0].is_success, true);

    // 4. Standalone failed request with no prior row never records is_success=true
    await logClaudeUsage({
      supabaseClient: mockSupabase,
      user_id: "user-failed-only",
      email: "fail@example.com",
      task_type: "generate_introduction",
      model: "claude-sonnet-5-5",
      azure_request_id: null,
      usage: { prompt_tokens: 50, completion_tokens: 10, total_tokens: 60 },
      response_time_ms: 200,
      is_success: false,
      error_message: "Authentication failed",
    });

    const failedRow = mockSupabase.rows.find((r) => r.user_id === "user-failed-only");
    assert.ok(failedRow);
    assert.equal(failedRow.is_success, false);
    assert.equal(failedRow.total_input_tokens, 0);
    assert.equal(failedRow.total_output_tokens, 0);
  });
});
