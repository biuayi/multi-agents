import { useState } from 'react';
import { ArrowRight, KeyRound, Terminal } from 'lucide-react';

interface LoginViewProps {
  onAuthenticated: () => void;
}

export function LoginView({ onAuthenticated }: LoginViewProps) {
  const [token, setToken] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (token.trim().length < 8) {
      setError('Enter the local auth token (minimum 8 characters) or use the 30s nonce command.');
      return;
    }
    setError(null);
    onAuthenticated();
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-[#0B0E14]">
      <div className="w-full max-w-md rounded-lg bg-white dark:bg-[#11151E] border border-slate-200 dark:border-[#1E2532] p-6 space-y-5">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
            AgentHub
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Local control plane bound to <code className="font-mono">127.0.0.1:18420</code> with HttpOnly SameSite=Strict cookie authentication.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label
              htmlFor="auth-token-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Daemon auth token
            </label>
            <div className="relative">
              <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="auth-token-input"
                type="password"
                value={token}
                onChange={(e) => {
                  setToken(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Paste ~/.local/state/agenthub/auth.token"
                className="w-full h-9 pl-9 pr-3 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#161C27] border border-slate-200 dark:border-[#263042] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="w-full h-9 inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-md bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 transition-colors"
          >
            <span>Unlock Console</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="pt-4 border-t border-slate-100 dark:border-[#1C2331] space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
            <Terminal className="w-3.5 h-3.5 text-slate-400" />
            <span>Or authenticate via 30s single-use nonce</span>
          </div>
          <pre className="px-3 py-2 rounded-md bg-[#0B0E14] text-slate-300 border border-[#1E2532] font-mono text-[11px] overflow-x-auto">
            agenthub open
          </pre>
          <button
            type="button"
            onClick={onAuthenticated}
            className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
          >
            Simulate 30s nonce exchange → enter console
          </button>
        </div>
      </div>
    </main>
  );
}
