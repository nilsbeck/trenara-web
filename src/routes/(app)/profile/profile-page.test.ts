import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import Page from './+page.svelte';

const account = {
	id: 1,
	email: 'runner@example.test',
	first_name: 'Ada',
	last_name: 'Runner',
	profile_picture: null
};

describe('/profile', () => {
	it('draws the account read-only', () => {
		render(Page, { props: { data: { userData: account } as never } });
		expect(screen.getByText('runner@example.test')).toBeInTheDocument();
		const first = screen.getByLabelText('First Name') as HTMLInputElement;
		expect(first.value).toBe('Ada');
		expect(first.readOnly).toBe(true);
	});

	it('draws the avatar when the account has one', () => {
		render(Page, {
			props: {
				data: {
					userData: { ...account, profile_picture: { path: 'https://cdn.example.test/a.png' } }
				} as never
			}
		});
		expect(screen.getByAltText('Profile')).toHaveAttribute('src', 'https://cdn.example.test/a.png');
	});

	it('draws nothing of the form without an account', () => {
		render(Page, { props: { data: { userData: null } as never } });
		expect(screen.queryByLabelText('First Name')).toBeNull();
	});
});
