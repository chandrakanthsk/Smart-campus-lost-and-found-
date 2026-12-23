/**
 * CampFound Intelligent Rule-Based Weighted Matching Engine
 *
 * Weights (configurable via env or defaults totaling 100%):
 * - Item name similarity:        25%
 * - Category similarity:         20%
 * - Description similarity:      20%
 * - Location similarity:         15%
 * - Brand similarity:             5%
 * - Colour similarity:            5%
 * - Date & time compatibility:   10%
 *
 * Thresholds:
 * - 85–100%: Strong Match
 * - 60–84%:  Possible Match
 * - Below 60%: Low Match
 */

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'at', 'for', 'with',
  'by', 'from', 'is', 'was', 'are', 'were', 'my', 'near', 'left', 'found',
  'lost', 'it', 'its', 'this', 'that', 'inside', 'very', 'small', 'large',
]);

function readNum(envKey, fallback) {
  const n = Number(process.env[envKey]);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function getMatchingConfig() {
  return {
    weights: {
      name: readNum('MATCH_WEIGHT_NAME', 25),
      category: readNum('MATCH_WEIGHT_CATEGORY', 20),
      description: readNum('MATCH_WEIGHT_DESCRIPTION', 20),
      location: readNum('MATCH_WEIGHT_LOCATION', 15),
      brand: readNum('MATCH_WEIGHT_BRAND', 5),
      color: readNum('MATCH_WEIGHT_COLOR', 5),
      datetime: readNum('MATCH_WEIGHT_DATETIME', 10),
    },
    thresholds: {
      strong: readNum('MATCH_THRESHOLD_STRONG', 85),
      possible: readNum('MATCH_THRESHOLD_POSSIBLE', 60),
    },
  };
}

function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(text) {
  return normalizeText(text)
    .split(' ')
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i += 1) dp[i][0] = i;
  for (let j = 0; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

function fuzzyWordSim(w1, w2) {
  if (w1 === w2) return 1;
  if (w1.includes(w2) || w2.includes(w1)) return 0.9;
  const maxLen = Math.max(w1.length, w2.length);
  if (maxLen === 0) return 0;
  const dist = levenshtein(w1, w2);
  const sim = 1 - dist / maxLen;
  return sim >= 0.72 ? sim : 0;
}

function textSimilarity(a, b) {
  const normA = normalizeText(a);
  const normB = normalizeText(b);
  if (!normA && !normB) return null; // both missing
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  const toksA = tokenize(normA);
  const toksB = tokenize(normB);
  if (!toksA.length || !toksB.length) {
    const dist = levenshtein(normA, normB);
    return Math.max(0, 1 - dist / Math.max(normA.length, normB.length));
  }

  let matchedWeightA = 0;
  for (const ta of toksA) {
    let best = 0;
    for (const tb of toksB) {
      best = Math.max(best, fuzzyWordSim(ta, tb));
    }
    matchedWeightA += best;
  }
  let matchedWeightB = 0;
  for (const tb of toksB) {
    let best = 0;
    for (const ta of toksA) {
      best = Math.max(best, fuzzyWordSim(tb, ta));
    }
    matchedWeightB += best;
  }

  const recall = matchedWeightA / toksA.length;
  const precision = matchedWeightB / toksB.length;
  const dice = recall + precision > 0 ? (2 * recall * precision) / (recall + precision) : 0;
  const fullFuzzy = Math.max(0, 1 - levenshtein(normA, normB) / Math.max(normA.length, normB.length));
  return Math.min(1, Math.max(dice, fullFuzzy * 0.9));
}

function dateTimeCompatibility(lostItem, foundItem) {
  const lostDate = String(lostItem.date_lost || '').slice(0, 10);
  const foundDate = String(foundItem.date_found || '').slice(0, 10);
  if (!lostDate || !foundDate) return 0.5;

  const lostTs = Date.parse(`${lostDate}T${lostItem.time_lost || '00:00'}:00Z`);
  const foundTs = Date.parse(`${foundDate}T${foundItem.time_found || '23:59'}:00Z`);
  if (Number.isNaN(lostTs) || Number.isNaN(foundTs)) return 0.5;

  const diffHours = (foundTs - lostTs) / (1000 * 60 * 60);
  const diffDays = diffHours / 24;

  if (diffHours >= -2) {
    if (diffDays <= 1) return 1.0;
    if (diffDays <= 3) return 0.92;
    if (diffDays <= 7) return 0.8;
    if (diffDays <= 14) return 0.65;
    if (diffDays <= 30) return 0.45;
    return 0.25;
  }
  // Found slightly before reported approximate lost time (clock/memory variance)
  if (diffHours >= -24) return 0.55;
  if (diffDays >= -3) return 0.2;
  return 0.05;
}

const COLOR_SYNONYMS = {
  grey: 'gray',
  silver: 'gray',
  navy: 'blue',
  sky: 'blue',
  emerald: 'green',
  maroon: 'red',
  crimson: 'red',
  violet: 'purple',
  gold: 'yellow',
};

function normalizeColor(c) {
  const n = normalizeText(c);
  if (!n) return '';
  return n
    .split(' ')
    .map((t) => COLOR_SYNONYMS[t] || t)
    .join(' ');
}

function computeMatch(lostItem, foundItem) {
  const config = getMatchingConfig();
  const w = config.weights;

  const nameSim = textSimilarity(lostItem.item_name, foundItem.item_name) ?? 0;
  const catSim =
    normalizeText(lostItem.category) === normalizeText(foundItem.category)
      ? 1
      : (textSimilarity(lostItem.category, foundItem.category) ?? 0) * 0.5;
  const descSim = textSimilarity(
    `${lostItem.description} ${lostItem.extra_info || ''}`,
    `${foundItem.description} ${foundItem.extra_info || ''}`
  ) ?? 0;
  const locSim = textSimilarity(
    lostItem.custom_location || lostItem.location,
    foundItem.custom_location || foundItem.location
  ) ?? 0;

  // Optional attributes: brand & colour (gracefully award partial neutral credit only when both missing)
  const rawBrandSim = textSimilarity(lostItem.brand, foundItem.brand);
  const brandScore = rawBrandSim === null ? 0.5 : rawBrandSim;

  const rawColorSim = textSimilarity(
    normalizeColor(lostItem.color),
    normalizeColor(foundItem.color)
  );
  const colorScore = rawColorSim === null ? 0.5 : rawColorSim;

  const dtScore = dateTimeCompatibility(lostItem, foundItem);

  const totalWeight = w.name + w.category + w.description + w.location + w.brand + w.color + w.datetime || 100;
  const rawPoints =
    nameSim * w.name +
    catSim * w.category +
    descSim * w.description +
    locSim * w.location +
    brandScore * w.brand +
    colorScore * w.color +
    dtScore * w.datetime;

  const score = Math.round((rawPoints / totalWeight) * 1000) / 10;

  let tier = 'Low Match';
  if (score >= config.thresholds.strong) tier = 'Strong Match';
  else if (score >= config.thresholds.possible) tier = 'Possible Match';

  const breakdown = {
    name: Math.round(nameSim * 100),
    category: Math.round(catSim * 100),
    description: Math.round(descSim * 100),
    location: Math.round(locSim * 100),
    brand: rawBrandSim === null ? null : Math.round(brandScore * 100),
    color: rawColorSim === null ? null : Math.round(colorScore * 100),
    datetime: Math.round(dtScore * 100),
  };

  const matchedAttributes = [];
  if (nameSim >= 0.6) matchedAttributes.push('Item Name');
  if (catSim >= 0.9) matchedAttributes.push('Category');
  if (descSim >= 0.4) matchedAttributes.push('Description Keywords');
  if (locSim >= 0.5) matchedAttributes.push('Campus Location');
  if (rawBrandSim !== null && rawBrandSim >= 0.7) matchedAttributes.push('Brand');
  if (rawColorSim !== null && rawColorSim >= 0.7) matchedAttributes.push('Colour');
  if (dtScore >= 0.75) matchedAttributes.push('Date & Time');

  const explanation =
    matchedAttributes.length > 0
      ? `Rule-based weighted analysis matched on: ${matchedAttributes.join(', ')} (${score}% overall).`
      : `Low attribute overlap detected across name, category, location, and description (${score}%).`;

  return { score, tier, breakdown, matchedAttributes, explanation };
}

/**
 * Recalculates matches for a lost or found report and updates DB + notifications.
 */
function recalculateMatchesForLost(db, createNotification, lostItemId) {
  const lost = db.prepare('SELECT * FROM lost_items WHERE id = ? AND is_archived = 0').get(lostItemId);
  if (!lost) return [];

  if (['Recovered', 'Closed'].includes(lost.status)) return [];

  const foundItems = db
    .prepare("SELECT * FROM found_items WHERE is_archived = 0 AND status NOT IN ('Returned')")
    .all();

  const results = [];
  let hasPossibleOrStrong = false;

  const upsert = db.prepare(`
    INSERT INTO item_matches (lost_item_id, found_item_id, score, tier, breakdown_json, matched_attributes, explanation, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(lost_item_id, found_item_id) DO UPDATE SET
      score = excluded.score,
      tier = excluded.tier,
      breakdown_json = excluded.breakdown_json,
      matched_attributes = excluded.matched_attributes,
      explanation = excluded.explanation,
      updated_at = datetime('now')
  `);

  for (const found of foundItems) {
    const res = computeMatch(lost, found);
    if (res.score >= 30) {
      upsert.run(
        lost.id,
        found.id,
        res.score,
        res.tier,
        JSON.stringify(res.breakdown),
        res.matchedAttributes.join(', '),
        res.explanation
      );
      results.push({ foundId: found.id, ...res });
    }
    if (res.tier === 'Strong Match' || res.tier === 'Possible Match') {
      hasPossibleOrStrong = true;
      const isStrong = res.tier === 'Strong Match';
      if (lost.reporter_id && lost.reporter_id !== found.reporter_id) {
        createNotification({
          userId: lost.reporter_id,
          type: isStrong ? 'strong_match' : 'potential_match',
          title: isStrong ? `Strong Match Found (${res.score}%)` : `Potential Match Found (${res.score}%)`,
          message: `Found report "${found.item_name}" (${found.report_id}) matched your lost report "${lost.item_name}" (${lost.report_id}).`,
          linkUrl: '/student/matches',
          dedupeKey: `match:lost:${lost.id}:found:${found.id}:user:${lost.reporter_id}:${isStrong ? 'strong' : 'possible'}`,
        });
      }
      if (isStrong && found.reporter_id && found.reporter_id !== lost.reporter_id) {
        createNotification({
          userId: found.reporter_id,
          type: 'strong_match',
          title: `Owner Match Detected (${res.score}%)`,
          message: `A lost report "${lost.item_name}" (${lost.report_id}) strongly matches the item you found (${found.report_id}).`,
          linkUrl: '/student/matches',
          dedupeKey: `match:found:${found.id}:lost:${lost.id}:user:${found.reporter_id}:strong`,
        });
      }
      if (found.status === 'Available') {
        db.prepare("UPDATE found_items SET status = 'Potential Match Found', updated_at = datetime('now') WHERE id = ?").run(found.id);
      }
    }
  }

  if (hasPossibleOrStrong && lost.status === 'Reported') {
    db.prepare("UPDATE lost_items SET status = 'Potential Match Found', updated_at = datetime('now') WHERE id = ?").run(lost.id);
  }

  return results;
}

function recalculateMatchesForFound(db, createNotification, foundItemId) {
  const found = db.prepare('SELECT * FROM found_items WHERE id = ? AND is_archived = 0').get(foundItemId);
  if (!found || found.status === 'Returned') return [];

  const lostItems = db
    .prepare("SELECT * FROM lost_items WHERE is_archived = 0 AND status NOT IN ('Recovered', 'Closed')")
    .all();

  const results = [];
  let hasMatch = false;

  const upsert = db.prepare(`
    INSERT INTO item_matches (lost_item_id, found_item_id, score, tier, breakdown_json, matched_attributes, explanation, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(lost_item_id, found_item_id) DO UPDATE SET
      score = excluded.score,
      tier = excluded.tier,
      breakdown_json = excluded.breakdown_json,
      matched_attributes = excluded.matched_attributes,
      explanation = excluded.explanation,
      updated_at = datetime('now')
  `);

  for (const lost of lostItems) {
    const res = computeMatch(lost, found);
    if (res.score >= 30) {
      upsert.run(
        lost.id,
        found.id,
        res.score,
        res.tier,
        JSON.stringify(res.breakdown),
        res.matchedAttributes.join(', '),
        res.explanation
      );
      results.push({ lostId: lost.id, ...res });
    }
    if (res.tier === 'Strong Match' || res.tier === 'Possible Match') {
      hasMatch = true;
      const isStrong = res.tier === 'Strong Match';
      if (lost.reporter_id && lost.reporter_id !== found.reporter_id) {
        createNotification({
          userId: lost.reporter_id,
          type: isStrong ? 'strong_match' : 'potential_match',
          title: isStrong ? `Strong Match Found (${res.score}%)` : `Potential Match Found (${res.score}%)`,
          message: `Found report "${found.item_name}" (${found.report_id}) matched your lost report "${lost.item_name}" (${lost.report_id}).`,
          linkUrl: '/student/matches',
          dedupeKey: `match:lost:${lost.id}:found:${found.id}:user:${lost.reporter_id}:${isStrong ? 'strong' : 'possible'}`,
        });
      }
      if (lost.status === 'Reported') {
        db.prepare("UPDATE lost_items SET status = 'Potential Match Found', updated_at = datetime('now') WHERE id = ?").run(lost.id);
      }
    }
  }

  if (hasMatch && found.status === 'Available') {
    db.prepare("UPDATE found_items SET status = 'Potential Match Found', updated_at = datetime('now') WHERE id = ?").run(found.id);
  }

  return results;
}

module.exports = {
  getMatchingConfig,
  computeMatch,
  recalculateMatchesForLost,
  recalculateMatchesForFound,
};
