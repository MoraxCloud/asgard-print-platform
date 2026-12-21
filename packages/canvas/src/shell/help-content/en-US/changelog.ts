// English help content (first-pass translation, condensed). Keep id and version headers in sync with zh-CN.
export default {
  id: 'changelog',
  title: 'Release Notes',
  content: `
<h2>Unreleased</h2>

<h3>Added</h3>
<ul>
  <li><strong>Content padding for text and checkboxes</strong>: text, long text and labeled checkboxes gained a "Padding" section inside "Location" (same layout as margins) with four sides in mm. Text wrapping, auto-shrink and the checkbox box now use the reduced content box, consistently in the designer, preview/print, PDF and OFD.</li>
</ul>

<h3>Changed</h3>
<ul>
  <li><strong>Fixed elements now float on top</strong>: elements with "Fix on Every Page" and no explicit Z-Order are automatically placed above other elements; an explicit Z-Order still applies. A minimal hover help icon was added to the property row.</li>
  <li><strong>Fixed elements excluded from overflow</strong>: intentional overflow of fixed elements no longer blocks output.</li>
</ul>

<h2>V1.6.8<small>(2026-12-09)</small></h2>

<h3>Added</h3>
<ul>
  <li><strong>Watermark font size</strong>: a new font-size setting for watermarks, 8–72pt in 1pt steps, default 12pt. Density presets now control tile spacing only and no longer imply a font size; the font size is set separately and saved with the template.</li>
  <li><strong>Three official export plugins</strong>: the plugin marketplace now offers Excel (.xlsx), PDF and OFD export plugins that reuse the isomorphic pagination result and support header/footer/subtotal/merged cells. Excel additionally supports per-sheet and continuous-row modes, with non-table elements either embedded or reported as warnings; export runs in the browser and the plugin self-registers on import.</li>
  <li><strong>Configurable pagination safety margin</strong>: the table safety margin can be adjusted in page properties with inline hints, keeping the trailing row group off continuation pages.</li>
</ul>

<h3>Fixed</h3>
<ul>
  <li><strong>Trailing element on continuation pages</strong>: the last fitting trailing element is now laid out in place instead of producing a nearly empty continuation page.</li>
  <li><strong>Custom watermark density</strong>: custom tile width/height are validated before commit — empty input no longer becomes 0, non-finite or out-of-range values are no longer written to the template, and a bad legacy value no longer pins input at the lower bound.</li>
  <li><strong>Safety margin row</strong>: duplicate titles removed and the unit is labelled in mm.</li>
</ul>

<h3>Changed</h3>
<ul>
  <li><strong>Unified units</strong>: template data and paper styles now use mm (geometry) and pt (font size / border width) consistently; px remains only in the designer interaction layer. Existing templates are converted by the existing migration logic.</li>
</ul>

<h2>V1.6.7<small>(2026-12-08)</small></h2>

<h3>Fixed</h3>
<ul>
  <li><strong>First-page table growth</strong>: when a table grows with real data and overlaps the note or signature below it, the content is pushed down while the table slice stays intact; only continuation pages, overflow or a summary that does not fit fall back to moving the trailing row group to a new page. This fixes the blank continuation page in the health-report template.</li>
  <li><strong>Print-path hardening</strong>: the print-page CSP marker is matched against the real meta tag and forged markers are removed, the browser preview iframe is sandboxed, desktop pairing tokens are compared in constant time, and PDF open paths are constrained to the allowed directories.</li>
</ul>

<h3>Changed</h3>
<ul>
  <li><strong>Font list accepts declared fonts only</strong>: candidates come from the template <code>fonts[]</code> or the host <code>fonts</code> property; when the host injects nothing the designer falls back to the template declarations. Free-form family names (the old "custom" row) are gone, so a mistyped font can no longer be written into the template silently.</li>
  <li><strong>Template fonts are the offline presets</strong>: <code>fonts[]</code> is the persisted source of truth and ships with the template; when neither template nor host declares fonts the global fallback stack applies, which does not guarantee identical glyphs everywhere — for that, provide the font files from the host (web / render service / desktop client) and declare them in the template.</li>
  <li><strong>Old templates keep working</strong>: an existing <code>fontFamily</code> still renders and keeps its value; a family the template does not declare is flagged as "not provided by the template" instead of being cleared or rewritten. An empty catalog and a filter with no hits also show non-committable hints only.</li>
  <li><strong>A font entry may declare the family alone</strong>: omitting <code>files</code> in <code>fonts[]</code> no longer generates <code>@font-face</code>; the machine that renders simply uses its installed font of that name (for example Heiti or Kaiti). If it is missing there, the fallback stack applies without any error or failed output. This path does not guarantee identical glyphs across the three ends, so only use it where all of them ship the same fonts.</li>
  <li><strong>Font files and licensing belong to the host</strong>: no bundled third-party fonts and no font upload, hosting or distribution. The project also provides no browser, desktop-client or render-service font enumeration protocol, helper or HTTP endpoint.</li>
</ul>

<h2>V1.6.5<small>(2026-11-25)</small></h2>

<h3>Fixed</h3>
<ul>
  <li><strong>Mixed-orientation previews</strong>: screenshots now use the target page's paper size, eliminating cross-page results and wrong dimensions when requesting page=N; single-page behavior is unchanged.</li>
</ul>

<h3>Changed</h3>
<ul>
  <li><strong>Chart field selection</strong>: unified into the expression editor dialog (field tab only), with no default values assigned automatically.</li>
</ul>

<h2>V1.6.4<small>(2026-11-24)</small></h2>

<h3>Fixed</h3>
<ul>
  <li><strong>Marketplace upgrades</strong>: data-preview artifacts are complete in Git, forced upgrades use staged atomic swaps, and chart labels switch languages without missing-key warnings.</li>
</ul>

<h2>V1.6.3<small>(2026-11-24)</small></h2>

<h3>Fixed</h3>
<ul>
  <li><strong>Data-binding fallbacks</strong>: table demo data sources no longer fall back to the first array when missing; charts keep the placeholder when an explicitly bound data source is absent, and field pickers no longer mix in sample-data fields.</li>
</ul>

<h2>V1.6.2<small>(2026-11-23)</small></h2>

<h3>Fixed</h3>
<ul>
  <li><strong>Chart plugin installation</strong>: fixed the marketplace CLI silently doing nothing when invoked via npx, and chart plugin installs from Git sources failing due to missing language resources; installing the Baidu chart plugin via the marketplace works again.</li>
</ul>

<h2>V1.6.1<small>(2026-11-22)</small></h2>

<h3>Added</h3>
<ul>
  <li><strong>Custom language packs</strong>: designer shell text can be replaced with custom language resources, with a CLI to export skeletons, validate translations and apply incremental updates.</li>
</ul>

<h3>Fixed</h3>
<ul>
  <li><strong>Rendering and designer details</strong>: fixes for dot-matrix barcodes, full-page rotation, watermarks, image borders and crop anchors; property search and table matrices are more reliable.</li>
</ul>

<h2>V1.6.0<small>(2026-11-19)</small></h2>
<h3>Added</h3>
<ul>
  <li><strong>Host-configurable field display</strong>: new <code>field-display</code> attribute (<code>fieldDisplay</code> property) with label-only, key-only or both modes (default both). Key-only styling matches the label style; group names always show; search/copy/insert semantics unchanged.</li>
</ul>
<h3>Fixed</h3>
<ul>
  <li><strong>Chart data label offset</strong>: the panel now writes native ECharts <code>offset: [x, y]</code>; legacy <code>offsetX</code>/<code>offsetY</code> are migrated on read, write and render.</li>
</ul>

<h2>V1.5.3<small>(2026-11-18)</small></h2>
<h3>Fixed</h3>
<ul>
  <li>Various stability and rendering fixes.</li>
</ul>

<h2>V1.5.2<small>(2026-11-17)</small></h2>
<h3>Added</h3>
<ul>
  <li>Enhancements to the data preview plugin and expression handling.</li>
</ul>

<h2>V1.5.1<small>(2026-11-16)</small></h2>
<h3>Fixed</h3>
<ul>
  <li>Minor fixes to element behavior and print output.</li>
</ul>

<h2>V1.5.0<small>(2026-11-16)</small></h2>
<h3>Added</h3>
<ul>
  <li>New capabilities for element layout and pagination.</li>
</ul>

<h2>V1.4.8<small>(2026-11-11)</small></h2>
<h3>Fixed</h3>
<ul>
  <li>Corrected table and pagination edge cases.</li>
</ul>

<h2>V1.4.7<small>(2026-11-09)</small></h2>
<h3>Added / Fixed</h3>
<ul>
  <li>Improved geometry warning accuracy and various fixes.</li>
</ul>

<h2>V1.4.6<small>(2026-11-05)</small></h2>
<h3>Fixed</h3>
<ul>
  <li>Fixes to rotation and text fitting.</li>
</ul>

<h2>V1.4.5<small>(2026-11-04)</small></h2>
<h3>Fixed</h3>
<ul>
  <li>Fixes to table borders and property panel.</li>
</ul>

<h2>V1.4.4<small>(2026-11-04)</small></h2>
<h3>Added</h3>
<ul>
  <li>Enhancements to chart labels and plugin UI.</li>
</ul>

<h2>V1.4.3<small>(2026-11-01)</small></h2>
<h3>Fixed</h3>
<ul>
  <li>Fixes to expression evaluation and preview.</li>
</ul>

<h2>V1.4.2<small>(2026-10-30)</small></h2>
<h3>Added</h3>
<ul>
  <li>Additions to the plugin marketplace and element capabilities.</li>
</ul>

<h2>V1.4.1<small>(2026-10-28)</small></h2>
<h3>Fixed</h3>
<ul>
  <li>Minor stability fixes.</li>
</ul>

<h2>V1.4.0<small>(2026-10-28)</small></h2>
<h3>Added</h3>
<ul>
  <li>Major feature release with new designer capabilities.</li>
</ul>

<h2>V1.3.11<small>(2026-10-26)</small></h2>
<h3>Fixed</h3>
<ul>
  <li>Fixes to continuous paper and tiling.</li>
</ul>

<h2>V1.3.10<small>(2026-10-24)</small></h2>
<h3>Added / Fixed</h3>
<ul>
  <li>Improvements to pagination and multiple fixes.</li>
</ul>

<h2>V1.3.9<small>(2026-10-22)</small></h2>
<h3>Fixed</h3>
<ul>
  <li>Fixes to flow layout and rendering.</li>
</ul>

<h2>V1.3.8<small>(2026-10-22)</small></h2>
<h3>Fixed</h3>
<ul>
  <li>Minor fixes to element rendering.</li>
</ul>

<h2>V1.3.7<small>(2026-10-19)</small></h2>
<h3>Added</h3>
<ul>
  <li>Enhancements to design background and watermarks.</li>
</ul>

<h2>V1.3.6<small>(2026-10-16)</small></h2>
<h3>Fixed</h3>
<ul>
  <li>Fixes to crop anchors and image handling.</li>
</ul>

<h2>V1.3.5<small>(2026-10-05)</small></h2>
<h3>Fixed</h3>
<ul>
  <li>Minor fixes to property panel.</li>
</ul>

<h2>V1.3.4<small>(2026-09-27)</small></h2>
<h3>Added</h3>
<ul>
  <li>New options for element styling.</li>
</ul>

<h2>V1.3.3<small>(2026-09-27)</small></h2>
<h3>Fixed</h3>
<ul>
  <li>Fixes to data binding and expressions.</li>
</ul>

<h2>V1.3.2<small>(2026-09-26)</small></h2>
<h3>Fixed</h3>
<ul>
  <li>Minor stability fixes.</li>
</ul>

<h2>V1.3.1<small>(2026-09-21)</small></h2>
<h3>Added</h3>
<ul>
  <li>Enhancements to toolbar and panels.</li>
</ul>

<h2>V1.3.0<small>(2026-09-20)</small></h2>
<h3>Added</h3>
<ul>
  <li>Major release with plugin architecture improvements.</li>
</ul>

<h2>V1.2.2<small>(2026-09-11)</small></h2>
<h3>Fixed</h3>
<ul>
  <li>Fixes to printing and preview.</li>
</ul>

<h2>V1.2.1<small>(2026-09-11)</small></h2>
<h3>Fixed</h3>
<ul>
  <li>Minor fixes.</li>
</ul>

<h2>V1.2.0<small>(2026-09-10)</small></h2>
<h3>Added</h3>
<ul>
  <li>New rendering pipeline features.</li>
</ul>

<h2>V1.1.0<small>(2026-09-06)</small></h2>
<h3>Added</h3>
<ul>
  <li>Additional element types and designer features.</li>
</ul>

<h2>V1.0.0<small>(2026-09-02)</small></h2>
<h3>Added</h3>
<ul>
  <li>Initial release of the print template designer.</li>
</ul>
  `
}
