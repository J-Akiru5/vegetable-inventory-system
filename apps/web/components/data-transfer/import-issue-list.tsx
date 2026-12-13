import { Badge } from "@vis/ui";
import type { ImportIssue } from "@/lib/data-transfer/types";

const SHOWN_ISSUES = 50;

function severityTone(issue: ImportIssue): "bad" | "warn" {
  return issue.severity === "error" ? "bad" : "warn";
}

export function ImportIssueList({ issues }: { issues: ImportIssue[] }) {
  if (issues.length === 0) {
    return (
      <p className="py-2 text-[14.5px] text-ink-soft">
        No row issues. Every row passed validation.
      </p>
    );
  }
  const shown = issues.slice(0, SHOWN_ISSUES);
  return (
    <div>
      <p className="font-mono text-[12px] uppercase tracking-[0.14em] text-muted">
        {issues.length} issue{issues.length === 1 ? "" : "s"}
        {issues.length > shown.length ? ` · showing the first ${shown.length}` : ""}
      </p>
      <ul className="mt-1 divide-y divide-line/70">
        {shown.map((issue) => (
          <li
            key={`${issue.row}-${issue.severity}-${issue.code}-${issue.column ?? "row"}-${issue.message}`}
            className="grid gap-1.5 py-3 sm:grid-cols-[76px_1fr] sm:gap-4"
          >
            <span className="font-mono text-[12px] text-muted">
              {issue.row > 1 ? `Row ${issue.row}` : "Header"}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-2">
                <Badge tone={severityTone(issue)}>
                  {issue.severity === "error" ? "Error" : "Warning"}
                </Badge>
                <span className="text-[14.5px] font-medium">{issue.message}</span>
              </div>
              <p className="mt-1 font-mono text-[12px] text-muted">
                {[issue.column, issue.code].filter(Boolean).join(" · ")}
              </p>
              {issue.rawValue ? (
                <p className="mt-1 break-words font-mono text-[12px] text-ink-soft">
                  Value: {issue.rawValue}
                </p>
              ) : null}
              {issue.suggestion ? (
                <p className="mt-1 text-[13.5px] leading-relaxed text-ink-soft">
                  {issue.suggestion}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
