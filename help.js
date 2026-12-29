import { PROJECT } from './lib/project-info.js';
for (const link of document.querySelectorAll('[data-project-link]')) { const url = PROJECT[link.dataset.projectLink]; if (url) link.href = url; }
document.getElementById('help-version').textContent = chrome.runtime.getManifest().version;
