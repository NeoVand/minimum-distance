/* Turn a tour step's HTML into something a popover can show.
 *
 * The steps are written with equations as `<span class="tex">…</span>` and
 * `<div class="tex-block">…</div>` holding raw LaTeX, because a tour that
 * teaches a statistics dissertation cannot write ψ_Y(t)=ψ_X(t)ψ_Z(t) in prose
 * and expect to be believed. KaTeX runs over those two markers here, at render
 * time, so the step content stays readable as source.
 *
 * Everything that goes through this function is a string literal from this
 * repository. No user input and nothing off the network reaches it.
 */

import katex from 'katex';

const MACROS = {
	'\\psihat': '\\hat{\\psi}',
	'\\fhat': '\\hat{f}',
	'\\ftil': '\\tilde{f}',
	'\\psitil': '\\tilde{\\psi}'
};

const unescape = (s: string) =>
	s
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&amp;/g, '&')
		.replace(/&quot;/g, '"');

function tex(src: string, display: boolean): string {
	try {
		return katex.renderToString(unescape(src), {
			displayMode: display,
			throwOnError: false,
			output: 'html',
			macros: MACROS
		});
	} catch {
		return `<code>${src}</code>`;
	}
}

/** Replace every `tex` / `tex-block` marker with rendered KaTeX. */
export function renderTex(html: string): string {
	return html
		.replace(/<div class="tex-block">([\s\S]*?)<\/div>/g, (_, m) => tex(m, true))
		.replace(/<span class="tex">([\s\S]*?)<\/span>/g, (_, m) => tex(m, false));
}
