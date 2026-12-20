# Third-party notices

This repository's own code is under the MIT licence (see `LICENSE`). The production build also contains the following third-party packages, each under its own licence. Their copyright stays with their authors.

| Package | Licence |
| --- | --- |
| `@fontsource-variable/archivo` | OFL-1.1 |
| `@fontsource-variable/fira-code` | OFL-1.1 |
| `@fontsource-variable/sora` | OFL-1.1 |
| `@supabase/supabase-js` | MIT |
| `@tanstack/react-query` | MIT |
| `lucide-react` | ISC |
| `react` | MIT |
| `react-dom` | MIT |
| `react-router` | MIT |
| `recharts` | MIT |

- **Fonts** (`@fontsource*` packages) are distributed under the [SIL Open Font License 1.1](https://openfontlicense.org). The font files are bundled into the build unmodified.
- **Icons** come from [Lucide](https://lucide.dev) (ISC licence).
- The Supabase Edge Function imports `@supabase/supabase-js` (MIT) at runtime from the Deno registry; it is not part of the Pages build.
- Development-only tools (Vite, TypeScript, Vitest, Playwright, oxlint, Tailwind CSS) are not part of the published site.

No code, images or data were copied from other projects. The demo targets are public endpoints of third parties (GitHub, JSONPlaceholder, httpbin) that are only requested as a normal HTTP client would.
