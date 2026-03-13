
import { Prisma, V2_GolfFeeType, V2_BookingFeeStatus } from '@prisma/erp-clean';
import Decimal from 'decimal.js';
type PrismaClientOrTransaction = Prisma.TransactionClient;
// ===== Types =====
interface FeeSlot {
  type: V2_GolfFeeType;
  price: Decimal;
  bookingMemberId?: string | null;
}
interface ConnectMemberFeeConfig {
  type: V2_GolfFeeType;
  /** 가격 오버라이드 (없으면 기존 unassigned 슬롯 가격 유지) */
  priceOverride?: Decimal;
}
interface ConnectMemberResult {
  connectedFees: Array<{
    feeId: string;
    type: V2_GolfFeeType;
    price: Decimal;
    /** true면 새로 생성됨, false면 기존 슬롯 assign */
    created: boolean;
  }>;
  priceChanged: boolean;
}
// ===== BookingFee 생성 (진입점) =====
/**
 * 예약 생성 시 BookingFee + fee 슬롯을 한번에 생성하고 service handle 반환
 */
export async function createBookingFee(
  tx: PrismaClientOrTransaction,
  input: { bookingId: string; slots: FeeSlot[] }
) {
  const totalAmount = input.slots.reduce(
    (sum, s) => sum.plus(s.price),
    new Decimal(0)
  );
  const bookingFee = await tx.v2_BookingFee.create({
    data: {
      status: V2_BookingFeeStatus.PENDING,
      totalAmount,
      discountAmount: new Decimal(0),
      finalAmount: totalAmount,
      paidAmount: new Decimal(0),
      bookingId: input.bookingId,
      items: {
        create: input.slots.map((s) => ({
          type: s.type,
          price: s.price,
          bookingMemberId: s.bookingMemberId ?? null,
        })),
      },
    },
  });
  return bookingFeeService(tx, bookingFee.id);
}
// ===== Factory =====
/**
 * 기존 BookingFee에 대한 fee 라이프사이클 관리 서비스
 *
 * 모든 오퍼레이션은 내부적으로 BookingFee.totalAmount/finalAmount를 자동 동기화한다.
 * 호출하는 쪽은 총액 관리를 신경 쓸 필요 없음.
 */
export function bookingFeeService(
  tx: PrismaClientOrTransaction,
  bookingFeeId: string
) {
  // ── 내부: active fee 합산으로 BookingFee 총액 재계산 ──
  async function syncTotals(): Promise<{ totalAmountDiff: Decimal }> {
    const activeFees = await tx.v2_BookingMemberFee.findMany({
      where: { bookingFeeId, supersededFeeId: null },
      select: { price: true },
    });
    const newTotal = activeFees.reduce(
      (sum, f) => sum.plus(new Decimal(f.price)),
      new Decimal(0)
    );
    const current = await tx.v2_BookingFee.findUniqueOrThrow({
      where: { id: bookingFeeId },
      select: { totalAmount: true, discountAmount: true },
    });
    const currentTotal = new Decimal(current.totalAmount);
    const discountAmount = new Decimal(current.discountAmount);
    const diff = newTotal.minus(currentTotal);
    if (!diff.equals(0)) {
      await tx.v2_BookingFee.update({
        where: { id: bookingFeeId },
        data: {
          totalAmount: newTotal,
          finalAmount: newTotal.minus(discountAmount),
        },
      });
    }
    return { totalAmountDiff: diff };
  }
  // ── 내부: 특정 타입의 unassigned 슬롯 찾기 ──
  async function findUnassignedSlot(type: V2_GolfFeeType) {
    return tx.v2_BookingMemberFee.findFirst({
      where: {
        bookingFeeId,
        type,
        bookingMemberId: null,
        supersededFeeId: null,
      },
    });
  }
  return {
    /**
     * 멤버 연결: 타입별로 unassigned 슬롯 assign 또는 새로 생성
     *
     * - unassigned 슬롯 있음 → assign (priceOverride 시 가격도 변경)
     * - unassigned 슬롯 없음 → 새 fee 생성
     * - 완료 후 BookingFee 총액 자동 동기화
     */
    async connectMember(
      bookingMemberId: string,
      feeConfigs: ConnectMemberFeeConfig[]
    ): Promise<ConnectMemberResult> {
      const connectedFees: ConnectMemberResult['connectedFees'] = [];
      let priceChanged = false;
      for (const config of feeConfigs) {
        const unassigned = await findUnassignedSlot(config.type);
        if (unassigned) {
          const currentPrice = new Decimal(unassigned.price);
          const finalPrice = config.priceOverride ?? currentPrice;
          const priceUpdated = !currentPrice.equals(finalPrice);
          await tx.v2_BookingMemberFee.update({
            where: { id: unassigned.id },
            data: {
              bookingMemberId,
              ...(priceUpdated && { price: finalPrice }),
            },
          });
          if (priceUpdated) priceChanged = true;
          connectedFees.push({
            feeId: unassigned.id,
            type: config.type,
            price: finalPrice,
            created: false,
          });
        } else {
          const price = config.priceOverride ?? new Decimal(0);
          const created = await tx.v2_BookingMemberFee.create({
            data: {
              bookingFeeId,
              bookingMemberId,
              type: config.type,
              price,
            },
          });
          priceChanged = true;
          connectedFees.push({
            feeId: created.id,
            type: config.type,
            price,
            created: true,
          });
        }
      }
      await syncTotals();
      return { connectedFees, priceChanged };
    },
    /**
     * 멤버 fee 해제: 해당 멤버의 전 active fee hard delete
     *
     * - payment link 정리
     * - supersede chain 참조 해제
     * - 완료 후 BookingFee 총액 자동 동기화
     */
    async disconnectMember(bookingMemberId: string): Promise<void> {
      const memberFees = await tx.v2_BookingMemberFee.findMany({
        where: {
          bookingFeeId,
          bookingMemberId,
          supersededFeeId: null,
        },
      });
      for (const fee of memberFees) {
        await tx.v2_BookingMemberPayment_BookingMemberFee.deleteMany({
          where: { feeId: fee.id },
        });
        await tx.v2_BookingMemberFee.updateMany({
          where: { supersededFeeId: fee.id },
          data: { supersededFeeId: null },
        });
        await tx.v2_BookingMemberFee.delete({
          where: { id: fee.id },
        });
      }
      await syncTotals();
    },
    /**
     * fee 가격 변경 (in-place)
     *
     * - 재계산, 수동 수정 등에 사용
     * - 완료 후 BookingFee 총액 자동 동기화
     */
    async updatePrice(feeId: string, newPrice: Decimal): Promise<void> {
      await tx.v2_BookingMemberFee.update({
        where: { id: feeId },
        data: { price: newPrice },
      });
      await syncTotals();
    },
    /** 외부에서 명시적으로 총액 재계산이 필요할 때 (마이그레이션 기간용) */
    syncTotals,
  };
}
---
사용 예시: 예약 생성
// create-booking-core.ts — Before
await prisma.v2_BookingFee.create({
  data: {
    status: V2_BookingFeeStatus.PENDING,
    totalAmount,
    discountAmount: new Decimal(0),
    finalAmount: totalAmount,
    bookingId: booking.id,
    items: {
      create: feeItems.map((item) => ({
        type: item.type as V2_GolfFeeType,
        price: item.price,
        bookingMemberId: item.bookingMemberId,
      })),
    },
  },
});
// create-booking-core.ts — After
await createBookingFee(prisma, {
  bookingId: booking.id,
  slots: feeItems,
});
사용 예시: 멤버 추가
// add-member.ts — Before (100줄+)
const feeItems = await tx.v2_BookingMemberFee.findMany({ where: { bookingFeeId } });
let totalAmountAccumulator = new Decimal(0);
const greenFeeItem = feeItems.find(item => item.type === 'GREEN_FEE' && item.bookingMemberId === null && ...);
if (greenFeeItem) {
  if (overridePrice !== null) {
    if (!currentPrice.equals(overridePrice)) {
      await tx.v2_BookingMemberFee.update({ ... });
      totalAmountAccumulator = totalAmountAccumulator.plus(priceDiff);
    } else {
      await tx.v2_BookingMemberFee.update({ ... });
    }
  }
}
// ... CART_FEE 처리 80줄 ...
// ... FOOD_BEVERAGE_FEE 처리 ...
// ... NO_CADDY_FEE 처리 ...
// ... CLUB_RENTAL_FEE 처리 ...
await tx.v2_BookingFee.update({ data: { totalAmount: ..., finalAmount: ... } });
// add-member.ts — After
const fee = bookingFeeService(tx, booking.bookingFee.id);
await fee.connectMember(bookingMember.id, [
  { type: V2_GolfFeeType.GREEN_FEE, priceOverride: shareholderGreenFeePrice ?? designatedGreenFeePrice ?? undefined },
  { type: V2_GolfFeeType.CART_FEE, priceOverride: isCartFeeIncluded ? new Decimal(0) : undefined },
  { type: V2_GolfFeeType.FOOD_BEVERAGE_FEE },
  { type: V2_GolfFeeType.NO_CADDY_FEE },
  { type: V2_GolfFeeType.CLUB_RENTAL_FEE },
]);
사용 예시: 멤버 삭제
// remove-member.ts — Before (40줄)
const activeFees = await tx.v2_BookingMemberFee.findMany({ ... });
for (const fee of activeFees) {
  const baseFee = await tx.v2_BookingMemberFee.findFirst({ where: { supersededFeeId: fee.id } });
  if (baseFee) {
    await tx.v2_BookingMemberFee.update({ ... });
    await tx.v2_BookingMemberPayment_BookingMemberFee.deleteMany({ ... });
    await tx.v2_BookingMemberFee.delete({ ... });
  } else {
    await tx.v2_BookingMemberFee.update({ ... });
  }
}
// remove-member.ts — After
const fee = bookingFeeService(tx, booking.bookingFee.id);
await fee.disconnectMember(bookingMemberId);