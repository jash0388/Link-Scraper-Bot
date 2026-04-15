import { Router, type IRouter } from "express";
import {
  StartBotBody,
  StartBotResponse,
  StopBotResponse,
  GetBotStatusResponse,
  GetBotHistoryResponse,
  GetBotStatsResponse,
} from "@workspace/api-zod";
import {
  startBotSession,
  stopBotSession,
  getBotStatus,
  getVisitHistory,
  getBotStats,
} from "../lib/botEngine";

const router: IRouter = Router();

router.post("/bot/start", async (req, res): Promise<void> => {
  const parsed = StartBotBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  try {
    const session = await startBotSession(parsed.data);
    res.json(StartBotResponse.parse(session));
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: message });
  }
});

router.post("/bot/stop", async (_req, res): Promise<void> => {
  const session = stopBotSession();
  res.json(StopBotResponse.parse(session));
});

router.get("/bot/status", async (_req, res): Promise<void> => {
  const status = getBotStatus();
  res.json(
    GetBotStatusResponse.parse({
      session: status.session,
      isRunning: status.isRunning,
      progress: status.progress,
    })
  );
});

router.get("/bot/history", async (_req, res): Promise<void> => {
  const history = getVisitHistory();
  res.json(GetBotHistoryResponse.parse(history));
});

router.get("/bot/stats", async (_req, res): Promise<void> => {
  const stats = getBotStats();
  res.json(GetBotStatsResponse.parse(stats));
});

export default router;
