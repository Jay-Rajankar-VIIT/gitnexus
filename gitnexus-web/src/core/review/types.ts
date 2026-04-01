import type { ProviderConfig } from '../llm/types';
import type { FileEntry } from '../../services/zip';

export type ReviewCategory = 'bug' | 'security' | 'performance' | 'style';
export type ReviewSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export interface ReviewSubmissionRequest {
  files: FileEntry[];
  language: string;
  projectContext?: string;
  projectName?: string;
  providerConfig: ProviderConfig;
  maxFindingsPerCategory?: number;
}

export interface RawReviewFinding {
  filePath: string;
  startLine?: number;
  endLine?: number;
  severity?: string;
  category?: string;
  evidence: string;
  recommendation: string;
  confidence?: number;
}

export interface NormalizedReviewFinding {
  id: string;
  filePath: string;
  startLine?: number;
  endLine?: number;
  severity: ReviewSeverity;
  category: ReviewCategory;
  evidence: string;
  recommendation: string;
  confidence: number;
  sources: ReviewCategory[];
}

export interface ReviewSummaryStats {
  totalFindings: number;
  byCategory: Record<ReviewCategory, number>;
  bySeverity: Record<ReviewSeverity, number>;
}

export interface SynthesizedReviewReport {
  findings: NormalizedReviewFinding[];
  sectionedFindings: Record<ReviewCategory, NormalizedReviewFinding[]>;
  stats: ReviewSummaryStats;
  qualityScore: number;
  markdown: string;
  text: string;
}

export interface ReviewSubmissionResult {
  report: SynthesizedReviewReport;
}
