import assert from "node:assert/strict";
import { Types } from "mongoose";
import { connectDatabase, disconnectDatabase } from "../config/database";
import { Product, Shop } from "../models";
import {
  lockStockAtomically,
  releaseStockAtomically,
} from "../services/inventoryService";
import { AppError } from "../utils/errors";

async function runAtomicStockVerification(): Promise<void> {
  const uniqueSuffix = `${Date.now()}-${Math.floor(Math.random() * 100_000)}`;
  let createdShopId: Types.ObjectId | null = null;
  let createdProductId: Types.ObjectId | null = null;

  try {
    await connectDatabase();

    const shop = await Shop.create({
      name: `Atomic Stock Test Shop ${uniqueSuffix}`,
      slug: `atomic-stock-test-${uniqueSuffix}`,
      status: "ACTIVE",
      lowStockThreshold: 2,
      highRiskThreshold: 70,
      ownerUserId: new Types.ObjectId(),
    });
    createdShopId = shop._id;

    const product = await Product.create({
      shopId: shop._id,
      sku: `ATOMIC-${uniqueSuffix}`.toUpperCase().slice(0, 40),
      name: "Atomic Concurrency Verification SKU",
      variant: "Test-Unit",
      priceBdt: 1250,
      availableStock: 5,
      reservedStock: 0,
      lowStockThreshold: 2,
      isActive: true,
    });
    createdProductId = product._id;

    const shopId = shop._id.toString();
    const productId = product._id.toString();

    // 1. Fire 20 concurrent lockStockAtomically(qty: 1) calls against availableStock = 5
    const lockResults = await Promise.allSettled(
      Array.from({ length: 20 }, () =>
        lockStockAtomically({ shopId, productId, quantity: 1 })
      )
    );

    const lockSucceeded = lockResults.filter(
      (result): result is PromiseFulfilledResult<Awaited<ReturnType<typeof lockStockAtomically>>> =>
        result.status === "fulfilled"
    );
    const lockFailed = lockResults.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected"
    );

    assert.equal(
      lockSucceeded.length,
      5,
      `Expected exactly 5 lock successes, got ${lockSucceeded.length}`
    );
    assert.equal(
      lockFailed.length,
      15,
      `Expected exactly 15 lock failures, got ${lockFailed.length}`
    );

    for (const failure of lockFailed) {
      assert.ok(
        failure.reason instanceof AppError,
        `Expected AppError on lock failure, got ${String(failure.reason)}`
      );
      assert.equal(failure.reason.statusCode, 409);
      assert.equal(failure.reason.code, "INSUFFICIENT_STOCK");
    }

    const afterLock = await Product.findById(product._id).lean();
    assert.ok(afterLock, "Temporary product missing after lock test");
    assert.equal(
      afterLock.availableStock,
      0,
      `Expected availableStock === 0 after locks, got ${afterLock.availableStock}`
    );
    assert.equal(
      afterLock.reservedStock,
      5,
      `Expected reservedStock === 5 after locks, got ${afterLock.reservedStock}`
    );

    console.log(
      "[verifyAtomicStock] PASS Lock Concurrency: 20 concurrent locks -> 5 succeeded, 15 rejected (409 INSUFFICIENT_STOCK), DB state = { availableStock: 0, reservedStock: 5 }"
    );

    // 2. Fire 10 concurrent releaseStockAtomically(qty: 1) calls against reservedStock = 5
    const releaseResults = await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        releaseStockAtomically({ shopId, productId, quantity: 1 })
      )
    );

    const releaseSucceeded = releaseResults.filter(
      (result): result is PromiseFulfilledResult<Awaited<ReturnType<typeof releaseStockAtomically>>> =>
        result.status === "fulfilled"
    );
    const releaseFailed = releaseResults.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected"
    );

    assert.equal(
      releaseSucceeded.length,
      5,
      `Expected exactly 5 release successes, got ${releaseSucceeded.length}`
    );
    assert.equal(
      releaseFailed.length,
      5,
      `Expected exactly 5 release failures, got ${releaseFailed.length}`
    );

    for (const failure of releaseFailed) {
      assert.ok(
        failure.reason instanceof AppError,
        `Expected AppError on release failure, got ${String(failure.reason)}`
      );
      assert.equal(failure.reason.statusCode, 409);
      assert.equal(failure.reason.code, "INSUFFICIENT_RESERVED_STOCK");
    }

    const afterRelease = await Product.findById(product._id).lean();
    assert.ok(afterRelease, "Temporary product missing after release test");
    assert.equal(
      afterRelease.availableStock,
      5,
      `Expected availableStock === 5 after releases, got ${afterRelease.availableStock}`
    );
    assert.equal(
      afterRelease.reservedStock,
      0,
      `Expected reservedStock === 0 after releases, got ${afterRelease.reservedStock}`
    );

    console.log(
      "[verifyAtomicStock] PASS Release Concurrency: 10 concurrent releases -> 5 succeeded, 5 rejected (409 INSUFFICIENT_RESERVED_STOCK), DB state = { availableStock: 5, reservedStock: 0 }"
    );
    console.log(
      "[verifyAtomicStock] ALL ATOMIC STOCK CONCURRENCY ASSERTIONS PASSED"
    );
  } finally {
    if (createdProductId) {
      await Product.deleteOne({ _id: createdProductId }).catch(() => undefined);
    }
    if (createdShopId) {
      await Shop.deleteOne({ _id: createdShopId }).catch(() => undefined);
    }
    await disconnectDatabase();
  }
}

runAtomicStockVerification().catch((err: unknown) => {
  console.error("[verifyAtomicStock] Verification failed:", err);
  process.exitCode = 1;
});
