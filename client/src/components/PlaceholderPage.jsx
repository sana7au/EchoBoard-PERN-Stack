export default function PlaceholderPage({ title, description }) {
  return (
    <main className="lp-page-in mx-auto flex min-h-[60vh] max-w-300 items-center justify-center px-5 py-16">
      <div className="lp-card max-w-lg p-10 text-center">
        <h1 className="font-heading text-3xl font-bold text-ink-teal">{title}</h1>
        <p className="mt-3 text-text-muted">{description}</p>
        <p className="mt-6 text-sm text-text-muted">This page is built in a later hour of the plan.</p>
      </div>
    </main>
  )
}