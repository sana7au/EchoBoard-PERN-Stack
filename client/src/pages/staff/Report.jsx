import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, CircleAlert, Lock, Printer, RotateCcw } from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { gateStatus } from '../../lib/gates.js'
import { filtersToQuery, readFilters } from '../../lib/analyticsFilters.js'
import { useAnalyticsData } from '../../lib/useAnalytics.js'
import { useHeatmap } from '../../lib/useHeatmap.js'
import { CATEGORY_BY_VALUE, SENTIMENT_BY_VALUE, formatDateTime } from '../../lib/feed.js'
import { ISSUE_STATUS_STYLES, formatDuration } from '../../lib/issues.js'
import { cellStyle, formatScore, formatWeekRange, formatWeekShort } from '../../lib/heatmap.js'
import ExportCsvButton from '../../components/ExportCsvButton.jsx'
import { Skeleton } from '../../components/Skeleton.jsx'

const th = 'border border-[#d8d2c3] bg-mist px-2 py-1.5 text-left text-xs font-semibold text-ink-teal'
const td = 'border border-[#e7e1d3] px-2 py-1.5 text-xs text-text-main tabular-nums'

const secondaryButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-deep-teal bg-white px-5 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const readDay = (day) =>
  new Date(`${day}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

function Section({ id, title, intro, children }) {
  return (
    <section aria-labelledby={id} className="mt-7">
      <h2 id={id} className="font-heading text-lg font-bold text-ink-teal">
        {title}
      </h2>
      {intro && <p className="mt-1 text-xs text-text-muted">{intro}</p>}
      <div className="mt-3 overflow-x-auto print:overflow-visible">{children}</div>
    </section>
  )
}

// What the number cards cover. With no dates the summary counts all time.
function summaryRange(filters) {
  if (filters.from && filters.to) return `${readDay(filters.from)} to ${readDay(filters.to)}`
  if (filters.from) return `From ${readDay(filters.from)}`
  if (filters.to) return `Until ${readDay(filters.to)}`
  return 'All time'
}

function ReportBody() {
  const [searchParams] = useSearchParams()
  const filters = useMemo(() => readFilters(searchParams), [searchParams])

  const summary = useAnalyticsData('summary', filters)
  const trend = useAnalyticsData('trend', filters)
  const byDepartment = useAnalyticsData('by-department', filters)
  const topIssues = useAnalyticsData('top-issues', filters, 'limit=10')
  const heatmap = useHeatmap(filters)

  const sources = [summary, trend, byDepartment, topIssues, heatmap]
  const loading = sources.some((source) => source.status === 'loading')
  const failed = sources.find((source) => source.status === 'error')
  const ready = sources.every((source) => source.status === 'ready')

  const query = filtersToQuery(filters)
  const backTo = `/staff/analytics${query ? `?${query}` : ''}`

  const departments = heatmap.data ? heatmap.data.departments : []
  const departmentName = filters.departmentId
    ? (departments.find((item) => item.id === filters.departmentId) || {}).name || 'One department'
    : 'All departments'

  const filterRows = [
    ['Department', departmentName],
    ['Category', filters.category ? CATEGORY_BY_VALUE[filters.category].label : 'All categories'],
    ['Sentiment', filters.sentiment ? SENTIMENT_BY_VALUE[filters.sentiment].label : 'Any sentiment']
  ]

  const reloadAll = () => sources.forEach((source) => source.reload())

  const s = summary.data
  const t = trend.data
  const h = heatmap.data

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10 print:max-w-none print:p-0">
      {/* Controls: hidden on paper */}
      <div className="print:hidden">
        <Link
          to={backTo}
          className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-deep-teal"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          Back to analytics
        </Link>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => window.print()}
            disabled={!ready}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-deep-teal px-6 text-sm font-semibold text-white transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Printer size={16} aria-hidden="true" />
            Print or save as PDF
          </button>
          <ExportCsvButton filters={filters} />
          <ExportCsvButton filters={filters} format="pdf" />
        </div>

        <p className="mt-2 text-xs text-text-muted">
          In the print window, choose Save as PDF to get a file. The report uses the filters of the analytics page.
        </p>
      </div>

      {failed && (
        <div role="alert" className="lp-card mt-6 flex flex-wrap items-center gap-3 p-4 text-sm text-[#a84300]">
          <CircleAlert size={18} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 flex-1">Could not load the report. {failed.error}</span>
          <button type="button" onClick={reloadAll} className={`${secondaryButton} h-10`}>
            <RotateCcw size={14} aria-hidden="true" />
            Try again
          </button>
        </div>
      )}

      {loading && !failed && (
        <div role="status" aria-label="Loading the report" className="mt-6 space-y-3">
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      )}

      {ready && (
        <article className="mt-6 print:mt-0" aria-label="EchoBoard report">
          <header className="border-b-2 border-deep-teal pb-4">
            <p className="font-heading text-2xl font-bold text-ink-teal">
              Echo<span className="text-deep-teal">Board</span>
            </p>
            <h1 className="mt-1 font-heading text-3xl font-bold text-ink-teal">Feedback and accountability report</h1>
            <p className="mt-2 text-sm text-text-muted">Generated {formatDateTime(s.generatedAt)}</p>

            <dl className="mt-3 grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
              {filterRows.map(([label, value]) => (
                <div key={label} className="flex gap-2">
                  <dt className="font-semibold text-ink-teal">{label}:</dt>
                  <dd className="text-text-main">{value}</dd>
                </div>
              ))}
              <div className="flex gap-2">
                <dt className="font-semibold text-ink-teal">Key numbers cover:</dt>
                <dd className="text-text-main">{summaryRange(filters)}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="font-semibold text-ink-teal">Weekly tables cover:</dt>
                <dd className="text-text-main">
                  {readDay(t.range.from)} to {readDay(t.range.to)}
                </dd>
              </div>
            </dl>
          </header>

          <Section id="report-kpi" title="Key numbers">
            <table className="w-full border-collapse">
              <caption className="sr-only">Key numbers</caption>
              <thead>
                <tr>
                  <th scope="col" className={th}>
                    Measure
                  </th>
                  <th scope="col" className={th}>
                    Value
                  </th>
                  <th scope="col" className={th}>
                    Detail
                  </th>
                </tr>
              </thead>
              <tbody>
                {[
                  [
                    'Total feedback',
                    s.feedback.total,
                    `${s.feedback.positive} positive, ${s.feedback.neutral} neutral, ${s.feedback.negative} negative`
                  ],
                  [
                    'Average sentiment',
                    s.feedback.small ? 'Hidden' : s.feedback.avgSentiment === null ? '-' : formatScore(s.feedback.avgSentiment),
                    s.feedback.small ? `Fewer than ${s.minGroupSize} posts` : 'Scale from -1 (negative) to +1 (positive)'
                  ],
                  [
                    'Open issues',
                    s.issues.active,
                    `${s.issues.byStatus.open} open, ${s.issues.byStatus.acknowledged} acknowledged, ${s.issues.byStatus.in_progress} in progress`
                  ],
                  [
                    'Resolution rate',
                    s.issues.resolutionRate === null ? '-' : `${s.issues.resolutionRate}%`,
                    `${s.issues.resolved} of ${s.issues.total} issues resolved`
                  ],
                  [
                    'Average response time',
                    s.response.averageResponseMs === null ? 'None yet' : formatDuration(s.response.averageResponseMs),
                    `First report to acknowledged, across ${s.response.acknowledgedIssues} issues`
                  ],
                  [
                    'Average resolution time',
                    s.response.averageResolutionMs === null ? 'None yet' : formatDuration(s.response.averageResolutionMs),
                    `First report to resolved, across ${s.response.resolvedIssues} issues`
                  ]
                ].map(([measure, value, detail]) => (
                  <tr key={measure}>
                    <th scope="row" className={`${td} text-left font-semibold text-ink-teal`}>
                      {measure}
                    </th>
                    <td className={`${td} font-semibold`}>{value}</td>
                    <td className={td}>{detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>

          <Section id="report-weeks" title="Weekly summary" intro="Weeks start on Monday.">
            <table className="w-full border-collapse">
              <caption className="sr-only">Feedback and issues per week</caption>
              <thead>
                <tr>
                  {['Week of', 'Posts', 'Positive', 'Neutral', 'Negative', 'Average', 'New issues', 'Resolved issues'].map(
                    (label) => (
                      <th key={label} scope="col" className={th}>
                        {label}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody>
                {t.weeks.map((week) => (
                  <tr key={week.weekStart}>
                    <th scope="row" className={`${td} text-left font-semibold`}>
                      {formatWeekRange(week.weekStart)}
                    </th>
                    <td className={td}>{week.posts}</td>
                    <td className={td}>{week.positive}</td>
                    <td className={td}>{week.neutral}</td>
                    <td className={td}>{week.negative}</td>
                    <td className={td}>
                      {week.small ? `n<${t.minGroupSize}` : week.avgSentiment === null ? '-' : formatScore(week.avgSentiment)}
                    </td>
                    <td className={td}>{week.newIssues}</td>
                    <td className={td}>{week.resolvedIssues}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>

          <Section id="report-departments" title="Departments">
            <table className="w-full border-collapse">
              <caption className="sr-only">Feedback and issues by department</caption>
              <thead>
                <tr>
                  {['Department', 'Feedback posts', 'Average', 'Issues', 'Not resolved', 'Resolved', 'Resolution rate'].map(
                    (label) => (
                      <th key={label} scope="col" className={th}>
                        {label}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody>
                {byDepartment.data.departments.map((department) => (
                  <tr key={department.id || 'none'}>
                    <th scope="row" className={`${td} text-left font-semibold`}>
                      {department.name}
                    </th>
                    <td className={td}>{department.posts}</td>
                    <td className={td}>
                      {department.small
                        ? `n<${byDepartment.data.minGroupSize}`
                        : department.avgSentiment === null
                          ? '-'
                          : formatScore(department.avgSentiment)}
                    </td>
                    <td className={td}>{department.issues}</td>
                    <td className={td}>{department.active}</td>
                    <td className={td}>{department.resolved}</td>
                    <td className={td}>{department.resolutionRate === null ? '-' : `${department.resolutionRate}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>

          <Section
            id="report-heatmap"
            title="Sentiment heatmap"
            intro={`Average sentiment by department and week. n<${h.minGroupSize} means the group is too small to show.`}
          >
            <table className="w-full table-fixed border-collapse">
              <caption className="sr-only">Average sentiment by department and week</caption>
              <thead>
                <tr>
                  <th scope="col" className={`${th} w-28`}>
                    Department
                  </th>
                  {h.weeks.map((week) => (
                    <th key={week} scope="col" className={`${th} px-1 text-center text-[10px]`}>
                      {formatWeekShort(week)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {h.rows.map((row) => (
                  <tr key={row.id || 'none'}>
                    <th scope="row" className={`${td} text-left font-semibold`}>
                      {row.name}
                    </th>
                    {row.cells.map((cell) => (
                      <td
                        key={cell.weekStart}
                        className={`${td} px-0.5 text-center text-[10px]`}
                        style={!cell.small && cell.posts ? cellStyle(cell.avgSentiment) : undefined}
                      >
                        {cell.small
                          ? `n<${h.minGroupSize}`
                          : !cell.posts
                            ? '-'
                            : formatScore(cell.avgSentiment)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>

          <Section id="report-top" title="Top unresolved issues" intro="Most reports first, then most me-toos, then the oldest.">
            {topIssues.data.issues.length === 0 ? (
              <p className="text-sm text-text-muted">No unresolved issues for these filters.</p>
            ) : (
              <table className="w-full border-collapse">
                <caption className="sr-only">Top unresolved issues</caption>
                <thead>
                  <tr>
                    {['#', 'Issue', 'Status', 'Sentiment', 'Reports', 'Me too', 'Days open', 'Place'].map((label) => (
                      <th key={label} scope="col" className={th}>
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {topIssues.data.issues.map((issue, index) => (
                    <tr key={issue.id}>
                      <td className={td}>{index + 1}</td>
                      <th scope="row" className={`${td} text-left font-semibold`}>
                        {issue.title}
                      </th>
                      <td className={td}>{ISSUE_STATUS_STYLES[issue.status].label}</td>
                      <td className={td}>{SENTIMENT_BY_VALUE[issue.sentiment].label}</td>
                      <td className={td}>{issue.reports}</td>
                      <td className={td}>{issue.supporters}</td>
                      <td className={td}>{issue.daysOpen}</td>
                      <td className={td}>
                        {[issue.building ? issue.building.name : null, issue.department ? issue.department.name : null]
                          .filter(Boolean)
                          .join(' · ') || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>

          <footer className="mt-8 border-t border-[#d8d2c3] pt-3 text-xs text-text-muted">
            Only published feedback is counted. No author, user id or hash appears anywhere in this report. Averages and
            heatmap cells for groups with fewer than {s.minGroupSize} posts are hidden.
          </footer>
        </article>
      )}
    </main>
  )
}

// Admin only. StaffLayout already needs a moderator or admin, and this page needs an admin on top of that.
export default function Report() {
  const { user } = useAuth()

  if (gateStatus(user, 'staff_analytics') !== 'ok') {
    return (
      <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
        <div className="lp-card mx-auto flex max-w-xl flex-col items-center p-8 text-center">
          <Lock size={32} aria-hidden="true" className="text-deep-teal" />
          <h1 className="mt-3 font-heading text-xl font-bold text-ink-teal">Admins only</h1>
          <p className="mt-1 max-w-md text-sm text-text-muted">The report is only available to admins.</p>
          <Link to="/staff/moderation" className={`${secondaryButton} mt-5`}>
            Open the moderation queue
          </Link>
        </div>
      </main>
    )
  }

  return <ReportBody />
}