import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { EMPTY_FILTERS, readFilters } from '../../lib/analyticsFilters.js'
import { useHeatmap } from '../../lib/useHeatmap.js'
import AnalyticsFilters from '../../components/AnalyticsFilters.jsx'
import HeatmapCard from '../../components/HeatmapCard.jsx'

// The analytics page of the Staff Console (admin only, StaffLayout checks the role).
// The filters live in the address bar, so refresh, back and shared links all keep them.
export default function Analytics() {
  const [searchParams, setSearchParams] = useSearchParams()

  const filters = useMemo(() => readFilters(searchParams), [searchParams])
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
          feedback only, and groups with too few posts are hidden.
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

      <HeatmapCard heatmap={heatmap} filters={filters} />
    </main>
  )
}