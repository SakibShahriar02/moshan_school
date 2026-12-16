import { Component, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

/** Catches render crashes so a page error shows a message and a reload
 *  button instead of a blank white screen. */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error) {
    console.error('Page error:', error)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
        <div className="w-full max-w-md rounded-xl bg-white p-6 shadow">
          <h1 className="text-lg font-semibold text-slate-800">This page hit an error</h1>
          <p className="mt-2 text-sm text-slate-600">
            Reloading usually fixes it. If it keeps happening, note the message below and tell the admin.
          </p>
          <p className="mt-3 break-words rounded bg-red-50 px-3 py-2 text-xs text-red-700">
            {this.state.error.message}
          </p>
          <button
            onClick={() => window.location.reload()}
            className="mt-4 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
          >
            Reload page
          </button>
        </div>
      </div>
    )
  }
}
