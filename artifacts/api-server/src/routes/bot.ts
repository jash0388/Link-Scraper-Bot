import { Router, type IRouter } from "express";
import {
  StartBotBody,
  StartBotResponse,
  StopBotResponse,
  GetBotStatusResponse,
  GetBotHistoryResponse,
  GetBotStatsResponse,
  PingSearchEnginesBody,
  PingSearchEnginesResponse,
} from "@workspace/api-zod";
import {
  startBotSession,
  stopBotSession,
  getBotStatus,
  getVisitHistory,
  getBotStats,
  pingSearchEngines,
} from "../lib/botEngine";

const router: IRouter = Router();

router.post("/bot/start", async (req, res): Promise<void> => {
  const parsed = StartBotBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  try {
    const session = await startBotSession(parsed.data as Parameters<typeof startBotSession>[0]);
    res.json(StartBotResponse.parse(session));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: msg });
  }
});

router.post("/bot/stop", async (_req, res): Promise<void> => {
  res.json(StopBotResponse.parse(stopBotSession()));
});

router.get("/bot/status", async (_req, res): Promise<void> => {
  const s = getBotStatus();
  res.json(GetBotStatusResponse.parse({ session: s.session, isRunning: s.isRunning, progress: s.progress }));
});

router.get("/bot/history", async (_req, res): Promise<void> => {
  res.json(GetBotHistoryResponse.parse(getVisitHistory()));
});

router.get("/bot/stats", async (_req, res): Promise<void> => {
  res.json(GetBotStatsResponse.parse(getBotStats()));
});

router.post("/bot/ping", async (req, res): Promise<void> => {
  const parsed = PingSearchEnginesBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const result = await pingSearchEngines(parsed.data.url);
  res.json(PingSearchEnginesResponse.parse(result));
});

export default router;
