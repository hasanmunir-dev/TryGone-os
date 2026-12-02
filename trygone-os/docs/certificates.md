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

## Member IDs

Every member who isn't a client gets a plain number, counted per organization from 101 in the order they joined. It never changes with their role and is never reused. It replaces the old hand-typed "Employee code".
