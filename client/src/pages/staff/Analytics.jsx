import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { EMPTY_FILTERS, readFilters } from '../../lib/analyticsFilters.js'
import { useAnalyticsData } from '../../lib/useAnalytics.js'
import { useHeatmap } from '../../lib/useHeatmap.js'
import AnalyticsFilters from '../../components/AnalyticsFilters.jsx'
import KpiCards from '../../components/KpiCards.jsx'
import HeatmapCard from '../../components/HeatmapCard.jsx'
import TopIssues from '../../components/TopIssues.jsx'
import {
  DepartmentChart,
  FeedbackTrendChart,
  IssueFlowChart,
  SentimentTrendChart
} from '../../components/AnalyticsCharts.jsx'

// The analytics page of the Staff Console (admin only, StaffLayout checks the role).
// The filters live in the address bar, so refresh, back and shared links all keep them.
// Every card and chart reads the same filters, so one change updates the whole page.
// All requests start at the same moment, so the page loads as fast as the slowest one.
export default function Analytics() {
  const [searchParams, setSearchParams] = useSearchParams()

  const filters = useMemo(() => readFilters(searchParams), [searchParams])

  const summary = useAnalyticsData('summary', filters)
  const trend = useAnalyticsData('trend', filters)
  const byDepartment = useAnalyticsData('by-department', filters)
  const topIssues = useAnalyticsData('top-issues', filters, 'limit=5')
  const heatmap = useHeatmap(filters)

  // Filter changes replace the history entry, so Back does not step through every click
  const changeFilters = useCallback(
    (changes) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous)

          for (const [key, value] of Object.entries(changes)) {
            if (value) next.set(key, value)
            else next.delete(key)
          }

          return next
        },
        { replace: true }
      )
    },
    [setSearchParams]
  )

  const clearFilters = useCallback(() => {
    setSearchParams(
      () => {
        const next = new URLSearchParams()

        for (const [key, value] of Object.entries(EMPTY_FILTERS)) {
          if (value) next.set(key, value)
        }

        return next
      },
      { replace: true }
    )
  }, [setSearchParams])

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <header>
        <h1 className="font-heading text-3xl font-bold text-ink-teal sm:text-4xl">Analytics</h1>
        <p className="mt-2 max-w-2xl text-text-muted">
          Where students are unhappy, and whether the university is responding. Every number comes from published
          feedback only, and averages for groups with too few posts are hidden.
        </p>
      </header>

      <div className="mt-6">
        <AnalyticsFilters
          filters={filters}
          departments={heatmap.data ? heatmap.data.departments : []}
          onChange={changeFilters}
          onClear={clearFilters}
        />
      </div>

      <KpiCards source={summary} filters={filters} />

      <section aria-labelledby="trends-title" className="mt-8">
        <h2 id="trends-title" className="font-heading text-xl font-bold text-ink-teal">
          Weekly trends
        </h2>
        <div className="mt-3 grid gap-4 lg:grid-cols-2">
          <FeedbackTrendChart source={trend} />
          <SentimentTrendChart source={trend} />
        </div>
      </section>

      <HeatmapCard heatmap={heatmap} filters={filters} />

      <section aria-labelledby="issues-title" className="mt-8">
        <h2 id="issues-title" className="font-heading text-xl font-bold text-ink-teal">
          Issues and accountability
        </h2>
        <div className="mt-3 grid gap-4 lg:grid-cols-2">
          <IssueFlowChart source={trend} />
          <DepartmentChart source={byDepartment} />
        </div>
        <div className="mt-4">
          <TopIssues source={topIssues} />
        </div>
      </section>
    </main>
  )
}