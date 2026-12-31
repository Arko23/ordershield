import cors from "cors";
import express, { type Express, type Request, type Response } from "express";
import { getDatabaseStatus } from "./config/database";
import { getEnv } from "./config/env";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { authRouter } from "./routes/authRoutes";
import { orderRouter } from "./routes/orderRoutes";
import { productRouter } from "./routes/productRoutes";

export interface CreateAppOptions {
  clientOrigin?: string;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();
  const clientOrigin = options.clientOrigin ?? getEnv().CLIENT_ORIGIN;

  app.disable("x-powered-by");

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });

  app.use(
    cors({
      origin: clientOrigin,
      credentials: true,
      exposedHeaders: ["Idempotent-Replay"],
    })
  );
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req: Request, res: Response) => {
    res.status(200).json({
      status: "ok",
      service: "ordershield-server",
      database: getDatabaseStatus(),
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/products", productRouter);
  app.use("/api/v1/orders", orderRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
