import { Router, type IRouter } from "express";
import { analyzeSeo } from "../lib/seoAnalyzer";

const router: IRouter = Router();

router.post("/seo/analyze", async (req, res): Promise<void> => {
  const { url, keywords } = req.body as { url?: string; keywords?: string[] };
  if (!url || typeof url !== "string") {
    res.status(400).json({ error: "url is required" });
    return;
  }
  try {
    new URL(url);
  } catch {
    res.status(400).json({ error: "Invalid URL" });
    return;
  }
  try {
    const result = await analyzeSeo(url, keywords ?? []);
    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
});

export default router;
