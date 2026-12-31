import mongoose from "mongoose";
import { getEnv } from "./env";

export type DatabaseStatus = "connected" | "disconnected";

/**
 * Connects to MongoDB using Mongoose with explicit server selection timeouts.
 * Never logs the raw MONGODB_URI to protect credentials.
 */
export async function connectDatabase(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }

  const env = getEnv();

  mongoose.set("strictQuery", true);

  await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000,
  });

  console.log(
    `[database] connected to MongoDB (db: ${mongoose.connection.name || "default"})`
  );

  return mongoose;
}

/**
 * Cleanly closes the active Mongoose connection during graceful shutdown.
 */
export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState === 0) {
    return;
  }

  await mongoose.disconnect();
  console.log("[database] disconnected from MongoDB");
}

/**
 * Returns a simplified health status for liveness/readiness reporting.
 */
export function getDatabaseStatus(): DatabaseStatus {
  return mongoose.connection.readyState === 1 ? "connected" : "disconnected";
}
