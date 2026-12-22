export function adaptPixelRatio(currentRatio, maxRatio, frameAverageMs) {
  if (frameAverageMs > 30 && currentRatio > 1) {
    return Math.max(1, currentRatio - 0.25);
  }
  if (frameAverageMs < 18 && currentRatio < maxRatio) {
    return Math.min(maxRatio, currentRatio + 0.25);
  }
  return currentRatio;
}
