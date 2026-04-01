import { v4 as uuidv4 } from 'uuid';
import type {
  RawReviewFinding,
  NormalizedReviewFinding,
  ReviewCategory,
  ReviewSeverity,
} from './types';

const CATEGORY_ORDER: ReviewCategory[] = ['bug', 'security', 'performance', 'style'];
const SEVERITY_ORDER: ReviewSeverity[] = ['critical', 'high', 'medium', 'low', 'info'];
const DUPLICATE_CONFIDENCE_BOOST = 0.05;

const normalizeCategory = (value: string | undefined, fallback: ReviewCategory): ReviewCategory => {
  if (!value) return fallback;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'bugs') return 'bug';
  if (normalized === 'perf') return 'performance';
  if (normalized === 'convention') return 'style';
  if (CATEGORY_ORDER.includes(normalized as ReviewCategory)) return normalized as ReviewCategory;
  return fallback;
};

const normalizeSeverity = (value: string | undefined): ReviewSeverity => {
  if (!value) return 'medium';
  const normalized = value.trim().toLowerCase();
  if (normalized === 'warn' || normalized === 'warning') return 'medium';
  if (SEVERITY_ORDER.includes(normalized as ReviewSeverity)) return normalized as ReviewSeverity;
  return 'medium';
};

const toConfidence = (value: number | undefined): number => {
  if (typeof value !== 'number' || Number.isNaN(value)) return 0.6;
  return Math.min(1, Math.max(0, value));
};

const mergeConfidenceWithBoost = (a: number, b: number): number =>
  Math.min(1, Math.max(a, b) + DUPLICATE_CONFIDENCE_BOOST);

const findingKey = (finding: NormalizedReviewFinding): string => {
  return [
    finding.filePath.toLowerCase(),
    finding.startLine ?? '',
    finding.endLine ?? '',
    finding.recommendation.trim().toLowerCase(),
  ].join('|');
};

export const normalizeAndDeduplicateFindings = (
  findingsByCategory: Record<ReviewCategory, RawReviewFinding[]>,
): NormalizedReviewFinding[] => {
  const merged = new Map<string, NormalizedReviewFinding>();

  for (const category of CATEGORY_ORDER) {
    const items = findingsByCategory[category] ?? [];
    for (const item of items) {
      const normalized: NormalizedReviewFinding = {
        id: uuidv4(),
        filePath: item.filePath,
        startLine: item.startLine,
        endLine: item.endLine,
        severity: normalizeSeverity(item.severity),
        category: normalizeCategory(item.category, category),
        evidence: item.evidence,
        recommendation: item.recommendation,
        confidence: toConfidence(item.confidence),
        sources: [category],
      };

      const key = findingKey(normalized);
      const existing = merged.get(key);
      if (!existing) {
        merged.set(key, normalized);
        continue;
      }

      const sourceSet = new Set<ReviewCategory>([...existing.sources, category]);
      const strongerSeverity =
        SEVERITY_ORDER.indexOf(normalized.severity) < SEVERITY_ORDER.indexOf(existing.severity)
          ? normalized.severity
          : existing.severity;

      merged.set(key, {
        ...existing,
        severity: strongerSeverity,
        confidence: mergeConfidenceWithBoost(existing.confidence, normalized.confidence),
        evidence: existing.evidence.length >= normalized.evidence.length ? existing.evidence : normalized.evidence,
        category: existing.category,
        sources: Array.from(sourceSet),
      });
    }
  }

  return Array.from(merged.values()).sort((a, b) => {
    const sevDelta = SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity);
    if (sevDelta !== 0) return sevDelta;
    return b.confidence - a.confidence;
  });
};
