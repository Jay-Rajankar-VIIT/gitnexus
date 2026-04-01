import type {
  NormalizedReviewFinding,
  ReviewCategory,
  ReviewSeverity,
  ReviewSummaryStats,
  SynthesizedReviewReport,
} from './types';

const CATEGORIES: ReviewCategory[] = ['bug', 'security', 'performance', 'style'];
const SEVERITIES: ReviewSeverity[] = ['critical', 'high', 'medium', 'low', 'info'];
const CONFIDENCE_BASE_WEIGHT = 0.5;
const CONFIDENCE_MULTIPLIER = 0.5;

const severityWeight: Record<ReviewSeverity, number> = {
  critical: 25,
  high: 12,
  medium: 6,
  low: 2,
  info: 1,
};

const createStats = (findings: NormalizedReviewFinding[]): ReviewSummaryStats => {
  const byCategory = {
    bug: 0,
    security: 0,
    performance: 0,
    style: 0,
  } as Record<ReviewCategory, number>;

  const bySeverity = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
  } as Record<ReviewSeverity, number>;

  for (const finding of findings) {
    byCategory[finding.category] += 1;
    bySeverity[finding.severity] += 1;
  }

  return {
    totalFindings: findings.length,
    byCategory,
    bySeverity,
  };
};

const calculateQualityScore = (findings: NormalizedReviewFinding[]): number => {
  const penalty = findings.reduce((sum, f) => {
    const confidenceFactor = CONFIDENCE_BASE_WEIGHT + (f.confidence * CONFIDENCE_MULTIPLIER);
    return sum + (severityWeight[f.severity] * confidenceFactor);
  }, 0);

  return Math.max(0, Math.round(100 - penalty));
};

const displayLineNumber = (line: number): number => Math.max(1, line);

const formatFinding = (finding: NormalizedReviewFinding): string => {
  const line =
    typeof finding.startLine === 'number'
      ? `:${displayLineNumber(finding.startLine)}${typeof finding.endLine === 'number' && finding.endLine !== finding.startLine ? `-${displayLineNumber(finding.endLine)}` : ''}`
      : '';
  return `- [${finding.severity.toUpperCase()}] ${finding.filePath}${line}\n  Evidence: ${finding.evidence}\n  Recommendation: ${finding.recommendation}`;
};

export const synthesizeReviewReport = (
  findings: NormalizedReviewFinding[],
): SynthesizedReviewReport => {
  const sectionedFindings = {
    bug: [] as NormalizedReviewFinding[],
    security: [] as NormalizedReviewFinding[],
    performance: [] as NormalizedReviewFinding[],
    style: [] as NormalizedReviewFinding[],
  };

  for (const finding of findings) {
    sectionedFindings[finding.category].push(finding);
  }

  const stats = createStats(findings);
  const qualityScore = calculateQualityScore(findings);

  const markdownSections: string[] = [];
  markdownSections.push('## Review Summary');
  markdownSections.push(`- Quality Score: **${qualityScore}/100**`);
  markdownSections.push(`- Total Findings: **${stats.totalFindings}**`);
  markdownSections.push('');
  markdownSections.push('## Findings by Category');

  for (const category of CATEGORIES) {
    markdownSections.push(`### ${category[0].toUpperCase()}${category.slice(1)} (${sectionedFindings[category].length})`);
    if (sectionedFindings[category].length === 0) {
      markdownSections.push('- No findings');
    } else {
      markdownSections.push(...sectionedFindings[category].map(formatFinding));
    }
    markdownSections.push('');
  }

  const textLines: string[] = [];
  textLines.push(`Review Summary: quality=${qualityScore}/100, findings=${stats.totalFindings}`);
  textLines.push(`Severity counts: ${SEVERITIES.map(s => `${s}=${stats.bySeverity[s]}`).join(', ')}`);
  textLines.push(`Category counts: ${CATEGORIES.map(c => `${c}=${stats.byCategory[c]}`).join(', ')}`);
  for (const category of CATEGORIES) {
    textLines.push(`${category.toUpperCase()}:`);
    const entries = sectionedFindings[category];
    if (entries.length === 0) {
      textLines.push('  - none');
      continue;
    }
    for (const finding of entries) {
      const line =
        typeof finding.startLine === 'number'
          ? `${displayLineNumber(finding.startLine)}${typeof finding.endLine === 'number' && finding.endLine !== finding.startLine ? `-${displayLineNumber(finding.endLine)}` : ''}`
          : '-';
      textLines.push(
        `  - [${finding.severity}] ${finding.filePath}:${line} :: ${finding.recommendation}`,
      );
    }
  }

  return {
    findings,
    sectionedFindings,
    stats,
    qualityScore,
    markdown: markdownSections.join('\n').trim(),
    text: textLines.join('\n').trim(),
  };
};
