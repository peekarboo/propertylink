# PropertyLink JSON API (v1)

The API exposes the same data as the web interface: companies, properties, addresses, owners (with
vendor and landlord roles), ownerships, property activity, CRM connections and data imports.

- Base URL: `{APP_URL}/api/v1` (for Docker, `http://localhost:8080/api/v1`).
- Requests and responses are JSON. Send `Accept: application/json` on every request.
- Records are identified by their internal **ULID** (`"id": "01MA5FGZPE0CQEYEGVDQKTH5MD"`), never by a CRM
  identifier or database key. CRM identifiers are returned as `external_reference` with `source_provider`.
- Limits: 120 requests a minute per user, and 10 token requests a minute.

## Contents

- [Authentication](#authentication)
- [Company scope](#company-scope)
- [Conventions](#conventions)
- [Endpoints](#endpoints)
  - [Account](#account) · [Companies](#companies) · [Dashboard](#dashboard)
  - [Properties](#properties) · [Addresses](#addresses)
  - [Owners, vendors and landlords](#owners-vendors-and-landlords) · [Ownerships](#ownerships)
  - [Property activity](#property-activity)
  - [CRM providers and connections](#crm-providers-and-connections) · [Data imports](#data-imports)
- [Errors](#errors)

## Authentication

The API uses bearer tokens. Get one with an email address and password. With the seeded demo data,
`DEMO_PASSWORD` is the password the seeder printed (also in `storage/app/private/demo-credentials.txt`):

```bash
curl -X POST http://localhost:8080/api/v1/auth/token \
  -H 'Accept: application/json' \
  -d email=manager@northfield.test --data-urlencode "password=$DEMO_PASSWORD" -d device_name=my-script
```

```json
{ "token": "3|f1C9...", "token_type": "Bearer" }
```

Send it on every other request:

```bash
curl http://localhost:8080/api/v1/properties -H 'Accept: application/json' -H 'Authorization: Bearer 3|f1C9...'
```

Users can also create and revoke tokens in the web interface, under **User settings → API tokens**.

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/auth/token` | Exchange `email`, `password` and `device_name` for a token. |
| `DELETE` | `/auth/token` | Revoke the token used for this request. |
| `GET` | `/me` | The current user and the company the request is scoped to. |

## Company scope

Every tenant-owned record belongs to one company. The server applies company isolation to every query;
clients never filter by company themselves:

- **Company users** always work in their own company. Records of other companies return `404 Not Found`.
- **Platform administrators** choose the company for each request with the `X-Company-Id` header,
  holding the company's `id`. Without the header they work in their own company, or the first active one.
  Company users cannot use the header to switch companies.

```bash
curl http://localhost:8080/api/v1/properties \
  -H 'Accept: application/json' -H "Authorization: Bearer $TOKEN" \
  -H 'X-Company-Id: 01MA5DNAHA4W78J01B026R6WCH'
```

## Conventions

### Lists, pagination, search, filters and sorting

List endpoints are paginated and share these query parameters:

| Parameter | Description |
| --- | --- |
| `page` | Page number, from 1. |
| `per_page` | Page size, 1–100 (default 25). |
| `search` | Free-text search (where supported). |
| `sort` | Sort key (see each endpoint). Unknown keys are ignored. |
| `direction` | `asc` or `desc`. |

Responses have `data`, `links` (`first`, `last`, `prev`, `next`) and `meta` (`current_page`, `last_page`,
`per_page`, `total`, …):

```json
{
  "data": [ { "id": "01MA5…", "…": "…" } ],
  "links": { "first": "…?page=1", "last": "…?page=66", "prev": null, "next": "…?page=2" },
  "meta": { "current_page": 1, "last_page": 66, "per_page": 25, "total": 1650 }
}
```

### Single records

Single records are wrapped in `data`. Creating a record returns `201 Created`, deleting one returns
`204 No Content`, and starting an import returns `202 Accepted`.

### Values

- Money is in whole pounds (integers). Rent has a `rent_frequency`: `pcm` (per calendar month) or `pw` (per week).
- Dates and times are ISO 8601 (`2024-06-20T10:33:00+00:00`); date-only fields are `YYYY-MM-DD`.
- Enumerations are lowercase strings, returned with a matching `*_label` for display:

| Field | Values |
| --- | --- |
| `status` | `valuation`, `for_sale`, `under_offer`, `sold_stc`, `sold`, `to_let`, `let_agreed`, `let`, `withdrawn` |
| `property_type` | `detached`, `semi_detached`, `terraced`, `end_of_terrace`, `flat`, `maisonette`, `bungalow`, `cottage`, `studio`, `other` |
| `tenure` | `freehold`, `leasehold`, `share_of_freehold`, `commonhold` |
| `source_provider` | `estateconnect`, `propertyflow`, `realtybase` (absent for records created by hand) |
| `owner_type` | `individual`, `organisation` |
| activity `event_type` | `property_created`, `listed_for_sale`, `listed_for_rent`, `asking_price_changed`, `status_changed`, `vendor_associated`, `landlord_associated`, `property_sold`, `property_let`, `property_withdrawn` |

## Endpoints

### Account

See [Authentication](#authentication).

### Companies

| Method | Path | Who | Description |
| --- | --- | --- | --- |
| `GET` | `/companies` | everyone | Platform admins see all companies; others see their own. `search` (name); `sort`: `name` (default), `created_at`. |
| `POST` | `/companies` | platform admin | Create a company. |
| `GET` | `/companies/{id}` | admin, or own company | A company with user, property and owner counts and its active CRM connection. |
| `PATCH` | `/companies/{id}` | platform admin, or company admin of that company | Update a company. |

Company fields: `name` (required), `contact_name`, `email`, `phone`, `website`, `address_line_1`, `address_line_2`,
`town`, `postcode`; platform admins can also set `is_active`.

### Dashboard

`GET /dashboard` returns the statistics shown on the dashboard, calculated from the database for the current
company:

- `totals`: `properties`, `addresses`, `owners`, `vendors`, `landlords`, `vendor_and_landlord`,
  `multi_property_owners`, `activities_30_days`, `imports`;
- `statuses` and `types`: counts by status and by property type (`value`, `label`, `count`);
- `houses_vs_flats`, and `averages` (`asking_price` of properties on the market, `monthly_rent` of properties to let);
- `listings_by_month`: new listings in each of the last 12 months.

### Properties

A property is a listing (for sale or to let) at an [address](#addresses). One address can have many
listings over time.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/properties` | List properties. |
| `POST` | `/properties` | Create a property. |
| `GET` | `/properties/{id}` | A property with its address, owners and source. |
| `PATCH` | `/properties/{id}` | Update a property. Send only the fields to change. |
| `GET` | `/properties/{id}/owners` | The property's ownerships (owner and roles). |
| `GET` | `/properties/{id}/activities` | The property's activity, newest first. |
| `POST` | `/properties/{id}/activities` | Record activity by hand (see [Property activity](#property-activity)). |

**Filters for `GET /properties`:** `search` (address, postcode or external reference), `status` (one value, or
`status[]=…` for several), `property_type`, `tenure`, `market` (`sales` or `lettings`), `source_provider`
(a provider, or `manual`), `min_bedrooms`, `max_bedrooms`, `min_price`, `max_price` (asking price), and `address`
(an address `id`). **Sort keys:** `created_at` (default), `updated_at`, `asking_price`, `rental_price`,
`bedrooms`, `status`, `external_reference`, `postcode`, `town`.

**Create or update:**

| Field | Rules |
| --- | --- |
| `address_id` | An existing address `id`. Use this or `address`. |
| `address` | Object: `town` and `postcode` required, plus at least one of `building_number`, `building_name`, `street`, `address_line_1`. Optional: `flat_number`, `address_line_2`, `address_line_3`, `locality`, `county`, `uprn` (up to 12 digits). If the company already has this address (same UPRN, or the same postcode, flat and building), the property is linked to it. On update, this edits the property's address. |
| `status` | Required on create. |
| `property_type`, `tenure` | Optional enumerations. |
| `bedrooms` | 0–30. `bathrooms`: 0–20. |
| `asking_price` | Whole pounds. |
| `rental_price` | Whole pounds; needs `rent_frequency`. |
| `summary` | Up to 2,000 characters. |
| `listed_at` | Date. |
| `source_provider`, `external_reference` | Optional CRM identity. An `external_reference` needs a `source_provider` and must be unique within the company for that provider. |

```bash
curl -X POST http://localhost:8080/api/v1/properties \
  -H 'Accept: application/json' -H 'Content-Type: application/json' -H "Authorization: Bearer $TOKEN" \
  -d '{
    "address": { "flat_number": "2", "building_name": "Mill House", "street": "Canal Street",
                 "town": "Leeds", "postcode": "LS1 4AB" },
    "property_type": "flat", "bedrooms": 1, "status": "to_let",
    "rental_price": 950, "rent_frequency": "pcm"
  }'
```

Example property (abridged):

```json
{
  "data": {
    "id": "01MA5FGZPE0CQEYEGVDQKTH5MD",
    "external_reference": "EC-PRP-008150",
    "source_provider": "estateconnect",
    "property_type": "studio",
    "bedrooms": 0,
    "bathrooms": 1,
    "tenure": "leasehold",
    "asking_price": 190000,
    "rental_price": null,
    "rent_frequency": null,
    "status": "sold",
    "status_label": "Sold",
    "external_status": "Completed",
    "listed_at": "2022-04-05T00:00:00+00:00",
    "address": {
      "id": "01MA5FGZPE0CQEYEGVDQKTH5MC",
      "flat_number": "7", "building_name": "Brook House", "street": "Cedar Road",
      "town": "Brighton", "county": "East Sussex", "postcode": "BN3 6VQ", "uprn": "900070000125",
      "single_line": "Flat 7, Brook House, Cedar Road, Brighton, East Sussex, BN3 6VQ"
    },
    "owners": [
      {
        "id": "01MA5FGZPGPM480NZWVYGHDWD5",
        "roles": ["vendor"], "is_vendor": true, "is_landlord": false, "is_primary_contact": true,
        "owner": { "id": "01MA5FGZPFJB9T7PKR85ARS808", "display_name": "Dr Francesca Butler",
                   "external_reference": "EC-CON-030134" }
      }
    ],
    "crm_connection": { "id": "01MA5FGX1YVYJ0QCGK4WFJQ2Y2", "name": "EstateConnect (sandbox)" },
    "source_import": { "id": "01MA5FGYJRHJX8PYEZ6QJYDAW2", "source_type": "csv", "original_filename": "properties.csv" }
  }
}
```

`external_status` is the status value exactly as the CRM sent it; `status` is PropertyLink's mapped status.

### Addresses

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/addresses` | List addresses with their listing counts. `search`, `town`, `has_uprn=yes\|no`, `listings=multiple`; `sort`: `postcode`, `town`, `street`, `listings`, `created_at`. |
| `POST` | `/addresses` | Create an address (fields as for a property's `address`). |
| `GET` | `/addresses/{id}` | An address with all of its listings. |
| `PATCH` | `/addresses/{id}` | Update an address. |

UPRNs are unique within a company.

### Owners, vendors and landlords

An owner is a person or organisation. Vendor and landlord are **roles on a property relationship**
([ownership](#ownerships)), so one owner can be the vendor of one property and the landlord of another.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/owners` | List owners with `properties_count`, `vendor_count` and `landlord_count`. |
| `GET` | `/vendors` | Owners who are a vendor of at least one property. |
| `GET` | `/landlords` | Owners who are a landlord of at least one property. |
| `POST` | `/owners` | Create an owner. |
| `GET` | `/owners/{id}` | An owner. |
| `PATCH` | `/owners/{id}` | Update an owner. |
| `GET` | `/owners/{id}/properties` | The owner's ownerships, each with the property and the roles held. |

**Filters:** `search` (name, email, phone or external reference), `owner_type`, `source_provider`, `role`
(`vendor`, `landlord` or `both`). **Sort keys:** `display_name`, `email`, `properties`, `created_at`.

**Fields:** `owner_type` (required on create); for individuals `last_name` is required, with optional `title`
and `first_name`; for organisations `organisation_name` is required. Optional: `email`, `phone`, `mobile`,
`correspondence_address`, `correspondence_postcode`, `notes`, and `source_provider` with `external_reference`
(unique within the company for that provider).

### Ownerships

An ownership links an owner to a property and holds the roles.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/ownerships` | List ownerships. Filter with `property` or `owner` (an `id`) and `role` (`vendor` or `landlord`). |
| `POST` | `/ownerships` | Link an owner to a property. |
| `GET` | `/ownerships/{id}` | An ownership. |
| `PATCH` | `/ownerships/{id}` | Change roles or details. The property and owner cannot change. |
| `DELETE` | `/ownerships/{id}` | Remove the link. The owner and the property are kept. |

**Fields:** `property_id` and `owner_id` (required on create, from the same company), `is_vendor`, `is_landlord`
(at least one must be true), `is_primary_contact`, `ownership_share` (0–100), `started_at`, `ended_at`. An owner
can be linked to a property only once; to give them both roles, set both flags.

```bash
curl -X POST http://localhost:8080/api/v1/ownerships \
  -H 'Accept: application/json' -H 'Content-Type: application/json' -H "Authorization: Bearer $TOKEN" \
  -d '{ "property_id": "01MA5FGZPE0CQEYEGVDQKTH5MD", "owner_id": "01MA5FGZPFJB9T7PKR85ARS808",
        "is_vendor": true, "is_landlord": true }'
```

Linking a vendor or landlord records `vendor_associated` or `landlord_associated` activity on the property.

### Property activity

Activity is recorded automatically when properties are created, change price or status, or gain a vendor or
landlord (by hand, through the API or by an import), and can also be added by hand.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/activities` | Activity across the company. `event_type` (one or several), `source` (a provider, or `manual`), `from`, `to` (dates), `property` (an `id`); `sort`: `event_date` (default), `event_type`, `created_at`. |
| `GET` | `/properties/{id}/activities` | One property's timeline. |
| `POST` | `/properties/{id}/activities` | Record activity: `event_type` (required), `event_date` (defaults to now), `description`, `metadata` (object). |

Each activity has `id`, `event_type` (with `event_label`), `event_date`, `source` (the CRM it came from, or
`manual`, with `source_label`), `description`, `metadata` (for example `{"from": 300000, "to": 290000}` for a
price change), the `property`, and the `user` and `import_id` involved, if any.

### CRM providers and connections

| Method | Path | Who | Description |
| --- | --- | --- | --- |
| `GET` | `/crm-providers` | everyone | The supported providers: `description`, `credential_fields`, `default_base_url`, `example_reference` and `statuses` (each CRM status value and the PropertyLink status it maps to). |
| `GET` | `/crm-connections` | everyone | The company's connections. |
| `POST` | `/crm-connections` | admins | Create a connection. |
| `GET` | `/crm-connections/{id}` | everyone | A connection. |
| `PATCH` | `/crm-connections/{id}` | admins | Update a connection. Blank credential values keep the stored ones. |
| `DELETE` | `/crm-connections/{id}` | admins | Delete a connection. Its imports and imported records are kept. |
| `POST` | `/crm-connections/{id}/activate` | admins | Make this the active connection; any other is deactivated. |
| `POST` | `/crm-connections/{id}/test` | admins | Call the provider's API with the stored credentials and save the result. |

"Admins" means company admins and platform admins. A company has **at most one active connection**, and
credentials are stored encrypted and **never returned**, only masked (`"api_key": "••••••••demo"`).

**Fields:** `provider`, `name`, `credentials` (an object; the keys depend on the provider), optional `base_url`
(defaults to the built-in simulator), `account_reference`, and `activate` (boolean).

| Provider | Credentials | Simulator accepts |
| --- | --- | --- |
| `estateconnect` | `api_key` | keys starting `ec_sandbox_` |
| `propertyflow` | `api_key`, `agency_id` | keys starting `pf_test_` followed by at least 6 letters or digits; agency IDs of 3–8 digits |
| `realtybase` | `username`, `password` | passwords starting `rb-sandbox-`, at least 15 characters |

### Data imports

Imports run in the background on the queue. Starting one returns `202 Accepted` with the import in `pending`
status; poll `GET /imports/{id}` until `status` is `completed`, `completed_with_errors` or `failed`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/imports` | List imports. `provider`, `source_type` (`csv`, `json`, `api`), `status`, `search` (file name); `sort`: `created_at`, `total_records`, `rejected_count`. |
| `POST` | `/imports` | Upload a file: multipart form with `provider`, `file` (`.csv` or `.json`, up to 10 MB) and optional `source_type` (`csv` or `json`; detected from the extension otherwise). |
| `POST` | `/imports/api` | Import every property from the company's active CRM connection through the provider's API. |
| `GET` | `/imports/{id}` | An import with its counts. |
| `GET` | `/imports/{id}/rows` | Per-record results. `outcome` filter: `created`, `updated`, `rejected`. Rejected rows include `errors` and the source `payload`. |

```bash
curl -X POST http://localhost:8080/api/v1/imports \
  -H 'Accept: application/json' -H "Authorization: Bearer $TOKEN" \
  -F provider=propertyflow -F file=@database/sample-data/propertyflow/listings.csv
```

```json
{
  "data": {
    "id": "01MA5FECM501HVX13H640ZQ7XK",
    "provider": "propertyflow",
    "source_type": "csv",
    "status": "completed_with_errors",
    "original_filename": "listings.csv",
    "total_records": 154,
    "created_count": 150,
    "updated_count": 0,
    "unchanged_count": 0,
    "rejected_count": 4,
    "summary": { "addresses_created": 144, "addresses_matched": 6, "owners_created": 134, "ownerships_created": 169 },
    "error_message": null,
    "started_at": "2026-12-18T20:57:42+00:00",
    "finished_at": "2026-12-18T20:57:43+00:00"
  }
}
```

Records are matched on the provider's own identifier: a reference not yet seen for that provider in the
company is **created**, a known one is **updated** (or counted as **unchanged** if nothing differs), and a
record that fails validation is **rejected** with its reasons. Owners in a record are created or updated by
their own CRM reference, and ownerships that are no longer in the CRM record are removed.

A whole import `failed`, with `error_message` set, when the file cannot be read (invalid JSON, a CSV without
the provider's columns) or the CRM API cannot be reached or refuses the credentials.

## Errors

| Status | Meaning |
| --- | --- |
| `401` | Missing or invalid token. |
| `403` | Not allowed, for example a member managing CRM connections, or an inactive company. |
| `404` | Not found, including records of another company. |
| `422` | Validation failed. |
| `429` | Too many requests. |

Validation errors list messages by field:

```json
{
  "message": "The selected status is invalid. (and 3 more errors)",
  "errors": {
    "status": ["The selected status is invalid."],
    "address.street": ["Enter a street, building number or building name."],
    "address.town": ["Enter the town or city."],
    "address.postcode": ["Enter the postcode."]
  }
}
```
