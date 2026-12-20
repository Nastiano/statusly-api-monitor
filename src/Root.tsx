import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { HashRouter } from 'react-router'
import { App } from './App.tsx'
import { I18nContext, initialLang, messages, type Lang } from './lib/i18n.ts'
import type { Repository } from './lib/repository.ts'

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true } } })

export function Root({ repo, client = queryClient }: { repo: Repository; client?: QueryClient }) {
  const [lang, setLangState] = useState<Lang>(initialLang)
  const value = useMemo(
    () => ({
      lang,
      m: messages[lang],
      setLang: (next: Lang) => {
        setLangState(next)
        try {
          localStorage.setItem('statusly.lang', next)
        } catch {
          // Storage unavailable: the choice lasts for this visit only.
        }
      },
    }),
    [lang],
  )
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  return (
    <I18nContext.Provider value={value}>
      <QueryClientProvider client={client}>
        <HashRouter>
          <App repo={repo} />
        </HashRouter>
      </QueryClientProvider>
    </I18nContext.Provider>
  )
}
