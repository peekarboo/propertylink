# PropertyLink

PropertyLink is a multi-tenant platform for estate agencies and property companies. It imports
property and ownership data from their CRM, stores it under PropertyLink's own identifiers, and lets
them manage and retrieve **properties, addresses, owners, vendors and landlords** through a web
interface and a JSON API.

It ships with three fictional CRM providers (**EstateConnect**, **PropertyFlow** and **RealtyBase**).
Each has its own data structure, identifier format, address format and status conventions, and a
simulated API built into the application. All data is synthetic.

It needs only **Node.js 22.5 or newer**: no Docker, PHP, database server or internet connection at
runtime. Data is stored in a SQLite file through Node's built-in `node:sqlite` module.

- [Features](#features)
- [Getting started](#getting-started)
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

## Getting started

```bash
npm install          # from the npm registry or your configured mirror
npm run setup        # creates .env with a generated APP_KEY, builds, generates sample files, seeds the database
npm start            # http://127.0.0.1:8000
```

`npm run setup` is safe to run again: it keeps an existing `.env` and only seeds an empty database.
After `npm install`, nothing needs network access. The CRM simulators are served by the app itself.

Other commands:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development: the server restarts on changes and Vite hot-reloads the pages. |
| `npm run build` | Build the front end (`public/build`) and the server (`dist/server`). |
| `npm run db:fresh` | Delete all data and seed a new demo data set. |
| `npm run db:migrate` · `npm run db:seed` | Create missing tables · seed an empty database. |
| `npm test` | Run the test suite. |
| `npm run typecheck` · `npm run lint` · `npm run format:check` | Static checks. |

To listen on another address or port, set `HOST` and `PORT` in `.env` (and `APP_URL` if the app is
reached through another URL).

## Demo accounts

The seeder creates these accounts, all with the same password. No credentials are stored in the
repository: the password is the value of `SEED_DEMO_PASSWORD` in `.env` if you set one, otherwise the
seeder generates a random one. The seeder also generates fresh credentials for the sandbox CRM
connections, which work only against the built-in simulators. It prints the password and writes
everything to `storage/app/private/demo-credentials.txt`:

```bash
cat storage/app/private/demo-credentials.txt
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
or a platform administrator. There is no mail server; a password reset link is written to the server log.

## Configuration

All settings are in `.env` (see `.env.example`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `APP_KEY` | generated by setup | Encrypts stored CRM credentials. Keep it secret and keep it stable. |
| `HOST` · `PORT` | `127.0.0.1` · `8000` | Where the server listens. |
| `APP_URL` | `http://HOST:PORT` | The URL the app is reached at. |
| `DB_DATABASE` | `storage/database.sqlite` | SQLite database file. |
| `STORAGE_PATH` | `storage/app` | Uploaded import files and the generated demo credentials. |
| `SESSION_LIFETIME` | `120` | Minutes before an idle session expires. |
| `QUEUE_CONNECTION` | `background` | `background` runs imports on the in-process worker; `sync` runs them inside the request. |
| `CRM_SIMULATOR_URL` | `${APP_URL}/simulated-crm` | Base URL of the simulated CRM APIs. |
| `CRM_SIMULATOR_ENABLED` | `true` | Serve the simulated CRM APIs. |
| `CRM_SIMULATOR_RECORDS` | `120` | Properties each simulated CRM account returns. |
| `CRM_HTTP_TIMEOUT` | `20` | Seconds to wait for a CRM API response. |
| `CRM_MAX_API_PAGES` | `200` | Upper limit on pages fetched in one API import. |
| `CRM_UPLOAD_MAX_KB` | `10240` | Largest accepted upload. |
| `SEED_PROPERTIES_PER_COMPANY` | `1500` | Size of each seeded company's portfolio. |
| `SEED_DEMO_PASSWORD` | empty | Password for the seeded demo accounts. Empty: the seeder generates one. |

A connection's own *API base URL* overrides the simulator URL, so a connection can point at any server
that speaks the provider's API.

## Sample data

### Seeded demo data

`npm run setup` (or `npm run db:seed` on an empty database) creates:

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

`npm run setup` generates files in each provider's native format in `database/sample-data/`. They are not
stored in the repository. They are listed, with descriptions, on the **New import** page, where they can also be downloaded:

| File | Contents |
| --- | --- |
| `estateconnect/properties.json` · `.csv` | 150 valid records, plus deliberately invalid ones: missing postcode, malformed reference, 45 bedrooms, invalid owner email and (JSON only) an unknown status. |
| `propertyflow/listings.json` · `.csv` | The same, in PropertyFlow's format. |
| `realtybase/properties.json` · `.csv` | The same, in RealtyBase's format. |
| `*/…-update.json` | A follow-up export: 25 records with price or status changes and 10 new ones. Import it after the main file to see updates and activity. |
| `overlap/{provider}.json` | The same 40 physical properties in all three formats, each with its own identifiers. Importing all three into one company links each provider's listing to one shared address. |

`manifest.json` lists every file with its record counts. The files are generated
deterministically from code; rebuild them with:

```bash
npm run samples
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

Imports run on a background worker inside the server process. The results page refreshes until processing finishes and then shows:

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

**Adding a provider** takes one module in `server/src/crm/providers/<name>.ts` with three classes:
- an adapter (`CrmAdapter`: read files and API pages, map records and statuses, test connections);
- a formatter (`CrmFormatter`: write synthetic records in that format);
- a simulator (`CrmSimulator`: serve its API).

Then register them in `server/src/crm/registry.ts` and add the provider to `CRM_PROVIDERS` in
`server/src/domain/enums.ts`. The rest of the application only works with the common record structure.

## API

The JSON API lives under `/api/v1`. Authenticate with a bearer token, which you can create in **User
settings → API tokens** or request like this, with `DEMO_PASSWORD` set to the
[demo account password](#demo-accounts):

```bash
TOKEN=$(curl -s -X POST http://127.0.0.1:8000/api/v1/auth/token \
  -d email=manager@northfield.test --data-urlencode "password=$DEMO_PASSWORD" -d device_name=cli | jq -r .token)

curl -s "http://127.0.0.1:8000/api/v1/properties?status=for_sale&min_bedrooms=3&sort=asking_price&direction=desc" \
  -H 'Accept: application/json' -H "Authorization: Bearer $TOKEN" | jq '.data[0]'
```

Platform administrators choose a company with the `X-Company-Id` header. The full reference, with every
endpoint, filter, field and error format, is in **[docs/API.md](docs/API.md)**.

## Tests

The Vitest and Supertest suite covers:

- authentication, password reset and API tokens;
- company isolation in the UI and the API;
- permissions;
- property, address and owner management;
- ownership roles;
- CRM connections: one active per company, encrypted and masked credentials, connection tests against each simulator;
- CSV, JSON and API imports for every provider (the API imports make real HTTP calls to the built-in simulators);
- validation of imports and API requests;
- activity recording;
- uniqueness of external references per company and provider.

```bash
npm test
npx vitest run tests/feature/imports.test.ts
```

Each test file uses its own in-memory database, so no setup is needed and the demo data is left alone.

## Architecture

Node.js 22 and TypeScript with Express, SQLite (`node:sqlite`), Inertia.js 2 with Vue 3 and Tailwind CSS
for the interface, and Vitest for tests.

```
server/src/
├── config.ts                 Settings from .env
├── db/                       SQLite wrapper (parameterised queries, transactions) and the schema
├── domain/                   Vocabularies (statuses, types, roles…), postcodes, values, ids, crypto
├── crm/                      Provider integration layer, separate from the core
│   ├── types.ts              CrmAdapter, CrmFormatter, CrmSimulator and the provider-neutral records
│   ├── providers/            estateconnect.ts, propertyflow.ts, realtybase.ts (adapter, formatter, simulator)
│   ├── synthetic/            Deterministic synthetic portfolio and sample file generators
│   ├── simulator.ts          Serves the simulated provider APIs
│   └── registry.ts           Provider → adapter, formatter and simulator
├── services/                 Records, addresses, activity, dashboard statistics, jobs
│   └── imports/              starter, processor, validator, writer
├── http/                     Express app, sessions and CSRF, tenancy and permissions, Inertia adapter,
│                             validation, list queries, serializers, web routes (web.ts) and API v1 (api.ts)
├── seed/                     Demo data seeder
├── cli.ts                    migrate / seed / fresh / samples
└── index.ts                  Server entry point and background worker
resources/js/pages/           Vue pages; shared components in resources/js/components/app
database/sample-data/         Generated sample files in each provider's format
docs/API.md                   API reference
```

**Tenant isolation.** Every query on tenant-owned data is filtered by the company the request works in,
which the server resolves from the user (or, for platform administrators, from the company switcher or
the `X-Company-Id` header). Records in URLs are looked up by public ID *and* company, so another
company's record is a 404. Lookups made during validation (related records, uniqueness) are scoped the
same way. Records are addressed by ULID, so their IDs reveal nothing about other tenants.

**Identifiers.** Every record has an internal ULID that is independent of any CRM. CRM identity is
stored as `source_provider` plus `external_reference`, unique per company in the database.

**One active connection** is enforced in the database: a nullable `active_slot` column is part of a
unique key with `company_id`.

**Security.** Passwords are hashed with scrypt, CRM credentials are encrypted with AES-256-GCM, sessions
use HTTP-only cookies with CSRF protection, API tokens are stored hashed, and login, token and import
requests are rate limited.

## Scope and limitations

These are intentionally out of scope for this version:

- high-volume ingestion: imports run one at a time on a single in-process worker;
- matching records across providers. Overlapping addresses share an address record, but each
  provider's listings and owners stay separate;
- fuzzy address matching, configurable field mapping, data migration between CRMs, and webhooks.

The CRM providers, their formats and their APIs are fictional and are not modelled on any commercial
CRM's code. The simulator's sandbox credential formats exist only to exercise authentication handling.

## License

Released under the [MIT License](LICENSE).
