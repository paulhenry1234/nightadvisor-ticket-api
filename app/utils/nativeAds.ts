export type NativeAdSlot = {
  __nativeAd: true;
  slotId: string;
  id: string;
};

const DEFAULT_INTERVALS = [10, 12];

const sanitizeIntervals = (intervals?: number[]) => {
  if (!intervals || intervals.length === 0) {
    return DEFAULT_INTERVALS;
  }
  const filtered = intervals
    .map((value) => Math.max(1, Math.floor(value)))
    .filter((value) => Number.isFinite(value) && value > 0);
  return filtered.length > 0 ? filtered : DEFAULT_INTERVALS;
};

const createAdSlot = (slotId: string, order: number): NativeAdSlot => ({
  __nativeAd: true,
  slotId: slotId || "default",
  id: `${slotId || "default"}-ad-${order}`,
});

export const injectNativeAds = <T,>(
  items: T[],
  slotId: string,
  intervals?: number[]
): Array<T | NativeAdSlot> => {
  const sequence = sanitizeIntervals(intervals);
  if (!items || items.length === 0) return items;

  const injected: Array<T | NativeAdSlot> = [];
  let sequenceIndex = 0;
  let countdown = sequence[sequenceIndex];
  let adCount = 0;

  items.forEach((item, index) => {
    injected.push(item);
    countdown -= 1;

    const shouldInsertAd =
      countdown <= 0 && (index < items.length - 1 || items.length >= sequence[sequenceIndex]);

    if (shouldInsertAd) {
      injected.push(createAdSlot(slotId, adCount));
      adCount += 1;
      sequenceIndex = (sequenceIndex + 1) % sequence.length;
      countdown = sequence[sequenceIndex];
    }
  });

  return injected;
};

export const isNativeAdSlot = (value: unknown): value is NativeAdSlot => {
  return Boolean(value && typeof value === "object" && (value as any).__nativeAd);
};
