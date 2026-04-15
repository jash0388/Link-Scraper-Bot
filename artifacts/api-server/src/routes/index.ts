import { Router, type IRouter } from "express";
import healthRouter from "./health";
import botRouter from "./bot";
import seoRouter from "./seo";

const router: IRouter = Router();

router.use(healthRouter);
router.use(botRouter);
router.use(seoRouter);

export default router;
