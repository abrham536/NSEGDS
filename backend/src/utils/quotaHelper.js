/**
 * Computes the allowed monthly commodity quantity for a household based on the
 * Zone-configured QuotaRule (supporting Normal/Shortage family-size tiers and
 * per-Woreda overrides) and the household's verified familySize.
 */
const DEFAULT_GROUP_TIERS = {
  normal: [
    { minMembers: 1, maxMembers: 2, quantity: 2 },
    { minMembers: 3, maxMembers: 5, quantity: 3 },
    { minMembers: 6, maxMembers: null, quantity: 5 }
  ],
  shortage: [
    { minMembers: 1, maxMembers: 2, quantity: 1 },
    { minMembers: 3, maxMembers: 5, quantity: 2 },
    { minMembers: 6, maxMembers: null, quantity: 2 }
  ]
};

const matchTierQuantity = (tiers, familySize) => {
  if (!Array.isArray(tiers) || tiers.length === 0) return null;
  const size = Math.max(1, Number(familySize || 1));
  const sorted = [...tiers].sort((a, b) => Number(a.minMembers) - Number(b.minMembers));
  const matched = sorted.find(
    t =>
      size >= Number(t.minMembers) &&
      (t.maxMembers === null || t.maxMembers === undefined || size <= Number(t.maxMembers))
  );
  return matched ? Number(matched.quantity || 0) : null;
};

const resolveEffectiveTiers = (rule, { shortageMode, woredaId } = {}) => {
  if (!rule) return { mode: 'formula', tiers: [] };
  const isShortage = shortageMode !== undefined ? Boolean(shortageMode) : Boolean(rule.shortageMode);
  const targetWoredaId = woredaId ? woredaId.toString() : null;

  if (targetWoredaId && Array.isArray(rule.woredaOverrides)) {
    const ov = rule.woredaOverrides.find(
      o => (o.woredaId?._id || o.woredaId)?.toString() === targetWoredaId
    );
    if (ov) {
      const ovTiers = isShortage && ov.shortageTiers?.length ? ov.shortageTiers : ov.familyTiers;
      if (Array.isArray(ovTiers) && ovTiers.length > 0) {
        return { mode: isShortage ? 'shortage' : 'normal', tiers: ovTiers, isOverride: true, reason: ov.reason };
      }
    }
  }

  const ruleTiers = isShortage && rule.shortageTiers?.length ? rule.shortageTiers : rule.familyTiers;
  if (Array.isArray(ruleTiers) && ruleTiers.length > 0) {
    return { mode: isShortage ? 'shortage' : 'normal', tiers: ruleTiers, isOverride: false };
  }

  return { mode: 'formula', tiers: [] };
};

const computeAllowedQuota = (rule, familySize = 1, options = {}) => {
  if (!rule) return 0;
  const size = Math.max(1, Number(familySize || 1));

  const { tiers } = resolveEffectiveTiers(rule, options);
  const tierQty = matchTierQuantity(tiers, size);
  if (tierQty !== null) {
    return tierQty;
  }

  const perPerson = Number(rule.quantityPerPerson || 0);
  const minFloor = Number(rule.minPerHousehold || 0);
  const maxCap = Number(rule.maxPerHousehold || 0);

  const base = perPerson * size;
  const floored = minFloor > 0 ? Math.max(minFloor, base) : base;
  return maxCap > 0 ? Math.min(floored, maxCap) : floored;
};

const getFamilySizeGroup = (familySize = 1) => {
  const size = Math.max(1, Number(familySize || 1));
  if (size <= 2) return 'g1_2';
  if (size <= 5) return 'g3_5';
  return 'g6_plus';
};

module.exports = {
  DEFAULT_GROUP_TIERS,
  matchTierQuantity,
  resolveEffectiveTiers,
  computeAllowedQuota,
  getFamilySizeGroup
};
