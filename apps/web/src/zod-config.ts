import { z } from 'zod';

// The page's CSP forbids `eval` (TR-5.14). Zod 4 otherwise probes for it with
// `new Function` to speed up validation; the probe is caught, but the browser
// still reports a CSP violation every time. Imported first in main.tsx.
z.config({ jitless: true });
