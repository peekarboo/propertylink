<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Models\Company;
use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

/**
 * Company membership: platform administrators and company administrators add users to a company.
 */
class CompanyUserController extends Controller
{
    public function store(Request $request, Company $company): RedirectResponse
    {
        Gate::authorize('update-company', $company);

        $data = $request->validate([
            'name' => ['required', 'string', 'max:191'],
            'email' => ['required', 'email:rfc', 'max:191', Rule::unique('users', 'email')],
            'role' => ['required', Rule::enum(UserRole::class)],
            'password' => ['required', Password::defaults()],
        ]);

        $user = User::create($data + ['company_id' => $company->id]);
        $user->forceFill(['email_verified_at' => now()])->save();

        return back()->with('success', "{$user->name} was added to {$company->name}.");
    }

    public function destroy(Request $request, Company $company, User $user): RedirectResponse
    {
        Gate::authorize('update-company', $company);

        abort_unless($user->company_id === $company->id, 404);

        if ($user->is($request->user())) {
            return back()->with('error', 'You cannot remove yourself from the company.');
        }

        $user->delete();

        return back()->with('success', "{$user->name} was removed.");
    }
}
