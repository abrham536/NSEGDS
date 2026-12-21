/**
 * Computes the allowed monthly commodity quantity for a household based on the
 * Zone-configured QuotaRule and the household's verified familySize.
 *
 * Supports:
 * - Explicit family-size tiers (e.g., 1-2 -> 2 kg, 3 -> 3 kg, 4 -> 4 kg, 5+ -> 5 kg)
 * - Or formula with minimum household floor & maximum household cap:
 *     min(max(minPerHousehold, quantityPerPerson * familySize), maxPerHousehold)
 */
const computeAllowedQuota = (rule, familySize = 1) => {
  if (!rule) return 0;
  const size = Math.max(1, Number(familySize || 1));

  if (Array.isArray(rule.familyTiers) && rule.familyTiers.length > 0) {
    const sorted = [...rule.familyTiers].sort((a, b) => a.minMembers - b.minMembers);
    const matched = sorted.find(
      t =>
        size >= Number(t.minMembers) &&
        (t.maxMembers === null || t.maxMembers === undefined || size <= Number(t.maxMembers))
    );
    if (matched) {
      return Number(matched.quantity || 0);
    }
  }

  const perPerson = Number(rule.quantityPerPerson || 0);
  const minFloor = Number(rule.minPerHousehold || 0);
  const maxCap = Number(rule.maxPerHousehold || 0);

  const base = perPerson * size;
  const floored = minFloor > 0 ? Math.max(minFloor, base) : base;
  return maxCap > 0 ? Math.min(floored, maxCap) : floored;
};

module.exports = { computeAllowedQuota };
