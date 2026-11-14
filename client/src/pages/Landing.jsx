import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  BadgeCheck,
  Layers,
  ListChecks,
  Lock,
  Mail,
  MapPin,
  Megaphone,
  MessageSquareText,
  VenetianMask,
  Vote,
  Wrench
} from 'lucide-react'

// ------------------------------------------------------------------
// Content
// ------------------------------------------------------------------
const WORDS = ['library', 'cafeteria', 'lab', 'lecture hall', 'Wi-Fi']

// The cycle: feedback, collective issue, university action, visible resolution
const CYCLE = [
  {
    title: 'Speak',
    text: 'Share honest feedback about a course, a facility or an event, without your name.',
    icon: Megaphone
  },
  {
    title: 'Group',
    text: 'Similar complaints are grouped into one issue, so nothing gets lost in the noise.',
    icon: Layers
  },
  {
    title: 'Act',
    text: 'The university sees the issue, replies in public and updates its status.',
    icon: Wrench
  },
  {
    title: 'Verify',
    text: 'Everyone can follow the timeline until the issue is marked resolved.',
    icon: BadgeCheck
  }
]

const PROMISES = [
  { text: 'Your university email only proves you are a student.', icon: Mail },
  { text: 'Your post is stored under a one-way code.', icon: Lock },
  { text: 'Staff cannot see who wrote what.', icon: VenetianMask }
]

const TILES = [
  {
    title: 'Feedback',
    text: 'Share feedback about courses, facilities, faculty and events.',
    icon: MessageSquareText
  },
  {
    title: 'Polls',
    text: 'Vote in quick campus polls and watch the results move live.',
    icon: Vote
  },
  {
    title: 'Campus Map',
    text: 'See which buildings have problems and how serious they are.',
    icon: MapPin
  },
  {
    title: 'Issues',
    text: 'Follow grouped complaints from the first report to the fix.',
    icon: ListChecks
  }
]

// ------------------------------------------------------------------
// Shared helpers
// ------------------------------------------------------------------
const primaryButton =
  'inline-flex items-center justify-center gap-2 rounded-full bg-deep-teal px-8 py-3.5 text-base font-semibold text-white shadow-lg shadow-deep-teal/25 transition hover:bg-ink-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const secondaryButton =
  'inline-flex items-center justify-center rounded-full border-2 border-deep-teal bg-white px-8 py-3 text-base font-semibold text-deep-teal transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bright-teal'

const delay = (ms) => ({ '--lp-delay': `${ms}ms` })

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Adds the is-visible class once when the block scrolls into view
function RevealGroup({ className = '', threshold = 0.2, children }) {
  const ref = useRef(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const node = ref.current
    if (!node) return undefined

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { threshold }
    )

    observer.observe(node)
    return () => observer.disconnect()
  }, [threshold])

  return (
    <div ref={ref} className={`${className} ${visible ? 'is-visible' : ''}`}>
      {children}
    </div>
  )
}

// ------------------------------------------------------------------
// Temporary top bar (replaced by the full navigation bar in H6)
// Transparent over the hero, off-white with blur and a teal line after scrolling
// ------------------------------------------------------------------
function TopBar() {
  const [scrolled, setScrolled] = useState(() => window.scrollY > 24)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 border-b transition-all duration-300 ${
        scrolled
          ? 'border-deep-teal/30 bg-off-white/85 backdrop-blur-md'
          : 'border-transparent bg-transparent'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-[1200px] items-center px-5">
        <Link to="/home" className="font-heading text-2xl font-bold text-ink-teal">
          Echo<span className="text-deep-teal">Board</span>
        </Link>
      </div>
    </header>
  )
}

// ------------------------------------------------------------------
// Hero pieces
// ------------------------------------------------------------------
function Wordmark() {
  const text = 'EchoBoard'

  return (
    <h1
      className="font-heading text-6xl font-bold tracking-tight sm:text-7xl md:text-8xl"
      aria-label={text}
    >
      {text.split('').map((char, index) => (
        <span
          key={index}
          className={`lp-letter ${index < 4 ? 'text-ink-teal' : 'text-deep-teal'}`}
          style={{ animationDelay: `${index * 70}ms` }}
          aria-hidden="true"
        >
          {char}
        </span>
      ))}
    </h1>
  )
}

function RotatingWord() {
  const [index, setIndex] = useState(0)

  useEffect(() => {
    if (prefersReducedMotion()) return undefined

    const timer = setInterval(() => {
      setIndex((current) => (current + 1) % WORDS.length)
    }, 2000)

    return () => clearInterval(timer)
  }, [])

  return (
    <span className="lp-word-slot">
      {WORDS.map((word, i) => (
        <span key={word} className={`lp-word ${i === index ? 'lp-word-active' : ''}`}>
          {word}
        </span>
      ))}
    </span>
  )
}

// ------------------------------------------------------------------
// Page
// ------------------------------------------------------------------
export default function Landing() {
  const navigate = useNavigate()
  const [leaving, setLeaving] = useState(false)
  const timerRef = useRef(null)

  useEffect(() => () => clearTimeout(timerRef.current), [])

  // Fade the page out in about 400 ms, then open Home
  const handleEnter = () => {
    if (leaving) return

    if (prefersReducedMotion()) {
      navigate('/home')
      return
    }

    setLeaving(true)
    timerRef.current = setTimeout(() => navigate('/home'), 400)
  }

  return (
    <div className={`lp-page ${leaving ? 'lp-leaving' : ''}`}>
      <TopBar />

      {/* 1. Hero */}
      <section className="lp-hero">
        <div className="lp-rings" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="lp-ring" style={{ animationDelay: `${i * 1.5}s` }} />
          ))}
        </div>

        <div className="relative z-10 mx-auto max-w-3xl text-center">
          <Wordmark />

          <p className="mt-4 font-heading text-xl font-semibold text-ink-teal md:text-3xl">
            Your campus. Your voice. Real change.
          </p>

          <p className="mt-6 text-lg text-text-main md:text-2xl">
            Say it about the <RotatingWord /> without your name.
          </p>

          <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
            <button type="button" onClick={handleEnter} className={primaryButton}>
              Enter EchoBoard
              <ArrowRight size={20} aria-hidden="true" />
            </button>
            <a href="#how" className={secondaryButton}>
              See how it works
            </a>
          </div>
        </div>
      </section>

      {/* 2. How a voice becomes a fix */}
      <section id="how" className="scroll-mt-16 px-5 py-20">
        <div className="mx-auto max-w-[1200px]">
          <h2 className="text-center font-heading text-3xl font-bold text-ink-teal md:text-4xl">
            How a voice becomes a fix
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-center text-text-muted">
            Four steps from a quiet complaint to a visible result.
          </p>

          <RevealGroup className="relative mt-14">
            <span className="lp-line lp-line-h hidden md:block" aria-hidden="true" />
            <span className="lp-line lp-line-v md:hidden" aria-hidden="true" />

            <ol className="relative grid gap-6 md:grid-cols-4">
              {CYCLE.map((step, i) => {
                const Icon = step.icon
                return (
                  <li key={step.title} className="lp-reveal" style={delay(i * 150)}>
                    <div className="lp-card h-full p-6 text-center">
                      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-deep-teal text-white">
                        <Icon size={26} aria-hidden="true" />
                      </span>
                      <h3 className="mt-4 font-heading text-xl font-bold text-ink-teal">
                        {step.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-text-muted">{step.text}</p>
                    </div>
                  </li>
                )
              })}
            </ol>
          </RevealGroup>
        </div>
      </section>

      {/* 3. Verified, never exposed */}
      <section className="bg-mist px-5 py-20">
        <div className="mx-auto max-w-[1200px]">
          <h2 className="text-center font-heading text-3xl font-bold text-ink-teal md:text-4xl">
            Verified, never exposed
          </h2>

          <RevealGroup className="mt-14 grid gap-12 md:grid-cols-3">
            {PROMISES.map((promise, i) => {
              const Icon = promise.icon
              return (
                <div key={promise.text} className="text-center">
                  <span
                    className="lp-pop mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-white text-deep-teal shadow-md"
                    style={delay(i * 450)}
                  >
                    <Icon size={36} aria-hidden="true" />
                  </span>
                  <p
                    className="lp-reveal mx-auto mt-5 max-w-xs text-lg text-text-main"
                    style={delay(i * 450 + 150)}
                  >
                    {promise.text}
                  </p>
                </div>
              )
            })}
          </RevealGroup>
        </div>
      </section>

      {/* 4. What you can do here (no live data) */}
      <section className="px-5 py-20">
        <div className="mx-auto max-w-[1200px]">
          <h2 className="text-center font-heading text-3xl font-bold text-ink-teal md:text-4xl">
            What you can do here
          </h2>

          <RevealGroup className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {TILES.map((tile, i) => {
              const Icon = tile.icon
              return (
                <div key={tile.title} className="lp-reveal" style={delay(i * 120)}>
                  <div className="lp-card lp-tile h-full p-6">
                    <span className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-mist text-deep-teal">
                      <Icon size={24} aria-hidden="true" />
                    </span>
                    <h3 className="font-heading text-xl font-bold text-ink-teal">{tile.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-text-muted">{tile.text}</p>
                  </div>
                </div>
              )
            })}
          </RevealGroup>
        </div>
      </section>

      {/* 5. Final call to action (vanilla band) */}
      <RevealGroup className="bg-vanilla px-5 py-20 text-center" threshold={0.3}>
        <div className="mx-auto max-w-3xl">
          <h2 className="lp-reveal font-heading text-3xl font-bold text-ink-teal md:text-5xl">
            Every issue deserves attention. Every voice deserves to be heard.
          </h2>
          <div className="lp-reveal mt-10" style={delay(150)}>
            <button type="button" onClick={handleEnter} className={`${primaryButton} lp-pulse`}>
              Enter EchoBoard
              <ArrowRight size={20} aria-hidden="true" />
            </button>
          </div>
        </div>
      </RevealGroup>

      {/* 6. Footer */}
      <footer className="bg-ink-teal text-white/80">
        <div className="mx-auto grid max-w-[1200px] gap-8 px-5 py-12 md:grid-cols-3">
          <div>
            <p className="font-heading text-2xl font-bold text-white">EchoBoard</p>
            <p className="mt-2 text-sm">Your campus. Your voice. Real change.</p>
          </div>
          <div>
            <p className="font-semibold text-white">Privacy</p>
            <p className="mt-2 text-sm">
              Your university email is only used to verify you. Your identity is never shown with
              your post.
            </p>
          </div>
          <div>
            <p className="font-semibold text-white">About</p>
            <a
              href="#how"
              className="mt-2 inline-block text-sm underline underline-offset-4 hover:text-bright-teal"
            >
              How EchoBoard works
            </a>
          </div>
        </div>
        <div className="border-t border-white/15 px-5 py-5 text-center text-xs">
          Air University, Aerospace and Aviation Campus, Kamra | Full Stack Development project
        </div>
      </footer>
    </div>
  )
}