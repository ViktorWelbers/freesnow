import { hasAckedAvalanche } from '../storage';
import { icon } from '../ui/icons';

/** Terms of use & disclaimer. Plain language; not legal advice. */
export function termsView(): string {
  return `<section class="page terms">
    <div class="page-head"><div><h1>Terms &amp; disclaimer</h1><p class="sub">Please read this before relying on anything shown here.</p></div></div>

    <div class="panel prose">
      <h2>What FreeSnow is</h2>
      <p>FreeSnow is a free, non-commercial personal project. It shows automated weather-model output and a summary of
      third-party avalanche bulletins. Nobody reviews the forecasts, and nobody checks the summaries against the originals.</p>

      <h2 id="avalanche">Avalanche information</h2>
      <ul>
        <li><b>Not an avalanche bulletin.</b> The danger levels and problems shown are an automated, shortened copy of
        bulletins published by the official avalanche warning services (via EAWS and the SLF). They can be
        <b>outdated, incomplete, assigned to the wrong region, or simply wrong</b>, for example when a source changes its format,
        a bulletin is updated, or a download fails.</li>
        <li><b>Always read the official bulletin</b> of the responsible warning service, in full, before entering
        avalanche terrain. If what you see here differs from the official bulletin, the official bulletin applies.</li>
        <li>A danger level is a regional assessment. It does not tell you whether a particular slope is safe.
        Off-piste and touring require training, equipment and your own judgement on site.</li>
      </ul>

      <h2>Weather and snow forecasts</h2>
      <p>Snow totals, snow quality, powder ratings and colors are model estimates and can be badly wrong. They are meant for
      planning and curiosity, not for safety decisions.</p>

      <h2>No warranty, limitation of liability</h2>
      <p>FreeSnow is provided "as is" and "as available", without any warranty of accuracy, completeness, timeliness or
      availability. You use it at your own risk. To the fullest extent permitted by applicable law, the author is not liable
      for any damage, injury or loss arising from the use of, or reliance on, information shown here. Nothing in these terms
      limits liability that cannot be limited by law (such as for intent or gross negligence, or for injury to life, body
      or health where the law does not allow an exclusion).</p>

      <h2>Your data</h2>
      <p>Favorites, custom locations and settings are stored only in your browser. FreeSnow has no accounts and no server of
      its own. Forecast and bulletin requests go directly from your browser to Open-Meteo, avalanche.report /
      avalanches.org and the SLF, under their own terms.</p>

      <h2>Sources</h2>
      <p>Weather: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (CC BY 4.0).
      Avalanche: the European avalanche warning services via <a href="https://www.avalanches.org/" target="_blank" rel="noopener">EAWS</a>
      and <a href="https://www.slf.ch/" target="_blank" rel="noopener">WSL Institute for Snow and Avalanche Research SLF</a>.
      FreeSnow is not affiliated with or endorsed by any of them, or by any commercial forecast service.</p>
    </div>
    ${hasAckedAvalanche() ? `<a class="btn" href="#/">${icon.back()} Back</a>` : `<button class="btn primary" data-action="ack-avy">I understand and accept</button>`}
  </section>`;
}
