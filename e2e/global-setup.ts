import { spawn, type ChildProcess } from 'node:child_process';
import { APP_URL, FAKE_PORT } from './ports';

/**
 * The two servers the suite drives: the fake Trenara (and Supabase), and the
 * app as built by `vite build --mode e2e`, served by `vite preview` — the
 * production build, not the dev server, because a dev-only code path is
 * exactly what this suite must not be testing (agents.md §6, trying a branch).
 *
 * Both run in Berlin time, as the browser does (`e2e/browser.ts`), so the
 * three agree on what today is.
 */

async function waitFor(url: string, name: string, child: ChildProcess) {
	const deadline = Date.now() + 60_000;
	while (Date.now() < deadline) {
		if (child.exitCode !== null) throw new Error(`${name} exited with ${child.exitCode}`);
		try {
			await fetch(url);
			return;
		} catch {
			await new Promise((r) => setTimeout(r, 250));
		}
	}
	throw new Error(`${name} did not answer on ${url} within a minute`);
}

export default async function setup() {
	const env = { ...process.env, TZ: 'Europe/Berlin' };
	const fake = spawn('bun', ['e2e/fake-trenara.ts'], { env, stdio: 'inherit' });
	const app = spawn(
		'bunx',
		['vite', 'preview', '--mode', 'e2e', '--port', '4173', '--strictPort'],
		{ env, stdio: ['ignore', 'ignore', 'inherit'] }
	);

	await waitFor(`http://127.0.0.1:${FAKE_PORT}/__reset`, 'the fake Trenara', fake);
	await waitFor(`${APP_URL}/login`, 'vite preview', app);

	return () => {
		app.kill();
		fake.kill();
	};
}
