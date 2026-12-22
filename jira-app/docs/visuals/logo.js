// Bridge-arch mark, same as the IndustryBridge site header.
window.LOGO = (c = '#fff', w = 2.2) => `<svg viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"><path d="M2 17c3-6.5 7-9.5 10-9.5s7 3 10 9.5"/><path d="M6.5 16.5v-4M10 16.5V10M14 16.5V10M17.5 16.5v-4"/></svg>`;
document.querySelectorAll('[data-logo]').forEach(e => e.innerHTML = LOGO(e.dataset.logo || '#fff'));
