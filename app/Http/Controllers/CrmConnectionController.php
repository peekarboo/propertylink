<?php

namespace App\Http\Controllers;

use App\Actions\TestCrmConnection;
use App\Crm\CrmRegistry;
use App\Http\Requests\CrmConnectionRequest;
use App\Http\Resources\CrmConnectionResource;
use App\Models\CrmConnection;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

class CrmConnectionController extends Controller
{
    public function __construct(private CrmRegistry $registry) {}

    public function index(): Response
    {
        return Inertia::render('connections/Index', [
            'connections' => CrmConnection::query()
                ->withCount('imports')
                ->orderByDesc('is_active')
                ->latest()
                ->get()
                ->map(fn ($c) => CrmConnectionResource::make($c)->resolve()),
            'providers' => $this->registry->describe(),
            'canManage' => Gate::allows('manage-connections'),
        ]);
    }

    public function create(): Response
    {
        Gate::authorize('manage-connections');

        return Inertia::render('connections/Form', [
            'connection' => null,
            'providers' => $this->registry->describe(),
        ]);
    }

    public function store(CrmConnectionRequest $request): RedirectResponse
    {
        $connection = CrmConnection::create([
            ...$request->safe()->only(['provider', 'name', 'base_url', 'account_reference']),
            'credentials' => $request->credentials(),
            'is_active' => false,
        ]);

        if ($request->boolean('activate') || ! CrmConnection::query()->where('is_active', true)->exists()) {
            $connection->activate();
        }

        return redirect()->route('crm-connections.index')->with('success', "{$connection->name} was saved".($connection->is_active ? ' and is now the active connection.' : '.'));
    }

    public function edit(CrmConnection $connection): Response
    {
        Gate::authorize('manage-connections');

        return Inertia::render('connections/Form', [
            'connection' => CrmConnectionResource::make($connection)->resolve(),
            'providers' => $this->registry->describe(),
        ]);
    }

    public function update(CrmConnectionRequest $request, CrmConnection $connection): RedirectResponse
    {
        $connection->fill($request->safe()->only(['provider', 'name', 'base_url', 'account_reference']));
        $connection->credentials = $request->credentials();
        $connection->save();

        if ($request->boolean('activate')) {
            $connection->activate();
        }

        return redirect()->route('crm-connections.index')->with('success', 'The connection was updated.');
    }

    public function activate(CrmConnection $connection): RedirectResponse
    {
        Gate::authorize('manage-connections');
        $connection->activate();

        return back()->with('success', "{$connection->name} is now the active CRM connection. Any other connection was deactivated.");
    }

    public function deactivate(CrmConnection $connection): RedirectResponse
    {
        Gate::authorize('manage-connections');
        $connection->deactivate();

        return back()->with('success', "{$connection->name} was deactivated.");
    }

    public function test(CrmConnection $connection, TestCrmConnection $tester): RedirectResponse
    {
        Gate::authorize('manage-connections');
        $result = $tester->handle($connection);

        return back()->with(
            $result->successful ? 'success' : 'error',
            $result->successful
                ? $result->message.($result->availableRecords !== null ? " {$result->availableRecords} properties are available." : '')
                : 'Connection test failed: '.$result->message,
        );
    }

    public function destroy(CrmConnection $connection): RedirectResponse
    {
        Gate::authorize('manage-connections');
        $connection->delete();

        return redirect()->route('crm-connections.index')->with('success', 'The connection was deleted. Imported records were kept.');
    }
}
