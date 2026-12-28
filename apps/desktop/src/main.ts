import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from './App.vue';
import { useTransport } from './host';
import { createPreviewHost, previewStateFromUrl } from './preview/preview-host';
import { runPreview } from './preview/run-preview';
import './styles.css';

const app = createApp(App).use(createPinia());

// Design preview in a plain browser during development only (`vite`, ?preview=<state>).
// Production builds drop this branch: import.meta.env.DEV is false there.
const preview =
  import.meta.env.DEV && !('__TAURI_INTERNALS__' in window) ? previewStateFromUrl() : null;
if (preview) useTransport(createPreviewHost(preview));

app.mount('#app');
if (preview) void runPreview(preview);
