# PropertyLink

PropertyLink is a multi-tenant platform for estate agencies and property companies. It imports
property and ownership data from their CRM, stores it under PropertyLink's own identifiers, and lets
them manage and retrieve **properties, addresses, owners, vendors and landlords** through a web
interface and a JSON API.

It ships with three fictional CRM providers (**EstateConnect**, **PropertyFlow** and **RealtyBase**).
Each has its own data structure, identifier format, address format and status conventions, and a
simulated API built into the application. All data is synthetic.

- [Features](#features)
- [Quick start with Docker](#quick-start-with-docker)
- [Running without Docker](#running-without-docker)
- [Demo accounts](#demo-accounts)
- [Configuration](#configuration)
- [Sample data](#sample-data)
- [Importing data](#importing-data)
- [The CRM providers](#the-crm-providers)
- [API](#api)
- [Tests](#tests)
- [Architecture](#architecture)
- [Scope and limitations](#scope-and-limitations)

## Features

- **Companies and users.** Each company is a tenant with its own users, one active CRM connection,
  and its own dashboard. Platform administrators create companies, manage their connections and can work
  in any company; company administrators manage their own company's users and connections; members
  work with the data. Isolation is enforced on the server for every query, in the UI and the API.
- **CRM connections.** One active connection per company, credentials stored encrypted and never sent
  back to the browser or API, and a **Test connection** action that calls the provider's API.
- **Addresses and listings.** An *address* is a physical place (with an optional UPRN); a *property* is a
  listing for sale or to let at an address. One address can carry a history of listings, and imports
  from different CRMs that describe the same address share one address record.
- **Owners, vendors and landlords.** Owners link to properties many-to-many. Vendor and landlord are
  roles on each property relationship, so one owner can sell one property and let another.
- **Imports.** CSV and JSON uploads in each provider's native format, and paginated imports from the
  provider's API. Records are validated, then created or updated by the provider's own identifier;
  rejected records are kept with their reasons and source data. Each import shows its created,
  updated, unchanged and rejected counts.
- **Activity.** Each property has a timeline: created, listed for sale or rent, asking price changed,
  status changed, vendor or landlord associated, sold, let and withdrawn. Each event records its date,
  source CRM, import and metadata.
- **Interface.** Dashboard with live statistics, and pages for properties, addresses, owners, vendors,
  landlords, activity, CRM connections, data imports, companies and user settings. Tables have
  pagination, search, filters and sorting.
- **JSON API** with token authentication, validation and company isolation (see [docs/API.md](docs/API.md)).

## Quick start with Docker

Requires Docker with Compose v2.

```bash
git clone <repository-url> propertylink && cd propertylink
cp .env.example .env
docker compose run --rm --no-deps --entrypoint php app artisan key:generate --show
```

Copy the printed key into `APP_KEY=` in `.env`. Also set `DB_PASSWORD` to a password of your choice for
the local MySQL container (Compose refuses to start without one). Then start the stack:

```bash
docker compose up -d --build
```

The first start builds the images, migrates the MySQL database and loads the demo data, which takes
a minute or two. Follow it with `docker compose logs -f app`. When `ready to handle connections`
appears, open **http://localhost:8080** and sign in with one of the [demo accounts](#demo-accounts). The
seeder prints the demo password in that log.

| Service | Purpose |
| --- | --- |
| `web` | nginx serving the built front end and forwarding PHP to `app`. Published on `APP_PORT` (default 8080). |
| `app` | PHP-FPM. Migrates the database and seeds it on the first start. |
| `queue` | Queue worker that runs imports. |
| `mysql` | MySQL 8.4. It also creates a `propertylink_testing` database for the test suite. |
| `redis` | Cache, sessions and the queue. |

Useful commands:

```bash
docker compose exec app php artisan migrate:fresh --seed   # reset the demo data
docker compose exec mysql mysql -upropertylink -ppropertylink propertylink   # SQL shell
docker compose logs -f queue                                # watch imports being processed
docker compose down        # stop (add -v to delete the database too)
```

## Running without Docker

Requirements: PHP 8.4+ with the `pdo_mysql` (or `pdo_sqlite`), `intl`, `bcmath` and `zip` extensions
(plus `redis` if you use Redis), Composer 2, Node.js 20+, and MySQL 8 (or SQLite).

```bash
composer install
npm install
cp .env.example .env
php artisan key:generate
```

Then choose a database in `.env`:

- **MySQL:** create a database and user matching the `DB_*` settings.
- **SQLite (no server needed):** set `DB_CONNECTION=sqlite`, delete the other `DB_` lines, and run
  `touch database/database.sqlite`.

Without Redis, also set `CACHE_STORE=database`, `SESSION_DRIVER=database` and `QUEUE_CONNECTION=database`.
Set `APP_URL=http://127.0.0.1:8000`, then:

```bash
php artisan migrate --seed
composer dev
```

`composer dev` runs the web server, a queue worker, the log viewer and Vite together. Open
http://127.0.0.1:8000. To build the front end once instead, run `npm run build`.

> The simulated CRM APIs are served by the application itself, at `APP_URL/simulated-crm`. The web server
> therefore needs more than one worker, so that a request can call the application's own API.
> `composer dev` runs `php artisan serve --no-reload`, which uses `PHP_CLI_SERVER_WORKERS` (4 in
> `.env.example`); the Docker setup uses PHP-FPM.

## Demo accounts

The seeder creates these accounts, all with the same password. No credentials are stored in the
repository: the password is the value of `SEED_DEMO_PASSWORD` in `.env` if you set one, otherwise the
seeder generates a random one. The seeder also generates fresh credentials for the sandbox CRM
connections, which work only against the built-in simulators. It prints the password and writes
everything to `storage/app/private/demo-credentials.txt`:

```bash
cat storage/app/private/demo-credentials.txt                            # composer dev
docker compose exec app cat storage/app/private/demo-credentials.txt    # Docker
```

The accounts exist only in your local demo database.

| Email | Role | Company | CRM |
| --- | --- | --- | --- |
| `admin@propertylink.test` | Platform administrator | all companies (switch from the sidebar) | — |
| `manager@northfield.test` | Company administrator | Northfield Estates | EstateConnect (plus an inactive RealtyBase connection) |
| `agent@northfield.test` | Member | Northfield Estates | EstateConnect |
| `manager@harbourvale.test` | Company administrator | Harbour & Vale Lettings | PropertyFlow |
| `manager@kingsgate.test` | Company administrator | Kingsgate Property Group | RealtyBase |
| `manager@ashdown.test` | Company administrator | Ashdown Homes | none: an empty company |

Public registration is turned off: users are added by a company administrator (**My company → Members**)
or a platform administrator.

## Configuration

Settings specific to PropertyLink, besides the standard Laravel ones in `.env.example`:

| Variable | Default | Purpose |
| --- | --- | --- |
| `CRM_SIMULATOR_URL` | `${APP_URL}/simulated-crm` | Base URL of the simulated CRM APIs. Docker sets `http://web/simulated-crm`. |
| `CRM_SIMULATOR_ENABLED` | `true` | Serve the simulated CRM APIs. |
| `CRM_SIMULATOR_RECORDS` | `120` | Properties each simulated CRM account returns. |
| `CRM_HTTP_TIMEOUT` | `20` | Seconds to wait for a CRM API response. |
| `CRM_MAX_API_PAGES` | `200` | Upper limit on pages fetched in one API import. |
| `IMPORT_UPLOAD_MAX_KB` | `10240` | Largest accepted upload. |
| `SEED_PROPERTIES_PER_COMPANY` | `1500` | Size of each seeded company's portfolio. |
| `SEED_ON_FIRST_RUN` | `true` | Docker only: seed when the database has no companies. |
| `SEED_DEMO_PASSWORD` | empty | Password for the seeded demo accounts. Empty: the seeder generates one. |

Every CRM setting lives in `config/crm.php`. A connection's own *API base URL* overrides the simulator URL,
so a connection can point at any server that speaks the provider's API.

## Sample data

### Seeded demo data

`php artisan db:seed` (run automatically by Docker on the first start) creates:

- four companies: one per provider plus an empty one, with users as listed above;
- **1,500 properties per provider company** (4,500 in total), generated deterministically and written
  with their addresses, owners, ownerships and activity histories (about 7,500 events per company);
- houses and flats (including several flats in the same building), all nine statuses, sales and
  lettings, freehold and leasehold;
- owners with several properties, properties with several owners (joint owners and company landlords),
  and owners who are a vendor of one property and a landlord of another;
- addresses with more than one listing over time;
- one completed CSV import per company from the matching sample file. Each of these has rejected records,
  so the import results pages have something to show.

### Downloadable sample files

`database/sample-data/` holds files in each provider's native format. They are listed, with descriptions,
on the **New import** page, where they can also be downloaded:

| File | Contents |
| --- | --- |
| `estateconnect/properties.json` · `.csv` | 150 valid records, plus deliberately invalid ones: missing postcode, malformed reference, 45 bedrooms, invalid owner email and (JSON only) an unknown status. |
| `propertyflow/listings.json` · `.csv` | The same, in PropertyFlow's format. |
| `realtybase/properties.json` · `.csv` | The same, in RealtyBase's format. |
| `*/…-update.json` | A follow-up export: 25 records with price or status changes and 10 new ones. Import it after the main file to see updates and activity. |
| `overlap/{provider}.json` | The same 40 physical properties in all three formats, each with its own identifiers. Importing all three into one company links each provider's listing to one shared address. |

`manifest.json` lists every file with its record counts. The files are generated from code and can be
rebuilt deterministically with:

```bash
php artisan sample-data:generate
```

**All data is synthetic.** People's names are random combinations. Phone numbers come from Ofcom's
ranges reserved for drama (01632 960xxx and 07700 900xxx), email addresses use the reserved `example.*`
domains, UPRNs are in an unused range, and postcodes are random. Any resemblance to real people or
properties is coincidental.

## Importing data

**In the browser:** go to **Data imports → New import**.

- *Upload a CRM export:* choose the provider's format and a `.csv` or `.json` file, for example one of the
  sample files. The file type is detected from its extension.
- *Import from the CRM API:* fetches every page of properties from the company's **active** connection.
  Every seeded company except Ashdown Homes has a working connection to the simulator.

Imports run on the queue. The results page refreshes until processing finishes and then shows:

- the counts of created, updated, unchanged and rejected records, and of related records (addresses
  created or matched, owners created or updated, ownership links created or removed);
- per-record results, filterable by outcome; rejected records show the reasons and the original record.

**Through the API:** `POST /api/v1/imports` (a multipart file upload) or `POST /api/v1/imports/api`. See
[docs/API.md](docs/API.md#data-imports).

**How records are matched and written**

1. The provider's **adapter** reads the file or API page and converts each record from the provider's
   format into a common structure: references, address parts, mapped status, prices, owners and roles.
2. The record is **validated**: the reference must match the provider's format; postcode, town and a
   street, building number or name are required; bedrooms must be 0–30; prices must be valid; owners need
   references, valid emails and at least one role; and the CRM status must be one the provider defines.
3. The property is found by **company + provider + external reference** (a unique key in the database).
   A new reference is created; a known one is updated, or counted as unchanged when nothing differs.
4. The **address** is matched by UPRN, or else by an exact key of normalised postcode, flat and building
   number or name. Blank fields on a stored address are filled in, but known values are never overwritten.
5. **Owners** are matched by their own CRM reference and updated. Ownerships take the roles from the CRM
   record, and ownerships the CRM no longer lists are removed.
6. **Activity** is recorded for the changes, with the import and provider as the source.

Each record is written in its own transaction, so one bad record never stops the rest of the import.

## The CRM providers

All three providers are fictional. Their formats were designed to differ the way real estate agency
CRMs do.

| | EstateConnect | PropertyFlow | RealtyBase |
| --- | --- | --- | --- |
| Structure | Nested camelCase JSON (`properties[]`) | Flat snake_case (`data[]`); vendors and landlords in separate arrays | OData-style (`value[]`) |
| Property ID | `EC-PRP-000123` | integer listing ID, e.g. `1004521` | braced GUID, e.g. `{9B2F…B4C}` |
| Address | Structured object (sub-building, building name and number, thoroughfare, post town) | Flat `addr_*` fields, postcode without a space | Free-text `AddressLines[]` plus district, town and postcode |
| Status | PascalCase words (`ForSale`, `SoldSTC`, `Tenanted`) | Values that depend on `transaction_type` (`SALE`/`LETTING` + `AVAILABLE`, `SSTC`, …) | Numeric `StatusCode` within a `Department` (`S` or `L`) |
| Dates | ISO 8601 | ISO 8601 | UK `dd/mm/yyyy` |
| CSV layout | One row per property; owners in `owner1_…owner3_` columns | One row per listing and contact | Pipe-separated `Client*` columns |
| API | `GET /v2/properties?page=&pageSize=`, bearer key | `GET /api/listings?limit=&cursor=`, `X-PF-Api-Key` + `X-PF-Agency` headers | `GET /odata/Properties?$top=&$skip=&$count=true`, HTTP Basic |

The status mappings for each provider are shown on the **CRM connections** page and returned by
`GET /api/v1/crm-providers`. A CRM's original status value is kept on the property as `external_status`.

**Adding a provider** takes three classes in `app/Crm/Providers/<Name>/`:
- an adapter (`CrmAdapter`: parse files and API pages, map records and statuses, test connections);
- a sample formatter (`CrmSampleFormatter`: write synthetic records in that format);
- a simulator (`CrmSimulator`: serve its API).

Then register them in `CrmRegistry` and add a `CrmProvider` case. The rest of the application only works
with the common record structure.

## API

The JSON API lives under `/api/v1`. Authenticate with a bearer token, which you can create in **User
settings → API tokens** or request like this, with `DEMO_PASSWORD` set to the
[demo account password](#demo-accounts):

```bash
TOKEN=$(curl -s -X POST http://localhost:8080/api/v1/auth/token \
  -d email=manager@northfield.test --data-urlencode "password=$DEMO_PASSWORD" -d device_name=cli | jq -r .token)

curl -s "http://localhost:8080/api/v1/properties?status=for_sale&min_bedrooms=3&sort=asking_price&direction=desc" \
  -H 'Accept: application/json' -H "Authorization: Bearer $TOKEN" | jq '.data[0]'
```

Platform administrators choose a company with the `X-Company-Id` header. The full reference, with every
endpoint, filter, field and error format, is in **[docs/API.md](docs/API.md)**.

## Tests

The Pest test suite covers:

- authentication and API tokens;
- company isolation in the UI and the API;
- permissions;
- property, address and owner management;
- ownership roles;
- CRM connections: one active per company, encrypted and masked credentials, connection tests against each simulator;
- CSV, JSON and API imports for every provider;
- validation of imports and API requests;
- activity recording;
- uniqueness of external references per company and provider.

```bash
composer test            # or: php artisan test
./vendor/bin/pest --filter=Import
```

By default the tests run on an in-memory SQLite database (see `phpunit.xml`), so no setup is needed. To run
them against MySQL in Docker:

```bash
docker run --rm --network propertylink_default --entrypoint sh \
  -e APP_KEY="$(grep '^APP_KEY=' .env | cut -d= -f2-)" \
  -e DB_CONNECTION=mysql -e DB_HOST=mysql -e DB_DATABASE=propertylink_testing \
  -e DB_USERNAME=propertylink -e DB_PASSWORD="$(grep '^DB_PASSWORD=' .env | cut -d= -f2-)" \
  propertylink-app -c 'touch .env && composer install -q && php vendor/bin/pest'
```

This uses a separate container and the separate `propertylink_testing` database, so the demo data is
left alone.

Front-end checks: `npm run lint`, `npm run format:check` and `npx vue-tsc --noEmit`. PHP style:
`./vendor/bin/pint --test`.

## Architecture

Laravel 12 (PHP 8.4+), Inertia.js 2 with Vue 3 and TypeScript, Tailwind CSS, MySQL, Redis, Pest, and
Sanctum for API tokens.

```
app/
├── Crm/                      Provider integration layer, separate from the core
│   ├── Contracts/            CrmAdapter, CrmSampleFormatter, CrmSimulator
│   ├── Data/                 Provider-neutral records (PropertyRecord, AddressRecord, OwnerRecord, …)
│   ├── Providers/            EstateConnect/, PropertyFlow/, RealtyBase/ (adapter, formatter, simulator)
│   ├── Synthetic/            Deterministic synthetic portfolio and sample file generators
│   └── CrmRegistry.php       Provider → adapter, formatter and simulator
├── Services/Imports/         ImportStarter, ImportProcessor, RecordValidator, RecordWriter
├── Services/Activity/        ActivityRecorder and the current activity source
├── Support/Tenancy/          TenantContext and CompanyScope (global scope on tenant models)
├── Http/Controllers/         Web (Inertia) controllers, Api/V1 controllers, the CRM simulator
├── Http/Middleware/          ResolveTenant (which company a request works in), EnsureCompanySelected
├── Models/                   Company, CrmConnection, Address, Property, Owner, Ownership, PropertyActivity, DataImport…
└── Queries/                  Shared list queries (search, filters, whitelisted sorting) for the UI and the API
resources/js/pages/           Vue pages; shared components in resources/js/components/app
database/sample-data/         Generated sample files in each provider's format
docs/API.md                   API reference
```

**Tenant isolation.** Every tenant-owned model uses a global `CompanyScope`. The `ResolveTenant`
middleware sets the company for each request, before route model binding. When isolation is enforced
and no company is set, scoped queries match nothing rather than everything. Validation rules that look
up related records (`exists` and `unique`) are scoped to the company as well. Records are addressed by
ULID, so their IDs reveal nothing about other tenants.

**Identifiers.** Every record has an internal ULID that is independent of any CRM. CRM identity is
stored as `source_provider` plus `external_reference`, unique per company in the database.

**One active connection** is enforced in the database: a nullable `active_slot` column is part of a
unique key with `company_id`.

## Scope and limitations

These are intentionally out of scope for this version:

- asynchronous high-volume ingestion (imports run on the queue, but each import is one job);
- matching records across providers. Overlapping addresses share an address record, but each
  provider's listings and owners stay separate;
- fuzzy address matching, configurable field mapping, data migration between CRMs, and webhooks.

The CRM providers, their formats and their APIs are fictional and are not modelled on any commercial
CRM's code. The simulator's sandbox credential formats exist only to exercise authentication handling.

## License

Released under the [MIT License](LICENSE).
