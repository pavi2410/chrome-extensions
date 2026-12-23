import { defineConfig } from 'wxt';
import preact from '@preact/preset-vite';
import tailwindcss from '@tailwindcss/vite';

// See https://wxt.dev/api/config.html
export default defineConfig({
  vite: () => ({
    // preact() also aliases react and react-dom to preact/compat
    plugins: [preact(), tailwindcss()],
  }),
  modules: ['@wxt-dev/auto-icons'],
  autoIcons: {
    baseIconPath: 'assets/icon.svg',
  },
  manifest: {
    name: 'Clipdown',
    description: 'Clip any webpage as clean Markdown — for Obsidian, Logseq, Notion, and pasting context into ChatGPT, Claude & Gemini.',
    permissions: ['activeTab', 'contextMenus', 'downloads', 'storage', 'scripting'],
    commands: {
      'clip-to-markdown': {
        suggested_key: {
          default: 'Alt+Shift+M',
        },
        description: 'Clip current page to Markdown',
      },
    },
  },
});
