// Entry point. Loads the reader's language before the rest of the widget, because some modules
// translate while they load (the block catalogue, the templates, the demo site). An English reader
// downloads nothing and goes straight on; anyone else fetches one dictionary, then the widget.
//
// The production build bundles this file with everything it imports into one script: esbuild keeps
// main.js and its imports wrapped until the import() below runs, so the order holds there too.

import { loadLanguage } from './i18n.js';

loadLanguage().finally(() => import('./main.js'));
