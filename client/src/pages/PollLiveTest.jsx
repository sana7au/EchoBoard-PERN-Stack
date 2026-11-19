import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CircleAlert, CircleCheck, Lock, Radio, WifiOff } from 'lucide-react'
import { api } from '../lib/api.js'
import { useAuth } from '../context/AuthContext.jsx'
import { useToast } from '../components/Toast.jsx'
import { usePollLive } from '../lib/usePollLive.js'

// TEMPORARY test page for H15 (live results). The real polls pages arrive in H16, and this page goes away then.
// Open it in two windows: /polls/live-test?poll=<poll id>. A vote in one window moves the bars in the other.
export default function PollLiveTest() {
  const [searchParams] = useSearchParams()
  const pollId = searchParams.get('poll') || ''

  const toast = useToast()
  const { user, loading, requireAction } = useAuth()

  const [openPolls, setOpenPolls] = useState([])
  const [poll, setPoll] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [selected, setSelected] = useState([])
  const [submitting, setSubmitting] = useState(false)

  const { results, error: liveError, connected } = usePollLive(pollId)

  // The poll itself (question and options). The numbers come from the live results.
  useEffect(() => {
    if (loading) return undefined

    const controller = new AbortController()

    if (!pollId) {
      api('/polls?status=open&limit=20', { silent: true, signal: controller.signal })
        .then((data) => setOpenPolls(data.polls))
        .catch(() => {})
    } else {
      api(`/polls/${pollId}`, { silent: true, signal: controller.signal })
        .then((data) => {
          setPoll(data.poll)
          setLoadError('')
        })
        .catch((error) => {
          if (error.name !== 'AbortError') setLoadError(error.message)
        })
    }

    return () => controller.abort()
  }, [pollId, loading, user])

  const status = results ? results.status : poll ? poll.status : ''
  const canVote = poll && status === 'open' && !poll.hasVoted

  const toggle = (optionId) => {
    if (poll.type === 'single') setSelected([optionId])
    else setSelected((current) => (current.includes(optionId) ? current.filter((id) => id !== optionId) : [...current, optionId]))
  }

  const submitVote = async () => {
    if (selected.length === 0 || submitting) return

    setSubmitting(true)

    try {
      const data = await api(`/polls/${poll.id}/vote`, { method: 'POST', body: { optionIds: selected } })
      toast(data.message, 'success')
      setPoll((current) => ({ ...current, hasVoted: true, myOptionIds: selected }))
    } catch (error) {
      if (error.code === 'ALREADY_VOTED') setPoll((current) => ({ ...current, hasVoted: true }))
      if (error.status !== 401) toast(error.message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="lp-page-in mx-auto max-w-300 px-5 py-8 sm:py-10">
      <div className="mx-auto max-w-2xl">
        <p className="rounded-xl bg-vanilla px-4 py-2 text-xs font-semibold text-ink-teal">
          Temporary test page for H15. The real polls pages come in H16.
        </p>

        <h1 className="mt-4 font-heading text-3xl font-bold text-ink-teal">Live poll test</h1>

        {!pollId && (
          <section className="lp-card mt-6 p-6" aria-label="Open polls">
            <h2 className="font-heading text-xl font-bold text-ink-teal">Pick an open poll</h2>
            {openPolls.length === 0 && <p className="mt-2 text-sm text-text-muted">No open polls. Create one as a moderator first.</p>}
            <ul className="mt-3 space-y-2">
              {openPolls.map((item) => (
                <li key={item.id}>
                  <Link to={`/polls/live-test?poll=${item.id}`} className="text-deep-teal underline underline-offset-4">
                    {item.question}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {loadError && (
          <p role="alert" className="mt-6 flex items-center gap-2 text-sm text-[#a84300]">
            <CircleAlert size={16} aria-hidden="true" />
            {loadError}
          </p>
        )}

        {poll && (
          <section className="lp-card mt-6 p-6" aria-label="Poll">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-heading text-xl font-bold text-ink-teal">{poll.question}</h2>

              <span
                role="status"
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                  connected ? 'border-[#009E73] bg-[#e6f5f0] text-[#00694d]' : 'border-[#E69F00] bg-[#fdf3dc] text-[#7a5200]'
                }`}
              >
                {connected ? <Radio size={14} aria-hidden="true" /> : <WifiOff size={14} aria-hidden="true" />}
                {connected ? 'Live' : 'Reconnecting (refreshing every 5 seconds)'}
              </span>
            </div>

            <p className="mt-1 text-sm text-text-muted">
              Status: {status || '...'} {poll.type === 'multiple' ? '(choose one or more)' : '(choose one)'}
            </p>

            {liveError && <p className="mt-3 text-sm text-[#a84300]">{liveError}</p>}

            {results && results.visible === false && (
              <p className="mt-4 flex items-center gap-2 rounded-xl bg-mist p-3 text-sm text-ink-teal">
                <Lock size={15} aria-hidden="true" />
                {results.message}
              </p>
            )}

            <ul className="mt-4 space-y-3">
              {poll.options.map((option) => {
                const row = results && results.visible ? results.options.find((item) => item.id === option.id) : null
                const percent = row ? row.percent : 0
                const mine = (poll.myOptionIds || []).includes(option.id)

                return (
                  <li key={option.id}>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <label className="flex min-w-0 items-center gap-2">
                        {canVote && (
                          <input
                            type={poll.type === 'single' ? 'radio' : 'checkbox'}
                            name="live-test-option"
                            checked={selected.includes(option.id)}
                            onChange={() => toggle(option.id)}
                            className="h-4 w-4 accent-deep-teal"
                          />
                        )}
                        <span className="wrap-break-word font-medium text-text-main">{option.text}</span>
                        {mine && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#00694d]">
                            <CircleCheck size={13} aria-hidden="true" />
                            your vote
                          </span>
                        )}
                      </label>
                      <span className="shrink-0 text-text-muted">{row ? `${row.votes} (${row.percent}%)` : ''}</span>
                    </div>
                    <div className="mt-1 h-3 overflow-hidden rounded-full bg-[#efe9db]">
                      <div
                        role="progressbar"
                        aria-label={option.text}
                        aria-valuenow={percent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="h-full rounded-full bg-deep-teal motion-safe:transition-[width] motion-safe:duration-500"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>

            <p className="mt-4 text-sm text-text-muted" aria-live="polite">
              {results && results.visible ? `${results.totalVotes} ${results.totalVotes === 1 ? 'voter' : 'voters'}` : ''}
              {results ? ` | last update ${new Date(results.serverTime).toLocaleTimeString()}` : ' | waiting for the first update...'}
            </p>

            {poll.hasVoted && <p className="mt-3 text-sm font-semibold text-[#00694d]">You voted in this poll.</p>}

            {canVote && (
              <button
                type="button"
                onClick={() => requireAction('vote_poll', submitVote)}
                disabled={selected.length === 0 || submitting}
                className="mt-4 inline-flex h-11 items-center gap-2 rounded-full bg-deep-teal px-6 text-sm font-semibold text-white transition hover:bg-ink-teal disabled:cursor-not-allowed disabled:opacity-60"
              >
                {(!user || user.role === 'guest') && <Lock size={14} aria-hidden="true" />}
                {submitting ? 'Voting...' : 'Vote'}
              </button>
            )}
          </section>
        )}
      </div>
    </main>
  )
}