import assert from "node:assert/strict";
import { Types } from "mongoose";
import { connectDatabase, disconnectDatabase } from "../config/database";
import { Order, Product, Shop, User } from "../models";
import {
  createOrderAtomically,
  getShopOrderSummary,
  MAX_ORDER_ITEM_QTY,
  transitionOrderStatusAtomically,
  type CreateOrderResult,
  type TransitionOrderStatusResult,
} from "../services/orderService";
import { AppError } from "../utils/errors";
import { normalizeBdPhone } from "../utils/phone";

function verifyPhoneNormalization(): void {
  const validInputs = [
    "+8801711-000000",
    "008801711000000",
    "8801711000000",
    "01711 000 000",
    "(01711).000-000",
    "০১৭১১-০০০০০০",
    "+৮৮০১৭১১-০০০০০০",
    "৮৮০১৭১১ ০০০ ০০০",
  ];

  for (const input of validInputs) {
    assert.equal(
      normalizeBdPhone(input),
      "01711000000",
      `Expected '${input}' to normalize to 01711000000`
    );
  }

  const invalidInputs = ["01211000000", "0171100000", "+88017110000000", "abc"];
  for (const input of invalidInputs) {
    assert.throws(
      () => normalizeBdPhone(input),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 400 &&
        err.code === "INVALID_BD_PHONE",
      `Expected '${input}' to throw 400 INVALID_BD_PHONE`
    );
  }

  console.log(
    "[verifyOrderConcurrency] PASS BD Phone Normalization (ASCII + Bengali numerals)"
  );
}

async function runOrderConcurrencyVerification(): Promise<void> {
  verifyPhoneNormalization();

  const uniqueSuffix = `${Date.now()}-${Math.floor(Math.random() * 100_000)}`;
  let createdShopId: Types.ObjectId | null = null;
  let createdUserId: Types.ObjectId | null = null;

  try {
    await connectDatabase();

    // Ensure unique indexes exist before concurrent multi-document transactions start
    await Promise.all([Shop.init(), User.init(), Product.init(), Order.init()]);

    const tempOwnerId = new Types.ObjectId();

    const shop = await Shop.create({
      name: `Order Concurrency Test Shop ${uniqueSuffix}`,
      slug: `order-concurrency-test-${uniqueSuffix}`,
      status: "ACTIVE",
      lowStockThreshold: 2,
      highRiskThreshold: 70,
      ownerUserId: tempOwnerId,
    });
    createdShopId = shop._id;

    const user = await User.create({
      _id: tempOwnerId,
      firebaseUid: `verify-order-concurrency-${uniqueSuffix}`,
      email: `verify-order-concurrency-${uniqueSuffix}@ordershield.local`,
      displayName: "Concurrency Test Owner",
      role: "OWNER",
      shopId: shop._id,
      fcmTokens: [],
    });
    createdUserId = user._id;

    const shopId = shop._id.toString();
    const userId = user._id.toString();

    const baseCustomer = {
      name: "Tanvir Ahmed",
      phoneRaw: "+8801711-000000",
      address: "House 12, Road 4, Dhanmondi",
      district: "Dhaka",
    };

    // -------------------------------------------------------------------------
    // 1. Idempotent Replay Concurrency
    // 10 concurrent creates with SAME Idempotency-Key ordering qty 2 from stock 10
    // -------------------------------------------------------------------------
    const productIdem = await Product.create({
      shopId: shop._id,
      sku: `IDEM-${uniqueSuffix}`.toUpperCase().slice(0, 40),
      name: "Idempotency Concurrency Test SKU",
      variant: "Black-L",
      priceBdt: 1450,
      availableStock: 10,
      reservedStock: 0,
      lowStockThreshold: 2,
      isActive: true,
    });

    const sharedIdempotencyKey = `idem-key-${uniqueSuffix}`;
    const idemSettled = await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        createOrderAtomically({
          shopId,
          createdBy: userId,
          idempotencyKey: sharedIdempotencyKey,
          customer: baseCustomer,
          items: [{ productId: productIdem._id.toString(), qty: 2 }],
          source: "MANUAL",
        })
      )
    );

    const idemFulfilled = idemSettled.filter(
      (result): result is PromiseFulfilledResult<CreateOrderResult> =>
        result.status === "fulfilled"
    );
    const idemRejected = idemSettled.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected"
    );

    assert.equal(
      idemRejected.length,
      0,
      `Expected 0 rejections in idempotency test, got ${idemRejected.length}: ${idemRejected
        .map((r) => String(r.reason))
        .join("; ")}`
    );
    assert.equal(idemFulfilled.length, 10);

    const freshCreates = idemFulfilled.filter(
      (r) => r.value.idempotentReplay === false
    );
    const replayCreates = idemFulfilled.filter(
      (r) => r.value.idempotentReplay === true
    );

    assert.equal(
      freshCreates.length,
      1,
      `Expected exactly 1 fresh order creation, got ${freshCreates.length}`
    );
    assert.equal(
      replayCreates.length,
      9,
      `Expected exactly 9 idempotent replays, got ${replayCreates.length}`
    );

    const canonicalOrderId = freshCreates[0]!.value.order._id.toString();
    for (const entry of idemFulfilled) {
      assert.equal(entry.value.order._id.toString(), canonicalOrderId);
      assert.equal(entry.value.order.customer.phoneNormalized, "01711000000");
      assert.equal(entry.value.order.totalBdt, 2900);
    }

    const idemOrderCount = await Order.countDocuments({
      shopId: shop._id,
      idempotencyKey: sharedIdempotencyKey,
    });
    assert.equal(idemOrderCount, 1);

    const afterIdemProduct = await Product.findById(productIdem._id).lean();
    assert.ok(afterIdemProduct);
    assert.equal(afterIdemProduct.availableStock, 8);
    assert.equal(afterIdemProduct.reservedStock, 2);

    console.log(
      "[verifyOrderConcurrency] PASS 1. Idempotent Replay Concurrency: 10 concurrent creates -> 1 fresh + 9 replays, 1 Order in DB, Product = { availableStock: 8, reservedStock: 2 }"
    );

    // -------------------------------------------------------------------------
    // 2. Oversell Prevention Concurrency
    // 12 concurrent creates with DISTINCT Idempotency-Keys ordering qty 1 from stock 4
    // -------------------------------------------------------------------------
    const productOversell = await Product.create({
      shopId: shop._id,
      sku: `OVERSELL-${uniqueSuffix}`.toUpperCase().slice(0, 40),
      name: "Oversell Prevention Test SKU",
      variant: "Yellow-M",
      priceBdt: 990,
      availableStock: 4,
      reservedStock: 0,
      lowStockThreshold: 1,
      isActive: true,
    });

    const oversellSettled = await Promise.allSettled(
      Array.from({ length: 12 }, (_, idx) =>
        createOrderAtomically({
          shopId,
          createdBy: userId,
          idempotencyKey: `oversell-key-${uniqueSuffix}-${idx}`,
          customer: baseCustomer,
          items: [{ productId: productOversell._id.toString(), qty: 1 }],
          source: "MANUAL",
        })
      )
    );

    const oversellSucceeded = oversellSettled.filter(
      (result): result is PromiseFulfilledResult<CreateOrderResult> =>
        result.status === "fulfilled"
    );
    const oversellFailed = oversellSettled.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected"
    );

    assert.equal(
      oversellSucceeded.length,
      4,
      `Expected exactly 4 oversell test successes, got ${oversellSucceeded.length}`
    );
    assert.equal(
      oversellFailed.length,
      8,
      `Expected exactly 8 oversell test failures, got ${oversellFailed.length}`
    );

    for (const failure of oversellFailed) {
      assert.ok(
        failure.reason instanceof AppError,
        `Expected AppError on oversell failure, got ${String(failure.reason)}`
      );
      assert.equal(failure.reason.statusCode, 409);
      assert.equal(failure.reason.code, "INSUFFICIENT_STOCK");
    }

    const afterOversellProduct = await Product.findById(
      productOversell._id
    ).lean();
    assert.ok(afterOversellProduct);
    assert.equal(afterOversellProduct.availableStock, 0);
    assert.equal(afterOversellProduct.reservedStock, 4);

    console.log(
      "[verifyOrderConcurrency] PASS 2. Oversell Prevention Concurrency: 12 distinct concurrent orders against stock 4 -> 4 succeeded, 8 rejected (409 INSUFFICIENT_STOCK), Product = { availableStock: 0, reservedStock: 4 }"
    );

    // -------------------------------------------------------------------------
    // 3A. Lifecycle Transition Race: Concurrent DELIVERED vs RETURNED on SHIPPED
    // -------------------------------------------------------------------------
    const productShippedRace = await Product.create({
      shopId: shop._id,
      sku: `SHIPRACE-${uniqueSuffix}`.toUpperCase().slice(0, 40),
      name: "Shipped Transition Race SKU",
      variant: "OneSize",
      priceBdt: 1200,
      availableStock: 10,
      reservedStock: 0,
      lowStockThreshold: 2,
      isActive: true,
    });

    const { order: shippedOrder } = await createOrderAtomically({
      shopId,
      createdBy: userId,
      idempotencyKey: `shipped-race-${uniqueSuffix}`,
      customer: baseCustomer,
      items: [{ productId: productShippedRace._id.toString(), qty: 2 }],
      source: "MANUAL",
    });

    const shippedOrderId = shippedOrder._id.toString();
    await transitionOrderStatusAtomically({
      shopId,
      orderId: shippedOrderId,
      nextStatus: "CONFIRMED",
    });
    await transitionOrderStatusAtomically({
      shopId,
      orderId: shippedOrderId,
      nextStatus: "PACKED",
    });
    await transitionOrderStatusAtomically({
      shopId,
      orderId: shippedOrderId,
      nextStatus: "SHIPPED",
    });

    const shippedRaceSettled = await Promise.allSettled([
      transitionOrderStatusAtomically({
        shopId,
        orderId: shippedOrderId,
        nextStatus: "DELIVERED",
      }),
      transitionOrderStatusAtomically({
        shopId,
        orderId: shippedOrderId,
        nextStatus: "RETURNED",
      }),
    ]);

    const shippedRaceWon = shippedRaceSettled.filter(
      (result): result is PromiseFulfilledResult<TransitionOrderStatusResult> =>
        result.status === "fulfilled"
    );
    const shippedRaceLost = shippedRaceSettled.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected"
    );

    assert.equal(
      shippedRaceWon.length,
      1,
      `Expected exactly 1 winning transition between DELIVERED and RETURNED, got ${shippedRaceWon.length}`
    );
    assert.equal(
      shippedRaceLost.length,
      1,
      `Expected exactly 1 losing transition, got ${shippedRaceLost.length}`
    );

    const loserError = shippedRaceLost[0]!.reason;
    assert.ok(loserError instanceof AppError);
    assert.equal(loserError.statusCode, 409);
    assert.equal(loserError.code, "INVALID_ORDER_TRANSITION");

    const winner = shippedRaceWon[0]!.value;
    const afterShippedRaceProduct = await Product.findById(
      productShippedRace._id
    ).lean();
    assert.ok(afterShippedRaceProduct);

    if (winner.order.status === "DELIVERED") {
      assert.equal(winner.stockMutation, "COMMITTED");
      assert.equal(winner.order.stockState, "COMMITTED");
      assert.equal(afterShippedRaceProduct.availableStock, 8);
      assert.equal(afterShippedRaceProduct.reservedStock, 0);
    } else {
      assert.equal(winner.order.status, "RETURNED");
      assert.equal(winner.stockMutation, "RELEASED");
      assert.equal(winner.order.stockState, "RELEASED");
      assert.equal(afterShippedRaceProduct.availableStock, 10);
      assert.equal(afterShippedRaceProduct.reservedStock, 0);
    }

    console.log(
      `[verifyOrderConcurrency] PASS 3A. DELIVERED vs RETURNED Race: winner=${winner.order.status} (${winner.stockMutation}), loser=409 INVALID_ORDER_TRANSITION, Product = { availableStock: ${afterShippedRaceProduct.availableStock}, reservedStock: ${afterShippedRaceProduct.reservedStock} }`
    );

    // -------------------------------------------------------------------------
    // 3B. Lifecycle Transition Race: 5 concurrent CANCELLED on PENDING order
    // -------------------------------------------------------------------------
    const productCancelRace = await Product.create({
      shopId: shop._id,
      sku: `CANCELRACE-${uniqueSuffix}`.toUpperCase().slice(0, 40),
      name: "Cancel Transition Race SKU",
      variant: "Std",
      priceBdt: 800,
      availableStock: 10,
      reservedStock: 0,
      lowStockThreshold: 2,
      isActive: true,
    });

    const { order: cancelOrder } = await createOrderAtomically({
      shopId,
      createdBy: userId,
      idempotencyKey: `cancel-race-${uniqueSuffix}`,
      customer: baseCustomer,
      items: [{ productId: productCancelRace._id.toString(), qty: 2 }],
      source: "MANUAL",
    });

    const cancelRaceSettled = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        transitionOrderStatusAtomically({
          shopId,
          orderId: cancelOrder._id.toString(),
          nextStatus: "CANCELLED",
        })
      )
    );

    const cancelWon = cancelRaceSettled.filter(
      (result): result is PromiseFulfilledResult<TransitionOrderStatusResult> =>
        result.status === "fulfilled"
    );
    const cancelLost = cancelRaceSettled.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected"
    );

    assert.equal(
      cancelWon.length,
      1,
      `Expected exactly 1 winning CANCELLED transition, got ${cancelWon.length}`
    );
    assert.equal(
      cancelLost.length,
      4,
      `Expected exactly 4 losing CANCELLED transitions, got ${cancelLost.length}`
    );

    assert.equal(cancelWon[0]!.value.order.status, "CANCELLED");
    assert.equal(cancelWon[0]!.value.order.stockState, "RELEASED");
    assert.equal(cancelWon[0]!.value.stockMutation, "RELEASED");

    for (const failure of cancelLost) {
      assert.ok(failure.reason instanceof AppError);
      assert.equal(failure.reason.statusCode, 409);
      assert.equal(failure.reason.code, "INVALID_ORDER_TRANSITION");
    }

    const afterCancelRaceProduct = await Product.findById(
      productCancelRace._id
    ).lean();
    assert.ok(afterCancelRaceProduct);
    assert.equal(afterCancelRaceProduct.availableStock, 10);
    assert.equal(afterCancelRaceProduct.reservedStock, 0);

    console.log(
      "[verifyOrderConcurrency] PASS 3B. Concurrent Cancel Race: 5 concurrent CANCELLED -> 1 succeeded (RELEASED), 4 rejected (409 INVALID_ORDER_TRANSITION), Product = { availableStock: 10, reservedStock: 0 }"
    );

    // -------------------------------------------------------------------------
    // 4. Idempotency-Key Payload Mismatch Guard (409 IDEMPOTENCY_KEY_MISMATCH)
    // -------------------------------------------------------------------------
    await assert.rejects(
      () =>
        createOrderAtomically({
          shopId,
          createdBy: userId,
          idempotencyKey: sharedIdempotencyKey,
          customer: baseCustomer,
          items: [{ productId: productIdem._id.toString(), qty: 3 }],
          source: "MANUAL",
        }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 409 &&
        err.code === "IDEMPOTENCY_KEY_MISMATCH",
      "Expected 409 IDEMPOTENCY_KEY_MISMATCH when reusing an Idempotency-Key with a different payload"
    );

    const afterMismatchProduct = await Product.findById(productIdem._id).lean();
    assert.ok(afterMismatchProduct);
    assert.equal(afterMismatchProduct.availableStock, 8);
    assert.equal(afterMismatchProduct.reservedStock, 2);

    console.log(
      "[verifyOrderConcurrency] PASS 4. Idempotency Payload Mismatch: reused key with different qty rejected (409 IDEMPOTENCY_KEY_MISMATCH), stock untouched = { availableStock: 8, reservedStock: 2 }"
    );

    // -------------------------------------------------------------------------
    // 5. Mixed-Case productId Consolidation & Consolidated Qty Cap Enforcement
    // -------------------------------------------------------------------------
    const productMixedCase = await Product.create({
      shopId: shop._id,
      sku: `MIXED-${uniqueSuffix}`.toUpperCase().slice(0, 40),
      name: "Mixed-Case ObjectId Consolidation SKU",
      variant: "Std",
      priceBdt: 500,
      availableStock: 10,
      reservedStock: 0,
      lowStockThreshold: 2,
      isActive: true,
    });

    const mixedLower = productMixedCase._id.toHexString().toLowerCase();
    const mixedUpper = mixedLower.toUpperCase();

    // Exceeding MAX_ORDER_ITEM_QTY across mixed-case duplicates must fail cleanly
    await assert.rejects(
      () =>
        createOrderAtomically({
          shopId,
          createdBy: userId,
          idempotencyKey: `mixed-cap-${uniqueSuffix}`,
          customer: baseCustomer,
          items: [
            { productId: mixedLower, qty: MAX_ORDER_ITEM_QTY - 100 },
            { productId: mixedUpper, qty: 200 },
          ],
          source: "MANUAL",
        }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 400 &&
        err.code === "INVALID_ORDER_QUANTITY",
      "Expected 400 INVALID_ORDER_QUANTITY when mixed-case duplicate productIds exceed MAX_ORDER_ITEM_QTY"
    );

    const { order: mixedOrder, idempotentReplay: mixedReplay } =
      await createOrderAtomically({
        shopId,
        createdBy: userId,
        idempotencyKey: `mixed-ok-${uniqueSuffix}`,
        customer: baseCustomer,
        items: [
          { productId: mixedLower, qty: 1 },
          { productId: mixedUpper, qty: 2 },
        ],
        source: "MANUAL",
      });

    assert.equal(mixedReplay, false);
    assert.equal(mixedOrder.items.length, 1);
    assert.equal(mixedOrder.items[0]!.qty, 3);
    assert.equal(mixedOrder.totalBdt, 1500);

    const afterMixedProduct = await Product.findById(
      productMixedCase._id
    ).lean();
    assert.ok(afterMixedProduct);
    assert.equal(afterMixedProduct.availableStock, 7);
    assert.equal(afterMixedProduct.reservedStock, 3);

    console.log(
      "[verifyOrderConcurrency] PASS 5. Mixed-Case productId Consolidation: lowercase + UPPERCASE merged to 1 line item (qty=3) and cap-checked, Product = { availableStock: 7, reservedStock: 3 }"
    );

    // -------------------------------------------------------------------------
    // 6. Multi-Item Partial-Failure Transaction Rollback
    // SKU-1 (locked first) has plenty of stock; SKU-2 (locked second) lacks stock.
    // -------------------------------------------------------------------------
    const rollbackIdA = new Types.ObjectId();
    const rollbackIdB = new Types.ObjectId();
    const [firstLockId, secondLockId] =
      rollbackIdA.toHexString() < rollbackIdB.toHexString()
        ? [rollbackIdA, rollbackIdB]
        : [rollbackIdB, rollbackIdA];

    const productRollbackOk = await Product.create({
      _id: firstLockId,
      shopId: shop._id,
      sku: `RB-OK-${uniqueSuffix}`.toUpperCase().slice(0, 40),
      name: "Rollback First-Locked SKU",
      variant: "Std",
      priceBdt: 750,
      availableStock: 10,
      reservedStock: 0,
      lowStockThreshold: 2,
      isActive: true,
    });

    const productRollbackShort = await Product.create({
      _id: secondLockId,
      shopId: shop._id,
      sku: `RB-SHORT-${uniqueSuffix}`.toUpperCase().slice(0, 40),
      name: "Rollback Insufficient SKU",
      variant: "Std",
      priceBdt: 650,
      availableStock: 1,
      reservedStock: 0,
      lowStockThreshold: 2,
      isActive: true,
    });

    const rollbackKey = `rollback-key-${uniqueSuffix}`;
    await assert.rejects(
      () =>
        createOrderAtomically({
          shopId,
          createdBy: userId,
          idempotencyKey: rollbackKey,
          customer: baseCustomer,
          items: [
            { productId: productRollbackOk._id.toHexString(), qty: 3 },
            { productId: productRollbackShort._id.toHexString(), qty: 5 },
          ],
          source: "MANUAL",
        }),
      (err: unknown) =>
        err instanceof AppError &&
        err.statusCode === 409 &&
        err.code === "INSUFFICIENT_STOCK",
      "Expected 409 INSUFFICIENT_STOCK on multi-item partial stock failure"
    );

    const [afterRollbackOk, afterRollbackShort, rollbackOrderCount] =
      await Promise.all([
        Product.findById(productRollbackOk._id).lean(),
        Product.findById(productRollbackShort._id).lean(),
        Order.countDocuments({ shopId: shop._id, idempotencyKey: rollbackKey }),
      ]);

    assert.ok(afterRollbackOk);
    assert.ok(afterRollbackShort);
    assert.equal(afterRollbackOk.availableStock, 10);
    assert.equal(afterRollbackOk.reservedStock, 0);
    assert.equal(afterRollbackShort.availableStock, 1);
    assert.equal(afterRollbackShort.reservedStock, 0);
    assert.equal(rollbackOrderCount, 0);

    console.log(
      "[verifyOrderConcurrency] PASS 6. Multi-Item Partial-Failure Rollback: SKU-1 lock rolled back to { availableStock: 10, reservedStock: 0 }, SKU-2 untouched { availableStock: 1, reservedStock: 0 }, 0 Orders persisted"
    );

    // Quick summary aggregation sanity assertion
    const summary = await getShopOrderSummary(shopId);
    assert.equal(summary.totalOrders, 8);
    assert.equal(summary.pendingCount, 6);
    assert.equal(summary.inProgressCount, 0);
    assert.equal(
      summary.deliveredCount + summary.cancelledOrReturnedCount,
      2
    );

    console.log(
      `[verifyOrderConcurrency] PASS Summary Aggregation: ${JSON.stringify(summary)}`
    );
    console.log(
      "[verifyOrderConcurrency] ALL ORDER CONCURRENCY & IDEMPOTENCY ASSERTIONS PASSED"
    );
  } finally {
    if (createdShopId) {
      await Order.deleteMany({ shopId: createdShopId }).catch(() => undefined);
      await Product.deleteMany({ shopId: createdShopId }).catch(
        () => undefined
      );
    }
    if (createdUserId) {
      await User.deleteOne({ _id: createdUserId }).catch(() => undefined);
    }
    if (createdShopId) {
      await Shop.deleteOne({ _id: createdShopId }).catch(() => undefined);
    }
    await disconnectDatabase();
  }
}

runOrderConcurrencyVerification().catch((err: unknown) => {
  console.error("[verifyOrderConcurrency] Verification failed:", err);
  process.exitCode = 1;
});
