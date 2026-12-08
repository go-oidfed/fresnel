// Tokenize JSON into escaped HTML with syntax-highlighting spans. Text is
// always HTML-escaped; only our own <span> tags are introduced, so the result
// is safe for {@html}. Classes: j-k (key), j-s (string), j-n (number),
// j-b (boolean/null), j-p (punctuation).

const TOKEN =
	/("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b|([{}\[\],])/g;

function esc(s: string): string {
	return s
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

export function highlightJson(text: string): string {
	let html = '';
	let last = 0;
	for (const m of text.matchAll(TOKEN)) {
		html += esc(text.slice(last, m.index));
		const [, str, colon, num, bool] = m;
		let cls: string;
		if (str !== undefined) cls = colon ? 'j-k' : 'j-s';
		else if (num !== undefined) cls = 'j-n';
		else if (bool !== undefined) cls = 'j-b';
		else cls = 'j-p';
		html += `<span class="${cls}">${esc(m[0])}</span>`;
		last = m.index + m[0].length;
	}
	html += esc(text.slice(last));
	return html;
}
