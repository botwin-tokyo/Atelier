import { createRoot } from 'react-dom/client'
import '@fontsource/barlow-condensed/400.css'
import '@fontsource/barlow-condensed/600.css'
import { App } from './ui/App'
import '@fontsource-variable/noto-sans-jp/wght.css'
import './ui/studio.css'

import { configureReporting } from './io/reporting'
configureReporting()
const root = createRoot(document.getElementById('root')!)
if (import.meta.env.DEV && location.pathname === '/playground') {
  import('./ui/primitives/Playground').then(({ Playground }) => root.render(<Playground />))
} else root.render(<App />)
