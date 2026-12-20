import { AlertCircle, CheckCircle2, HelpCircle, Info, Lightbulb, MinusCircle } from 'lucide-react'

function SkillChip({ skill, matched }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
        matched
          ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
          : 'bg-slate-100 text-slate-700 ring-slate-200'
      }`}
    >
      {matched ? (
        <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600" aria-hidden="true" />
      ) : (
        <MinusCircle className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
      )}
      <span>{skill.name}</span>
      {skill.importance && (
        <span className="text-[10px] opacity-70">({skill.importance})</span>
      )}
    </span>
  )
}

export function AnalysisResultView({ analysis }) {
  if (!analysis) return null

  const hasScore = typeof analysis.overallScore === 'number'
  const score = analysis.overallScore ?? 0
  const matchedReq = (analysis.matchedSkills || []).filter(
    (s) => s.importance === 'required' || s.importance === 'unspecified',
  )
  const matchedPref = (analysis.matchedSkills || []).filter((s) => s.importance === 'preferred')
  const missingAll = analysis.missingSkills || []

  const scoreTone =
    score >= 75
      ? 'text-emerald-700 bg-emerald-50 ring-emerald-200'
      : score >= 50
        ? 'text-indigo-700 bg-indigo-50 ring-indigo-200'
        : 'text-amber-800 bg-amber-50 ring-amber-200'

  const barTone =
    score >= 75 ? 'bg-emerald-500' : score >= 50 ? 'bg-indigo-600' : 'bg-amber-500'

  return (
    <div className="space-y-5">
      {/* Header score summary */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-[11px] font-semibold tracking-wide text-indigo-700 uppercase">
              Rule-Based Estimated Alignment (Not an official ATS score)
            </p>
            <h3 className="mt-1 text-lg font-semibold text-slate-900">
              {analysis.jobTitle || 'Role Analysis'}
              {analysis.company ? ` — ${analysis.company}` : ''}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Engine: <code className="font-mono text-[11px]">{analysis.engineVersion}</code> · Scoring:{' '}
              <code className="font-mono text-[11px]">{analysis.scoringVersion}</code>
            </p>
          </div>

          <div className={`shrink-0 rounded-2xl px-5 py-3 text-center ring-1 ring-inset ${hasScore ? scoreTone : 'bg-slate-100 text-slate-600 ring-slate-200'}`}>
            <p className="text-3xl font-bold tabular-nums">{hasScore ? `${score}%` : '—'}</p>
            <p className="text-[10px] font-semibold tracking-wide uppercase">
              {hasScore ? 'Est. Match' : 'Insufficient Data'}
            </p>
          </div>
        </div>

        {hasScore && (
          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={score} aria-valuemin={0} aria-valuemax={100}>
            <div className={`h-full rounded-full transition-all ${barTone}`} style={{ width: `${score}%` }} />
          </div>
        )}
      </section>

      {/* Component score breakdown */}
      {analysis.componentScores?.length > 0 && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <h4 className="text-sm font-semibold text-slate-900">Score Breakdown &amp; Effective Weights</h4>
          <p className="mt-0.5 text-xs text-slate-500">
            Unassessable components are marked &ldquo;Not assessed&rdquo; and their weights are redistributed across assessable components.
          </p>
          <div className="mt-4 space-y-3">
            {analysis.componentScores.map((c) => (
              <div key={c.key} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-800">{c.label}</span>
                  <span className="tabular-nums text-slate-600">
                    {c.assessed ? (
                      <>
                        <strong className="text-slate-900">{c.score}%</strong> · Weight {c.effectiveWeight}% (base {c.baseWeight}%)
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                        <HelpCircle className="h-3 w-3" aria-hidden="true" />
                        Not assessed
                      </span>
                    )}
                  </span>
                </div>
                {c.assessed && (
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/70">
                    <div className="h-full rounded-full bg-indigo-500" style={{ width: `${c.score}%` }} />
                  </div>
                )}
                <p className="mt-1.5 text-[11px] text-slate-500">{c.detail}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Matched vs Missing skills */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <h4 className="text-sm font-semibold text-slate-900">
            Matched Skills ({matchedReq.length + matchedPref.length})
          </h4>
          {matchedReq.length + matchedPref.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">No dictionary-recognized skills matched.</p>
          ) : (
            <div className="mt-3 space-y-3">
              {matchedReq.length > 0 && (
                <div>
                  <p className="mb-1.5 text-[11px] font-medium text-slate-500">Required / Core</p>
                  <div className="flex flex-wrap gap-1.5">
                    {matchedReq.map((s) => <SkillChip key={s.name} skill={s} matched />)}
                  </div>
                </div>
              )}
              {matchedPref.length > 0 && (
                <div>
                  <p className="mb-1.5 text-[11px] font-medium text-slate-500">Preferred</p>
                  <div className="flex flex-wrap gap-1.5">
                    {matchedPref.map((s) => <SkillChip key={s.name} skill={s} matched />)}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <h4 className="text-sm font-semibold text-slate-900">
            Skills Not Found in Resume Text ({missingAll.length})
          </h4>
          <p className="mt-0.5 text-[11px] text-slate-500">
            &ldquo;Not found&rdquo; means it was not detected in extracted text — not that you lack the skill.
          </p>
          {missingAll.length === 0 ? (
            <p className="mt-3 text-xs text-emerald-700">All recognized job skills were detected!</p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {missingAll.map((s) => <SkillChip key={s.name} skill={s} matched={false} />)}
            </div>
          )}
        </section>
      </div>

      {/* Recommendations */}
      {analysis.recommendations?.length > 0 && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <Lightbulb className="h-4 w-4 text-amber-500" aria-hidden="true" />
            <h4 className="text-sm font-semibold text-slate-900">Evidence-Based Suggestions</h4>
          </div>
          <ul className="mt-3 space-y-2.5">
            {analysis.recommendations.map((rec, i) => (
              <li key={i} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 uppercase">
                    {rec.priority}
                  </span>
                  <p className="font-semibold text-slate-900">{rec.title}</p>
                </div>
                <p className="mt-1 text-slate-600">{rec.suggestion}</p>
                {rec.evidence && (
                  <p className="mt-1 text-[11px] text-slate-400 italic">Evidence: {rec.evidence}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Advisory resume quality checklist (separate from match score) */}
      {analysis.qualityChecks?.length > 0 && (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <h4 className="text-sm font-semibold text-slate-900">Advisory Resume Quality Checklist</h4>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Separate from the match score. Evaluates plain-text cues only (no visual layout or ATS compatibility claims).
          </p>
          <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {analysis.qualityChecks.map((q) => (
              <li key={q.id} className="flex items-start gap-2 rounded-lg border border-slate-100 bg-slate-50/50 p-3 text-xs">
                {q.status === 'present' ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
                )}
                <div>
                  <p className="font-medium text-slate-800">{q.label}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{q.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Unassessed & limitations */}
      <section className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-4 text-xs text-amber-950">
        <div className="flex items-start gap-2">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">Engine Scope &amp; Limitations</p>
            <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-amber-900">
              {(analysis.limitations || []).map((l, i) => <li key={i}>{l}</li>)}
            </ul>
          </div>
        </div>
      </section>
    </div>
  )
}
