import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/svelte';

vi.mock('$app/forms', () => ({ enhance: () => ({ destroy() {} }) }));
const mockClearPlan = vi.fn();
vi.mock('#lib/utils/offline-plan.js', () => ({ clearOfflinePlan: () => mockClearPlan() }));
const mockClearTarget = vi.fn();
vi.mock('#lib/utils/race-target.js', () => ({ clearRaceTarget: () => mockClearTarget() }));

const { default: Page } = await import('./+page.svelte');

beforeEach(() => vi.clearAllMocks());

describe('/login', () => {
	it('clears what the last runner left in this browser', () => {
		render(Page, { props: { form: null, data: { next: '/dashboard' } as never } });
		expect(mockClearPlan).toHaveBeenCalled();
		expect(mockClearTarget).toHaveBeenCalled();
	});

	it('carries where the guard turned the runner away from through the form', () => {
		const { container } = render(Page, {
			props: { form: null, data: { next: '/news' } as never }
		});
		expect(container.querySelector('input[name="next"]')).toHaveValue('/news');
	});

	it('shows the refusal the action answered with', () => {
		render(Page, {
			props: { form: { message: 'Wrong email or password.' } as never, data: { next: '' } as never }
		});
		expect(screen.getByText('Wrong email or password.')).toBeInTheDocument();
	});

	it('asks for both fields natively', () => {
		render(Page, { props: { form: null, data: { next: '' } as never } });
		expect(screen.getByLabelText('Email')).toBeRequired();
		expect(screen.getByLabelText('Password')).toBeRequired();
	});
});
