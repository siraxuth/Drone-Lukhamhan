import { cpSync, mkdirSync } from 'node:fs';

// Blockly defaults to static.blockly.com, including its zoom/trash sprites.
// Use the exact media shipped with the installed dependency in web and desktop builds.
mkdirSync('public/blockly', { recursive: true });
cpSync('node_modules/blockly/media', 'public/blockly', { recursive: true });
cpSync('node_modules/blockly/LICENSE', 'public/blockly/LICENSE');
