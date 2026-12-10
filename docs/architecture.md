
# Architecture and verification

## Project abstract

Households, workshops, students and businesses often have usable leftovers with no convenient way to find a local recipient. ReScrap lets buyers and sellers find each other, discuss a listing, agree on a price and coordinate an exchange. The project tests whether this flow can be completed by two independent accounts without refreshing the page and with privacy across demo workspaces.

## Design and stack

Vite builds a React and TypeScript frontend for GitHub Pages. TanStack Query caches request results, Supabase persists app and authentication data, Motion handles interface transitions and Recharts visualizes completed exchanges. PostgreSQL functions centralize listing and exchange transitions. The private schema stores workspace membership, role flags, blocks and preferences. Storage bucket access uses object paths and database authorization.

```mermaid
flowchart TD
    Web["React browser client"] --> Auth["Supabase Auth"]
    Web --> Database["PostgreSQL API and functions"]
    Web --> Realtime["Supabase Realtime"]
    Web --> Storage["Private Storage"]
    Database --> Realtime
    Database --> Jobs["Pickup reminders"]
```

```mermaid
erDiagram
    PROFILE ||--o{ LISTING : posts
    LISTING ||--o{ CONVERSATION : discussed_in
    CONVERSATION ||--o{ MESSAGE : contains
    CONVERSATION ||--o{ OFFER : negotiates
    OFFER ||--o| TRANSACTION : reserves
    TRANSACTION ||--o{ PICKUP_PROPOSAL : coordinates
    TRANSACTION ||--o{ REVIEW : permits
    PROFILE ||--o{ NOTIFICATION : receives
```

```mermaid
stateDiagram-v2
    [*] --> Reserved
    Reserved --> Proposed
    Proposed --> Confirmed
    Confirmed --> Proposed : reschedule
    Confirmed --> Awaiting : first confirmation
    Awaiting --> Completed : second confirmation
    Reserved --> Cancelled
    Proposed --> Cancelled
    Confirmed --> Cancelled
    Awaiting --> Disputed
```

## Backend and verification

Listing acceptance locks the listing before validating its availability and creates the reservation and notification in the same transaction. A partial unique index guards active reservations. Transport retries for messages and acceptance have stable identifiers. The database stores prices in integer paise and uses UTC timestamps. The impact page combines grams and kilograms and reports completed exchanges without a carbon estimate.

The test harness uses temporary PostgreSQL databases with stand-ins for Supabase's managed Auth, Storage and Realtime schemas. The standalone Windows runner bypasses table row-level security. Its test checks the authorization functions directly. When psql runs the same fixtures against a disposable PostgreSQL server, the test also checks policy enforcement. The browser tests use two isolated browser contexts on a designated staging project. End-to-end verification also needs genuine email sign-up, uploads, Realtime reconnection, mobile checks, simultaneous requests, full buyer and seller pickup and reviews, and a separate demo workflow.

Standalone PostgreSQL 18.3 passed the listing, idempotent messaging and offer acceptance, pickup, dual collection confirmation, review, impact and demo isolation helper checks. The Node smoke test passed its price parsing, range and formatting assertions.

The initial npm install could not resolve the package registry from this desktop session. The browser build, hosted tests, screenshots and public deployment require verification before release. Legal, privacy and safety copy is an initial project draft. The first delivery is a development snapshot.

