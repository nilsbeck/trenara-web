/**
 * The page every visual test draws on: the app's stylesheet, and one font.
 *
 * `system-ui` resolves to whatever the machine has, so the same component
 * would screenshot differently here and in CI. Inter is bundled through
 * `@fontsource/inter` and used for everything instead; the weights are the
 * three the app's classes ask for (normal, `font-medium`, `font-semibold`).
 */
import '../app.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';

const style = document.createElement('style');
style.textContent = `
	body { font-family: 'Inter', sans-serif; margin: 0; }
	/* No caret blinking or transition caught half-way in a screenshot. */
	*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }
`;
document.head.appendChild(style);
