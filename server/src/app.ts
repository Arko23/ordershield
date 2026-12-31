import cors from "cors";
import express, { type Express, type Request, type Response } from "express";

export function createApp(): Express {
  const app = express();

  const clientOrigin = process.env.CLIENT_ORIGIN || "http://localhost:3000";

  app.use(
    cors({
      origin: clientOrigin,
      credentials: true,
    })
  );
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req: Request, res: Response) => {
    res.status(200).json({
      status: "ok",
      service: "ordershield-server",
      timestamp: new Date().toISOString(),
    });
  });

  return app;
}
