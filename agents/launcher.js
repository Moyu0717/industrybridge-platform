// IndustryBridge · floating "Ask the agents" button on the main site (T2.1, #23). Opens the agent network page.
(function () {
  if (document.getElementById('ib-agents-launcher')) return;
  var a = document.createElement('a');
  a.id = 'ib-agents-launcher';
  a.href = 'agents/';
  a.textContent = '✦ Ask the agents';
  a.title = 'Find experts, partner companies or hackathons with the IndustryBridge agent network';
  a.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:9999;padding:11px 16px;border-radius:999px;' +
    'background:#0b0b0a;color:#fff;font:600 14px/1 system-ui,sans-serif;text-decoration:none;' +
    'box-shadow:0 6px 18px rgba(20,33,61,.25)';
  document.body.appendChild(a);
})();
