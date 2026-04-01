/**
 * CodeReviewPanel - AI-Driven Code Review and Bug Detection UI
 * 
 * Displays the code review pipeline status, findings, and structured report.
 * Integrates with the multi-agent review pipeline.
 */

import { useState, useCallback } from 'react';
import {
  Play,
  Loader2,
  ChevronDown,
  ChevronRight,
  AlertTriangle,
  Shield,
  Zap,
  Sparkles,
  Bug,
  FileCode,
  BarChart3,
  ExternalLink,
} from 'lucide-react';
import { useAppState } from '../hooks/useAppState';
import { isProviderConfigured } from '../core/llm/settings-service';
import type {
  ReviewLanguage,
  ReviewFinding,
  ReviewCategory,
  ReviewSeverity,
  CodeReviewReport,
  ReviewPipelineStatus,
} from '../core/llm/review-types';
import {
  REVIEW_AGENT_LABELS,
  SEVERITY_CONFIG,
  CATEGORY_CONFIG,
} from '../core/llm/review-types';

/**
 * Severity badge component
 */
const SeverityBadge = ({ severity }: { severity: ReviewSeverity }) => {
  const config = SEVERITY_CONFIG[severity];
  return (
    <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${config.color} ${config.bgColor} border ${config.borderColor}`}>
      {config.label}
    </span>
  );
};

/**
 * Category icon component
 */
const CategoryIcon = ({ category }: { category: ReviewCategory }) => {
  switch (category) {
    case 'bug': return <Bug className="w-3.5 h-3.5 text-red-400" />;
    case 'security': return <Shield className="w-3.5 h-3.5 text-amber-400" />;
    case 'performance': return <Zap className="w-3.5 h-3.5 text-cyan-400" />;
    case 'style': return <Sparkles className="w-3.5 h-3.5 text-violet-400" />;
  }
};

/**
 * Quality score gauge component
 */
const QualityScoreGauge = ({ score }: { score: number }) => {
  let color: string;
  let label: string;
  if (score >= 90) { color = 'text-emerald-400'; label = 'Excellent'; }
  else if (score >= 70) { color = 'text-green-400'; label = 'Good'; }
  else if (score >= 50) { color = 'text-amber-400'; label = 'Needs Improvement'; }
  else if (score >= 30) { color = 'text-orange-400'; label = 'Poor'; }
  else { color = 'text-red-400'; label = 'Critical'; }

  // Circle progress
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative w-24 h-24">
        <svg className="w-24 h-24 transform -rotate-90" viewBox="0 0 80 80">
          <circle
            cx="40" cy="40" r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="6"
            className="text-border-subtle"
          />
          <circle
            cx="40" cy="40" r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="6"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            className={color}
            style={{ transition: 'stroke-dashoffset 1s ease-out' }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className={`text-2xl font-bold ${color}`}>{score}</span>
        </div>
      </div>
      <span className={`text-xs font-medium ${color}`}>{label}</span>
    </div>
  );
};

/**
 * Pipeline progress indicator
 */
const PipelineProgress = ({ status }: { status: ReviewPipelineStatus }) => {
  const stages: ReviewPipelineStatus[] = ['bug-detection', 'security-audit', 'performance-review', 'style-review', 'aggregating'];
  const stageIndex = stages.indexOf(status);

  return (
    <div className="flex flex-col gap-3 px-4 py-3">
      {stages.map((stage, idx) => {
        const info = REVIEW_AGENT_LABELS[stage];
        const isActive = stage === status;
        const isCompleted = stageIndex > idx;
        const isPending = stageIndex < idx;

        return (
          <div key={stage} className="flex items-center gap-3">
            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium shrink-0
              ${isActive ? 'bg-accent/20 text-accent ring-2 ring-accent/40' : ''}
              ${isCompleted ? 'bg-emerald-500/20 text-emerald-400' : ''}
              ${isPending ? 'bg-surface text-text-muted' : ''}`}
            >
              {isActive ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : isCompleted ? (
                '✓'
              ) : (
                idx + 1
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className={`text-sm font-medium ${isActive ? 'text-text-primary' : isCompleted ? 'text-emerald-400' : 'text-text-muted'}`}>
                {info?.icon} {info?.label || stage}
              </div>
              {isActive && info?.description && (
                <div className="text-[11px] text-text-muted mt-0.5">{info.description}</div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

/**
 * Single finding card
 */
const FindingCard = ({
  finding,
  onFileClick,
}: {
  finding: ReviewFinding;
  onFileClick: (filePath: string, startLine?: number, endLine?: number) => void;
}) => {
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div className={`border rounded-lg overflow-hidden ${SEVERITY_CONFIG[finding.severity].borderColor} ${SEVERITY_CONFIG[finding.severity].bgColor}`}>
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-start gap-2 px-3 py-2 text-left hover:bg-hover/30 transition-colors"
      >
        {isExpanded ? (
          <ChevronDown className="w-3.5 h-3.5 mt-0.5 shrink-0 text-text-muted" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 mt-0.5 shrink-0 text-text-muted" />
        )}
        <CategoryIcon category={finding.category} />
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium text-text-primary truncate">{finding.title}</div>
          {finding.filePath !== 'unknown' && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onFileClick(finding.filePath, finding.startLine, finding.endLine);
              }}
              className="text-[11px] text-accent hover:underline flex items-center gap-1 mt-0.5"
            >
              <FileCode className="w-3 h-3" />
              {finding.filePath}{finding.startLine ? `:${finding.startLine}` : ''}
              {finding.endLine && finding.endLine !== finding.startLine ? `-${finding.endLine}` : ''}
              <ExternalLink className="w-2.5 h-2.5" />
            </button>
          )}
        </div>
        <SeverityBadge severity={finding.severity} />
      </button>

      {isExpanded && (
        <div className="px-3 pb-3 pt-1 border-t border-border-subtle/50">
          <p className="text-xs text-text-secondary leading-relaxed">{finding.description}</p>
          {finding.suggestion && (
            <div className="mt-2 p-2 bg-emerald-500/10 border border-emerald-500/20 rounded text-xs text-emerald-300">
              <span className="font-medium">Suggestion: </span>{finding.suggestion}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/**
 * Category section in the report
 */
const CategorySection = ({
  category,
  findings,
  onFileClick,
}: {
  category: ReviewCategory;
  findings: ReviewFinding[];
  onFileClick: (filePath: string, startLine?: number, endLine?: number) => void;
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const config = CATEGORY_CONFIG[category];
  const criticalCount = findings.filter(f => f.severity === 'critical').length;
  const warningCount = findings.filter(f => f.severity === 'warning').length;

  return (
    <div className="border border-border-subtle rounded-lg overflow-hidden">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center gap-2 px-3 py-2.5 bg-surface hover:bg-hover transition-colors"
      >
        {isExpanded ? (
          <ChevronDown className="w-4 h-4 text-text-muted" />
        ) : (
          <ChevronRight className="w-4 h-4 text-text-muted" />
        )}
        <span className="text-base">{config.icon}</span>
        <span className="text-sm font-medium text-text-primary">{config.label}</span>
        <span className="text-[11px] text-text-muted ml-1">({findings.length})</span>
        <div className="ml-auto flex items-center gap-1.5">
          {criticalCount > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-red-500/15 text-red-400 border border-red-500/30">
              {criticalCount} critical
            </span>
          )}
          {warningCount > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30">
              {warningCount} warning
            </span>
          )}
        </div>
      </button>

      {isExpanded && findings.length > 0 && (
        <div className="p-2 space-y-2 bg-deep">
          {findings.map(finding => (
            <FindingCard key={finding.id} finding={finding} onFileClick={onFileClick} />
          ))}
        </div>
      )}

      {isExpanded && findings.length === 0 && (
        <div className="px-3 py-4 text-center text-xs text-text-muted bg-deep">
          No issues found in this category.
        </div>
      )}
    </div>
  );
};

/**
 * Main CodeReviewPanel component
 */
export const CodeReviewPanel = () => {
  const {
    fileContents,
    projectName,
    // Code review state
    reviewReport,
    reviewProgress,
    isReviewRunning,
    reviewError,
    startCodeReview,
    // Code references
    addCodeReference,
  } = useAppState();

  const [selectedLanguage, setSelectedLanguage] = useState<ReviewLanguage>('auto');

  const handleStartReview = useCallback(() => {
    startCodeReview(selectedLanguage);
  }, [startCodeReview, selectedLanguage]);

  const handleFileClick = useCallback((filePath: string, startLine?: number, endLine?: number) => {
    addCodeReference({
      filePath,
      startLine: startLine !== undefined ? Math.max(0, startLine - 1) : undefined,
      endLine: endLine !== undefined ? Math.max(0, endLine - 1) : (startLine !== undefined ? Math.max(0, startLine - 1) : undefined),
      label: 'File',
      name: filePath.split('/').pop() ?? filePath,
      source: 'ai',
    });
  }, [addCodeReference]);

  const hasCode = fileContents.size > 0;
  const isConfigured = isProviderConfigured();

  // Idle state - show start button
  if (!isReviewRunning && !reviewReport) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
        <div className="w-14 h-14 mb-4 flex items-center justify-center bg-gradient-to-br from-accent to-node-interface rounded-xl shadow-glow text-2xl">
          <BarChart3 className="w-7 h-7 text-white" />
        </div>
        <h3 className="text-base font-medium mb-2">AI Code Review</h3>
        <p className="text-sm text-text-secondary leading-relaxed mb-5 max-w-xs">
          Run a comprehensive code review with specialized AI agents for bug detection, security analysis, performance optimization, and code style.
        </p>

        {/* Language selector */}
        <div className="flex items-center gap-2 mb-4">
          <label className="text-xs text-text-muted">Language:</label>
          <select
            value={selectedLanguage}
            onChange={(e) => setSelectedLanguage(e.target.value as ReviewLanguage)}
            className="text-xs bg-elevated border border-border-subtle rounded-md px-2 py-1.5 text-text-primary focus:border-accent focus:ring-1 focus:ring-accent/20 outline-none"
          >
            <option value="auto">Auto-detect</option>
            <option value="python">Python</option>
            <option value="java">Java</option>
            <option value="javascript">JavaScript</option>
            <option value="typescript">TypeScript</option>
          </select>
        </div>

        <button
          onClick={handleStartReview}
          disabled={!hasCode || !isConfigured}
          className="flex items-center gap-2 px-5 py-2.5 bg-accent text-white rounded-lg font-medium text-sm transition-all hover:bg-accent-dim disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-accent/20"
        >
          <Play className="w-4 h-4" />
          Start Code Review
        </button>

        {!hasCode && (
          <p className="text-xs text-amber-300 mt-3 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5" />
            Load a repository first to start a review.
          </p>
        )}
        {hasCode && !isConfigured && (
          <p className="text-xs text-amber-300 mt-3 flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5" />
            Configure an LLM provider in settings.
          </p>
        )}
      </div>
    );
  }

  // Running state - show pipeline progress
  if (isReviewRunning && reviewProgress) {
    return (
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="px-4 py-3 bg-elevated/50 border-b border-border-subtle">
          <div className="flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-accent" />
            <span className="text-sm font-medium text-text-primary">
              Review in progress...
            </span>
            <span className="text-[11px] text-text-muted ml-auto">{reviewProgress.percent}%</span>
          </div>
          {/* Progress bar */}
          <div className="mt-2 h-1.5 bg-surface rounded-full overflow-hidden">
            <div
              className="h-full bg-accent rounded-full transition-all duration-500 ease-out"
              style={{ width: `${reviewProgress.percent}%` }}
            />
          </div>
        </div>

        <PipelineProgress status={reviewProgress.status} />

        {/* Partial findings */}
        {reviewProgress.partialFindings.length > 0 && (
          <div className="flex-1 overflow-y-auto px-4 pb-4 scrollbar-thin">
            <div className="text-[11px] text-text-muted uppercase tracking-wide mb-2 mt-3">
              Findings so far ({reviewProgress.partialFindings.length})
            </div>
            <div className="space-y-2">
              {reviewProgress.partialFindings.map(finding => (
                <FindingCard key={finding.id} finding={finding} onFileClick={handleFileClick} />
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Error state
  if (reviewError) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
        <div className="w-14 h-14 mb-4 flex items-center justify-center bg-red-500/15 rounded-xl text-2xl">
          <AlertTriangle className="w-7 h-7 text-red-400" />
        </div>
        <h3 className="text-base font-medium mb-2 text-red-400">Review Failed</h3>
        <p className="text-sm text-text-secondary leading-relaxed mb-5 max-w-xs">{reviewError}</p>
        <button
          onClick={handleStartReview}
          className="flex items-center gap-2 px-4 py-2 bg-accent text-white rounded-lg font-medium text-sm"
        >
          <Play className="w-4 h-4" />
          Retry Review
        </button>
      </div>
    );
  }

  // Report view
  if (reviewReport) {
    return (
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Report header */}
        <div className="px-4 py-3 bg-elevated/50 border-b border-border-subtle">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-medium text-text-primary">{reviewReport.projectName}</h3>
              <div className="text-[11px] text-text-muted mt-0.5">
                {reviewReport.filesAnalyzed} files &middot; {reviewReport.linesAnalyzed.toLocaleString()} lines &middot; {reviewReport.language}
              </div>
            </div>
            <button
              onClick={handleStartReview}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-accent/15 text-accent rounded-md text-xs font-medium hover:bg-accent/25 transition-colors"
            >
              <Play className="w-3 h-3" />
              Re-run
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto scrollbar-thin">
          {/* Quality Score */}
          <div className="flex justify-center py-5 border-b border-border-subtle">
            <QualityScoreGauge score={reviewReport.qualityScore} />
          </div>

          {/* Overall Summary */}
          <div className="px-4 py-3 border-b border-border-subtle">
            <div className="text-xs font-medium text-text-muted uppercase tracking-wide mb-1.5">Summary</div>
            <p className="text-sm text-text-secondary leading-relaxed">{reviewReport.overallSummary}</p>
          </div>

          {/* Findings by category */}
          <div className="px-4 py-3 space-y-3">
            <div className="text-xs font-medium text-text-muted uppercase tracking-wide">
              Findings ({reviewReport.findings.length})
            </div>
            {(['bug', 'security', 'performance', 'style'] as ReviewCategory[]).map(category => {
              const findings = reviewReport.findings.filter(f => f.category === category);
              return (
                <CategorySection
                  key={category}
                  category={category}
                  findings={findings}
                  onFileClick={handleFileClick}
                />
              );
            })}
          </div>

          {/* Recommendations */}
          {reviewReport.recommendations.length > 0 && (
            <div className="px-4 py-3 border-t border-border-subtle">
              <div className="text-xs font-medium text-text-muted uppercase tracking-wide mb-2">Recommendations</div>
              <ul className="space-y-1.5">
                {reviewReport.recommendations.map((rec, idx) => (
                  <li key={idx} className="text-xs text-text-secondary flex items-start gap-2">
                    <span className="text-accent font-medium shrink-0">{idx + 1}.</span>
                    <span>{rec}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Timestamp */}
          <div className="px-4 py-3 text-[10px] text-text-muted text-center border-t border-border-subtle">
            Review completed {new Date(reviewReport.timestamp).toLocaleString()}
          </div>
        </div>
      </div>
    );
  }

  return null;
};
