import { icon } from '../ui/icons';

/** First-launch dialog: what FreeSnow is, and the avalanche/forecast disclaimer to accept. */
export function welcomeDialog(): string {
  return `<div class="modal-backdrop">
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div class="modal-ico">${icon.logo()}</div>
      <h2 id="welcome-title">Welcome to FreeSnow</h2>
      <p>Free snow forecasts, powder ratings and avalanche danger for the ski areas you pick. Before you start:</p>
      <ul>
        <li><b>Forecasts are model estimates</b> and can be badly wrong. They're for planning, not safety decisions.</li>
        <li><b>Avalanche danger is an unofficial, automated summary</b> of the official bulletins. It can be outdated,
        incomplete, matched to the wrong region, or wrong. Always read the full official bulletin before entering avalanche
        terrain; if they differ, the official bulletin applies.</li>
        <li>FreeSnow is provided as is, without warranty and, as far as the law allows, without liability.</li>
      </ul>
      <button class="btn primary" data-action="ack-avy">I understand and accept</button>
      <a class="modal-terms" href="#/terms">Read the full terms &amp; disclaimer</a>
    </div>
  </div>`;
}
