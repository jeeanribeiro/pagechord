import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ['@wxt-dev/module-svelte'],
  manifest: ({ mode }) => ({
    // The e2e build grants host access to the local test server so Playwright
    // can exercise background-tab injection without native permission
    // prompts. The production build ships with activeTab only.
    ...(mode === 'e2e' ? { host_permissions: ['http://localhost/*', 'http://127.0.0.1/*'] } : {}),
    minimum_chrome_version: '138',
    web_accessible_resources: [
      { resources: ['popup.html'], matches: ['http://*/*', 'https://*/*'] },
    ],
    name: 'PageChord',
    short_name: 'PageChord',
    description:
      'Run 42 contextual page actions, create visual automations and manage your own JavaScript shortcuts.',
    permissions: ['activeTab', 'scripting', 'storage', 'contextMenus', 'userScripts'],
    optional_permissions: ['bookmarks'],
    optional_host_permissions: ['*://*/*'],
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
    action: {
      default_title: 'PageChord - command palette',
      default_icon: {
        16: 'icon/16.png',
        32: 'icon/32.png',
        48: 'icon/48.png',
        128: 'icon/128.png',
      },
    },
    options_ui: {
      page: 'manager.html',
      open_in_tab: true,
    },
    commands: {
      _execute_action: {
        suggested_key: { default: 'Alt+B' },
        description: 'Open the command palette',
      },
      overlay: {
        suggested_key: { default: 'Alt+Shift+B' },
        description: 'Show PageChord over the current page',
      },
      'run-slot-1': {
        suggested_key: { default: 'Alt+Shift+1' },
        description: 'Run the bookmarklet bound to slot 1',
      },
      'run-slot-2': {
        suggested_key: { default: 'Alt+Shift+2' },
        description: 'Run the bookmarklet bound to slot 2',
      },
      'run-slot-3': {
        description: 'Run the bookmarklet bound to slot 3',
      },
      'run-slot-4': {
        description: 'Run the bookmarklet bound to slot 4',
      },
    },
  }),
  vite: () => ({
    plugins: [tailwindcss()],
  }),
});
