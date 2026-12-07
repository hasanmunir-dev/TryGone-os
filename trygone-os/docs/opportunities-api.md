# Opportunities and the public API

Create careers, internships, opportunities, programs and workshops in the OS (**Opportunities** in the sidebar). Any website of the organization can list them and send applications through one API. Applications, with their CVs, come back to the OS.

One API serves every kind. What changes with the kind is the form: a workshop asks for name, email and experience level; an internship also asks for education, skills, experience and a CV.

## Setting up

Do these in order.

### 1. Database

Run `supabase/migrations/20261202000100_opportunities_api.sql` in the Supabase SQL editor, then `pnpm check:schema`.

It adds three permissions:

| Permission | Lets a role |
|---|---|
| `opportunities.manage` | create, edit, publish and archive listings |
| `opportunities.applications` | see applications and CVs, decide, take notes, delete |
| `api_keys.manage` | create and revoke API keys |

Owners and Administrators have all three. HR managers and program managers get the first two. Anyone else gets them through **Settings → Roles**.

### 2. Google Drive (CVs)

CVs use the same Apps Script web app as certificates, with one new action.

1. Open the script you deployed for certificates (`apps-script/certificates/Code.gs`) and paste in the new version of the file.
2. **Deploy → Manage deployments → Edit → New version → Deploy.** The URL stays the same.

Nothing else changes: `CERTIFICATES_SCRIPT_URL` and `CERTIFICATES_SCRIPT_SECRET` are used for both. Without them, listings and workshop registrations still work; applications that need a CV are refused with "File uploads are not set up".

CVs are saved in **TryGone OS Certificates / Applications / {organization} / {listing}** and are **not shared**: the Drive link stored with an application opens only for the Google account that owns the script. Members download CVs through the OS (the application page, or the API with a secret key), which checks their permission first.

Members with `opportunities.applications` open a CV from the application page: **View here** (a preview in the app: PDF and Word), **Open in new tab** (PDFs), **Download**, and **Google Drive** (the stored link). The Drive link works only for the Google account that owns the script's Drive, because the files are not shared.

### 3. TryGone's existing listings

`supabase/seed/trygone_listings.sql` loads the 22 listings that are on talent.trygone.com (3 careers, 11 internships, 1 opportunity, 3 programs, 4 workshops) into the organization whose address is `trygone`, published. Run it once after the migration; running it again updates them and never touches applications.

### 4. A key per website

**Opportunities → API access → New key.**

| | Publishable (`tgpk_…`) | Secret (`tgsk_…`) |
|---|---|---|
| Use it | in a web page, or on a server | on a server only |
| List published listings | yes | yes |
| Send applications and registrations | yes | yes |
| Read applications, download CVs | **no** | yes |
| Limit to websites | yes, optional | no |

The key is shown once. Only a hash is stored, so a lost key is revoked and replaced. Revoking takes effect at once.

## How other organizations are kept out

- A key belongs to one organization. Every database function behind the API is given the key's hash and works out the organization itself; the route never passes an organization in. A request cannot name another organization.
- The same listing address can exist in two organizations; each key sees only its own.
- Drafts and archived listings are never served.
- Secret keys get no CORS headers, and a request that carries a browser `Origin` with a secret key is refused. A secret key leaked into a page is useless from a browser.
- Publishable keys listed against websites are refused from any other website in a browser. (Server-to-server calls carry no origin, so this limits other people's pages from using your key, not other servers. A publishable key can only read what is public and add an application.)
- Limits: 600 requests a minute per key; 15 applications an hour per key and visitor; 5 per hour for one email and listing.
- Applications cannot be edited by staff, only decided on (status and notes). One email applies once per listing.

## Endpoints

`Authorization: Bearer <key>`. Base: `{app url}/api/v1`. Answers are JSON; errors are `{ "error": { "code", "message", "fields"? } }`.

| Method and path | Key | |
|---|---|---|
| `GET /listings` | any | `kind`, `availability`, `department`, `phase` (`upcoming`/`past`, for workshops), `limit` (100), `offset` |
| `GET /listings/{slug or id}` | any | one listing |
| `POST /listings/{slug or id}/applications` | any | JSON, or `multipart/form-data` with a `resume` file (PDF, DOC or DOCX, 4 MB) |
| `GET /applications` | secret | `listing`, `kind`, `status`, `limit`, `offset` |
| `GET /applications/{id}` | secret | |
| `GET /applications/{id}/resume` | secret | the CV file |
| `GET /certificates/{certificate ID}` | any | verifies a certificate this organization issued |
| `GET /certificates/{certificate ID}/file` | any | its PNG (`?download=1` to save). A publishable key may be sent as `?key=` so the address works in an `<img>` tag |
| `GET /schema` | none | every kind's form |

Every listing has an `application` block: `{ noun, resume: "required" | "optional" | "none", fields: [...] }`. Build the form from it and it follows whatever the OS asks for that kind.

```bash
curl "$BASE/api/v1/listings?kind=internship" -H "Authorization: Bearer $KEY"

curl "$BASE/api/v1/listings/frontend-intern/applications" -H "Authorization: Bearer $KEY" \
  -F fullName="Ada Lovelace" -F email=ada@example.com -F city=London \
  -F institution="UCL" -F degree="Maths" -F graduationYear=2027 \
  -F skills="React, SQL" -F experience="…at least 40 characters…" -F consent=true \
  -F resume=@cv.pdf
```

A server that forwards a visitor's application should send the visitor's address in `X-Client-IP`, so the per-visitor limit applies to the visitor and not to the server. It is only believed on requests without an `Origin`.

## Verifying certificates on a website

Certificates are verified on the organization's own website, not on a page of the OS. The website asks for the ID and calls the API with the key it already uses for listings (publishable is enough):

```bash
curl "$BASE/api/v1/certificates/TG-1A2B-3C4D-5E6F" -H "Authorization: Bearer $KEY"
# { "data": { "code", "type": "certificate" | "offer_letter" | "experience_letter", "recipient_name", "title", "program", "issued_by", "completion_date",
#             "issued_at", "status": "valid" | "revoked" | "expired", "has_file",
#             "png_url", "download_url", "drive_url", "file_url" } }
```

Show the certificate by loading `png_url` from Google Drive:

```html
<img src="{png_url}" alt="Certificate" referrerpolicy="no-referrer">
```

| Field | |
|---|---|
| `png_url` | the PNG, ready for an `<img>` tag |
| `download_url` | the same file as a download |
| `drive_url` | the Google Drive page for it |
| `file_url` | the same PNG served through this API instead (needs the key, as `?key=` in an `<img>`) |

All four are `null` unless the certificate is valid, and always `null` for offer and experience letters: the API confirms a letter but never hands it out. For a letter, `program` is the position. The Drive files are shared as "anyone with the link", so a link already handed out keeps working after a revocation until the file is deleted in Drive.

- A key finds only certificates its own organization issued. Another organization's certificate, an unknown ID and a malformed ID all answer 404 "No certificate has that ID".
- Revoked and expired certificates are reported with their status and give no image.
- IDs can't be guessed by trying: 60 lookups an hour per key and visitor (a server forwarding a visitor sends `X-Client-IP`).
- Only the PNG is stored. Any PDF is made by the website if it wants one.
- Inside the OS, members still view and download certificates from **Certificates**; `/api/certificates/{id}/file` there needs a signed-in member.
- Migration `20261203000100_certificate_api.sql` adds the lookup and closes the old anonymous `verify_certificate`.

## What each kind asks

Defined in one place: `src/features/opportunities/kinds.ts`. It drives the creation form, validation, `GET /schema` and the labels.

| Kind | Listing facts | Applicant is asked | CV |
|---|---|---|---|
| Career | department, type, arrangement, location, commitment, what you'll do, requirements | contact, city, education (optional), skills, experience, links | required |
| Internship | the same plus duration, start date | education required | required |
| Opportunity | the same | education optional | optional |
| Program | category, format, duration, intake date, places, outcomes, how to complete | contact, city, education (optional), why | optional |
| Workshop | date, time, format, topic, facilitator, seats | name, email, phone, experience level | none |

Workshops close by themselves after their date and when their seats are taken. Listings with a deadline close after it. A listing that has applications cannot be deleted, only archived.

Statuses are New, In review, Shortlisted, Accepted, Declined. For workshops they read Registered, Waitlisted, Reminded, Confirmed, Cancelled.

## Tests

`pnpm test:db` includes `supabase/tests/opportunities.test.sql`: isolation between organizations, key types, origins, applications, seats and staff access.
