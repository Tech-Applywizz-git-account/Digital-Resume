import { createClient } from "@supabase/supabase-js";
import { logClaudeUsage } from "./utils/tokenLogger.js";
import { createAnthropicMessage, getAnthropicConfig } from "./utils/anthropic.js";

export function createGenerateIntroductionHandler({
  createMessage = createAnthropicMessage,
  getConfig = getAnthropicConfig,
  logUsage = logClaudeUsage,
  createSupabaseClient = createClient,
} = {}) {
  return async function handler(req, res) {
  // --- CORS headers ---
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Content-Type", "application/json");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Method not allowed",
      allowed: ["POST"],
      received: req.method,
    });
  }

  let jsonData;
  try {
    if (req.body && typeof req.body === 'object') {
      jsonData = req.body;
    } else {
      const buffers = [];
      for await (const chunk of req) buffers.push(chunk);
      const rawBody = Buffer.concat(buffers).toString();
      jsonData = JSON.parse(rawBody);
    }
  } catch (err) {
    return res.status(400).json({
      error: "Invalid JSON in request body",
      details: err.message,
    });
  }

  const { prompt, ownerId, ownerEmail, taskType } = jsonData || {};
  // Validate task_type: allow only known safe values to prevent injection
  const VALID_TASK_TYPES = ['generate_introduction', 'rerecording'];
  const resolved_task_type = VALID_TASK_TYPES.includes(taskType) ? taskType : 'generate_introduction';

  if (!prompt) {
    return res.status(400).json({ error: "Prompt is required" });
  }

  const anthropicConfig = getConfig();

  if (!anthropicConfig) {
    return res.status(200).json({
      success: true,
      introduction: "This is a mock introduction. Please configure the Anthropic credentials in your server environment.",
    });
  }

  // --- Resolve user_id and email for token logging ---
  // Primary:  ownerId / ownerEmail sent by frontend
  let user_id = ownerId || null;
  let email = ownerEmail || null;

  // Fallback 1: check Auth header if user_id or email is missing
  if (!user_id || !email) {
    try {
      const authHeader = req.headers.authorization || req.headers.Authorization;
      if (authHeader) {
        const token = authHeader.replace('Bearer ', '');
        const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
        const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (supabaseUrl && supabaseServiceKey) {
          const supabaseAdmin = createSupabaseClient(supabaseUrl, supabaseServiceKey);
          const { data: { user } } = await supabaseAdmin.auth.getUser(token);
          if (user) {
            if (!user_id) user_id = user.id;
            if (!email) email = user.email;
          }
        }
      }
    } catch (authErr) {
      console.warn("Auth header lookup warning in generate-introduction:", authErr?.message);
    }
  }

  // Fallback 2: look up user_id via email in digital_resume_by_crm
  if (!user_id && email) {
    try {
      const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
      const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (supabaseUrl && supabaseServiceKey) {
        const supabaseAdmin = createSupabaseClient(supabaseUrl, supabaseServiceKey);
        const { data: crmUser } = await supabaseAdmin
          .from('digital_resume_by_crm')
          .select('user_id')
          .eq('email', email.trim().toLowerCase())
          .maybeSingle();
        if (crmUser?.user_id) {
          user_id = crmUser.user_id;
          console.log(`✅ generate-introduction: Resolved user_id via email fallback: ${user_id}`);
        } else {
          console.warn("⚠️ generate-introduction: No CRM record found for user. Token usage will NOT be logged.");
        }
      }
    } catch (lookupErr) {
      console.error("❌ generate-introduction: Email→user_id fallback lookup failed:", lookupErr?.message);
    }
  }

  const startTime = Date.now();
  let anthropicResponse;

  try {
    anthropicResponse = await createMessage({
      system: "You are a professional career coach.",
      messages: [{ role: "user", content: prompt }],
      maxTokens: process.env.ANTHROPIC_MAX_TOKENS ? parseInt(process.env.ANTHROPIC_MAX_TOKENS, 10) : 800,
    });
    const responseTimeMs = Date.now() - startTime;

    console.log("ANTHROPIC USAGE:", anthropicResponse.usage);

    if (!anthropicResponse.text) {
      const emptyResponseError = new Error("No content returned from Anthropic");
      emptyResponseError.status = 502;
      emptyResponseError.code = "invalid_response";
      emptyResponseError.model = anthropicResponse.model || anthropicConfig.model;
      emptyResponseError.publicMessage = "No content returned from Anthropic";
      throw emptyResponseError;
    }

    // Await log success only after confirming a non-empty AI response
    try {
      await logUsage({
        lead_id: null,
        user_id,
        email: email || null,
        task_type: resolved_task_type,
        product: 'digital_resume',
        model: anthropicResponse.model || anthropicConfig.model,
        deployment_name: null,
        azure_request_id: anthropicResponse.requestId || null,
        usage: anthropicResponse.usage,
        response_time_ms: responseTimeMs,
        is_success: true
      });
    } catch (loggingError) {
      console.error("Introduction usage logging error:", loggingError);
    }

    return res.status(200).json({
      success: true,
      introduction: anthropicResponse.text,
    });

  } catch (apiError) {
    const responseTimeMs = Date.now() - startTime;
    console.error("Anthropic API Error in generate-introduction:", {
      status: apiError.status || 502,
      code: apiError.code || "unknown_code",
      message: apiError.message,
    });
    
    // Await log failure
    try {
      await logUsage({
        lead_id: null,
        user_id,
        email: email || null,
        task_type: resolved_task_type,
        product: 'digital_resume',
        model: apiError.model || anthropicConfig.model,
        deployment_name: null,
        azure_request_id: null,
        usage: null,
        response_time_ms: responseTimeMs,
        is_success: false,
        error_message: apiError.message
      });
    } catch (loggingError) {
      console.error("Introduction failure logging error:", loggingError);
    }

    const responseStatus = apiError.status >= 400 && apiError.status < 600 ? apiError.status : 502;
    return res.status(responseStatus).json({ 
      status: responseStatus,
      code: apiError.code || "unknown_code",
      message: apiError.publicMessage || apiError.message,
      error: apiError.publicMessage || apiError.message,
    });
  }
  };
}

export default createGenerateIntroductionHandler();
