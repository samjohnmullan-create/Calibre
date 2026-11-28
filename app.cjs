'use strict';
// Passenger starts this CommonJS file; Nitro's Node server calls listen().
process.chdir(__dirname);
import('./.output/server/index.mjs').catch((error) => {
  console.error('Calibre startup failed:', error);
  process.exit(1);
});
