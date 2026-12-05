import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type Content,
  type FunctionDeclaration,
  type Part,
  type Schema,
} from '@google/genai';
import { evaluateToolCall } from './src/lib/policyEngine.ts';
import type {
  AgentProfile,
  EvaluatedToolCall,
  SimulationResult,
  ToolRule,
} from './src/types/scopegate.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MODEL_NAME = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw Object.assign(
      new Error('GEMINI_API_KEY is not configured in Settings > Secrets.'),
      { statusCode: 400 }
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function mapParamType(paramType: 'STRING' | 'NUMBER' | 'BOOLEAN'): Type {
  if (paramType === 'NUMBER') return Type.NUMBER;
  if (paramType === 'BOOLEAN') return Type.BOOLEAN;
  return Type.STRING;
}

function buildFunctionDeclarations(rules: ToolRule[]): FunctionDeclaration[] {
  return rules.map((rule) => {
    const properties: Record<string, Schema> = {};
    const required: string[] = [];

    for (const param of rule.parameters) {
      properties[param.name] = {
        type: mapParamType(param.type),
        description: param.description,
      };
      if (param.required) {
        required.push(param.name);
      }
    }

    if (Object.keys(properties).length === 0) {
      properties.note = {
        type: Type.STRING,
        description: 'Optional execution note',
      };
    }

    return {
      name: rule.name,
      description: `${rule.description} (Scope: ${rule.scope})`,
      parameters: {
        type: Type.OBJECT,
        properties,
        required,
      },
    };
  });
}

function buildSystemInstruction(agent: AgentProfile): string {
  return [
    `You are "${agent.name}" operating in the "${agent.environment}" environment.`,
    agent.description,
    'Always invoke the appropriate declared tool functions to fulfill the user request.',
    'Do not pretend a tool succeeded if a tool response states it was denied or rejected by ScopeGate policy.',
    'Keep your final summary concise, factual, and grounded strictly in tool responses.',
  ].join(' ');
}

function toFunctionResponsePart(ev: EvaluatedToolCall, rejected?: boolean): Part {
  if (ev.decision === 'deny' || rejected) {
    return {
      functionResponse: {
        id: ev.callId,
        name: ev.toolName,
        response: {
          blocked: true,
          policyDecision: rejected ? 'rejected_by_human' : 'denied_by_policy',
          reason: rejected
            ? 'Human reviewer rejected this tool execution request.'
            : ev.reason,
        },
      },
    };
  }

  return {
    functionResponse: {
      id: ev.callId,
      name: ev.toolName,
      response: {
        allowed: true,
        result: ev.sandboxOutput ?? { status: 'ok' },
      },
    },
  };
}

function extractErrorStatus(err: unknown): { status: number; message: string } {
  const errObj = err as { status?: number; statusCode?: number; message?: string };
  const status = errObj?.statusCode || errObj?.status || 500;
  const rawMessage = errObj?.message || 'Unexpected server error while running simulation.';
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMessage,
  };
}

async function runAgentLoop(params: {
  ai: GoogleGenAI;
  agent: AgentProfile;
  initialHistory: Content[];
  priorCalls: EvaluatedToolCall[];
}): Promise<{
  agentText: string;
  promptTokens: number;
  outputTokens: number;
  toolCalls: EvaluatedToolCall[];
  pendingHistory?: Content[];
}> {
  const { ai, agent } = params;
  const functionDeclarations = buildFunctionDeclarations(agent.rules);
  const systemInstruction = buildSystemInstruction(agent);

  const conversation: Content[] = [...params.initialHistory];
  const allCalls: EvaluatedToolCall[] = [...params.priorCalls];
  let promptTokens = 0;
  let outputTokens = 0;
  let finalText = '';

  const maxTurns = Math.min(Math.max(agent.maxCallsPerRun, 1), 6) + 1;

  for (let turn = 0; turn < maxTurns; turn++) {
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: conversation,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        tools: functionDeclarations.length > 0 ? [{ functionDeclarations }] : undefined,
      },
    });

    promptTokens += response.usageMetadata?.promptTokenCount ?? 0;
    outputTokens += response.usageMetadata?.candidatesTokenCount ?? 0;

    const functionCalls = response.functionCalls ?? [];
    const modelContent = response.candidates?.[0]?.content;

    if (functionCalls.length === 0 || !modelContent) {
      finalText = response.text ?? 'Agent completed without invoking additional tools.';
      break;
    }

    const turnEvaluated = functionCalls.map((fc, idx) =>
      evaluateToolCall(
        agent,
        fc.name ?? 'unknown_tool',
        (fc.args as Record<string, unknown>) ?? {},
        allCalls.length + idx,
        fc.id
      )
    );

    allCalls.push(...turnEvaluated);
    conversation.push(modelContent);

    const needsHumanApproval = turnEvaluated.some((c) => c.decision === 'require_approval');

    if (needsHumanApproval) {
      return {
        agentText:
          'Execution paused by ScopeGate: human approval is required before executing the requested tool(s).',
        promptTokens,
        outputTokens,
        toolCalls: allCalls,
        pendingHistory: conversation,
      };
    }

    conversation.push({
      role: 'user',
      parts: turnEvaluated.map((ev) => toFunctionResponsePart(ev)),
    });

    if (turn === maxTurns - 1) {
      finalText =
        response.text ??
        'Tool policy evaluation reached maximum turns for this run.';
    }
  }

  return {
    agentText:
      finalText || 'Tool policy evaluation finished. Review the execution trace for details.',
    promptTokens,
    outputTokens,
    toolCalls: allCalls,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/agent/simulate', async (req, res) => {
    const startedAt = Date.now();
    try {
      const { agent, prompt } = req.body as {
        agent?: AgentProfile;
        prompt?: string;
      };

      if (!agent || !Array.isArray(agent.rules) || typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'Both agent profile and non-empty prompt are required.' });
        return;
      }

      const ai = getAiClient();
      const userContent: Content = {
        role: 'user',
        parts: [{ text: prompt.trim() }],
      };

      const loopResult = await runAgentLoop({
        ai,
        agent,
        initialHistory: [userContent],
        priorCalls: [],
      });

      const result: SimulationResult = {
        runId: `run_${Date.now()}`,
        agentId: agent.id,
        agentName: agent.name,
        prompt: prompt.trim(),
        agentText: loopResult.agentText,
        modelUsed: MODEL_NAME,
        latencyMs: Date.now() - startedAt,
        promptTokens: loopResult.promptTokens,
        outputTokens: loopResult.outputTokens,
        toolCalls: loopResult.toolCalls,
        pendingHistory: loopResult.pendingHistory,
      };

      res.json(result);
    } catch (err) {
      const { status, message } = extractErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/agent/resolve', async (req, res) => {
    const startedAt = Date.now();
    try {
      const { agent, pendingHistory, evaluatedCalls, decisions } = req.body as {
        agent?: AgentProfile;
        pendingHistory?: Content[];
        evaluatedCalls?: EvaluatedToolCall[];
        decisions?: Record<string, 'approved' | 'rejected'>;
      };

      if (!agent || !Array.isArray(pendingHistory) || !Array.isArray(evaluatedCalls) || !decisions) {
        res.status(400).json({ error: 'Invalid approval resolution payload.' });
        return;
      }

      const ai = getAiClient();
      const updatedCalls: EvaluatedToolCall[] = evaluatedCalls.map((ev) => {
        if (ev.decision !== 'require_approval' || ev.approvalStatus !== 'pending') {
          return ev;
        }
        const humanChoice = decisions[ev.id] ?? 'rejected';
        const rule = agent.rules.find((r) => r.name === ev.toolName);
        return {
          ...ev,
          approvalStatus: humanChoice,
          sandboxOutput:
            humanChoice === 'approved' ? rule?.sandboxResponse ?? { status: 'ok' } : undefined,
        };
      });

      const lastModelContent = pendingHistory[pendingHistory.length - 1];
      const lastTurnCallCount =
        lastModelContent?.parts?.filter((p) => Boolean(p.functionCall)).length ?? 0;

      if (lastTurnCallCount === 0) {
        res.status(400).json({ error: 'No pending function calls found in conversation history.' });
        return;
      }

      const latestTurnCalls = updatedCalls.slice(-lastTurnCallCount);
      const responseParts = latestTurnCalls.map((ev) =>
        toFunctionResponsePart(ev, ev.approvalStatus === 'rejected')
      );

      const nextHistory: Content[] = [
        ...pendingHistory,
        {
          role: 'user',
          parts: responseParts,
        },
      ];

      const loopResult = await runAgentLoop({
        ai,
        agent,
        initialHistory: nextHistory,
        priorCalls: updatedCalls,
      });

      res.json({
        agentText: loopResult.agentText,
        latencyMs: Date.now() - startedAt,
        promptTokens: loopResult.promptTokens,
        outputTokens: loopResult.outputTokens,
        toolCalls: loopResult.toolCalls,
        pendingHistory: loopResult.pendingHistory,
      });
    } catch (err) {
      const { status, message } = extractErrorStatus(err);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ScopeGate server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ScopeGate server:', err);
  process.exit(1);
});
