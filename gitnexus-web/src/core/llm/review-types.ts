/**
 * Code Review Types
 * 
 * Type definitions for the AI-Driven Code Review and Bug Detection system.
 * Supports multi-agent review pipeline with structured report output.
 */

/**
 * Supported languages for code review
 */
export type ReviewLanguage = 'python' | 'java' | 'javascript' | 'typescript' | 'auto';

/**
 * Severity levels for review findings
 */
export type ReviewSeverity = 'critical' | 'warning' | 'info';

/**
 * Categories of review findings
 */
export type ReviewCategory = 'bug' | 'security' | 'performance' | 'style';

/**
 * A single finding from the code review
 */
export interface ReviewFinding {
  id: string;
  category: ReviewCategory;
  severity: ReviewSeverity;
  title: string;
  description: string;
  filePath: string;
  startLine?: number;
  endLine?: number;
  suggestion?: string;
  codeSnippet?: string;
}

/**
 * Summary of findings per category
 */
export interface CategorySummary {
  category: ReviewCategory;
  totalFindings: number;
  critical: number;
  warning: number;
  info: number;
  summary: string;
}

/**
 * The complete code review report
 */
export interface CodeReviewReport {
  id: string;
  timestamp: number;
  projectName: string;
  language: ReviewLanguage;
  /** Overall quality score 0-100 */
  qualityScore: number;
  findings: ReviewFinding[];
  categorySummaries: CategorySummary[];
  overallSummary: string;
  recommendations: string[];
  /** Total files analyzed */
  filesAnalyzed: number;
  /** Total lines analyzed */
  linesAnalyzed: number;
}

/**
 * Status of the review pipeline
 */
export type ReviewPipelineStatus = 
  | 'idle'
  | 'initializing'
  | 'bug-detection'
  | 'security-audit'
  | 'performance-review'
  | 'style-review'
  | 'aggregating'
  | 'completed'
  | 'error';

/**
 * Progress of the review pipeline
 */
export interface ReviewProgress {
  status: ReviewPipelineStatus;
  currentAgent: string;
  percent: number;
  message: string;
  /** Partial findings collected so far */
  partialFindings: ReviewFinding[];
}

/**
 * Agent labels for UI display
 */
export const REVIEW_AGENT_LABELS: Record<string, { label: string; icon: string; description: string }> = {
  'bug-detection': {
    label: 'Bug Detection',
    icon: '🐛',
    description: 'Identifying potential bugs, logic errors, and runtime issues',
  },
  'security-audit': {
    label: 'Security Audit',
    icon: '🔒',
    description: 'Checking for security vulnerabilities and unsafe patterns',
  },
  'performance-review': {
    label: 'Performance Review',
    icon: '⚡',
    description: 'Analyzing performance bottlenecks and optimization opportunities',
  },
  'style-review': {
    label: 'Code Style',
    icon: '✨',
    description: 'Reviewing code style, readability, and documentation',
  },
  'aggregating': {
    label: 'Generating Report',
    icon: '📊',
    description: 'Aggregating findings and computing quality score',
  },
};

/**
 * Severity display configuration
 */
export const SEVERITY_CONFIG: Record<ReviewSeverity, { label: string; color: string; bgColor: string; borderColor: string }> = {
  critical: {
    label: 'Critical',
    color: 'text-red-400',
    bgColor: 'bg-red-500/15',
    borderColor: 'border-red-500/30',
  },
  warning: {
    label: 'Warning',
    color: 'text-amber-400',
    bgColor: 'bg-amber-500/15',
    borderColor: 'border-amber-500/30',
  },
  info: {
    label: 'Info',
    color: 'text-blue-400',
    bgColor: 'bg-blue-500/15',
    borderColor: 'border-blue-500/30',
  },
};

/**
 * Category display configuration
 */
export const CATEGORY_CONFIG: Record<ReviewCategory, { label: string; icon: string; color: string }> = {
  bug: { label: 'Bugs', icon: '🐛', color: 'text-red-400' },
  security: { label: 'Security', icon: '🔒', color: 'text-amber-400' },
  performance: { label: 'Performance', icon: '⚡', color: 'text-cyan-400' },
  style: { label: 'Code Style', icon: '✨', color: 'text-violet-400' },
};
