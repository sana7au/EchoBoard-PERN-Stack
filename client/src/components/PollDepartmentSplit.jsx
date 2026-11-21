import { EyeOff, Landmark, Users } from 'lucide-react'

// "Results by department" (FR29). The server only sends groups with at least minGroupSize voters,
// so a small group cannot be identified. split: { minGroupSize, groups, hiddenGroups }.
export default function PollDepartmentSplit({ split, options }) {
  if (!split) return null

  const textById = new Map(options.map((option) => [option.id, option.text]))
  const { minGroupSize, groups, hiddenGroups } = split

  return (
    <div className="mt-8 border-t border-[#efe9db] pt-6">
      <h3 className="flex items-center gap-2 font-heading text-base font-bold text-ink-teal">
        <Landmark size={18} aria-hidden="true" className="text-deep-teal" />
        Results by department
      </h3>
      <p className="mt-1 text-xs text-text-muted">
        A department only appears once at least {minGroupSize} of its students have voted, so small groups cannot
        be identified.
      </p>

      {groups.length === 0 ? (
        <p className="mt-4 text-sm text-text-muted">No department has {minGroupSize} voters yet.</p>
      ) : (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {groups.map((group) => (
            <section key={group.departmentId} aria-label={`${group.name} results`} className="rounded-2xl border border-[#e7e1d3] bg-white p-4">
              <header className="flex items-start justify-between gap-3">
                <h4 className="wrap-break-word text-sm font-semibold text-ink-teal">{group.name}</h4>
                <span className="inline-flex shrink-0 items-center gap-1 text-xs text-text-muted">
                  <Users size={13} aria-hidden="true" />
                  {group.voters} {group.voters === 1 ? 'voter' : 'voters'}
                </span>
              </header>

              <ul className="mt-3 space-y-3">
                {group.options.map((option) => (
                  <li key={option.id}>
                    <div className="flex items-start justify-between gap-3 text-xs">
                      <span className="min-w-0 wrap-break-word font-medium text-text-main">
                        {textById.get(option.id) || 'Option'}
                      </span>
                      <span className="shrink-0 tabular-nums text-text-muted">
                        {option.votes} · {option.percent}%
                      </span>
                    </div>
                    <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-[#efe9db]">
                      <div
                        role="progressbar"
                        aria-label={`${group.name}: ${textById.get(option.id) || 'Option'}`}
                        aria-valuenow={option.percent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="h-full rounded-full bg-deep-teal motion-safe:transition-[width] motion-safe:duration-700 motion-safe:ease-out"
                        style={{ width: `${option.percent}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {hiddenGroups > 0 && (
        <p className="mt-4 flex items-start gap-2 text-xs text-text-muted">
          <EyeOff size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
          {hiddenGroups} {hiddenGroups === 1 ? 'department is' : 'departments are'} hidden because fewer than{' '}
          {minGroupSize} students from {hiddenGroups === 1 ? 'it' : 'them'} have voted.
        </p>
      )}
    </div>
  )
}