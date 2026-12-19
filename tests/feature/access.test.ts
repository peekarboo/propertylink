import request from 'supertest';
import { describe, expect, test } from 'vitest';
import { db } from '../../server/src/db/database.js';
import { count, fresh, makeAdmin, makeCompany, makeConnection, makePlatformAdmin, makeUser, PASSWORD } from '../support/factories.js';
import { app, Browser } from '../support/http.js';

describe('authentication', () => {
    test.each(['/dashboard', '/properties', '/owners', '/imports', '/crm-connections', '/companies'])(
        'guests are redirected to log in from %s',
        async (url) => {
            const res = await request(app).get(url);
            expect(res.status).toBe(303);
            expect(res.headers.location).toBe('/login');
        },
    );

    test('the login screen renders', async () => {
        const res = await request(app).get('/login');
        expect(res.status).toBe(200);
        expect(res.text).toContain('auth/Login');
    });

    test('users log in and out', async () => {
        const browser = await Browser.as(makeUser());
        expect((await browser.visit('/dashboard')).status).toBe(200);
        await browser.post('/logout');
        expect((await browser.visit('/dashboard')).status).toBe(303);
    });

    test('a wrong password is refused with a message', async () => {
        const user = makeUser();
        const browser = new Browser();
        await browser.get('/login');
        const res = await browser.post('/login', { email: user.email, password: 'wrong-password' }, '/login');
        expect(res.headers.location).toBe('/login');
        const { page } = await browser.visit('/login');
        expect(page.props.errors.email).toBe('These credentials do not match our records.');
    });

    test('login attempts are rate limited', async () => {
        const user = makeUser();
        const browser = new Browser();
        await browser.get('/login');
        for (let i = 0; i < 5; i++) await browser.post('/login', { email: user.email, password: 'nope' }, '/login');
        await browser.post('/login', { email: user.email, password: PASSWORD }, '/login');
        const { page } = await browser.visit('/login');
        expect(page.props.errors.email).toContain('Too many login attempts');
    });

    test('state-changing requests need the CSRF token', async () => {
        const agent = request.agent(app);
        await agent.get('/login');
        const res = await agent.post('/login').send({ email: 'x@example.com', password: 'y' });
        expect(res.status).toBe(303);
        expect(res.headers.location).toBe('/login');
    });

    test('public registration does not exist', async () => {
        expect((await request(app).get('/register')).status).toBe(404);
    });

    test('a password reset link can be requested and used', async () => {
        const user = makeUser();
        const logs: string[] = [];
        const original = console.info;
        console.info = (message: string) => logs.push(message);
        const browser = new Browser();
        await browser.get('/forgot-password');
        await browser.post('/forgot-password', { email: user.email }, '/forgot-password');
        console.info = original;
        const link = logs.find((line) => line.includes('/reset-password/'))!;
        expect(link).toBeTruthy();
        const token = link.match(/reset-password\/([^?]+)/)![1];

        expect((await browser.visit(`/reset-password/${token}?email=${user.email}`)).page.component).toBe('auth/ResetPassword');
        const res = await browser.post(
            '/reset-password',
            { token, email: user.email, password: 'a-new-password', password_confirmation: 'a-new-password' },
            '/forgot-password',
        );
        expect(res.headers.location).toBe('/login');

        const again = new Browser();
        await again.get('/login');
        expect((await again.post('/login', { email: user.email, password: 'a-new-password' })).headers.location).toBe('/dashboard');
    });

    test('a reset with a bad token is refused', async () => {
        const user = makeUser();
        const browser = new Browser();
        await browser.get('/login');
        await browser.post(
            '/reset-password',
            { token: 'bogus', email: user.email, password: 'a-new-password', password_confirmation: 'a-new-password' },
            '/login',
        );
        expect((await browser.visit('/login')).page.props.errors.email).toContain('invalid');
    });
});

describe('settings', () => {
    test('profile details are updated', async () => {
        const user = makeUser();
        const browser = await Browser.as(user);
        await browser.patch('/settings/profile', { name: 'Renamed User', email: 'renamed@example.com' });
        expect(await browser.errors()).toEqual({});
        expect(fresh('users', user)).toMatchObject({ name: 'Renamed User', email: 'renamed@example.com' });
    });

    test('the password is changed only with the current password', async () => {
        const user = makeUser();
        const browser = await Browser.as(user);
        await browser.put('/settings/password', {
            current_password: 'wrong',
            password: 'another-password',
            password_confirmation: 'another-password',
        });
        expect((await browser.errors()).current_password).toBeDefined();
        await browser.put('/settings/password', {
            current_password: PASSWORD,
            password: 'another-password',
            password_confirmation: 'another-password',
        });
        expect(await browser.errors()).toEqual({});
    });

    test('an account is deleted only with the correct password', async () => {
        const user = makeUser();
        const browser = await Browser.as(user);
        await browser.delete('/settings/profile', { password: 'wrong' });
        expect((await browser.errors()).password).toBeDefined();
        expect(count('users', 'id = ?', [user.id])).toBe(1);
        await browser.delete('/settings/profile', { password: PASSWORD });
        expect(count('users', 'id = ?', [user.id])).toBe(0);
    });

    test('API tokens are created, shown once and revoked', async () => {
        const user = makeUser();
        const browser = await Browser.as(user);
        await browser.post('/settings/api-tokens', { name: 'Laptop' }, '/settings/api-tokens');
        const { page } = await browser.visit('/settings/api-tokens');
        expect(page.props.newToken).toMatch(/^\d+\|/);
        expect(page.props.tokens).toHaveLength(1);
        expect((await browser.visit('/settings/api-tokens')).page.props.newToken).toBeNull();
        await browser.delete(`/settings/api-tokens/${page.props.tokens[0].id}`);
        expect(count('personal_access_tokens')).toBe(0);
    });
});

describe('permissions', () => {
    test('the API requires a token', async () => {
        const res = await request(app).get('/api/v1/properties');
        expect(res.status).toBe(401);
        expect(res.body.message).toBe('Unauthenticated.');
    });

    test('API tokens are issued for valid credentials only', async () => {
        const user = makeUser();
        const bad = await request(app).post('/api/v1/auth/token').send({ email: user.email, password: 'wrong', device_name: 't' });
        expect(bad.status).toBe(422);
        expect(bad.body.errors.email).toBeDefined();

        const good = await request(app).post('/api/v1/auth/token').send({ email: user.email, password: PASSWORD, device_name: 't' });
        expect(good.status).toBe(201);
        const me = await request(app).get('/api/v1/me').set('Authorization', `Bearer ${good.body.token}`);
        expect(me.body.data.email).toBe(user.email);

        expect((await request(app).delete('/api/v1/auth/token').set('Authorization', `Bearer ${good.body.token}`)).status).toBe(204);
        expect((await request(app).get('/api/v1/me').set('Authorization', `Bearer ${good.body.token}`)).status).toBe(401);
    });

    test('only platform admins create companies', async () => {
        expect((await (await Browser.as(makeAdmin())).post('/companies', { name: 'New Co' })).status).toBe(403);
        const res = await (await Browser.as(makePlatformAdmin())).post('/companies', { name: 'New Co', email: 'hello@newco.example.com' });
        expect(res.status).toBe(303);
        expect(count('companies', "name = 'New Co'")).toBe(1);
    });

    test('company admins update their own company but members cannot', async () => {
        const company = makeCompany();
        expect((await (await Browser.as(makeUser(company))).patch(`/companies/${company.public_id}`, { name: 'Renamed' })).status).toBe(403);
        expect((await (await Browser.as(makeAdmin(company))).patch(`/companies/${company.public_id}`, { name: 'Renamed' })).status).toBe(303);
        expect(fresh('companies', company).name).toBe('Renamed');
    });

    test('company admins cannot deactivate their company', async () => {
        const company = makeCompany();
        const browser = await Browser.as(makeAdmin(company));
        await browser.patch(`/companies/${company.public_id}`, { is_active: false });
        expect((await browser.errors()).is_active).toBeDefined();
        expect(fresh('companies', company).is_active).toBe(1);
    });

    test('members cannot manage CRM connections', async () => {
        const user = makeUser();
        const connection = makeConnection(db().get('SELECT * FROM companies WHERE id = ?', [user.company_id])!);
        const browser = await Browser.as(user);
        expect((await browser.visit('/crm-connections/create')).status).toBe(403);
        expect((await browser.post(`/crm-connections/${connection.public_id}/activate`)).status).toBe(403);
        expect((await browser.visit('/crm-connections')).status).toBe(200);
    });

    test('company admins add users to their own company', async () => {
        const admin = makeAdmin();
        const company = db().get('SELECT * FROM companies WHERE id = ?', [admin.company_id])!;
        const browser = await Browser.as(admin);
        await browser.post(`/companies/${company.public_id}/users`, {
            name: 'New Agent',
            email: 'new.agent@example.com',
            role: 'member',
            password: 'a-long-password',
        });
        expect(await browser.errors()).toEqual({});
        expect(db().get("SELECT company_id FROM users WHERE email = 'new.agent@example.com'")!.company_id).toBe(admin.company_id);
    });

    test('a platform admin without a company is sent to choose one', async () => {
        const res = await (await Browser.as(makePlatformAdmin())).visit('/dashboard');
        expect(res.status).toBe(303);
        expect(res.headers.location).toBe('/companies');
    });

    test('unknown pages return the error page', async () => {
        const res = await (await Browser.as(makeUser())).visit('/no-such-page');
        expect(res.status).toBe(404);
    });
});
