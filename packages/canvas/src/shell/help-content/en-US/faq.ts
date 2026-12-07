// English help content (first-pass translation). Keep id and structure in sync with zh-CN.
export default {
  id: 'faq',
  title: 'FAQ',
  content: `
<h2>How do I adjust the paper size?</h2>
<ol>
  <li>Select "Page Setup" in the right panel</li>
  <li>Choose a preset paper size from the "Paper Size" dropdown</li>
  <li>Or choose "Custom Size" and enter the width and height</li>
</ol>

<h2>Why is my expression not evaluating?</h2>
<p>Expressions must be wrapped in curly braces <code>{}</code>. Check that field names are spelled correctly and that functions use the right arguments. Double-click the element to open the expression editor and preview the result.</p>

<h2>Why is content clipped when printing?</h2>
<p>Content extending beyond the printable area (inside the margins) is clipped. Reduce element size, adjust position, or switch to landscape orientation. The save dialog warns about estimated clipping.</p>

<h2>How do I repeat a table header on every page?</h2>
<p>In the table row settings, set the header row to repeat, and make sure the table participates in normal pagination. Enabling "Fix on Every Page" on the whole table will repeat the entire table instead.</p>

<h2>How do I bind dynamic data to an element?</h2>
<p>Use <code>{field.path}</code> syntax in a text element, or double-click the element to open the expression editor and pick a field from the left list. Fields come from the data you pass at print time.</p>

<h2>Why can't I drag a column border to resize it?</h2>
<p>First select the table element in the left layer panel, then drag the column divider on the canvas. Make sure no individual cell is selected.</p>

<h2>How do I add a watermark?</h2>
<p>Enable the watermark option in page setup, enter the watermark text or expression, then adjust rotation, color, opacity and density. Watermarks render consistently in the canvas, browser preview, server PDF and silent printing.</p>

<h2>How do I configure web fonts and local fonts?</h2>
<p>Font declarations live in the template's <code>fonts[]</code>. Each entry is <code>{ family, label?, files? }</code>, and <code>family</code> must match the element's <code>fontFamily</code> exactly. Whether <code>files</code> is present decides which path is used:</p>

<h3>Web fonts (with files)</h3>
<p>The font files ship with your site. The designer, the desktop client and the render service each build the same <code>@font-face</code> from the URL, so glyphs match on all three ends. Use this when cross-end output must be identical.</p>
<pre><code>{
  "fonts": [
    {
      "family": "Ma Shan Zheng",
      "label": "Ma Shan Zheng brush script",
      "files": [{ "url": "/fonts/MaShanZheng-Regular.ttf", "weight": 400 }]
    }
  ]
}</code></pre>
<ul>
  <li>Relative URLs (<code>/fonts/...</code>) resolve against each end's asset base: pass <code>fontBaseUrl</code> for server rendering, same-origin in the browser; absolute URLs are used as-is.</li>
  <li><code>weight</code> must match the weight the element actually uses and defaults to 400. Declaring <code>bold</code> without a matching file makes the browser synthesize bold, which shifts metrics and silently changes pagination.</li>
  <li>Once written, <code>files[].url</code> is required; a 404 makes that family fall back to the fallback stack.</li>
</ul>

<h3>Local fonts (without files)</h3>
<p>Declaring only the family and omitting <code>files</code> generates no <code>@font-face</code>; output uses the installed font of that name on the machine that renders. If it is not installed there, the fallback stack applies without any error or blocked output.</p>
<pre><code>{
  "fonts": [
    { "family": "STHeiti", "label": "Heiti (local font)" },
    { "family": "STKaiti", "label": "Kaiti (local font)" }
  ]
}</code></pre>
<ul>
  <li>macOS ships <code>STHeiti</code> and <code>STKaiti</code>; Windows uses <code>SimHei</code> and <code>KaiTi</code>; Linux render containers usually only have <code>fonts-noto-cjk</code> — look up family names with <code>fc-list</code> or the render service's <code>GET /fonts</code>, and remember to install fonts into the container.</li>
  <li>Each end uses its own machine fonts, so glyphs and widths may differ; only use this where all three ends ship the same fonts (intranet / managed environments).</li>
  <li>This is not the same as the "prefer installed fonts" switch: that switch is a runtime probe with a URL as fallback, while this declaration has no font file at all, so there is no URL to fall back to.</li>
</ul>

<blockquote>
  <p><strong>Note</strong>: the font dropdown only lists fonts declared by the template or the host, and family names outside that list cannot be typed in. Distribution and licensing of font files are the host's responsibility; the designer bundles no fonts.</p>
</blockquote>

<h2>Can I use charts and other custom elements?</h2>
<p>Yes. Optional plugins such as the ECharts chart pack register extra element types. Once installed, they appear in the asset panel and provide a "Custom Properties" tab when selected.</p>
  `
}
