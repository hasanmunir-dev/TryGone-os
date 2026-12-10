# Certificates and member IDs

## Setting up

Do these in order. Until step 1 is done, the People, HR and Certificates pages show an error, because they read the new columns.

### 1. Database

Run these in the Supabase SQL editor, in order, then `pnpm check:schema`:

1. `supabase/migrations/20261130000100_certificates_member_ids.sql`: numbers existing members and adds the certificate columns, rules and verification.
2. `supabase/migrations/20261130000200_certificate_templates.sql`: adds templates and gives the built-in design to the organization whose address is `trygone`.

If that organization has another address, give it the design with:

```sql
insert into public.certificate_templates (organization_id, name, kind, builtin_key)
select id, 'TryGone Editorial', 'builtin', 'trygone-editorial' from public.organizations where slug = '<address>';
```

### 2. Google Drive (Apps Script)

Use the Google account that should own the files.

1. At [script.google.com](https://script.google.com), create a project and replace its code with `apps-script/certificates/Code.gs`.
2. Choose the function `setup`, press **Run** and allow access. The log shows `CERTIFICATES_SCRIPT_SECRET=…` and the Drive folder.
3. **Deploy → New deployment → Web app**. Execute as **Me**, who has access **Anyone**. Copy the URL ending in `/exec`.

"Anyone" is needed so the app's server can reach the script. Every request must carry the secret.

If you later change the script, use **Deploy → Manage deployments → Edit → New version** so the URL stays the same.

### 3. Environment variables

Add both to `.env.local` and to each Vercel project, then restart `pnpm dev` or redeploy.

```
CERTIFICATES_SCRIPT_URL=https://script.google.com/macros/s/…/exec
CERTIFICATES_SCRIPT_SECRET=<from the setup log>
```

### 4. Logo and website

In **Settings** of each organization, upload its logo (for TryGone, `public/logo.png`) and set the website. Templates can use both. Without a logo, TryGone's design writes the organization's name instead.

## Templates

Every organization has its own designs. No other organization can see or use them; the database enforces this.

- **TryGone** has the built-in "TryGone Editorial" design. Nobody can copy it, change it or give it to another organization from the app.
- **Others** upload an HTML file once under **Certificates → Templates** (needs `org.manage`: owners and administrators). It is saved and used for every later certificate. Until then they can't generate.

### Writing an HTML template

Start from the sample (`public/certificate-template-sample.html`, also downloadable on the upload screen).

| Rule | Detail |
|---|---|
| Page | The page itself is the certificate, designed at the chosen size: A4 landscape 1123 × 794 px, A4 portrait 794 × 1123, US Letter 1056 × 816 or 816 × 1056 |
| Required | `{{recipient_name}}` and `{{certificate_id}}` |
| Automatic | `{{recipient_name}}`, `{{certificate_id}}`, `{{member_id}}`, `{{organization_logo}}` |
| Your own | Any other `{{name}}` (letters, digits, underscores). On upload you give each a label, kind, default and whether it is required |
| Pre-filled | An empty default for `{{date}}`, `{{organization_name}}` or `{{organization_website}}` uses today, the name and the website |
| In lists and verification | `{{program_name}}` and `{{date}}` are shown there. The template's name is the certificate's title |
| Pictures | A variable in an image address, `<img src="{{signature}}">`, is a picture chosen when generating |
| Styles | Written in the file. Scripts don't run, so the Tailwind CDN doesn't work |
| Outside files | Only Google Fonts. Embed other pictures as `data:` URLs. The file can be up to 3 MB |
| Long text | The template decides how it fits. Check the preview |

Changing or removing a template doesn't affect certificates already issued. Removing one stops new certificates from it.

## Using it

| Where | What |
|---|---|
| **Certificates → Templates** | Add, change or remove your organization's designs |
| **Certificates → Generate certificates** | Choose a template and one or many people, set shared details, change values per person, add signatures, preview, generate |
| **A person's profile** (People → name, or HR → Employees) | Their certificates, and "Generate certificate" for one person |
| **Certificates** | Your own certificates. Issuers also see all of them, and can revoke |
| **Your website** | Visitors verify a certificate by its ID through the API, with the same key as your listings: see "Verifying certificates on a website" in `opportunities-api.md`. The OS has no public verification page |

Issuing and revoking need the `certificates.issue` permission. Owners, Administrators and Program managers have it; other roles can be given it under **Settings → Roles**.

## How it works

- TryGone's design is drawn in `src/features/certificates/render.ts`. Uploaded templates are drawn by `html-template.ts`: the browser renders the filled HTML as a sealed picture that can run nothing and load nothing. Use Chrome or Edge to generate.
- Images are 300 dpi (A4 landscape: 3508 × 2480). A design too heavy to send at that size is issued at 225 or 150 dpi. The preview and the issued file come from the same code.
- The database assigns the certificate ID (`TG-XXXX-XXXX-XXXX`, random), then the browser draws the PNG and the server saves it to Drive as `Name - member ID - certificate ID.png`, in a folder per organization.
- A certificate is published (visible, verifiable, holder notified by app and email) only once the file is in Drive.
- An issued certificate can't be edited. To correct one, revoke it and generate a new one.
- Anyone with the Drive link can open the file. Revoking stops the app serving it and reports it as revoked through the API, but a copy opened through the Drive link stays until you delete the file in Drive.
- The PDF is made from the PNG when downloaded. Only the PNG is stored.
- Signature images are drawn onto the certificate and not stored separately.

## Offer letters and experience letters

Under **Letters**. They work like certificates (templates, ID, Drive, revoke, verification) with these differences.

### Setting up

Run `supabase/migrations/20261207000100_letters.sql` in the Supabase SQL editor, then `pnpm check:schema`. **Do this before deploying the code**: the Certificates and Letters pages read the new columns. It gives TryGone's two letter designs to the organization whose address is `trygone`.

Letters are saved with the Apps Script action `upload_private`. If your deployed script predates it, paste the current `Code.gs` and deploy a new version.

### Who can do what

| | Needs |
|---|---|
| Generate and revoke, see all letters | `hr.manage` (Owners and HR managers; grant it to other roles under **Settings → Roles**) |
| Add or change letter templates | `hr.manage` or `org.manage` |
| See a letter | The person named, and `hr.manage`. Colleagues never do |

### What differs from certificates

- A letter can be for a member, someone who has left, or a name typed in (a candidate). Typed-in people get no notification: download the PDF and send it yourself.
- Add a candidate's email and the letter appears on their profile when they join with that address (or at once if a member already has it). **Invite** on the Letters list opens the invite form with the address filled in.
- Without an email, or if they joined with another one, use **Link to member** on the Letters list. A letter is linked once and cannot be moved. Needs migration `20261208000100`.
- `{{position}}`, `{{department}}`, `{{start_date}}` and `{{end_date}}` start from the member's HR record when the shared box is empty.
- The file is a PDF, saved in Drive **without** a sharing link, in `Applications / Letters - <organization>`.
- Members get an in-app notification, no email.
- The website API confirms a letter (`type`, name, position, status) but never returns the file or its other values.
- A letter built in the app runs on to as many pages as it needs. The header is on every page and the footer on the last one. An uploaded HTML letter is one page, and the preview warns when text runs off it.

### Building a letter

A built letter is a list of parts: title, section headings, text, tables, date and reference, signatures, line, space and new page. Under **Letters → Templates → Add template**, start from a ready letter (offer, detailed employment offer, experience or blank), change it and save it.

While generating, **What the letter says** shows the same parts, so each can be left out, changed, moved or added for these letters only. **Save as template** keeps the result, with the values typed for everyone as its defaults.

- Unticking a heading leaves out its whole section, up to the next heading, signatures or new page.
- `{{any_name}}` in the text becomes a box to fill in. Use `**bold**`, and start lines with `- ` or `1. ` for lists. A value standing alone on its own line may hold a list or several paragraphs.
- `{{recipient_first_name}}` is the first word of the name.
- A part can be shown only when a certain value is filled in, and a table can hide rows left empty.

### Templates

TryGone has two built-in letters (`src/features/certificates/letter-starters.ts`). They can't be changed, but can be copied and saved under another name. Only TryGone's letters use its design; other organizations get a plain one with their logo. A built letter is kept in the template's `html` column as JSON inside a script tag (`letter-model.ts`).

Uploading your own HTML still works (**upload an HTML file** on the add page), with A4 portrait as the usual size. Start from `public/offer-letter-template-sample.html` or `public/experience-letter-template-sample.html`.

`{{document_id}}` is the same value as `{{certificate_id}}`. In an uploaded template, `data-if="name"` keeps an element only when that value is filled in, `data-unless="name"` only when it is empty, and `data-emphasis` sets the values used inside it in bold.

## Member IDs

Every member who isn't a client gets a plain number, counted per organization from 101 in the order they joined. It never changes with their role and is never reused. It replaces the old hand-typed "Employee code".
