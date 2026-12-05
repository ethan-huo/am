import { readFileSync } from 'node:fs'

// Build-time macro: inline the Aside refresh script so the single-file bundle
// in ~/.local/bin/am works without a sibling scripts/ directory.
export function embedRefreshScript(): string {
	return readFileSync(
		new URL('../scripts/refresh-token.js', import.meta.url),
		'utf8',
	)
}
