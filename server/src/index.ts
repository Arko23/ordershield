import type { Server } from "node:http";
import { createApp } from "./app";
import { connectDatabase, disconnectDatabase } from "./config/database";
import { getEnv } from "./config/env";
import { getFirebaseAdminAuth } from "./config/firebase";
import { Order, Product, Shop, User } from "./models";

let server: Server | null = null;
let isShuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  console.log(`[ordershield-server] received ${signal}, shutting down gracefully...`);

  try {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server?.close((err) => {
          if (err) {
            reject(err);
            return;
          }
          resolve();
        });
      });
    }

    await disconnectDatabase();
    console.log("[ordershield-server] shutdown complete");
    process.exit(0);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown shutdown error";
    console.error(`[ordershield-server] error during shutdown: ${message}`);
    process.exit(1);
  }
}

async function bootstrap(): Promise<void> {
  const env = getEnv();

  await connectDatabase();

  // Ensure unique & compound indexes exist before the first request on cold/fresh DBs
  await Promise.all([Shop.init(), User.init(), Product.init(), Order.init()]);

  // Initialize Firebase Admin eagerly so credential issues fail fast on boot
  getFirebaseAdminAuth();

  const app = createApp({ clientOrigin: env.CLIENT_ORIGIN });

  server = app.listen(env.PORT, () => {
    console.log(
      `[ordershield-server] listening on http://localhost:${env.PORT} (${env.NODE_ENV})`
    );
  });

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });

  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
}

bootstrap().catch((err: unknown) => {
  const message =
    err instanceof Error ? err.message : "Unexpected bootstrap failure";
  console.error(`[ordershield-server] failed to start:\n${message}`);
  process.exit(1);
});
